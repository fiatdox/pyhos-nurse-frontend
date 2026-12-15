'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { App, Alert, Button, DatePicker, Drawer, Input, InputNumber, Modal, Radio, Tooltip } from 'antd';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import { PiTrashBold, PiFloppyDiskBold, PiWarningCircleBold, PiForkKnifeBold, PiCheckBold, PiCheckCircleFill } from 'react-icons/pi';
import {
  computeNaf, bmiOf, bmiScore, albuminScore, tlcScore, INFO_SOURCES, HEIGHT_METHODS, NAF_SINGLE, NAF_MULTI, NAF_DISEASES, NAF_LEVEL,
  type NafLevel, type NafOption,
} from '@/app/lib/naf';

/** ใบประเมินที่บันทึกแล้ว (GET /nutrition/naf/:an) */
export interface NafRecord {
  id: number; an: string; round: number; assess_datetime: string;
  info_source: string | null; info_source_other: string | null; initial_diagnosis: string | null;
  height_method: string | null; height_cm: number | null; weight_kg: number | null; bmi: number | null;
  albumin_gdl: number | null; tlc: number | null;
  answers: Record<string, unknown>; items: Record<string, number | null>;
  total_score: number; naf_level: NafLevel; note: string | null;
  nurse_name: string | null; updated_at: string | null;
}

interface BodyVals { weight_kg: number | null; height_cm: number | null; bmi: number | null }
/** GET /nutrition/naf-his-vitals/:an — register = ลงไว้ตอนรับเข้า (ใช้ก่อน) · his = ซักประวัติใน HIS */
interface HisVitals extends BodyVals {
  vstdate: string | null;
  his?: (BodyVals & { vstdate: string | null }) | null;
  register?: (BodyVals & { source: string | null; ward: string | null; reg_datetime: string | null }) | null;
  /** คัดกรองภาวะโภชนาการตอนรับเข้า (หน้าลงทะเบียน) — null = ยังไม่ได้ตอบ */
  screen?: AdmitScreen | null;
}
interface AdmitScreen {
  weight_loss_6m: boolean; intake_less_7d: boolean; critical_illness: boolean;
  weight_method: 'weighed' | 'asked' | 'estimated';
  created_at: string | null; updated_at: string | null;
}
const SCREEN_QUESTIONS: { key: 'weight_loss_6m' | 'intake_less_7d' | 'critical_illness'; label: string }[] = [
  { key: 'weight_loss_6m', label: 'น้ำหนักตัวลดลงโดยไม่ตั้งใจในช่วง 6 เดือนที่ผ่านมา' },
  { key: 'intake_less_7d', label: 'ได้รับอาหารน้อยกว่าที่เคยได้ (>7 วัน)' },
  { key: 'critical_illness', label: 'มีภาวะวิกฤต หรือกึ่งวิกฤตร่วมด้วย' },
];
const SCREEN_METHOD: Record<AdmitScreen['weight_method'], string> = { weighed: 'ชั่ง', asked: 'ซักถาม', estimated: 'กะประมาณ' };
/** "2026-10-17" → "17/10/69" */
const beDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${String(Number(d.slice(0, 4)) + 543).slice(-2)}`;

export interface NafPatient { an: string; hn: string; name: string; bed: string; age?: number | null; wardCode: string; wardName: string; admit: string }

interface Form {
  assess_datetime: Dayjs;
  info_source: string | null; info_source_other: string;
  initial_diagnosis: string;
  height_method: string | null; height_cm: number | null;
  weight_method: string | null; weight_kg: number | null;
  albumin_gdl: number | null; tlc: number | null;
  shape: string | null; weight_change: string | null; food_type: string | null; food_amount: string | null; access: string | null;
  swallow: string[]; gi: string[]; eating: string[];
  diseases: string[]; disease_other_3: string; disease_other_6: string;
  note: string;
}

dayjs.extend(buddhistEra);

const blank = (): Form => ({
  assess_datetime: dayjs(), info_source: null, info_source_other: '', initial_diagnosis: '',
  height_method: null, height_cm: null, weight_method: null, weight_kg: null, albumin_gdl: null, tlc: null,
  shape: null, weight_change: null, food_type: null, food_amount: null, access: null,
  swallow: [], gi: [], eating: [], diseases: [], disease_other_3: '', disease_other_6: '', note: '',
});

const str = (v: unknown) => (typeof v === 'string' ? v : null);
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** ใบเดิม → ฟอร์ม (แก้ไข) */
const fromRecord = (r: NafRecord): Form => ({
  assess_datetime: dayjs(r.assess_datetime),
  info_source: r.info_source, info_source_other: r.info_source_other ?? '',
  initial_diagnosis: r.initial_diagnosis ?? '',
  height_method: r.height_method, height_cm: r.height_cm,
  weight_method: str(r.answers.weight_method), weight_kg: r.weight_kg,
  albumin_gdl: r.albumin_gdl, tlc: r.tlc,
  shape: str(r.answers.shape), weight_change: str(r.answers.weight_change),
  food_type: str(r.answers.food_type), food_amount: str(r.answers.food_amount), access: str(r.answers.access),
  swallow: list(r.answers.swallow), gi: list(r.answers.gi), eating: list(r.answers.eating),
  diseases: list(r.answers.diseases),
  disease_other_3: str(r.answers.disease_other_3) ?? '', disease_other_6: str(r.answers.disease_other_6) ?? '',
  note: r.note ?? '',
});

/** ครั้งใหม่: ยกข้อมูลที่ไม่ค่อยเปลี่ยนจากครั้งก่อน (ส่วนสูง การวินิจฉัย ข้อมูลจาก โรคที่เป็นอยู่) */
const carryOver = (prev: NafRecord | undefined): Form => {
  const f = blank();
  if (!prev) return f;
  const p = fromRecord(prev);
  return {
    ...f,
    info_source: p.info_source, info_source_other: p.info_source_other,
    initial_diagnosis: p.initial_diagnosis, height_method: p.height_method, height_cm: p.height_cm,
    diseases: p.diseases, disease_other_3: p.disease_other_3, disease_other_6: p.disease_other_6,
  };
};

export const LEVEL_TONE: Record<NafLevel, { chip: string; ring: string; text: string; soft: string }> = {
  A: { chip: 'bg-emerald-600 text-white', ring: 'border-emerald-300', text: 'text-emerald-700', soft: 'bg-emerald-50' },
  B: { chip: 'bg-orange-500 text-white', ring: 'border-orange-300', text: 'text-orange-700', soft: 'bg-orange-50' },
  C: { chip: 'bg-red-600 text-white', ring: 'border-red-300', text: 'text-red-700', soft: 'bg-red-50' },
};

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** ปุ่มตัวเลือกพร้อมคะแนน (เลือกเดียว/หลายช่อง) */
function Choices({ options, value, onToggle, multi, label }: {
  options: NafOption[]; value: string[]; onToggle: (v: string) => void; multi?: boolean; label: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" role={multi ? 'group' : 'radiogroup'} aria-label={label}>
      {options.map(o => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => onToggle(o.value)}
            className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors ${on ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600 text-teal-900' : 'border-gray-200 bg-white hover:border-teal-300 text-gray-700'}`}>
            <span className="flex items-center gap-2">
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${multi ? 'rounded' : 'rounded-full'} ${on ? 'border-teal-600 bg-teal-600' : 'border-gray-300 bg-white'}`} aria-hidden>
                {on && <span className={multi ? 'text-[10px] leading-none text-white' : 'h-1.5 w-1.5 rounded-full bg-white'}>{multi ? '✓' : ''}</span>}
              </span>
              {o.label}
            </span>
            <span className={`shrink-0 rounded px-1.5 text-xs tabular-nums ${o.score > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500'}`}>{o.score}</span>
          </button>
        );
      })}
    </div>
  );
}

/** ค่าในแถวตรงกับค่าที่อยู่ในฟอร์มตอนนี้ไหม (เทียบทีละช่อง) */
const same = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && Number(a) === Number(b);

/**
 * แถวแหล่งน้ำหนัก/ส่วนสูง (ตอนรับเข้า / HIS)
 * ค่าที่ตรงกับฟอร์ม = ติ๊กเขียว · ตรงทุกช่องที่ฟอร์มใช้ = กรอบเขียว + ป้าย "กำลังใช้ค่านี้" แทนปุ่ม
 */
function SourceRow({ label, vals, form, weightOff, tone, onUse, useLabel, children }: {
  label: React.ReactNode; vals: BodyVals | null; form: { weight_kg: number | null; height_cm: number | null };
  weightOff: boolean; tone: 'blue' | 'sky'; onUse: () => void; useLabel: string; children?: React.ReactNode;
}) {
  const w = !weightOff && same(vals?.weight_kg, form.weight_kg);
  const h = same(vals?.height_cm, form.height_cm);
  const needW = !weightOff && form.weight_kg != null;
  const needH = form.height_cm != null;
  const active = !!vals && (needW || needH) && (!needW || w) && (!needH || h);
  const base = tone === 'blue' ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-sky-200 bg-sky-50 text-sky-900';
  const val = (on: boolean, name: string, v: number | null | undefined, unit: string) => (
    <span className={`inline-flex items-center gap-1 ${on ? 'font-semibold text-teal-800' : ''}`}>
      {on && <PiCheckBold className="text-teal-700" aria-hidden />}
      {name} <b className="tabular-nums">{v ?? '–'}</b>{unit}
      {on && <span className="sr-only">(ค่าในฟอร์ม)</span>}
    </span>
  );
  return (
    <div className={`mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-xs transition-colors ${active ? 'border-teal-600 bg-teal-50 text-teal-900 ring-1 ring-teal-600' : base}`}
      aria-live="polite">
      <span className="font-semibold">{label}</span>
      {children ?? (vals && <>
        {val(w, 'น้ำหนัก', vals.weight_kg, ' กก.')}
        {val(h, 'ส่วนสูง', vals.height_cm, ' ซม.')}
        <span>BMI <b className="tabular-nums">{vals.bmi ?? '–'}</b></span>
        {active
          ? <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-teal-700 px-2.5 py-0.5 font-semibold text-white"><PiCheckCircleFill aria-hidden />กำลังใช้ค่านี้</span>
          : <Button size="small" className="ml-auto" onClick={onUse}>{useLabel}</Button>}
      </>)}
    </div>
  );
}

/** แถวข้อ: หัวข้อซ้าย คะแนนขวา (เหมือนช่องคะแนนบนฟอร์ม) */
function Item({ title, score, children, hint }: { title: React.ReactNode; score: number | null | undefined; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-3">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 text-sm font-semibold text-gray-900">{title}</h3>
          {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
        </div>
        <span className={`shrink-0 rounded-lg px-2 py-0.5 text-sm font-bold tabular-nums ${score === null || score === undefined ? 'bg-gray-100 text-gray-400' : score > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}
          aria-label={`คะแนน ${score ?? 'ยังไม่ได้ตอบ'}`}>
          {score ?? '–'}
        </span>
      </div>
      {children}
    </section>
  );
}

export default function NafDrawer({ open, patient, round, records, onClose, onSaved }: {
  open: boolean;
  patient: NafPatient | null;
  /** ครั้งที่เปิด — มีใบอยู่แล้ว = แก้ไข · ยังไม่มี = ประเมินใหม่ */
  round: number;
  records: NafRecord[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const existing = records.find(r => r.round === round);
  const [form, setForm] = useState<Form>(blank);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState('');
  /** น้ำหนัก/ส่วนสูง/BMI จาก HIS (opdscreen ของ AN) — undefined = กำลังโหลด · null = ดึงไม่ได้ */
  const [his, setHis] = useState<HisVitals | null | undefined>(undefined);

  /* เปิดใหม่ทุกครั้ง = ตั้งค่าฟอร์มใหม่จากใบเดิม หรือยกจากครั้งก่อนหน้า */
  const openKey = open ? `${patient?.an}|${round}|${existing?.id ?? 'new'}` : '';
  useEffect(() => {
    if (!openKey) return;
    const prev = [...records].filter(r => r.round < round).sort((a, b) => b.round - a.round)[0];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- รีเซ็ตฟอร์มตอนเปิดลิ้นชักใบใหม่
    setForm(existing ? fromRecord(existing) : carryOver(prev));
    setShowErrors(false);
    setHis(undefined);
    /* ใบใหม่: เติมน้ำหนัก/ส่วนสูงจาก HIS ลงช่องที่ยังว่าง · ใบเดิม: แค่แสดงให้กด "ใช้ค่าจาก HIS" เอง */
    let alive = true;
    axios.get(`/api/v1/nutrition/naf-his-vitals/${encodeURIComponent(patient?.an ?? '')}`, { headers: authHeaders() })
      .then(res => {
        if (!alive) return;
        const v: HisVitals | null = res.data?.success ? res.data.data : null;
        setHis(v);
        if (v && !existing) {
          const reg = v.register;
          setForm(f => ({
            ...f,
            height_cm: f.height_cm ?? reg?.height_cm ?? v.height_cm,
            weight_kg: f.weight_kg ?? reg?.weight_kg ?? v.weight_kg,
          }));
        }
      })
      .catch(() => { if (alive) setHis(null); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);
  const hasHis = !!his && (his.weight_kg !== null || his.height_cm !== null);
  const reg = his?.register && (his.register.weight_kg !== null || his.register.height_cm !== null) ? his.register : null;
  const useHis = () => his && setForm(f => ({
    ...f,
    height_cm: his.height_cm ?? f.height_cm,
    weight_kg: his.weight_kg ?? f.weight_kg,
  }));
  const useReg = () => reg && setForm(f => ({
    ...f,
    height_cm: reg.height_cm ?? f.height_cm,
    weight_kg: reg.weight_kg ?? f.weight_kg,
  }));

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const pick = (k: 'weight_method' | 'shape' | 'weight_change' | 'food_type' | 'food_amount' | 'access', v: string) =>
    setForm(f => ({ ...f, [k]: f[k] === v ? null : v }));
  /* ข้อ 6: "ปกติ" กับอาการอื่นในแถวเดียวกันไม่อยู่ด้วยกัน */
  const toggleMulti = (k: 'swallow' | 'gi' | 'eating', v: string) => setForm(f => {
    const cur = f[k];
    if (cur.includes(v)) return { ...f, [k]: cur.filter(x => x !== v) };
    return { ...f, [k]: v === 'normal' ? ['normal'] : [...cur.filter(x => x !== 'normal'), v] };
  });
  const toggleDisease = (v: string) => setForm(f => ({ ...f, diseases: f.diseases.includes(v) ? f.diseases.filter(x => x !== v) : [...f.diseases, v] }));

  const unable = form.weight_method === 'unable';
  const result = useMemo(() => computeNaf({
    ...form,
    weight_kg: unable ? null : form.weight_kg,
    albumin_gdl: unable ? form.albumin_gdl : null,
    tlc: unable ? form.tlc : null,
  }), [form, unable]);
  const lv = NAF_LEVEL[result.level];
  const tone = LEVEL_TONE[result.level];

  const save = async () => {
    if (!patient) return;
    if (result.errors.length) { setShowErrors(true); message.warning(result.errors[0]); return; }
    setSaving(true);
    try {
      const body = {
        ...form,
        an: patient.an, hn: patient.hn, ward_code: patient.wardCode, ward_name: patient.wardName,
        assess_datetime: form.assess_datetime.format('YYYY-MM-DD HH:mm:ss'),
      };
      const res = existing
        ? await axios.put(`/api/v1/nutrition/naf/${existing.id}`, body, { headers: authHeaders() })
        : await axios.post('/api/v1/nutrition/naf', body, { headers: authHeaders() });
      message.success(res.data?.message ?? 'บันทึกแล้ว');
      onSaved();
    } catch (error) {
      message.error(axios.isAxiosError(error) ? error.response?.data?.message ?? 'บันทึกไม่สำเร็จ' : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing || !delReason.trim()) return;
    setSaving(true);
    try {
      const res = await axios.delete(`/api/v1/nutrition/naf/${existing.id}`, { headers: authHeaders(), data: { reason: delReason.trim() } });
      message.success(res.data?.message ?? 'ลบแล้ว');
      setDelOpen(false); setDelReason('');
      onSaved();
    } catch (error) {
      message.error(axios.isAxiosError(error) ? error.response?.data?.message ?? 'ลบไม่สำเร็จ' : 'ลบไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const it = result.items;
  const sum = (...ks: string[]) => (ks.every(k => it[k] === null || it[k] === undefined) ? null : ks.reduce((s, k) => s + (it[k] ?? 0), 0));
  /* BMI แสดงทันทีที่มีน้ำหนักและส่วนสูง (คะแนนนับเมื่อเลือกวิธีชั่งแล้ว — computeNaf) */
  const shownBmi = bmiOf(unable ? null : form.weight_kg, form.height_cm);

  return (
    <Drawer focusable={{ trap: false }}
      open={open}
      onClose={onClose}
      size="min(760px, 100vw)"
      destroyOnHidden
      title={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>แบบประเมินภาวะโภชนาการ (NAF-A) · ครั้งที่ {round}</span>
          {existing && <span className="text-xs font-normal text-gray-500">แก้ไขใบเดิม · บันทึกโดย {existing.nurse_name ?? '-'}</span>}
        </div>
      }
      classNames={{ body: 'bg-slate-50! p-3! sm:p-4!' }}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <div className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${tone.ring} ${tone.soft}`} aria-live="polite">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-base font-bold ${tone.chip}`}>{result.level}</span>
            <span className="leading-tight">
              <span className={`block text-sm font-bold ${tone.text}`}>คะแนนรวม {result.total}</span>
              <span className="block text-[11px] text-gray-600">{lv.title}</span>
            </span>
          </div>
          {existing && (
            <Button danger icon={<PiTrashBold />} onClick={() => setDelOpen(true)} disabled={saving}>ลบ</Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose} disabled={saving}>ยกเลิก</Button>
            <Button type="primary" icon={<PiFloppyDiskBold />} loading={saving} onClick={save}>
              {existing ? 'บันทึกการแก้ไข' : `บันทึกครั้งที่ ${round}`}
            </Button>
          </div>
        </div>
      }
    >
      {patient && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-700 leading-none text-white">
              <span className="text-[10px] opacity-80">เตียง</span>
              <span className="text-lg font-bold">{patient.bed || '–'}</span>
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-bold">{patient.name}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-600 tabular-nums">
                <span>HN <b className="text-gray-800">{patient.hn}</b></span>
                <span>AN <b className="text-gray-800">{patient.an}</b></span>
                {patient.age != null && <span>{patient.age} ปี</span>}
                <span>{patient.wardName}</span>
                {patient.admit && <span>Admit {patient.admit}</span>}
              </div>
            </div>
          </div>

          {/* ครั้งที่ 1: ผลคัดกรองตอนรับเข้า (หน้าลงทะเบียน) — แสดงให้ทราบ ไม่ได้เติมลงฟอร์ม */}
          {round === 1 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3" aria-live="polite">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                <PiForkKnifeBold className="text-amber-700" aria-hidden />
                <span className="text-sm font-bold text-amber-900">คัดกรองภาวะโภชนาการตอนรับเข้า</span>
                {his?.screen?.created_at && (
                  <span className="text-xs text-amber-800 tabular-nums">
                    ตอบเมื่อ {beDate(his.screen.created_at.slice(0, 10))} {his.screen.created_at.slice(11, 16)}
                  </span>
                )}
                {his?.screen && (
                  <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200">
                    ตอบ “ใช่” <b className="tabular-nums">{SCREEN_QUESTIONS.filter(q => his.screen?.[q.key]).length}</b>/3 ข้อ
                  </span>
                )}
              </div>
              {his === undefined ? <span className="text-xs text-amber-800">กำลังดึง…</span>
                : !his?.screen ? <span className="text-xs text-amber-800">ยังไม่มีผลคัดกรองตอนรับเข้าของ AN นี้</span>
                : (
                  <ul className="m-0 grid list-none gap-1 p-0">
                    {SCREEN_QUESTIONS.map((q, i) => {
                      const yes = his.screen![q.key];
                      return (
                        <li key={q.key} className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm text-gray-700">
                          <span className="text-xs text-gray-400 tabular-nums">{i + 1}.</span>
                          <span className="min-w-0 flex-1">{q.label}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${yes ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-500'}`}>{yes ? 'ใช่' : 'ไม่ใช่'}</span>
                        </li>
                      );
                    })}
                    <li className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm text-gray-700">
                      <span className="text-xs text-gray-400 tabular-nums">4.</span>
                      <span className="min-w-0 flex-1">วิธีประเมินน้ำหนัก</span>
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{SCREEN_METHOD[his.screen.weight_method] ?? his.screen.weight_method}</span>
                    </li>
                  </ul>
                )}
            </section>
          )}

          {patient.age != null && patient.age < 18 && (
            <Alert type="warning" showIcon title="คู่มือแนะนำให้ใช้ NAF กับผู้ป่วยอายุ 18 ปีขึ้นไป" />
          )}

          {showErrors && result.errors.length > 0 && (
            <Alert type="error" showIcon title="ยังตอบไม่ครบ" description={<ul className="m-0 pl-4 text-xs">{result.errors.map(e => <li key={e}>{e}</li>)}</ul>} />
          )}

          {/* ข้อมูลทั่วไป */}
          <section className="grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-gray-600">วันเวลาที่ประเมิน</span>
              <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" value={form.assess_datetime} allowClear={false}
                maxDate={dayjs()} onChange={v => v && set('assess_datetime', v)} className="w-full" />
            </label>
            <div>
              <span className="mb-1 block text-xs font-semibold text-gray-600">ข้อมูลจาก</span>
              <Radio.Group value={form.info_source} onChange={e => set('info_source', e.target.value)}
                options={INFO_SOURCES} optionType="button" buttonStyle="solid" />
              {form.info_source === 'other' && (
                <Input className="mt-1.5" placeholder="ระบุ" value={form.info_source_other} maxLength={200}
                  onChange={e => set('info_source_other', e.target.value)} aria-label="ข้อมูลจาก อื่นๆ" />
              )}
            </div>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-gray-600">การวินิจฉัยเบื้องต้น</span>
              <Input value={form.initial_diagnosis} maxLength={2000} onChange={e => set('initial_diagnosis', e.target.value)} />
            </label>
          </section>

          <Item title="1. ส่วนสูง / ความยาวตัว / ความยาวช่วงแขน (Arm span)" score={null}
            hint="ไม่มีคะแนน ใช้คิด BMI · วัดส่วนสูงไม่ได้ให้วัดความยาวตัวขณะนอนราบ หรือ Arm span จากปลายนิ้วกลางทั้ง 2 ข้าง">
            <div className="flex flex-wrap items-center gap-2">
              <Radio.Group value={form.height_method} onChange={e => set('height_method', e.target.value)}
                options={HEIGHT_METHODS} optionType="button" />
              <InputNumber min={30} max={250} step={0.5} value={form.height_cm} onChange={v => set('height_cm', v)}
                suffix="ซม." className="w-36" aria-label="ส่วนสูง (ซม.)" />
            </div>
          </Item>

          <Item title="2. น้ำหนักและดัชนีมวลกาย (BMI)" score={sum('weight_method', 'bmi', 'albumin', 'tlc')}
            hint="BMI = น้ำหนัก (กก.) ÷ ส่วนสูง (ม.)² · หากไม่ทราบน้ำหนัก (ชั่งไม่ได้) ใช้ผล Albumin หรือ TLC อย่างใดอย่างหนึ่ง">
            {/* ค่าที่ลงตอนรับเข้า (หน้าลงทะเบียน) — ใช้ก่อนค่าจาก HIS */}
            {reg && (
              <SourceRow tone="blue" vals={reg} form={form} weightOff={unable} onUse={useReg} useLabel="ใช้ค่านี้"
                label={`ตอนรับเข้า${reg.reg_datetime ? ` ${beDate(reg.reg_datetime.slice(0, 10))}` : ''}${reg.source === 'reported' ? ' (ญาติบอก)' : ''}`} />
            )}
            {/* ค่าจาก HIS (ซักประวัติ opdscreen) */}
            <SourceRow tone="sky" vals={hasHis ? his! : null} form={form} weightOff={unable} onUse={useHis} useLabel="ใช้ค่าจาก HIS"
              label={`HIS (ซักประวัติ${his?.vstdate ? ` ${beDate(his.vstdate)}` : ''})`}>
              {his === undefined ? <span className="text-sky-700">กำลังดึง…</span>
                : !hasHis ? <span className="text-sky-700">ไม่มีน้ำหนัก/ส่วนสูงใน HIS</span>
                : undefined}
            </SourceRow>
            {!unable && (form.weight_kg != null || form.height_cm != null) && (
              <div className="mb-2 text-[11px] text-gray-500">
                <PiCheckBold className="mr-1 inline text-teal-700" aria-hidden />ติ๊กเขียว = ค่านั้นอยู่ในช่องน้ำหนัก/ส่วนสูงด้านล่างตอนนี้ · แก้ตัวเลขเองแล้วติ๊กจะหายไป
              </div>
            )}

            <div className="mb-1 text-xs font-semibold text-gray-600">2.1 น้ำหนัก</div>
            <Choices label="2.1 น้ำหนัก" options={NAF_SINGLE.weight_method.options} value={form.weight_method ? [form.weight_method] : []}
              onToggle={v => pick('weight_method', v)} />
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <InputNumber min={0.5} max={400} step={0.1} value={unable ? null : form.weight_kg} onChange={v => set('weight_kg', v)}
                  prefix="น้ำหนัก" suffix="กก." className="w-full!" aria-label="น้ำหนัก (กก.)" disabled={unable}
                  placeholder={unable ? 'ชั่งไม่ได้' : undefined} />
              </div>
              <div className={`flex items-center gap-2 rounded-lg border px-3 py-1 text-sm ${unable ? 'border-gray-100 bg-gray-50 text-gray-400' : 'border-gray-200 bg-white text-gray-700'}`}>
                <span className="font-semibold">2.2 BMI</span>
                {unable ? <span>ไม่ใช้ (ชั่งไม่ได้)</span>
                  : shownBmi !== null
                    ? <><b className="tabular-nums">{shownBmi}</b> กก./ม.²
                      {form.weight_method
                        ? <span className="ml-auto rounded bg-amber-100 px-1.5 text-xs font-bold text-amber-800 tabular-nums">{bmiScore(shownBmi)}</span>
                        : <span className="ml-auto text-xs text-gray-400">เลือกวิธีชั่งเพื่อคิดคะแนน</span>}</>
                    : <span className="text-gray-400">กรอกน้ำหนักและส่วนสูง (ข้อ 1)</span>}
              </div>
            </div>
            <div className="mt-1 text-[11px] text-gray-500">BMI &lt; 17.0 = 2 · 17.0–18.0 = 1 · 18.1–29.9 = 0 · ≥ 30.0 = 1</div>

            <div className={`mt-3 rounded-lg border border-dashed p-2.5 ${unable ? 'border-teal-300 bg-teal-50/50' : 'border-gray-200'}`}>
              <div className="mb-1.5 text-xs font-semibold text-gray-600">
                หากไม่ทราบน้ำหนัก ใช้ผล Albumin หรือ TLC
                {!unable && <span className="ml-1 font-normal text-gray-400">(คิดคะแนนเมื่อเลือก “ชั่งไม่ได้”)</span>}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <InputNumber min={0} max={9.9} step={0.1} value={form.albumin_gdl} onChange={v => set('albumin_gdl', v)}
                    prefix="2.1 Albumin" suffix="g/dl" className="w-full!" aria-label="Albumin (g/dl)" />
                  <div className="mt-0.5 text-[11px] text-gray-500">≤ 2.5 = 3 · 2.6–2.9 = 2 · 3.0–3.5 = 1 · &gt; 3.5 = 0
                    {unable && form.albumin_gdl !== null && <b className="ml-1 text-gray-800">→ {albuminScore(form.albumin_gdl)}</b>}</div>
                </div>
                <div>
                  <InputNumber min={0} max={100000} step={1} precision={0} value={form.tlc} onChange={v => set('tlc', v)}
                    prefix="2.2 TLC" suffix="cells/mm³" className="w-full!" aria-label="TLC (cells/mm³)" />
                  <div className="mt-0.5 text-[11px] text-gray-500">
                    ≤ 1,000 = 3 · 1,001–1,200 = 2 · 1,201–1,500 = 1 · &gt; 1,500 = 0
                    {unable && form.tlc !== null && (form.albumin_gdl !== null
                      ? <span className="ml-1">(ใช้ Albumin แล้ว)</span>
                      : <b className="ml-1 text-gray-800">→ {tlcScore(form.tlc)}</b>)}
                  </div>
                </div>
              </div>
              <div className="mt-1 text-[11px] text-gray-500">TLC = (Total WBC × % Lymphocyte) ÷ 100</div>
            </div>
          </Item>

          {(['shape', 'weight_change'] as const).map(k => (
            <Item key={k} title={NAF_SINGLE[k].title} score={it[k]}>
              <Choices label={NAF_SINGLE[k].title} options={NAF_SINGLE[k].options} value={form[k] ? [form[k]!] : []} onToggle={v => pick(k, v)} />
            </Item>
          ))}

          <Item title="5. อาหารที่กินในช่วง 2 สัปดาห์ที่ผ่านมา" score={sum('food_type', 'food_amount')}>
            {(['food_type', 'food_amount'] as const).map(k => (
              <div key={k} className="mb-2 last:mb-0">
                <div className="mb-1 text-xs font-semibold text-gray-600">{NAF_SINGLE[k].title}</div>
                <Choices label={NAF_SINGLE[k].title} options={NAF_SINGLE[k].options} value={form[k] ? [form[k]!] : []} onToggle={v => pick(k, v)} />
              </div>
            ))}
          </Item>

          <Item title="6. อาการต่อเนื่อง > 2 สัปดาห์ที่ผ่านมา" score={sum('swallow', 'gi', 'eating')} hint="เลือกได้มากกว่า 1 ช่อง · คะแนนรวมทุกช่องที่เลือก">
            {(['swallow', 'gi', 'eating'] as const).map(k => (
              <div key={k} className="mb-2 last:mb-0">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-gray-600">
                  <span>{NAF_MULTI[k].title}</span>
                  <span className="tabular-nums text-gray-500">{it[k] ?? '–'}</span>
                </div>
                <Choices multi label={NAF_MULTI[k].title} options={NAF_MULTI[k].options} value={form[k]} onToggle={v => toggleMulti(k, v)} />
              </div>
            ))}
          </Item>

          <Item title={NAF_SINGLE.access.title} score={it.access}>
            <Choices label={NAF_SINGLE.access.title} options={NAF_SINGLE.access.options} value={form.access ? [form.access] : []} onToggle={v => pick('access', v)} />
          </Item>

          <Item title="8. โรคที่เป็นอยู่" score={it.disease ?? 0}
            hint="เลือกได้มากกว่า 1 ช่อง · ต้องแจ้งให้นักกำหนดอาหาร/นักโภชนาการทราบ · หากไม่ตรงโรคที่มี ให้คะแนนตามความหนักเบา">
            {([3, 6] as const).map(g => (
              <div key={g} className="mb-2 last:mb-0">
                <div className="mb-1 text-xs font-semibold text-gray-600">{g === 3 ? 'โรคที่มีความรุนแรงน้อยถึงปานกลาง (3 คะแนน)' : 'โรคที่มีความรุนแรงมาก (6 คะแนน)'}</div>
                <Choices multi label={`โรค ${g} คะแนน`} options={NAF_DISEASES.filter(d => d.group === g)} value={form.diseases} onToggle={toggleDisease} />
                {form.diseases.includes(`other_${g}`) && (
                  <Input className="mt-1.5" placeholder={`ระบุโรคอื่นๆ (${g} คะแนน)`} maxLength={200}
                    value={g === 3 ? form.disease_other_3 : form.disease_other_6}
                    onChange={e => set(g === 3 ? 'disease_other_3' : 'disease_other_6', e.target.value)} aria-label={`โรคอื่นๆ ${g} คะแนน`} />
                )}
              </div>
            ))}
          </Item>

          <label className="block rounded-xl border border-gray-200 bg-white p-3">
            <span className="mb-1 block text-xs font-semibold text-gray-600">หมายเหตุ</span>
            <Input.TextArea rows={2} maxLength={2000} value={form.note} onChange={e => set('note', e.target.value)} />
          </label>

          {/* แปลผล */}
          <section className={`rounded-xl border p-3 ${tone.ring} ${tone.soft}`}>
            <div className="flex items-center gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl font-bold ${tone.chip}`}>{result.level}</span>
              <div className="min-w-0">
                <div className={`font-bold ${tone.text}`}>คะแนนรวม {result.total} · NAF {result.level} ({lv.range} คะแนน) {lv.title}</div>
                <div className="text-xs text-gray-700">{lv.action}</div>
              </div>
            </div>
            {result.warnings.map(w => (
              <div key={w} className="mt-2 flex items-center gap-1.5 text-xs text-amber-800"><PiWarningCircleBold aria-hidden /> {w}</div>
            ))}
          </section>
          <p className="m-0 text-[11px] text-gray-500">
            Ref: Komindr S, et al. Simplified malnutrition tool for Thai patients. Asia Pac J Clin Nutr 2013;22(4):516-521 · คะแนนคิดซ้ำที่เซิร์ฟเวอร์ตอนบันทึก
          </p>
        </div>
      )}

      <Modal open={delOpen} title={`ลบการประเมินครั้งที่ ${round}`} onCancel={() => setDelOpen(false)} okText="ลบ" okButtonProps={{ danger: true, disabled: !delReason.trim(), loading: saving }} onOk={remove}>
        <p className="text-sm text-gray-600">ใบนี้จะถูกทำเครื่องหมายว่าลบ (ไม่ลบออกจากฐานข้อมูล) และครั้งที่ {round} จะว่างให้ประเมินใหม่</p>
        <Input.TextArea rows={2} maxLength={500} placeholder="เหตุผลที่ลบ (จำเป็น)" value={delReason} onChange={e => setDelReason(e.target.value)} aria-label="เหตุผลที่ลบ" />
      </Modal>
    </Drawer>
  );
}

/** ป้ายระดับ A/B/C ขนาดเล็ก */
export const LevelChip = ({ level, size = 'md' }: { level: NafLevel; size?: 'sm' | 'md' }) => (
  <Tooltip title={`${NAF_LEVEL[level].title} (${NAF_LEVEL[level].range})`}>
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${LEVEL_TONE[level].chip} ${size === 'sm' ? 'h-5 w-5 text-[11px]' : 'h-7 w-7 text-sm'}`}>{level}</span>
  </Tooltip>
);
