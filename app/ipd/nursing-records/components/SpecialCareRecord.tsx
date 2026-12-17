'use client';

/**
 * บันทึกการดูแลพิเศษ (Special Care)
 *
 * โครงเดียวกับหน้าแผลกดทับ/การให้ความรู้: ฟอร์มกว้าง 3/5 ทางซ้าย · ภาพรวมการดูแลและประวัติทางขวา
 * เลือกประเภทแล้วมีปุ่มช่วยกรอก (ขั้นตอน การตอบสนอง ภาวะแทรกซ้อน อุปกรณ์ แผน) ตามประเภทนั้น — ดู specialCareData.ts
 * เวรคำนวณจากเวลาที่บันทึก ไม่ต้องเลือกเอง · ทุกช่องยังเป็นข้อความ (backend ไม่ต้องเปลี่ยน)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, Input, DatePicker, Button, Tag, Table, Popconfirm, Alert } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Swal from 'sweetalert2';
import Navbar from '../../../components/Navbar';
import SectionHead from '@/app/components/SectionHead';
import { FormSkeleton } from '@/app/components/Skeletons';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { ChoiceButtons, ChipSelect } from './formKit';
import { VscSave, VscTrash } from 'react-icons/vsc';
import {
  PiShieldCheckBold, PiListBulletsBold, PiClockBold, PiFirstAidKitBold, PiNotePencilBold, PiArrowClockwiseBold,
  PiWrenchBold, PiWarningBold, PiPlusBold, PiPencilSimpleBold, PiCheckCircleBold, PiHeartbeatBold,
} from 'react-icons/pi';
import { CARE_GROUPS, CARE_TYPES, careTypeOf, careTypeLabel, NO_COMPLICATION, hasComplication } from './specialCareData';

const { TextArea } = Input;

interface PatientInfo {
  admission_list_id: number;
  hn: string;
  an: string;
  name?: string;
  patient_name?: string;
  ptname?: string;
  bed?: string;
  bedno?: string;
  admitDateTimeIso?: string;
  reg_datetime?: string;
  regdate?: string;
  ward?: string;
  wardName?: string;
}

interface SpecialCare extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  care_type: string;
  care_detail?: string;
  procedure_done?: string;
  patient_response?: string;
  complications?: string;
  equipment_used?: string;
  next_plan?: string;
  nurse_name?: string;
}

interface FormValues {
  record_datetime?: Dayjs; care_type?: string; care_detail?: string; procedure_done?: string; patient_response?: string;
  complications?: string; equipment_used?: string; next_plan?: string; nurse_name?: string;
}
type TextField = 'procedure_done' | 'patient_response' | 'complications' | 'equipment_used' | 'next_plan';

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
const byTime = (a: SpecialCare, b: SpecialCare) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix();
const ON = 'border-rose-600 bg-rose-600 text-white';

/** "35 นาทีที่แล้ว" · "5 ชม.ที่แล้ว" · "2 วันที่แล้ว" */
const ago = (t: string) => {
  const m = Math.max(0, dayjs().diff(dayjs(t), 'minute'));
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} ชม.ที่แล้ว`;
  return `${Math.floor(m / 1440)} วันที่แล้ว`;
};

const toFormValues = (r: SpecialCare | null, at: Dayjs, seed?: Partial<FormValues>): FormValues => ({
  record_datetime: r ? dayjs(r.record_datetime) : at,
  care_type: r?.care_type ?? seed?.care_type,
  care_detail: r?.care_detail ?? seed?.care_detail,
  procedure_done: r?.procedure_done,
  patient_response: r?.patient_response,
  complications: r?.complications,
  equipment_used: r?.equipment_used ?? seed?.equipment_used,
  next_plan: r?.next_plan ?? seed?.next_plan,
  nurse_name: r?.nurse_name || defaultNurse(),
});

/** ปุ่มข้อความช่วยกรอก: กดแล้วเพิ่มต่อท้ายช่อง · ข้อที่มีในช่องแล้วจะจางลง */
function Hints({ hints, onPick, current, tone = 'rose' }: { hints: string[]; onPick: (t: string) => void; current?: string; tone?: 'rose' | 'red' }) {
  if (!hints.length) return null;
  const used = tone === 'red' ? 'border-red-200 bg-red-50 text-red-800/60' : 'border-rose-200 bg-rose-50 text-rose-800/60';
  const idle = tone === 'red' ? 'hover:border-red-300 hover:bg-red-50' : 'hover:border-rose-300 hover:bg-rose-50';
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {hints.map(h => {
        const on = !!current?.includes(h);
        return (
          <button key={h} type="button" disabled={on} onClick={() => onPick(h)}
            className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors ${on
              ? `cursor-default ${used}` : `cursor-pointer border-gray-200 bg-white text-gray-700 ${idle}`}`}>
            {on ? null : <PiPlusBold className="text-gray-400" aria-hidden />}{h}
          </button>
        );
      })}
    </div>
  );
}

/** ประเภทการดูแลแบ่งเป็นกลุ่ม — เลือกได้ข้อเดียวจากทุกกลุ่ม */
function CareTypePicker({ value, onChange, id }: { value?: string; onChange?: (v: string) => void; id?: string }) {
  return (
    <div id={id} className="space-y-2">
      {CARE_GROUPS.map(g => (
        <div key={g.value}>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{g.label}</div>
          <ChoiceButtons<string> size="sm" cols={24}
            value={careTypeOf(value)?.group === g.value ? value : null}
            onChange={v => { if (v) onChange?.(v); }}
            options={CARE_TYPES.filter(c => c.group === g.value).map(c => ({ value: c.value, label: c.label, sub: c.th, onTone: c.on }))} />
        </div>
      ))}
    </div>
  );
}

export default function SpecialCareRecord({ an }: { an: string }) {
  const [form] = Form.useForm<FormValues>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<SpecialCare[]>([]);
  const [editing, setEditing] = useState<SpecialCare | null>(null);
  /** ลงซ้ำจากบันทึกเดิม — บอกในฟอร์มว่าต่อจากครั้งไหน */
  const [repeatOf, setRepeatOf] = useState<SpecialCare | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as FormValues;
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;
  const type = careTypeOf(watched.care_type);

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async () => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/special/${an}`, { headers: getHeaders() });
      setRecords(res.data?.success ? (res.data.data || []) : []);
    } catch (error) {
      setRecords([]);
      Swal.fire({ icon: 'error', title: 'โหลดบันทึกไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  }, [an, getHeaders]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const patientRes = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: getHeaders() });
        if (patientRes.data?.success && patientRes.data.data) {
          setPatient(Array.isArray(patientRes.data.data) ? patientRes.data.data[0] : patientRes.data.data);
        }
        await fetchRecords();
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords]);

  const scrollToForm = () => formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const startNew = (seed?: Partial<FormValues>, from?: SpecialCare) => {
    setEditing(null);
    setRepeatOf(from ?? null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, dayjs(), seed));
  };
  const startEdit = (r: SpecialCare) => {
    setEditing(r);
    setRepeatOf(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    scrollToForm();
  };
  /** ลงซ้ำ: ประเภท สรุป อุปกรณ์ และแผนเดิม · เวลาเป็นตอนนี้ — สิ่งที่ทำ/การตอบสนอง/แทรกซ้อนต้องกรอกใหม่ */
  const startRepeat = (r: SpecialCare) => {
    startNew({ care_type: r.care_type, care_detail: r.care_detail, equipment_used: r.equipment_used, next_plan: r.next_plan }, r);
    scrollToForm();
  };

  /** เพิ่มข้อความต่อท้ายช่อง: ขั้นตอนเป็นบรรทัดละข้อ · อุปกรณ์คั่นด้วย ", " · ช่องอื่นคั่นด้วย " · " */
  const appendTo = (field: TextField, text: string) => {
    let cur = (form.getFieldValue(field) as string | undefined)?.trimEnd() ?? '';
    if (field === 'complications' && cur === NO_COMPLICATION) cur = '';
    if (field === 'procedure_done') {
      const n = cur ? cur.split('\n').filter(l => l.trim()).length : 0;
      form.setFieldValue(field, `${cur ? `${cur}\n` : ''}${n + 1}. ${text}`);
    } else form.setFieldValue(field, cur ? `${cur}${field === 'equipment_used' ? ', ' : ' · '}${text}` : text);
  };

  const onFinish = async (values: FormValues) => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const at = values.record_datetime ? dayjs(values.record_datetime) : dayjs();
      const s = (v?: string) => (v && v.trim() ? v.trim() : null);
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at), care_type: values.care_type, care_detail: s(values.care_detail),
        procedure_done: s(values.procedure_done), patient_response: s(values.patient_response),
        complications: s(values.complications), equipment_used: s(values.equipment_used),
        next_plan: s(values.next_plan), nurse_name: s(values.nurse_name),
      };
      if (editing) {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/special/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/special', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขสำเร็จ' : 'บันทึกสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      await fetchRecords();
      startNew();
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: serverMessage(error, 'เกิดข้อผิดพลาด'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await deleteWithReason(`/api/v1/nursing-records/special/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      await fetchRecords();
      if (editing?.id === id) startNew();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sorted = [...records].sort((a, b) => byTime(b, a));
  /** ประเภท → จำนวนครั้ง + ครั้งล่าสุด (เรียงตามครั้งล่าสุด) */
  const perType = new Map<string, { n: number; last: SpecialCare }>();
  for (const r of sorted) { const c = perType.get(r.care_type); perType.set(r.care_type, { n: (c?.n ?? 0) + 1, last: c?.last ?? r }); }
  const since24 = dayjs().subtract(24, 'hour');
  const active = [...perType.entries()].filter(([, v]) => dayjs(v.last.record_datetime).isAfter(since24));
  const older = [...perType.entries()].filter(([, v]) => !dayjs(v.last.record_datetime).isAfter(since24));
  const complicated = sorted.filter(r => hasComplication(r.complications));
  const shown = filter ? sorted.filter(r => r.care_type === filter) : sorted;

  const columns: ColumnsType<SpecialCare> = [
    {
      title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 104,
      render: (v, r) => (
        <span className="text-xs leading-tight">
          <span className="block whitespace-nowrap tabular-nums text-sm">{dayjs(v).format('DD/MM/YY HH:mm')}</span>
          <span className="text-gray-500">เวร{r.shift || shiftOfTime(dayjs(v))}</span>
        </span>
      ),
    },
    {
      title: 'การดูแล', key: 'care',
      render: (_, r) => (
        <span className="text-xs leading-tight">
          <span className="flex flex-wrap items-center gap-1">
            <Tag color={careTypeOf(r.care_type)?.tag || 'default'} className="m-0 text-[11px] font-semibold">{careTypeLabel(r.care_type)}</Tag>
            {hasComplication(r.complications) && <Tag color="error" className="m-0 text-[11px]" icon={<PiWarningBold aria-hidden className="mr-0.5 inline" />}>แทรกซ้อน</Tag>}
          </span>
          <span className="mt-0.5 block text-gray-700">{r.care_detail || <span className="text-gray-400">-</span>}</span>
        </span>
      ),
    },
    {
      title: '', key: 'action', width: 92, align: 'center',
      render: (_, r) => (
        <span className="inline-flex">
          <Button type="text" size="small" icon={<PiArrowClockwiseBold />} aria-label="ลงซ้ำ" title="ลงซ้ำ" onClick={() => startRepeat(r)} />
          <Button type="text" size="small" icon={<PiPencilSimpleBold />} aria-label="แก้ไข" title="แก้ไข" onClick={() => startEdit(r)} />
          <Popconfirm title="ยืนยันลบ?" onConfirm={() => handleDelete(r.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
            <Button type="text" danger size="small" icon={<VscTrash />} aria-label="ลบ" />
          </Popconfirm>
        </span>
      ),
    },
  ];

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';

  /** แถวการดูแลในการ์ดภาพรวม */
  const careRow = ([k, v]: [string, { n: number; last: SpecialCare }], dim: boolean) => {
    const t = careTypeOf(k);
    const comp = hasComplication(v.last.complications);
    return (
      <li key={k} className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${comp ? 'border-red-200 bg-red-50/60' : dim ? 'border-gray-100 bg-gray-50' : 'border-gray-200 bg-white'}`}>
        <span className={`h-8 w-1.5 shrink-0 rounded-full ${dim ? 'bg-gray-300' : (t?.dot ?? 'bg-gray-400')}`} aria-hidden />
        <div className="min-w-0 flex-1 leading-tight">
          <div className={`truncate text-sm font-semibold ${dim ? 'text-gray-500' : 'text-gray-800'}`}>
            {careTypeLabel(k)} <span className="text-xs font-normal text-gray-500">{t?.th}</span>
          </div>
          <div className="text-xs text-gray-500">
            ล่าสุด {dayjs(v.last.record_datetime).format('DD/MM HH:mm')} · {ago(v.last.record_datetime)} · รวม {v.n} ครั้ง
          </div>
          {comp && <div className="mt-0.5 flex items-center gap-1 text-xs text-red-700"><PiWarningBold aria-hidden className="shrink-0" />{v.last.complications}</div>}
        </div>
        <Button size="small" icon={<PiArrowClockwiseBold />} onClick={() => startRepeat(v.last)}>ลงซ้ำ</Button>
      </li>
    );
  };

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 max-w-7xl mx-auto">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiShieldCheckBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">บันทึกการดูแลพิเศษ (Special Care Records)</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="text-white/90 text-sm font-semibold">{patientName}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bed || patient?.bedno || '-'}</span>
                <span className="text-white/70 text-xs">Admit: {formattedAdmitDate}</span>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
            {/* ── ฟอร์ม (กว้าง 3/5 แบบหน้าแผลกดทับ) ── */}
            <Card size="small" className="shadow-sm rounded-xl border border-gray-100 @container lg:col-span-3"
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-rose-700'}`}>{editing ? 'แก้ไขบันทึกการดูแลพิเศษ' : 'บันทึกการดูแลพิเศษ'}</span>}>
              {editing ? (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้บันทึก <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
                  action={<Button size="small" onClick={() => startNew()}>ลงครั้งใหม่</Button>} />
              ) : repeatOf ? (
                <Alert type="success" showIcon className="mb-2!"
                  title={<span className="text-sm">ลงซ้ำ <b>{careTypeLabel(repeatOf.care_type)}</b> ต่อจากครั้ง {dayjs(repeatOf.record_datetime).format('DD/MM HH:mm')}</span>}
                  description={<span className="text-xs">เติมประเภท สรุป อุปกรณ์ และแผนเดิมให้แล้ว — กรอกสิ่งที่ทำ การตอบสนอง และภาวะแทรกซ้อนของครั้งนี้</span>}
                  action={<Button size="small" onClick={() => startNew()}>ล้าง</Button>} />
              ) : null}
              <Form form={form} layout="vertical" onFinish={onFinish} initialValues={toFormValues(null, dayjs())}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">

                <section className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" aria-label="เวลาที่บันทึก">
                  <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ดูแล"
                    right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                  <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}>
                    <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ดูแล" />
                  </Form.Item>
                </section>

                <section className="mb-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3" aria-label="ประเภทการดูแล">
                  <SectionHead className="border-rose-200 bg-rose-100 text-rose-800" icon={<PiFirstAidKitBold />} title={<><span className="text-red-500">* </span>ประเภทการดูแล</>} />
                  <Form.Item name="care_type" rules={[{ required: true, message: 'เลือกประเภทการดูแล' }]}>
                    <CareTypePicker />
                  </Form.Item>
                  <Form.Item label="สรุปการดูแล" name="care_detail" className="mt-3!"
                    rules={[{ required: true, whitespace: true, message: 'สรุปสั้น ๆ ว่าดูแลอะไร' }]}>
                    <Input placeholder={type?.details[0] ? `เช่น ${type.details[0]}` : 'เลือกประเภทก่อน แล้วเลือกข้อความที่ใช้บ่อยหรือพิมพ์เอง'} maxLength={300} />
                  </Form.Item>
                  {type && type.details.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1" aria-label="สรุปที่ใช้บ่อย">
                      {type.details.map(t => {
                        const on = watched.care_detail === t;
                        return (
                          <button key={t} type="button" onClick={() => form.setFieldValue('care_detail', t)} aria-pressed={on}
                            className={`min-h-7 cursor-pointer rounded-full border px-2.5 text-xs transition-colors ${on ? `${ON} shadow-sm` : 'border-gray-200 bg-white text-gray-700 hover:border-rose-300 hover:bg-rose-50'}`}>
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="การดูแลและการตอบสนอง">
                  <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiNotePencilBold />} title="สิ่งที่ทำและการตอบสนอง" />
                  <Form.Item label="สิ่งที่ทำ (Procedure)" name="procedure_done">
                    <TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder={'1. ...\n2. ...'} />
                  </Form.Item>
                  {type && <Hints hints={type.steps} current={watched.procedure_done} onPick={t => appendTo('procedure_done', t)} />}
                  <Form.Item label="การตอบสนองของผู้ป่วย" name="patient_response" className="mt-3!">
                    <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="เช่น SpO2 ก่อน/หลัง สัญญาณชีพ อาการ" />
                  </Form.Item>
                  {type && <Hints hints={type.responses} current={watched.patient_response} onPick={t => appendTo('patient_response', t)} />}
                </section>

                <section className={`mb-3 rounded-xl border p-3 ${hasComplication(watched.complications) ? 'border-red-300 bg-red-50/60' : 'border-emerald-200 bg-emerald-50/40'}`} aria-label="ภาวะแทรกซ้อน">
                  <SectionHead className={hasComplication(watched.complications) ? 'border-red-200 bg-red-100 text-red-800' : 'border-emerald-200 bg-emerald-100 text-emerald-800'}
                    icon={<PiWarningBold />} title="ภาวะแทรกซ้อน"
                    right={hasComplication(watched.complications) ? <span className="text-xs font-semibold text-red-700">พบภาวะแทรกซ้อน</span>
                      : watched.complications === NO_COMPLICATION ? <span className="text-xs font-semibold text-emerald-700">ไม่มี</span> : undefined} />
                  <div className="flex items-start gap-2">
                    <Form.Item name="complications" className="flex-1">
                      <TextArea autoSize={{ minRows: 1, maxRows: 4 }} placeholder="ระบุ หรือกด “ไม่มี”" aria-label="ภาวะแทรกซ้อน" />
                    </Form.Item>
                    <Button onClick={() => form.setFieldValue('complications', NO_COMPLICATION)} icon={<PiCheckCircleBold />}
                      type={watched.complications === NO_COMPLICATION ? 'primary' : 'default'}>ไม่มี</Button>
                  </div>
                  {type && <Hints tone="red" hints={type.complications} current={watched.complications} onPick={t => appendTo('complications', t)} />}
                </section>

                <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3" aria-label="อุปกรณ์และแผนต่อไป">
                  <SectionHead className="border-amber-200 bg-amber-100 text-amber-800" icon={<PiWrenchBold />} title="อุปกรณ์และแผนต่อไป" />
                  <Form.Item label="อุปกรณ์ที่ใช้" name="equipment_used">
                    <Input placeholder={type?.equipment[0] ? `เช่น ${type.equipment[0]}` : 'ระบุอุปกรณ์ที่ใช้'} maxLength={1000} />
                  </Form.Item>
                  {type && <Hints hints={type.equipment} current={watched.equipment_used} onPick={t => appendTo('equipment_used', t)} />}
                  <Form.Item label="แผนต่อไป" name="next_plan" className="mt-3!">
                    <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="แผนการดูแลต่อเนื่อง" />
                  </Form.Item>
                  {type && <Hints hints={type.plans} current={watched.next_plan} onPick={t => appendTo('next_plan', t)} />}
                  <Form.Item label="พยาบาลผู้บันทึก" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" className="mt-3!">
                    <Input disabled />
                  </Form.Item>
                </section>

                <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึก'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ── ภาพรวม + แทรกซ้อน + ประวัติ ── */}
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiHeartbeatBold aria-hidden className="text-rose-600" /> การดูแลที่ทำอยู่</span>}
                extra={<span className="text-xs text-gray-500">{perType.size} ประเภท · {records.length} ครั้ง</span>}>
                {perType.size === 0 ? (
                  <div className="rounded-lg bg-gray-50 px-3 py-4 text-center text-sm text-gray-500">ยังไม่มีบันทึกการดูแลพิเศษ</div>
                ) : (
                  <>
                    <div className="mb-1 text-xs font-semibold text-gray-600">ภายใน 24 ชม. ({active.length})</div>
                    {active.length ? <ul className="m-0 list-none space-y-1.5 p-0">{active.map(e => careRow(e, false))}</ul>
                      : <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">ไม่มีการดูแลพิเศษใน 24 ชม. ที่ผ่านมา</div>}
                    {older.length > 0 && (
                      <>
                        <div className="mb-1 mt-3 text-xs font-semibold text-gray-500">ก่อนหน้านี้ ({older.length})</div>
                        <ul className="m-0 list-none space-y-1.5 p-0">{older.map(e => careRow(e, true))}</ul>
                      </>
                    )}
                  </>
                )}
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiWarningBold aria-hidden className="text-red-500" /> ภาวะแทรกซ้อนที่พบ <span className="font-normal text-gray-500">({complicated.length})</span></span>}>
                {complicated.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                    <PiCheckCircleBold className="shrink-0 text-lg" aria-hidden />
                    {records.length ? 'ยังไม่พบภาวะแทรกซ้อนจากการดูแล' : 'ยังไม่มีบันทึก'}
                  </div>
                ) : (
                  <ul className="m-0 list-none space-y-1.5 p-0">
                    {complicated.slice(0, 5).map(r => (
                      <li key={r.id} className="rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-2">
                        <div className="flex items-center gap-1.5 text-xs text-gray-600">
                          <span className="tabular-nums">{dayjs(r.record_datetime).format('DD/MM HH:mm')}</span>
                          <Tag color={careTypeOf(r.care_type)?.tag || 'default'} className="m-0 text-[11px]">{careTypeLabel(r.care_type)}</Tag>
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-red-800">{r.complications}</div>
                        {r.next_plan && <div className="text-xs text-gray-700">แผน: {r.next_plan}</div>}
                      </li>
                    ))}
                    {complicated.length > 5 && <li className="text-center text-xs text-gray-500">และอีก {complicated.length - 5} ครั้ง — ดูในประวัติ</li>}
                  </ul>
                )}
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการดูแลพิเศษ <span className="font-normal text-gray-500">({shown.length}{filter ? `/${records.length}` : ''} ครั้ง)</span></span>}>
                {perType.size > 1 && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-gray-500">กรอง:</span>
                    <ChipSelect single value={filter} onChange={v => setFilter((v as string | null) ?? null)} onTone={ON}
                      options={[...perType.entries()].map(([k, v]) => ({ value: k, label: <>{careTypeLabel(k)} <span className="tabular-nums opacity-70">{v.n}</span></> }))} />
                  </div>
                )}
                <Table columns={columns} dataSource={shown} rowKey="id" size="small"
                  pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 420 }} locale={{ emptyText: 'ยังไม่มีบันทึก' }}
                  rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                  expandable={{
                    expandedRowRender: r => (
                      <div className="space-y-1.5 text-xs text-gray-700">
                        {r.procedure_done && <div className="whitespace-pre-line rounded-md bg-sky-50 px-2 py-1.5"><b>สิ่งที่ทำ:</b>{'\n'}{r.procedure_done}</div>}
                        {r.patient_response && <div className="whitespace-pre-line"><b>การตอบสนอง:</b> {r.patient_response}</div>}
                        {r.complications && (
                          <div className={`whitespace-pre-line ${hasComplication(r.complications) ? 'rounded-md bg-red-50 px-2 py-1 text-red-800' : ''}`}><b>ภาวะแทรกซ้อน:</b> {r.complications}</div>
                        )}
                        {r.equipment_used && <div><b>อุปกรณ์:</b> {r.equipment_used}</div>}
                        {r.next_plan && <div className="whitespace-pre-line rounded-md bg-amber-50 px-2 py-1"><b>แผนต่อไป:</b> {r.next_plan}</div>}
                        <div className="flex justify-end pt-1"><SignatureLine rec={r} table="forms" id={r.id} label="บันทึกโดย" /></div>
                      </div>
                    ),
                  }}
                  className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-50! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!" />
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
