'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert, Select, Tooltip } from 'antd';
import dynamic from 'next/dynamic';
import type { PatientRow } from '@/app/lib/pdfFormHeader';
import { FormSkeleton } from '@/app/components/Skeletons';
import SectionHead from '@/app/components/SectionHead';
import ScoreTrendCharts from './ScoreTrendCharts';
import type { ColumnsType } from 'antd/es/table';
import Input from 'antd/es/input';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash } from 'react-icons/vsc';
import {
  PiShieldWarningBold, PiListBulletsBold, PiChartLineUpBold, PiPencilSimpleBold, PiListChecksBold,
  PiShieldCheckBold, PiCaretDownFill, PiCheckBold, PiPlusBold, PiClockBold, PiPrinterBold, PiBandaidsBold, PiWarningBold, PiUserBold,
} from 'react-icons/pi';
import {
  BRADEN_KEYS, bradenItems, MIN_SCORE, MAX_SCORE, getRiskLevel, RISK_LABEL, RISK_RANGE, PI_STAGES, piStageLabel,
  PATIENT_TYPES, patientTypeLabel, bradenAlert, thDate, thShort, ALERTS, RISK_FACTORS, isRiskFactor, carePlanItems, ivLine,
  type BradenKey, type BradenOption, type Risk, type AlertLevel,
} from './bradenData';

/* @react-pdf ทำงานเฉพาะเบราว์เซอร์ — โหลดตอนกดพิมพ์ */
const BradenPrintModal = dynamic(() => import('./BradenPrintModal'), { ssr: false });

dayjs.extend(buddhistEra);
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

interface BradenRecord extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  sensory_perception: number;
  moisture: number;
  activity: number;
  mobility: number;
  nutrition: number;
  friction_shear: number;
  total_score: number;
  risk_level: string;
  interventions?: string;
  nurse_name?: string;
  patient_type?: string | null;
  pi_found?: boolean;
  pi_stage?: string | null;
  pi_location?: string | null;
  risk_other?: string | null;
  alert_level?: AlertLevel | null;
}

const riskConfig: Record<string, { label: string; color: string }> = Object.fromEntries(
  (['very_high', 'high', 'moderate', 'mild', 'no_risk'] as Risk[]).map((r, i) => [r, {
    label: `${RISK_LABEL[r]} (${RISK_RANGE[r]})`, color: ['red', 'volcano', 'orange', 'gold', 'green'][i],
  }]));
/** ป้ายระดับ Alert (สีตามแบบฟอร์ม PI) · เขียน class เต็มให้ Tailwind หาเจอ */
const ALERT_CHIP: Record<AlertLevel, string> = {
  RED: 'bg-red-600 text-white', ORANGE: 'bg-orange-500 text-white', YELLOW: 'bg-yellow-400 text-yellow-950',
  BLUE: 'bg-blue-600 text-white', GREEN: 'bg-emerald-600 text-white',
};
/** สีกล่องผลการประเมินตามระดับ (none = ยังตอบไม่ครบ) · เขียน class เต็มให้ Tailwind หาเจอ · ไม่ใส่ dark: (globals.css สลับสีให้แล้ว) */
const RISK_TONE: Record<Risk | 'none', { sec: string; head: string; num: string; cell: string }> = {
  very_high: { sec: 'border-red-200 bg-red-50/60', head: 'border-red-200 bg-red-100 text-red-800', num: 'text-red-700', cell: 'bg-red-500' },
  high: { sec: 'border-orange-200 bg-orange-50/60', head: 'border-orange-200 bg-orange-100 text-orange-800', num: 'text-orange-700', cell: 'bg-orange-400' },
  moderate: { sec: 'border-amber-200 bg-amber-50/60', head: 'border-amber-200 bg-amber-100 text-amber-800', num: 'text-amber-700', cell: 'bg-amber-300' },
  mild: { sec: 'border-yellow-200 bg-yellow-50/60', head: 'border-yellow-200 bg-yellow-100 text-yellow-800', num: 'text-yellow-700', cell: 'bg-yellow-200' },
  no_risk: { sec: 'border-emerald-200 bg-emerald-50/60', head: 'border-emerald-200 bg-emerald-100 text-emerald-800', num: 'text-emerald-700', cell: 'bg-emerald-400' },
  none: { sec: 'border-gray-200 bg-gray-50', head: 'border-gray-200 bg-gray-100 text-gray-600', num: 'text-gray-400', cell: 'bg-gray-300' },
};
const riskColorMap: Record<string, string> = {
  very_high: '#dc2626', high: '#ea580c', moderate: '#d97706', mild: '#ca8a04', no_risk: '#16a34a',
};
/** โซนความเสี่ยงบนกราฟเส้น (คะแนนต่ำ = เสี่ยงสูง) */
const BRADEN_ZONES = [
  { from: 6, to: 9, label: RISK_LABEL.very_high, color: riskColorMap.very_high },
  { from: 10, to: 12, label: RISK_LABEL.high, color: riskColorMap.high },
  { from: 13, to: 14, label: RISK_LABEL.moderate, color: riskColorMap.moderate },
  { from: 15, to: 18, label: RISK_LABEL.mild, color: riskColorMap.mild },
  { from: 19, to: 23, label: RISK_LABEL.no_risk, color: riskColorMap.no_risk },
];
/** สีป้ายคะแนนรายข้อ: 1 แดง · 2 ส้ม · 3 เหลืองอำพัน · 4 เขียว (คะแนนต่ำ = เสี่ยง) */
const ITEM_CHIP: Record<number, string> = {
  1: 'bg-red-100 text-red-700', 2: 'bg-orange-100 text-orange-700', 3: 'bg-amber-100 text-amber-700', 4: 'bg-emerald-100 text-emerald-700',
};

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
/** เวรตามเวลา — server คิดเวรจากเวลาเหมือนกัน (ไม่ต้องให้เลือกเอง) */
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
/** ค่าทั้งฟอร์มจากรายการเดิม (แก้ไข) หรือค่าตั้งต้น (ลงใหม่ — ไม่เลือกคำตอบไว้ให้ก่อน) */
const toFormValues = (r: BradenRecord | null, at: Dayjs) => ({
  record_datetime: r ? dayjs(r.record_datetime) : at,
  ...Object.fromEntries(BRADEN_KEYS.map(k => [k, r ? r[k] : undefined])),
  interventions: r?.interventions ?? undefined,
  nurse_name: r?.nurse_name || defaultNurse(),
  patient_type: r?.patient_type ?? undefined,
  pi_found: r ? (r.pi_found ? 'yes' : 'no') : 'no',
  pi_stage: r?.pi_stage ?? undefined,
  pi_location: r?.pi_location ?? undefined,
  risk_other: r?.risk_other ?? undefined,
});
const sameSlot = (r: BradenRecord, at: Dayjs) => {
  const d = dayjs(r.record_datetime);
  return d.isSame(at, 'day') && (r.shift || shiftOfTime(d)) === shiftOfTime(at);
};
const latestInSlot = (rows: BradenRecord[], at: Dayjs) =>
  rows.filter(r => sameSlot(r, at)).sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix()).pop();

/** ปุ่มเลือกค่าเดียว (ใช้เป็นลูกของ Form.Item) · cols = วาง 2 คอลัมน์พร้อมคำอธิบาย */
function ChoiceRow({ value, onChange, options, cols = false, ariaLabel, id }: {
  value?: string; onChange?: (v: string) => void; options: { value: string; label: string; desc?: string }[];
  cols?: boolean; ariaLabel: string; id?: string;
}) {
  return (
    <div id={id} role="radiogroup" aria-label={ariaLabel} className={cols ? 'grid grid-cols-1 gap-1.5 @md:grid-cols-2' : 'flex flex-wrap gap-1.5'}>
      {options.map(o => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange?.(o.value)}
            className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors ${on
              ? 'border-pink-600 bg-pink-600 text-white shadow-sm'
              : 'border-gray-200 bg-white hover:border-pink-300 hover:bg-pink-50'}`}>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-semibold">{o.label}</span>
              {o.desc && <span className={`block text-xs ${on ? 'text-white/85' : 'text-gray-500'}`}>{o.desc}</span>}
            </span>
            {on && <PiCheckBold className="shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** ปุ่มคำตอบขนาดใหญ่ (แทน radio เล็ก) วาง 2 คอลัมน์ให้ฟอร์มสั้นลง: คะแนนอยู่หน้า สีตามความเสี่ยงของคะแนนนั้น · ใช้เป็นลูกของ Form.Item */
function ScoreOptions({ value, onChange, options, id }: { value?: number; onChange?: (v: number) => void; options: BradenOption[]; id?: string }) {
  return (
    <div id={id} role="radiogroup" className="grid grid-cols-2 gap-1.5 @3xl:grid-cols-4">
      {options.map(o => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange?.(o.value)}
            className={`flex min-h-11 items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${on
              ? 'border-violet-600 bg-violet-600 text-white shadow-sm'
              : 'border-gray-200 bg-white hover:border-violet-300 hover:bg-violet-50'}`}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sm font-bold tabular-nums ${on ? 'bg-white/25 text-white' : ITEM_CHIP[o.value]}`}>
              {o.value}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-sm font-semibold">{o.desc}</span>
              <span className={`block text-xs ${on ? 'text-white/85' : 'text-gray-500'}`}>{o.title}</span>
            </span>
            {on && <PiCheckBold className="shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/**
 * embedded = เปิดในลิ้นชักของฟอร์มปรอท (ไม่มี Navbar/หัวหน้า)
 * initialAt = ช่องเวรที่คลิกมาจากฟอร์มปรอท — เวรนั้นประเมินแล้ว เปิดรายการล่าสุดของเวรนั้นมาแก้
 * onSaved = ให้ฟอร์มปรอทโหลดใหม่หลังบันทึก/แก้/ลบ
 */
export default function BradenScale({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<BradenRecord[]>([]);
  /** รายการที่กำลังแก้ (null = ลงใหม่) */
  const [editing, setEditing] = useState<BradenRecord | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  /* คะแนน/ความครบ/มาตรการ คิดจากค่าที่กำลังกรอก (ไม่เก็บ state ซ้ำ)
     ข้อที่ยังไม่ตอบไม่นับ — เดิมนับเป็นค่าสูงสุด (= ไม่เสี่ยง) จึงบันทึกได้ 23 คะแนนทั้งที่ยังไม่ได้ประเมิน */
  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as Partial<Record<BradenKey, number>> & {
    record_datetime?: Dayjs; interventions?: string; pi_found?: 'yes' | 'no'; pi_stage?: string;
  };
  const answered = BRADEN_KEYS.filter(k => !!watched[k]).length;
  const complete = answered === BRADEN_KEYS.length;
  const liveScore = BRADEN_KEYS.reduce((sum, k) => sum + (Number(watched[k]) || 0), 0);
  const ivPicked = new Set((watched.interventions ?? '').split('\n').map(ivLine).filter(Boolean));
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;
  const piFound = watched.pi_found === 'yes';
  const liveAlert = bradenAlert(liveScore, piFound ? watched.pi_stage : null);
  /** แผนการพยาบาลตามคะแนน/แผล + บรรทัดที่พิมพ์เอง */
  const plan = carePlanItems(liveScore, piFound);
  const [printing, setPrinting] = useState<BradenRecord | null>(null);

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<BradenRecord[]> => {
    try {
      const headers = getHeaders();
      const res = await axios.get(`/api/v1/nursing-records/braden/${an}`, { headers });
      const rows: BradenRecord[] = res.data?.success ? (res.data.data || []) : [];
      setRecords(rows);
      return rows;
    } catch (error) {
      setRecords([]);
      Swal.fire({ icon: 'error', title: 'โหลดบันทึกไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      return [];
    }
  }, [an, getHeaders]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = getHeaders();
        const patientRes = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers });
        if (patientRes.data?.success && patientRes.data.data) {
          const p = Array.isArray(patientRes.data.data) ? patientRes.data.data[0] : patientRes.data.data;
          setPatient(p);
        }
        const rows = await fetchRecords();
        // เปิดจากช่องเวรบนฟอร์มปรอท: เวรนั้นประเมินแล้ว → เปิดรายการล่าสุดของเวรนั้นมาแก้ (ตั้งก่อน setLoading(false) ฟอร์มจึงขึ้นพร้อมค่า)
        if (initialAt) {
          const hit = latestInSlot(rows, initialAt);
          if (hit) setEditing(hit);
        }
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords, initialAt]);

  /** เปิดรายการเดิมมาแก้ */
  const startEdit = (r: BradenRecord) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** ลงรายการใหม่ (ช่องที่คลิกมา หรือเวลาปัจจุบัน) */
  const startNew = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, initialAt ?? dayjs()));
  };

  /** กดมาตรการ: ยังไม่มี → เติมบรรทัด "• ..." ท้ายช่อง · มีแล้ว → เอาบรรทัดนั้นออก (ข้อความที่พิมพ์เองไม่ถูกแตะ) */
  const toggleIv = (item: string) => {
    const cur: string = form.getFieldValue('interventions') ?? '';
    const lines = cur.split('\n');
    const at = lines.findIndex(l => ivLine(l) === item);
    const next = at >= 0 ? lines.filter((_, i) => i !== at) : [...(cur.trim() ? cur.replace(/\s+$/, '').split('\n') : []), `• ${item}`];
    const text = next.join('\n');
    form.setFieldValue('interventions', text.trim() ? text : undefined);
  };
  const pickAllIv = (items: string[]) => {
    const cur: string = (form.getFieldValue('interventions') ?? '').replace(/\s+$/, '');
    const have = new Set(cur.split('\n').map(ivLine));
    const add = items.filter(i => !have.has(i)).map(i => `• ${i}`);
    if (add.length) form.setFieldValue('interventions', [...(cur ? [cur] : []), ...add].join('\n'));
  };

  const onFinish = async (values: {
    record_datetime?: Dayjs; interventions?: string; nurse_name?: string;
    patient_type?: string; pi_found?: 'yes' | 'no'; pi_stage?: string; pi_location?: string; risk_other?: string;
  } & Partial<Record<BradenKey, number>>) => {
    // ฟอร์มบังคับตอบครบทุกข้อ (rules) — มาถึงตรงนี้ทุกข้อมีค่าแล้ว
    const totalScore = BRADEN_KEYS.reduce((sum, k) => sum + Number(values[k] ?? 0), 0);
    const riskLevel = getRiskLevel(totalScore);
    setSaving(true);
    try {
      const headers = getHeaders();
      const at = values.record_datetime ? dayjs(values.record_datetime) : dayjs();
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at),
        ...Object.fromEntries(BRADEN_KEYS.map(k => [k, Number(values[k])])),
        total_score: totalScore,
        risk_level: riskLevel,
        interventions: values.interventions || null,
        nurse_name: values.nurse_name || null,
        patient_type: values.patient_type || null,
        pi_found: values.pi_found === 'yes',
        pi_stage: values.pi_found === 'yes' ? values.pi_stage || null : null,
        pi_location: values.pi_found === 'yes' ? values.pi_location || null : null,
        risk_other: values.risk_other || null,
      };
      if (editing) {
        // บันทึกที่ล็อกแล้ว (ผู้อื่นลงนาม/พ้น 24 ชม.) ต้องระบุเหตุผล — ยกเลิกแล้วไม่บันทึก
        const res = await withAmendReason(reason =>
          axios.put(`/api/v1/nursing-records/braden/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/braden', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขการประเมินสำเร็จ' : 'บันทึกการประเมินสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      if (embedded) {
        // ในฟอร์มปรอท: เปิดรายการของเวรนั้นค้างไว้ (เห็นว่าบันทึกแล้ว แก้ต่อได้)
        const same = latestInSlot(rows, at);
        if (same) startEdit(same); else startNew();
      } else startNew();
      onSaved?.();
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: serverMessage(error, 'เกิดข้อผิดพลาด'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await deleteWithReason(`/api/v1/nursing-records/braden/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      if (editing?.id === id) startNew();
      await fetchRecords();
      onSaved?.();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const liveRisk = getRiskLevel(liveScore);
  const liveRiskCfg = riskConfig[liveRisk];
  const resultTone = RISK_TONE[complete ? liveRisk : 'none'];

  const sortedRecords = [...records].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix());
  const latestRecord = sortedRecords[0];
  /** จุดของกราฟเส้น (คะแนนรวม + รายข้อ) */
  const trendPoints = records.map(r => ({
    id: r.id, at: r.record_datetime, shift: r.shift, total: r.total_score, nurse: r.nurse_name,
    items: Object.fromEntries(BRADEN_KEYS.map(k => [k, r[k]])),
  }));

  const columns: ColumnsType<BradenRecord> = [
    /* ลำดับแถวตามที่แสดง (ใหม่สุด = 1) นับต่อเนื่องข้ามหน้า */
    { title: <span className="whitespace-nowrap">ลำดับ</span>, key: 'no', width: 52, align: 'center', render: (_v, r) => <span className="tabular-nums text-gray-500">{sortedRecords.indexOf(r) + 1}</span> },
    /* เวรรวมไว้ใต้วันที่ — ตารางอยู่ฝั่งขวาที่แคบ ไม่ต้องเลื่อนแนวนอน */
    {
      title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 104,
      render: (v, r) => (
        <div className="leading-tight">
          <div className="whitespace-nowrap tabular-nums">{v ? thShort(v) : '-'}</div>
          {r.shift && <Tag color={shiftColor[r.shift] || 'default'} className="m-0! mt-0.5! text-[11px]! leading-4!">เวร{r.shift}</Tag>}
        </div>
      ),
    },
    {
      title: 'คะแนน', dataIndex: 'total_score', key: 'total_score', width: 60, align: 'center',
      render: (v) => <span className="font-bold text-lg">{v}</span>,
    },
    {
      title: 'ระดับ / Alert', dataIndex: 'risk_level', key: 'risk_level',
      render: (v, r) => {
        const a = (r.alert_level ?? bradenAlert(r.total_score, r.pi_stage)) as AlertLevel;
        return (
          <span className="flex flex-wrap items-center gap-1">
            <Tooltip title={`Alert ${ALERTS[a].name}: ${ALERTS[a].criteria} · ประเมินซ้ำ${ALERTS[a].reassess}`}>
              <span className={`rounded px-1.5 text-xs font-bold leading-5 ${ALERT_CHIP[a]}`}>{ALERTS[a].name}</span>
            </Tooltip>
            <span className="text-xs text-gray-600">{RISK_LABEL[v as Risk] ?? v}</span>
            {r.pi_found && <Tag color="magenta" className="m-0 text-[11px]">แผล {piStageLabel(r.pi_stage)}</Tag>}
          </span>
        );
      },
    },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 90, ellipsis: { showTitle: true } },
    {
      title: '', key: 'action', width: 96, align: 'center', fixed: 'right',
      render: (_, r) => (
        <span className="inline-flex">
          <Tooltip title="พิมพ์ใบประเมิน"><Button type="text" size="small" icon={<PiPrinterBold />} aria-label="พิมพ์ใบประเมิน" onClick={() => setPrinting(r)} /></Tooltip>
          <Button type="text" size="small" icon={<PiPencilSimpleBold />} aria-label="แก้ไข" onClick={() => startEdit(r)} />
          <Popconfirm title="ยืนยันลบ?" onConfirm={() => handleDelete(r.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
            <Button type="text" danger size="small" icon={<VscTrash />} aria-label="ลบ" />
          </Popconfirm>
        </span>
      ),
    },
  ];

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const formattedAdmitDate = admitDate ? thDate(admitDate, true) : '-';
  /** คะแนนทุกค่า 6–23 สำหรับแถบระดับ */
  const scale = Array.from({ length: MAX_SCORE - MIN_SCORE + 1 }, (_, i) => MIN_SCORE + i);

  return (
    <div className={embedded ? 'font-sans @container' : 'bg-slate-50 min-h-screen font-sans'}>
      {!embedded && <Navbar />}
      <div className={embedded ? '' : 'p-3 sm:p-4'}>
        {/* Header (ในลิ้นชักใช้หัวของลิ้นชักแทน) */}
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiShieldWarningBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบประเมินแผลกดทับ (Braden Scale)</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="text-white/90 text-sm font-semibold">{patientName}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bed || patient?.bedno || '-'}</span>
                <span className="text-white/70 text-xs">Admit: {formattedAdmitDate}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {latestRecord && (
              <div className={`rounded-lg px-4 py-1.5 text-center ${latestRecord.risk_level === 'very_high' || latestRecord.risk_level === 'high' ? 'bg-red-500/30' : latestRecord.risk_level === 'moderate' ? 'bg-orange-400/30' : 'bg-green-500/30'}`}>
                <div className="text-white/70 text-xs">ล่าสุด</div>
                <div className="text-white font-bold text-lg">{latestRecord.total_score} คะแนน</div>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <div className={embedded ? 'grid grid-cols-1 @3xl:grid-cols-5 gap-4' : 'grid grid-cols-1 lg:grid-cols-5 gap-4'}>
            {/* Form - ซ้าย 3/5 (ฟอร์ม Braden ยาว — กว้างพอวางคำถามและส่วนท้ายเป็น 2 คอลัมน์) */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 @container ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-violet-700'}`}>{editing ? 'แก้ไขการประเมิน Braden Scale' : 'ประเมิน Braden Scale'}</span>}>
              {editing && (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้การประเมิน <b>{thDate(editing.record_datetime, true)}</b> (เวร{editing.shift || shiftOfTime(dayjs(editing.record_datetime))}) · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ประเมินโดย {editing.nurse_name || '-'}</span>}
                  action={<Button size="small" onClick={startNew}>ลงครั้งใหม่</Button>} />
              )}
              <Form form={form} layout="vertical" onFinish={onFinish}
                initialValues={toFormValues(editing, initialAt ?? dayjs())}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600"
              >
                {/* ── เวลาประเมิน ── */}
                <section className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" aria-label="เวลาที่ประเมิน">
                  <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ประเมิน"
                    right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                  <div className="grid grid-cols-1 gap-x-3 gap-y-2 @xl:grid-cols-2">
                  <Form.Item name="record_datetime" label="วันที่/เวลา" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}
                    extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก · ประเมินได้หลายครั้งต่อวัน (ฟอร์มปรอทแสดงครั้งล่าสุดของแต่ละเวร)</span>}>
                    <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ประเมิน" />
                  </Form.Item>
                  <Form.Item name="patient_type" label={<span className="inline-flex items-center gap-1"><PiUserBold aria-hidden />ประเภทผู้ป่วย</span>}>
                    <Select allowClear placeholder="เลือกประเภทผู้ป่วย (พิมพ์ลงใบประเมิน)" aria-label="ประเภทผู้ป่วย"
                      options={PATIENT_TYPES.map(v => ({ value: v, label: patientTypeLabel(v) }))} />
                  </Form.Item>
                  </div>
                </section>

                {/* ── คำถาม 6 ข้อ ── */}
                <section className="mb-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3" aria-label="Braden Scale">
                  <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiListChecksBold />} title="Braden Scale"
                    right={`ตอบแล้ว ${answered}/${BRADEN_KEYS.length}`} />
                  <div className="mb-2 text-xs text-violet-800">คะแนนต่ำ = เสี่ยงสูง · ตัวเลขในปุ่มคือคะแนนของตัวเลือกนั้น</div>
                  <div className="space-y-2">
                    {BRADEN_KEYS.map((key, i) => {
                      const item = bradenItems[key];
                      const v = watched[key];
                      return (
                        <div key={key} className="rounded-lg border border-violet-100 bg-white p-2.5">
                          <div className="mb-2 flex items-start gap-2">
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${v ? 'bg-violet-600 text-white' : 'bg-violet-100 text-violet-700'}`}>
                              {v ? <PiCheckBold aria-hidden /> : i + 1}
                            </span>
                            <span className="min-w-0 leading-tight">
                              <span className="block text-sm font-semibold leading-6">{item.label} <span className="font-normal text-gray-500">({item.en})</span></span>
                              <span className="block text-xs text-gray-500">{item.hint}</span>
                            </span>
                            <span className={`ml-auto shrink-0 rounded-md px-1.5 text-sm font-bold tabular-nums leading-6 ${v ? ITEM_CHIP[v] : 'text-gray-400'}`}>
                              {v ?? '–'}
                            </span>
                          </div>
                          <Form.Item name={key} rules={[{ required: true, message: 'กรุณาเลือกข้อนี้' }]}>
                            <ScoreOptions options={item.options} />
                          </Form.Item>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <div className="mb-3 grid grid-cols-1 items-start gap-3 @2xl:grid-cols-2 [&>section]:mb-0!">
                {/* ── แผลกดทับ: พบแผลยกระดับ Alert ── */}
                <section className="mb-3 rounded-xl border border-pink-200 bg-pink-50/50 p-3" aria-label="แผลกดทับ">
                  <SectionHead className="border-pink-200 bg-pink-100 text-pink-800" icon={<PiBandaidsBold />} title="แผลกดทับ"
                    right={piFound ? (watched.pi_stage ? `พบ · ${piStageLabel(watched.pi_stage)}` : 'พบ · เลือก Stage') : 'ไม่พบ'} />
                  <Form.Item name="pi_found">
                    <ChoiceRow options={[{ value: 'no', label: 'ไม่พบแผลกดทับ' }, { value: 'yes', label: 'พบแผลกดทับ' }]} ariaLabel="พบแผลกดทับหรือไม่" />
                  </Form.Item>
                  {piFound && (
                    <div className="mt-2 space-y-2">
                      <Form.Item name="pi_stage" label="Stage" rules={[{ required: true, message: 'เลือก Stage ของแผล' }]}>
                        <ChoiceRow cols options={PI_STAGES.map(st => ({ value: st.value, label: st.label, desc: st.desc }))} ariaLabel="Stage ของแผลกดทับ" />
                      </Form.Item>
                      <Form.Item name="pi_location" label="ตำแหน่งแผล">
                        <Input maxLength={200} placeholder="เช่น ก้นกบ ส้นเท้าขวา" />
                      </Form.Item>
                      <div className="text-xs text-pink-800">รายละเอียดแผล (ขนาด ลักษณะ การทำแผล) บันทึกต่อในบันทึกการดูแลแผล</div>
                    </div>
                  )}
                </section>

                {/* ── ผลการประเมิน (สีตามระดับ) ── */}
                <section className={`mb-3 rounded-xl border p-3 ${resultTone.sec}`} aria-label="ผลการประเมิน" aria-live="polite">
                  <SectionHead className={resultTone.head} icon={<PiShieldWarningBold />} title="ผลการประเมิน"
                    right={complete ? liveRiskCfg.label : `ยังขาด ${BRADEN_KEYS.length - answered} ข้อ`} />
                  <div className="flex items-center gap-4">
                    <div className="w-20 shrink-0 text-center">
                      <div className={`text-4xl font-bold leading-none tabular-nums ${resultTone.num}`}>{complete ? liveScore : '–'}</div>
                      <div className="mt-1 text-xs text-gray-500">คะแนน</div>
                    </div>
                    {/* แถบคะแนน 6–23 หนึ่งช่องต่อหนึ่งคะแนน สีตามระดับ · ลูกศรชี้คะแนนตอนนี้ */}
                    <div className="min-w-0 flex-1">
                      <div className="flex gap-px">
                        {scale.map(n => (
                          <div key={n} className="relative flex-1">
                            <div className="h-4">
                              {complete && n === liveScore && <PiCaretDownFill className="absolute left-1/2 top-0 -translate-x-1/2 text-base text-gray-700" aria-hidden />}
                            </div>
                            <div className={`h-2.5 ${RISK_TONE[getRiskLevel(n)].cell} ${n === MIN_SCORE ? 'rounded-l-full' : ''} ${n === MAX_SCORE ? 'rounded-r-full' : ''} ${complete && n !== liveScore ? 'opacity-60' : ''}`} />
                            <div className="mt-1 h-4 text-center text-[11px] tabular-nums text-gray-500">{[6, 9, 12, 14, 18, 23].includes(n) ? n : ''}</div>
                          </div>
                        ))}
                      </div>
                      {!complete && <div className="text-xs text-gray-500">ตอบให้ครบทั้ง 6 ข้อก่อน จึงจะคิดคะแนน</div>}
                    </div>
                  </div>
                  {complete && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white/80 px-3 py-2 text-sm">
                      <span className={`rounded-md px-2 py-0.5 font-bold ${ALERT_CHIP[liveAlert]}`}>Alert {ALERTS[liveAlert].name}</span>
                      <span className="text-gray-700">{ALERTS[liveAlert].meaning}</span>
                      <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-gray-700"><PiClockBold aria-hidden />ประเมินซ้ำ {ALERTS[liveAlert].reassess}</span>
                      {piFound && liveAlert !== bradenAlert(liveScore, null) && (
                        <div className="w-full text-xs text-pink-700">ยกระดับจากคะแนน ({RISK_LABEL[liveRisk]}) เพราะพบแผล {piStageLabel(watched.pi_stage)}</div>
                      )}
                    </div>
                  )}
                </section>
                </div>

                {/* ── ปัจจัยเสี่ยงที่พบ: ด้านที่ได้ต่ำกว่าคะแนนเต็ม (ระบบติ๊กให้) + อื่นๆ ── */}
                <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3" aria-label="ปัจจัยเสี่ยงที่พบ">
                  <SectionHead className="border-amber-200 bg-amber-100 text-amber-800" icon={<PiWarningBold />} title="ปัจจัยเสี่ยงที่พบ"
                    right={answered ? `${RISK_FACTORS.filter(f => isRiskFactor(f.key, watched[f.key])).length} ข้อ` : undefined} />
                  <ul className="m-0 mb-2 grid list-none grid-cols-1 gap-1 p-0 @md:grid-cols-2 @2xl:grid-cols-3">
                    {RISK_FACTORS.map(f => {
                      const on = isRiskFactor(f.key, watched[f.key]);
                      return (
                        <li key={f.key} className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-xs ${on ? 'bg-amber-100 font-semibold text-amber-900' : 'text-gray-400'}`}>
                          <span className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${on ? 'border-amber-600 bg-amber-600 text-white' : 'border-gray-300 bg-white'}`} aria-hidden>
                            {on && <PiCheckBold className="text-[9px]" />}
                          </span>
                          {f.label}
                          <span className="sr-only">{on ? '(พบ)' : '(ไม่พบ)'}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <Form.Item name="risk_other" label="อื่นๆ (จากการประเมินทางการพยาบาล)">
                    <Input maxLength={500} placeholder="เช่น ใส่อุปกรณ์ทางการแพทย์ บวมน้ำ" />
                  </Form.Item>
                </section>

                {/* ── แผนการพยาบาล: กดเลือกข้อที่ปฏิบัติ + พิมพ์เพิ่มเอง ── */}
                <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="แผนการพยาบาล">
                  <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiShieldCheckBold />} title="แผนการพยาบาลเฝ้าระวังและป้องกัน"
                    right={ivPicked.size ? `ปฏิบัติ ${ivPicked.size} ข้อ` : undefined} />
                  {complete ? (
                    <div className="mb-2.5">
                      <div className="mb-1.5 flex items-center gap-2 text-xs text-teal-800">
                        กดข้อที่ปฏิบัติ{liveScore <= 12 ? ' · คะแนน ≤12 เพิ่มข้อที่นอนลดแรงกด' : ''}{piFound ? ' · พบแผล เพิ่มการดูแลแผล' : ''}
                        <button type="button" onClick={() => pickAllIv(plan)}
                          className="ml-auto cursor-pointer rounded px-1.5 py-0.5 text-xs font-semibold text-teal-700 hover:bg-teal-100">
                          เลือกทั้งหมด
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 @2xl:grid-cols-2">
                        {plan.map(item => {
                          const on = ivPicked.has(item);
                          return (
                            <button key={item} type="button" aria-pressed={on} onClick={() => toggleIv(item)}
                              className={`flex min-h-9 cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${on
                                ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                                : 'border-teal-200 bg-white text-gray-700 hover:bg-teal-50'}`}>
                              <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? 'border-white bg-white/25' : 'border-teal-300'}`} aria-hidden>
                                {on ? <PiCheckBold /> : <PiPlusBold className="text-teal-400" />}
                              </span>
                              {item}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="mb-2 text-xs text-gray-500">ตอบครบ 6 ข้อแล้ว จะมีแผนการพยาบาลให้กดเลือก</div>
                  )}
                  <Form.Item name="interventions" label="บันทึกแผนการพยาบาล (แก้ไข/พิมพ์เพิ่มได้)">
                    <TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder="กดเลือกจากรายการด้านบน หรือพิมพ์สิ่งที่ทำจริง..." />
                  </Form.Item>
                </section>

                <Form.Item label="พยาบาลผู้ประเมิน" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" className="mb-2!">
                  <Input disabled />
                </Form.Item>

                {/* ปุ่มบันทึกติดล่างจอ ไม่ต้องเลื่อนหาท้ายฟอร์มยาว (สำคัญบนมือถือ) */}
                <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
                  <div className="text-xs text-center mb-1.5 font-semibold text-gray-600">{complete ? `${liveScore} คะแนน · ${liveRiskCfg.label} · Alert ${ALERTS[liveAlert].name}` : `ตอบแล้ว ${answered}/6 ข้อ — คะแนนจะขึ้นเมื่อตอบครบทุกข้อ`}</div>
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมิน'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ขวา: แนวโน้ม (กราฟเส้นคะแนนรวม + กราฟรายข้อ) และประวัติ (ตาราง แก้/ลบ/ดูลงนาม) */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 self-start ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2 lg:sticky lg:top-[calc(5rem+var(--nav-extra,0px))]'}`}
              title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiChartLineUpBold aria-hidden /> แนวโน้ม Braden Scale <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
              <ScoreTrendCharts points={trendPoints} zones={BRADEN_ZONES} min={MIN_SCORE} max={MAX_SCORE} totalTitle="คะแนนรวม" note="คะแนนต่ำ = เสี่ยงสูง"
                items={BRADEN_KEYS.map(k => ({ key: k, label: bradenItems[k].short, min: 1, max: bradenItems[k].options.length }))}
                onPick={id => { const r = records.find(x => x.id === id); if (r) startEdit(r); }} selectedId={editing?.id ?? null} />

              <div className="mb-2 mt-4 flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการประเมิน</div>
              <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 500 }} locale={{ emptyText: 'ยังไม่มีการประเมิน' }}
                rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                /* กดเครื่องหมาย + หน้าแถว: คะแนนรายข้อ · มาตรการ · ผู้ลงนาม */
                expandable={{
                  expandedRowRender: r => (
                    <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
                      <div className="grid w-full grid-cols-2 gap-1 @md:grid-cols-3">
                        {BRADEN_KEYS.map(k => (
                          <div key={k} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${ITEM_CHIP[r[k]] ?? 'bg-gray-50 text-gray-500'}`}>
                            <span className="truncate">{bradenItems[k].short}</span>
                            <b className="tabular-nums">{r[k]}</b>
                          </div>
                        ))}
                      </div>
                      <div className="min-w-0 whitespace-pre-line text-gray-700">
                        {r.pi_found && <div className="mb-1"><span className="font-bold text-pink-700">แผลกดทับ: </span>{piStageLabel(r.pi_stage)}{r.pi_location ? ` · ${r.pi_location}` : ''}</div>}
                        {r.patient_type && <div className="mb-1"><span className="font-bold text-gray-700">ประเภทผู้ป่วย: </span>{patientTypeLabel(r.patient_type)}</div>}
                        {r.risk_other && <div className="mb-1"><span className="font-bold text-amber-800">ปัจจัยเสี่ยงอื่น: </span>{r.risk_other}</div>}
                        <span className="font-bold text-teal-800">แผนการพยาบาล: </span>{r.interventions || '-'}
                      </div>
                      <SignatureLine rec={r} table="assessments" id={r.id} label="ประเมินโดย" />
                    </div>
                  ),
                }}
                className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-50! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!" />
            </Card>
          </div>
        )}
      </div>
      {printing && (
        <BradenPrintModal open onClose={() => setPrinting(null)} rec={printing}
          printedBy={defaultNurse() || '-'}
          an={an} patient={patient as unknown as PatientRow | null}
          followUps={[...records].filter(x => dayjs(x.record_datetime).isAfter(dayjs(printing.record_datetime)))
            .sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix())} />
      )}
    </div>
  );
}
