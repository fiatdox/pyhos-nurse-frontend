'use client';

import React, { useEffect, useState } from 'react';
import { App, Alert, Button, DatePicker, Drawer, Input, InputNumber, Modal, Tag, Tooltip } from 'antd';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import { PiMagnifyingGlassBold, PiTrashBold, PiFloppyDiskBold, PiArrowClockwiseBold, PiCheckCircleBold, PiArrowLeftBold } from 'react-icons/pi';
import { UD_LIST, LAB_LIST, beDate, bmiOf, type OpdRecord, type LabValue } from '@/app/lib/nutritionOpd';

dayjs.extend(buddhistEra);

interface Visit { vn: string; vstdate: string; vsttime: string | null; an: string | null; clinic: string | null; record_id: number | null }
interface Prefill {
  vn: string; hn: string; visit_date: string; vsttime: string | null;
  patient_name: string; sex: string | null; age_y: number | null;
  weight_kg: number | null; height_cm: number | null; bmi: number | null;
  bp_s: number | null; bp_d: number | null; pulse: number | null; clinic: string | null;
  dx: { code: string; diagtype: string | null; name: string | null }[];
  labs: Record<string, LabValue>; lab_lookback_days: number;
  underlying: string[]; underlying_other: string | null; record_id: number | null;
}

interface Form {
  id: number | null;
  visit_date: string; vn: string; hn: string; vsttime: string | null;
  patient_name: string; sex: string | null; age_y: number | null;
  weight_kg: number | null; height_cm: number | null;
  underlying: string[]; underlying_other: string;
  dx: string; clinic: string;
  bp_s: number | null; bp_d: number | null; pulse: number | null;
  labs: Record<string, LabValue>;
  counseling: string;
}

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown, fallback: string) => (axios.isAxiosError(e) ? e.response?.data?.message ?? fallback : fallback);

/** "I10 Essential (primary) hypertension" ต่อบรรทัด · รหัสแบบมีจุด E785 → E78.5 */
const dxText = (dx: Prefill['dx']) =>
  dx.map(d => `${d.code.length > 3 ? `${d.code.slice(0, 3)}.${d.code.slice(3)}` : d.code}${d.name ? ` ${d.name}` : ''}`).join('\n');

const fromPrefill = (p: Prefill): Form => ({
  id: null, visit_date: p.visit_date, vn: p.vn, hn: p.hn, vsttime: p.vsttime,
  patient_name: p.patient_name, sex: p.sex, age_y: p.age_y,
  weight_kg: p.weight_kg, height_cm: p.height_cm,
  underlying: p.underlying, underlying_other: p.underlying_other ?? '',
  dx: dxText(p.dx), clinic: p.clinic ?? '',
  bp_s: p.bp_s, bp_d: p.bp_d, pulse: p.pulse, labs: p.labs, counseling: '',
});
const fromRecord = (r: OpdRecord): Form => ({
  id: r.id, visit_date: r.visit_date, vn: r.vn, hn: r.hn, vsttime: null,
  patient_name: r.patient_name ?? '', sex: r.sex, age_y: r.age_y,
  weight_kg: r.weight_kg, height_cm: r.height_cm,
  underlying: r.underlying ?? [], underlying_other: r.underlying_other ?? '',
  dx: r.dx ?? '', clinic: r.clinic ?? '',
  bp_s: r.bp_s, bp_d: r.bp_d, pulse: r.pulse, labs: r.labs ?? {}, counseling: r.counseling ?? '',
});

function Field({ label, children, className = '' }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-gray-600">{label}</span>
      {children}
    </label>
  );
}

export default function OpdDrawer({ open, record, onClose, onSaved }: {
  open: boolean;
  /** มี = เปิดใบเดิมเพื่อแก้ไข · null = เริ่มจากค้นหา visit */
  record: OpdRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [hn, setHn] = useState('');
  const [searching, setSearching] = useState(false);
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [patient, setPatient] = useState<{ hn: string; name: string; sex: string | null; age_y: number | null } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadingVn, setLoadingVn] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState('');

  /* เปิดใหม่ = เริ่มใหม่ทุกครั้ง */
  const openKey = open ? `open|${record?.id ?? 'new'}` : '';
  useEffect(() => {
    if (!openKey) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- รีเซ็ตสถานะตอนเปิดลิ้นชัก
    setForm(record ? fromRecord(record) : null);
    setVisits(null); setPatient(null); setHn(''); setDate(dayjs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => (f ? { ...f, [k]: v } : f));
  const setLab = (k: string, value: string) => setForm(f => {
    if (!f) return f;
    const labs = { ...f.labs };
    if (value.trim()) labs[k] = { ...(labs[k] ?? { date: null }), value };
    else delete labs[k];
    return { ...f, labs };
  });
  const toggleUd = (k: string) => setForm(f => (f ? { ...f, underlying: f.underlying.includes(k) ? f.underlying.filter(x => x !== k) : [...f.underlying, k] } : f));

  const search = async () => {
    const h = hn.trim();
    if (!h) { message.warning('กรอก HN'); return; }
    setSearching(true);
    try {
      const res = await axios.get('/api/v1/nutrition/opd/visits', { headers: authHeaders(), params: { hn: h, date: date.format('YYYY-MM-DD') } });
      setVisits(res.data?.data ?? []);
      setPatient(res.data?.patient ?? null);
    } catch (e) {
      setVisits(null); setPatient(null);
      message.error(errMsg(e, 'ค้นหา visit ไม่สำเร็จ'));
    } finally {
      setSearching(false);
    }
  };

  const pickVisit = async (v: Visit) => {
    setLoadingVn(v.vn);
    try {
      if (v.record_id) {
        const res = await axios.get(`/api/v1/nutrition/opd/records/by-vn/${encodeURIComponent(v.vn)}`, { headers: authHeaders() });
        setForm(fromRecord(res.data.data));
        message.info('visit นี้บันทึกไว้แล้ว เปิดใบเดิมให้แก้ไข');
      } else {
        const res = await axios.get(`/api/v1/nutrition/opd/prefill/${encodeURIComponent(v.vn)}`, { headers: authHeaders() });
        setForm(fromPrefill(res.data.data));
      }
    } catch (e) {
      message.error(errMsg(e, 'ดึงข้อมูลจาก HIS ไม่สำเร็จ'));
    } finally {
      setLoadingVn(null);
    }
  };

  /** ดึงสัญญาณชีพ/แลป/Dx จาก HIS ใหม่ ทับค่าในฟอร์ม (ไม่แตะโรคประจำตัวและการให้คำปรึกษา) */
  const refreshFromHis = async () => {
    if (!form) return;
    setRefreshing(true);
    try {
      const res = await axios.get(`/api/v1/nutrition/opd/prefill/${encodeURIComponent(form.vn)}`, { headers: authHeaders() });
      const p: Prefill = res.data.data;
      setForm(f => (f ? {
        ...f,
        age_y: p.age_y ?? f.age_y, weight_kg: p.weight_kg ?? f.weight_kg, height_cm: p.height_cm ?? f.height_cm,
        bp_s: p.bp_s ?? f.bp_s, bp_d: p.bp_d ?? f.bp_d, pulse: p.pulse ?? f.pulse,
        clinic: p.clinic ?? f.clinic, dx: dxText(p.dx) || f.dx, labs: { ...f.labs, ...p.labs },
      } : f));
      message.success('อัปเดตจาก HIS แล้ว');
    } catch (e) {
      message.error(errMsg(e, 'ดึงข้อมูลจาก HIS ไม่สำเร็จ'));
    } finally {
      setRefreshing(false);
    }
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const body = { ...form, underlying_other: form.underlying.includes('other') ? form.underlying_other : '' };
      const res = form.id
        ? await axios.put(`/api/v1/nutrition/opd/records/${form.id}`, body, { headers: authHeaders() })
        : await axios.post('/api/v1/nutrition/opd/records', body, { headers: authHeaders() });
      message.success(res.data?.message ?? 'บันทึกแล้ว');
      onSaved();
    } catch (e) {
      message.error(errMsg(e, 'บันทึกไม่สำเร็จ'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form?.id || !delReason.trim()) return;
    setSaving(true);
    try {
      await axios.delete(`/api/v1/nutrition/opd/records/${form.id}`, { headers: authHeaders(), data: { reason: delReason.trim() } });
      message.success('ลบแล้ว');
      setDelOpen(false); setDelReason('');
      onSaved();
    } catch (e) {
      message.error(errMsg(e, 'ลบไม่สำเร็จ'));
    } finally {
      setSaving(false);
    }
  };

  const bmi = form ? bmiOf(form.weight_kg, form.height_cm) : null;

  return (
    <Drawer focusable={{ trap: false }}
      open={open}
      onClose={onClose}
      size="min(860px, 100vw)"
      destroyOnHidden
      title={form?.id ? 'แก้ไขแบบบันทึก OPD งานโภชนาการ' : 'แบบบันทึก OPD งานโภชนาการ'}
      classNames={{ body: 'bg-slate-50! p-3! sm:p-4!' }}
      footer={form && (
        <div className="flex flex-wrap items-center gap-2">
          {!form.id && !record && (
            <Button icon={<PiArrowLeftBold />} onClick={() => setForm(null)} disabled={saving}>เลือก visit ใหม่</Button>
          )}
          {form.id && <Button danger icon={<PiTrashBold />} onClick={() => setDelOpen(true)} disabled={saving}>ลบ</Button>}
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose} disabled={saving}>ยกเลิก</Button>
            <Button type="primary" icon={<PiFloppyDiskBold />} loading={saving} onClick={save}>{form.id ? 'บันทึกการแก้ไข' : 'บันทึก'}</Button>
          </div>
        </div>
      )}
    >
      {/* ขั้นที่ 1: วันที่ + HN → visit */}
      {!form && (
        <div className="flex flex-col gap-3">
          <section className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
              <Field label="วันที่มารับบริการ">
                <DatePicker value={date} onChange={d => d && setDate(d)} format="DD/MM/BBBB" allowClear={false} maxDate={dayjs()} className="w-full" />
              </Field>
              <Field label="HN">
                <Input value={hn} onChange={e => setHn(e.target.value)} onPressEnter={search} placeholder="เช่น 123456 หรือ 000123456"
                  maxLength={20} inputMode="numeric" autoFocus aria-label="HN" />
              </Field>
              <Button type="primary" icon={<PiMagnifyingGlassBold />} loading={searching} onClick={search}>ตรวจหา visit</Button>
            </div>
          </section>

          {patient && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <div className="font-bold">{patient.name}</div>
              <div className="text-xs text-gray-600 tabular-nums">HN {patient.hn}{patient.sex ? ` · ${patient.sex}` : ''}{patient.age_y !== null ? ` · ${patient.age_y} ปี` : ''}</div>
            </div>
          )}

          {visits && (visits.length === 0
            ? <Alert type="warning" showIcon title={`ไม่พบ visit ของ HN นี้ในวันที่ ${date.format('DD/MM/BBBB')}`} />
            : (
              <section className="flex flex-col gap-2" aria-label="visit ในวันที่เลือก">
                <div className="text-xs font-semibold text-gray-600">เลือก visit ({visits.length})</div>
                {visits.map(v => (
                  <button key={v.vn} type="button" onClick={() => pickVisit(v)} disabled={!!loadingVn}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-teal-400 hover:bg-teal-50 disabled:cursor-wait">
                    <span className="w-12 shrink-0 text-center text-sm font-bold tabular-nums text-teal-800">{v.vsttime ?? '–'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-gray-900">{v.clinic ?? 'ไม่ระบุคลินิก'}</span>
                      <span className="block text-xs text-gray-500 tabular-nums">VN {v.vn}{v.an ? ` · AN ${v.an}` : ''}</span>
                    </span>
                    {v.record_id
                      ? <Tag color="green" className="m-0 flex items-center gap-1"><PiCheckCircleBold aria-hidden /> บันทึกแล้ว</Tag>
                      : <Tag color="blue" className="m-0">{loadingVn === v.vn ? 'กำลังดึง…' : 'เลือก'}</Tag>}
                  </button>
                ))}
              </section>
            ))}
        </div>
      )}

      {/* ขั้นที่ 2: ฟอร์ม */}
      {form && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-bold">{form.patient_name || '-'}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-600 tabular-nums">
                <span>HN <b className="text-gray-800">{form.hn}</b></span>
                <span>วันที่ {beDate(form.visit_date)}{form.vsttime ? ` ${form.vsttime}` : ''}</span>
                <span>VN {form.vn}</span>
                {form.sex && <span>{form.sex}</span>}
              </div>
            </div>
            <Tooltip title="ดึง นน./ส่วนสูง/BP/ชีพจร/Dx/คลินิก/ค่าแลป จาก HIS ใหม่ (ทับค่าในฟอร์ม)">
              <Button size="small" icon={<PiArrowClockwiseBold />} loading={refreshing} onClick={refreshFromHis}>ดึงจาก HIS อีกครั้ง</Button>
            </Tooltip>
          </div>

          <section className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-3 sm:grid-cols-4">
            <Field label="อายุ (ปี)"><InputNumber min={0} max={150} precision={0} value={form.age_y} onChange={v => set('age_y', v)} className="w-full!" /></Field>
            <Field label="น้ำหนัก (กก.)"><InputNumber min={0.5} max={400} step={0.1} value={form.weight_kg} onChange={v => set('weight_kg', v)} className="w-full!" /></Field>
            <Field label="ส่วนสูง (ซม.)"><InputNumber min={30} max={250} step={0.5} value={form.height_cm} onChange={v => set('height_cm', v)} className="w-full!" /></Field>
            <Field label="BMI (คำนวณ)">
              <div className="flex h-8 items-center rounded-md border border-gray-200 bg-gray-50 px-3 font-semibold tabular-nums">{bmi ?? '–'}</div>
            </Field>
            <Field label="BP (mmHg)" className="col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1">
                <InputNumber min={30} max={300} precision={0} value={form.bp_s} onChange={v => set('bp_s', v)} className="w-full!" aria-label="BP ตัวบน" />
                <span className="text-gray-400">/</span>
                <InputNumber min={10} max={200} precision={0} value={form.bp_d} onChange={v => set('bp_d', v)} className="w-full!" aria-label="BP ตัวล่าง" />
              </div>
            </Field>
            <Field label="Pulse (/min)"><InputNumber min={10} max={300} precision={0} value={form.pulse} onChange={v => set('pulse', v)} className="w-full!" /></Field>
            <Field label="คลินิก" className="col-span-2"><Input value={form.clinic} maxLength={200} onChange={e => set('clinic', e.target.value)} /></Field>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="mb-1.5 text-xs font-semibold text-gray-600">U/D โรคประจำตัว <span className="font-normal text-gray-400">(ระบบเลือกให้จากรหัสโรคใน HIS ย้อนหลัง 2 ปี แก้ได้)</span></div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="โรคประจำตัว">
              {UD_LIST.map(u => {
                const on = form.underlying.includes(u.key);
                return (
                  <Tooltip key={u.key} title={u.hint}>
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => toggleUd(u.key)}
                      className={`min-h-9 cursor-pointer rounded-lg border px-3 text-sm font-semibold transition-colors ${on ? 'border-teal-600 bg-teal-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-teal-300'}`}>
                      {on ? '✓ ' : ''}{u.label}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
            {form.underlying.includes('other') && (
              <Input className="mt-2" placeholder="ระบุโรคอื่นๆ เช่น ตับ มะเร็ง สมองเสื่อม" maxLength={500}
                value={form.underlying_other} onChange={e => set('underlying_other', e.target.value)} aria-label="โรคอื่นๆ" />
            )}
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-3">
            <Field label="Dx">
              <Input.TextArea rows={3} maxLength={4000} value={form.dx} onChange={e => set('dx', e.target.value)} />
            </Field>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="mb-2 text-xs font-semibold text-gray-600">ค่าแลป <span className="font-normal text-gray-400">(ผลล่าสุดภายใน 180 วันก่อนถึงวันที่มา จาก HIS · แก้ได้)</span></div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
              {LAB_LIST.map(l => {
                const v = form.labs[l.key];
                return (
                  <div key={l.key}>
                    <Input prefix={<span className="w-12 text-xs font-semibold text-gray-600">{l.label}</span>} suffix={<span className="text-[11px] text-gray-400">{v?.unit ?? l.unit}</span>}
                      value={v?.value ?? ''} maxLength={40} onChange={e => setLab(l.key, e.target.value)} aria-label={l.label} />
                    <div className="mt-0.5 truncate text-[11px] text-gray-500" title={v?.item ?? undefined}>
                      {v?.date ? `${beDate(v.date)}${v.item ? ` · ${v.item}` : ''}` : v ? 'กรอกเอง' : 'ไม่มีผลใน 180 วัน'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-3">
            <Field label="การให้คำปรึกษา">
              <Input.TextArea rows={5} maxLength={8000} value={form.counseling} onChange={e => set('counseling', e.target.value)} showCount />
            </Field>
          </section>
        </div>
      )}

      <Modal open={delOpen} title="ลบแบบบันทึก OPD" onCancel={() => setDelOpen(false)} okText="ลบ" okButtonProps={{ danger: true, disabled: !delReason.trim(), loading: saving }} onOk={remove}>
        <p className="text-sm text-gray-600">ใบนี้จะถูกทำเครื่องหมายว่าลบ (ไม่ลบออกจากฐานข้อมูล) และ visit นี้จะบันทึกใหม่ได้</p>
        <Input.TextArea rows={2} maxLength={500} placeholder="เหตุผลที่ลบ (จำเป็น)" value={delReason} onChange={e => setDelReason(e.target.value)} aria-label="เหตุผลที่ลบ" />
      </Modal>
    </Drawer>
  );
}
