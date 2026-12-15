'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import Input from 'antd/es/input';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import SectionHead from '@/app/components/SectionHead';
import ScoreTrendCharts from './ScoreTrendCharts';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash } from 'react-icons/vsc';
import {
  PiWarningBold, PiListBulletsBold, PiChartLineUpBold, PiPencilSimpleBold, PiListChecksBold,
  PiShieldCheckBold, PiCaretDownFill, PiCheckBold, PiPlusBold, PiClockBold,
} from 'react-icons/pi';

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

interface FallRiskRecord extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  // Morse Fall Scale items
  history_of_falling: number;       // 0 or 25
  secondary_diagnosis: number;      // 0 or 15
  ambulatory_aid: number;           // 0, 15, or 30
  iv_heparin_lock: number;          // 0 or 20
  gait: number;                     // 0, 10, or 20
  mental_status: number;            // 0 or 15
  total_score: number;
  risk_level: 'low' | 'moderate' | 'high';
  interventions?: string;
  nurse_name?: string;
  ward_code?: string;
}

type MorseOption = { value: number; label: string; score: number };
const MORSE_KEYS = ['history_of_falling', 'secondary_diagnosis', 'ambulatory_aid', 'iv_heparin_lock', 'gait', 'mental_status'] as const;
type MorseKey = typeof MORSE_KEYS[number];

/** Morse Fall Scale · label = คำถามเต็ม · short = ชื่อย่อในประวัติ/ตาราง */
const morseItems: Record<MorseKey, { label: string; short: string; options: MorseOption[] }> = {
  history_of_falling: {
    label: 'ประวัติการหกล้ม (ในช่วง 3 เดือนที่ผ่านมา)', short: 'ประวัติล้ม',
    options: [
      { value: 0, label: 'ไม่มี', score: 0 },
      { value: 25, label: 'มี', score: 25 },
    ],
  },
  secondary_diagnosis: {
    label: 'การวินิจฉัยรอง (มากกว่า 1 โรค)', short: 'วินิจฉัยรอง',
    options: [
      { value: 0, label: 'ไม่มี', score: 0 },
      { value: 15, label: 'มี', score: 15 },
    ],
  },
  ambulatory_aid: {
    label: 'การใช้อุปกรณ์ช่วยเดิน', short: 'อุปกรณ์',
    options: [
      { value: 0, label: 'ไม่ใช้ / นอนเตียง / มีพยาบาลดูแล', score: 0 },
      { value: 15, label: 'ใช้ไม้เท้า / ไม้ค้ำ / Walker', score: 15 },
      { value: 30, label: 'เกาะเฟอร์นิเจอร์เดิน', score: 30 },
    ],
  },
  iv_heparin_lock: {
    label: 'มีสาย IV / Heparin lock', short: 'IV',
    options: [
      { value: 0, label: 'ไม่มี', score: 0 },
      { value: 20, label: 'มี', score: 20 },
    ],
  },
  gait: {
    label: 'ลักษณะการเดิน (Gait)', short: 'Gait',
    options: [
      { value: 0, label: 'ปกติ / นอนเตียง / ใช้ Wheelchair', score: 0 },
      { value: 10, label: 'อ่อนแรง (Weak)', score: 10 },
      { value: 20, label: 'บกพร่อง (Impaired)', score: 20 },
    ],
  },
  mental_status: {
    label: 'สภาพจิต (Mental Status)', short: 'สภาพจิต',
    options: [
      { value: 0, label: 'รู้ตัวดี / รู้ขีดจำกัดของตนเอง', score: 0 },
      { value: 15, label: 'ลืม / ประเมินความสามารถตนเองไม่ได้', score: 15 },
    ],
  },
};
const MAX_SCORE = 125;

const getRiskLevel = (score: number): 'low' | 'moderate' | 'high' => {
  if (score <= 24) return 'low';
  if (score <= 44) return 'moderate';
  return 'high';
};

const riskConfig: Record<string, { label: string; color: string; bgColor: string; textColor: string }> = {
  low: { label: 'Low Risk (0-24)', color: 'green', bgColor: 'bg-green-50 border-green-200', textColor: 'text-green-700' },
  moderate: { label: 'Moderate Risk (25-44)', color: 'orange', bgColor: 'bg-orange-50 border-orange-200', textColor: 'text-orange-700' },
  high: { label: 'High Risk (≥45)', color: 'red', bgColor: 'bg-red-50 border-red-200', textColor: 'text-red-700' },
};
/** สีกล่องผลการประเมินตามระดับ (none = ยังตอบไม่ครบ) · เขียน class เต็มทุกตัวให้ Tailwind หาเจอ · ไม่ใส่ dark: (globals.css สลับสีให้แล้ว) */
const RISK_TONE: Record<'low' | 'moderate' | 'high' | 'none', { sec: string; head: string; num: string }> = {
  low: { sec: 'border-emerald-200 bg-emerald-50/60', head: 'border-emerald-200 bg-emerald-100 text-emerald-800', num: 'text-emerald-700' },
  moderate: { sec: 'border-orange-200 bg-orange-50/60', head: 'border-orange-200 bg-orange-100 text-orange-800', num: 'text-orange-700' },
  high: { sec: 'border-red-200 bg-red-50/60', head: 'border-red-200 bg-red-100 text-red-800', num: 'text-red-700' },
  none: { sec: 'border-gray-200 bg-gray-50', head: 'border-gray-200 bg-gray-100 text-gray-600', num: 'text-gray-400' },
};
/** โซนความเสี่ยงบนกราฟเส้น */
const FALL_ZONES = [
  { from: 0, to: 24, label: 'Low', color: '#16a34a' },
  { from: 25, to: 44, label: 'Moderate', color: '#ea580c' },
  { from: 45, to: 125, label: 'High', color: '#dc2626' },
];

/* มาตรการมาตรฐานตามระดับ — กดเลือกแล้วเติมลงช่องมาตรการ (เก็บเป็นข้อความเหมือนเดิม แก้/พิมพ์เพิ่มเองได้) */
const IV_LOW = ['มาตรฐานการป้องกันการพลัดตกหกล้มทั่วไป', 'ให้ความรู้ผู้ป่วยและญาติ', 'ดูแลสิ่งแวดล้อมให้ปลอดภัย'];
const IV_MOD = ['ติดสัญลักษณ์ Fall Risk ที่เตียง', 'ยกไม้กั้นเตียงขึ้นทั้ง 2 ข้าง', 'ล็อคล้อเตียง', 'ให้สวมรองเท้ากันลื่น',
  'วางของใช้ให้อยู่ในระยะเอื้อมถึง', 'สอนใช้ Call bell / ขอความช่วยเหลือ', 'ประเมินซ้ำทุกเวร'];
const IV_HIGH = ['จัดเตียงใกล้ Nurse Station', 'ปรับเตียงให้ต่ำสุด', 'เปิดไฟกลางคืน', 'จัดให้มีผู้ดูแลตลอด 24 ชม.',
  'พิจารณาใช้ Alarm sensor', 'ปรึกษาแพทย์ทบทวนยาที่มีผลต่อการทรงตัว'];
const IV_GROUPS: Record<'low' | 'moderate' | 'high', { title: string; items: string[] }[]> = {
  low: [{ title: 'มาตรการ Low risk', items: IV_LOW }],
  moderate: [{ title: 'มาตรการ Moderate risk', items: IV_MOD }],
  high: [{ title: 'มาตรการ Moderate risk (ทุกข้อ)', items: IV_MOD }, { title: 'High risk เพิ่มเติม', items: IV_HIGH }],
};
/** บรรทัดในช่องมาตรการ → ข้อความล้วน (ตัด • - * หน้าบรรทัด) */
const ivLine = (l: string) => l.replace(/^\s*[•\-*]\s*/, '').trim();

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
/**
 * ค่าของทั้งฟอร์มจากรายการเดิม (แก้ไข) หรือค่าตั้งต้น (ลงใหม่) — ระบุครบทุกช่องเสมอ
 * ลงใหม่ไม่เลือกคำตอบไว้ให้ก่อน (กดบันทึกทันทีต้องไม่ได้ "เสี่ยงต่ำ" ทั้งที่ไม่ได้ประเมิน)
 */
const toFormValues = (r: FallRiskRecord | null, at: Dayjs) => ({
  record_datetime: r ? dayjs(r.record_datetime) : at,
  shift: r ? (r.shift ?? shiftOfTime(dayjs(r.record_datetime))) : shiftOfTime(at),
  ...Object.fromEntries(MORSE_KEYS.map(k => [k, r ? r[k] : undefined])),
  interventions: r?.interventions ?? undefined,
  nurse_name: r?.nurse_name || defaultNurse(),
});

/** ปุ่มคำตอบขนาดใหญ่ (แทน radio เล็ก) · 2 ตัวเลือกวางคู่กัน · 3 ตัวเลือกเรียงลง (ข้อความยาว) · ใช้เป็นลูกของ Form.Item */
function ScoreOptions({ value, onChange, options, id }: { value?: number; onChange?: (v: number) => void; options: MorseOption[]; id?: string }) {
  return (
    <div id={id} role="radiogroup" className={`grid gap-1.5 ${options.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {options.map(o => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange?.(o.value)}
            className={`flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors cursor-pointer ${on
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
              : 'border-gray-200 bg-white hover:border-indigo-300 hover:bg-indigo-50'}`}>
            {on && <PiCheckBold className="shrink-0" aria-hidden />}
            <span className="min-w-0 flex-1 leading-snug">{o.label}</span>
            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${on
              ? 'bg-white/25 text-white' : o.score > 0 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'}`}>
              {o.score}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * embedded = เปิดอยู่ในลิ้นชักของฟอร์มปรอท ไม่มี Navbar/หัวหน้า
 * initialAt = วันที่คลิกมาจากฟอร์มปรอท (ประเมินวันละครั้ง) — วันนั้นมีการประเมินแล้ว เปิดรายการนั้นมาให้แก้
 * onSaved = ให้ฟอร์มปรอทโหลดใหม่หลังบันทึก/แก้/ลบ
 */
export default function FallRiskAssessment({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<FallRiskRecord[]>([]);
  /** รายการที่กำลังแก้ (null = ลงรายการใหม่) */
  const [editing, setEditing] = useState<FallRiskRecord | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  /* คะแนน/ความครบ/มาตรการ คิดจากค่าที่กำลังกรอก (ไม่เก็บ state ซ้ำ) */
  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as Partial<Record<MorseKey, number>> & { shift?: string; interventions?: string };
  const answered = MORSE_KEYS.filter(k => watched[k] !== undefined && watched[k] !== null).length;
  const complete = answered === MORSE_KEYS.length;
  const liveScore = MORSE_KEYS.reduce((sum, k) => sum + (Number(watched[k]) || 0), 0);
  const ivPicked = new Set((watched.interventions ?? '').split('\n').map(ivLine).filter(Boolean));

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchRecords = useCallback(async (): Promise<FallRiskRecord[]> => {
    try {
      const headers = getHeaders();
      const res = await axios.get(`/api/v1/nursing-records/fall-risk/${an}`, { headers });
      const rows: FallRiskRecord[] = res.data?.success ? (res.data.data || []) : [];
      setRecords(rows);
      setLoadError(null);
      return rows;
    } catch (error) {
      // ไม่ใส่ข้อมูลตัวอย่างแทน — บันทึกทางการพยาบาลต้องแยกได้ว่าอันไหนของจริง
      setRecords([]);
      const msg = axios.isAxiosError(error) ? (error.response?.data as { message?: string })?.message : undefined;
      setLoadError(msg ?? 'โหลดประวัติการประเมินไม่สำเร็จ');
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
        // เปิดจากฟอร์มปรอท: วันนั้นประเมินแล้ว → เปิดรายการนั้นมาให้ดู/แก้ (ตั้งก่อน setLoading(false) ฟอร์มจึงขึ้นพร้อมค่า)
        if (initialAt) {
          const hit = rows.find(r => dayjs(r.record_datetime).isSame(initialAt, 'day'));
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
  const startEdit = (r: FallRiskRecord) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** ลงรายการใหม่ (วันที่คลิกมา หรือเวลาปัจจุบัน) */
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

  const onFinish = async (values: { record_datetime?: Dayjs; shift?: string; interventions?: string; nurse_name?: string } & Partial<Record<MorseKey, number>>) => {
    setSaving(true);
    const totalScore =
      (values.history_of_falling || 0) +
      (values.secondary_diagnosis || 0) +
      (values.ambulatory_aid || 0) +
      (values.iv_heparin_lock || 0) +
      (values.gait || 0) +
      (values.mental_status || 0);
    const riskLevel = getRiskLevel(totalScore);

    try {
      const headers = getHeaders();
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: values.record_datetime ? dayjs(values.record_datetime).format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss'),
        shift: values.shift || null,
        history_of_falling: values.history_of_falling || 0,
        secondary_diagnosis: values.secondary_diagnosis || 0,
        ambulatory_aid: values.ambulatory_aid || 0,
        iv_heparin_lock: values.iv_heparin_lock || 0,
        gait: values.gait || 0,
        mental_status: values.mental_status || 0,
        total_score: totalScore,
        risk_level: riskLevel,
        interventions: values.interventions || null,
        nurse_name: values.nurse_name || null,
      };
      if (!payload.ward_code && editing?.ward_code) payload.ward_code = editing.ward_code;
      if (editing) {
        // บันทึกที่ล็อกแล้ว (ผู้อื่นลงนาม/พ้น 24 ชม.) ต้องระบุเหตุผล — ยกเลิกแล้วไม่บันทึก
        const res = await withAmendReason(reason =>
          axios.put(`/api/v1/nursing-records/fall-risk/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/fall-risk', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขการประเมินสำเร็จ' : 'บันทึกการประเมินสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      // หลังบันทึก: เปิดรายการของวันนั้นค้างไว้ (วันละครั้ง ลงใหม่ซ้ำวันเดิมไม่ได้อยู่แล้ว)
      const day = dayjs(payload.record_datetime);
      const same = rows.find(r => dayjs(r.record_datetime).isSame(day, 'day'));
      if (same) startEdit(same); else startNew();
      onSaved?.();
    } catch (error: unknown) {
      const res = axios.isAxiosError(error) ? error.response : undefined;
      const data = res?.data as { message?: string; existing_id?: number } | undefined;
      if (res?.status === 409 && data?.existing_id) {
        // วันนี้ประเมินแล้ว: เสนอให้เปิดรายการเดิมมาแก้แทน
        const r = await Swal.fire({ icon: 'warning', title: 'วันนี้ประเมินแล้ว', text: data.message, showCancelButton: true,
          confirmButtonText: 'เปิดรายการเดิมมาแก้', cancelButtonText: 'ปิด', confirmButtonColor: '#006b5f' });
        if (r.isConfirmed) {
          const rows = await fetchRecords();
          const hit = rows.find(x => x.id === data.existing_id);
          if (hit) startEdit(hit);
        }
      } else {
        Swal.fire({ icon: 'error', title: `ผิดพลาด (${res?.status ?? 'Network Error'})`, text: data?.message ?? 'เกิดข้อผิดพลาด', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await deleteWithReason(`/api/v1/nursing-records/fall-risk/${id}`);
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
  const shiftNow = watched.shift;

  const sortedRecords = [...records].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix());
  const latestRecord = sortedRecords[0];
  /** จุดของกราฟเส้น (คะแนนรวม + รายข้อ) · แกน y ของกราฟรวมสูงพอดีคะแนนสูงสุด (ไม่ใช้ 125 ตลอด เส้นจะแบนติดพื้น) */
  const trendPoints = records.map(r => ({
    id: r.id, at: r.record_datetime, shift: r.shift, total: r.total_score, nurse: r.nurse_name,
    items: Object.fromEntries(MORSE_KEYS.map(k => [k, r[k]])),
  }));
  const fallYMax = Math.min(MAX_SCORE, Math.max(60, Math.ceil((Math.max(0, ...records.map(r => r.total_score)) + 10) / 10) * 10));

  const columns: ColumnsType<FallRiskRecord> = [
    /* ลำดับแถวตามที่แสดง (ใหม่สุด = 1) นับต่อเนื่องข้ามหน้า */
    { title: <span className="whitespace-nowrap">ลำดับ</span>, key: 'no', width: 52, align: 'center', render: (_v, r) => <span className="tabular-nums text-gray-500">{sortedRecords.indexOf(r) + 1}</span> },
    { title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 120, render: (v) => v ? <span className="whitespace-nowrap tabular-nums">{dayjs(v).format('DD/MM/YY HH:mm')}</span> : '-' },
    { title: 'เวร', dataIndex: 'shift', key: 'shift', width: 60, align: 'center', render: (v) => v ? <Tag color={shiftColor[v] || 'default'} className="m-0 text-xs">{v}</Tag> : '-' },
    {
      title: 'คะแนน', dataIndex: 'total_score', key: 'total_score', width: 70, align: 'center',
      render: (v) => <span className="font-bold text-lg">{v}</span>,
    },
    {
      title: 'ระดับ', dataIndex: 'risk_level', key: 'risk_level', width: 110, align: 'center',
      render: (v) => <Tag color={riskConfig[v]?.color} className="m-0 font-bold">{riskConfig[v]?.label?.split(' ')[0]} {riskConfig[v]?.label?.split(' ')[1]}</Tag>,
    },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 120, ellipsis: true },
    {
      title: '', key: 'action', width: 80, align: 'center',
      render: (_, r) => (
        <span className="inline-flex">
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
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';

  return (
    <div className={embedded ? 'font-sans @container' : 'bg-slate-50 min-h-screen font-sans'}>
      {!embedded && <Navbar />}
      <div className={embedded ? '' : 'p-4 max-w-7xl mx-auto'}>
        {/* Header (ในลิ้นชักใช้หัวของลิ้นชักแทน) */}
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiWarningBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบประเมินความเสี่ยงพลัดตกหกล้ม (Morse Fall Scale)</h1>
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
              <div className={`rounded-lg px-4 py-1.5 text-center ${latestRecord.risk_level === 'high' ? 'bg-red-500/30' : latestRecord.risk_level === 'moderate' ? 'bg-orange-400/30' : 'bg-green-500/30'}`}>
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
            {/* Form - Left 2 cols */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-orange-600'}`}>{editing ? 'แก้ไขการประเมิน Morse Fall Scale' : 'ประเมิน Morse Fall Scale'}</span>}>
              {loadError && <Alert type="error" showIcon className="mb-2!" title={loadError} />}
              <div className="text-xs text-gray-500 mb-2">ประเมินวันละ 1 ครั้ง (แสดงในแถว Fall risk ท้ายฟอร์มปรอท) · วันเดิมให้แก้รายการเดิม</div>
              {editing && (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้การประเมินวันที่ <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY')}</b> · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ประเมินล่าสุด {dayjs(editing.record_datetime).format('HH:mm')} น. โดย {editing.nurse_name || '-'}</span>}
                  action={!initialAt ? <Button size="small" onClick={startNew}>ลงวันใหม่</Button> : undefined} />
              )}
              <Form form={form} layout="vertical" onFinish={onFinish}
                /* ไม่เลือกคำตอบไว้ให้ก่อน เดิมทุกข้อถูกตั้งเป็น "ไม่มี 0 คะแนน" กดบันทึกทันทีก็ได้ "เสี่ยงต่ำ" ทั้งที่ไม่ได้ประเมิน */
                initialValues={toFormValues(editing, initialAt ?? dayjs())}
                /* เวรตั้งตามเวลาที่ประเมินเอง ไม่ต้องเลือก */
                onValuesChange={(changed: { record_datetime?: Dayjs | null }) => {
                  if (changed.record_datetime) form.setFieldValue('shift', shiftOfTime(dayjs(changed.record_datetime)));
                }}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600"
              >
                {/* ── เวลาประเมิน ── */}
                <section className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" aria-label="เวลาที่ประเมิน">
                  <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ประเมิน"
                    right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                  <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}
                    extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก</span>}>
                    <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ประเมิน" />
                  </Form.Item>
                  <Form.Item name="shift" hidden><Input /></Form.Item>
                </section>

                {/* ── คำถาม 6 ข้อ ── */}
                <section className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3" aria-label="Morse Fall Scale">
                  <SectionHead className="border-indigo-200 bg-indigo-100 text-indigo-800" icon={<PiListChecksBold />} title="Morse Fall Scale"
                    right={`ตอบแล้ว ${answered}/${MORSE_KEYS.length}`} />
                  <div className="space-y-2">
                    {MORSE_KEYS.map((key, i) => {
                      const item = morseItems[key];
                      const v = watched[key];
                      const done = v !== undefined && v !== null;
                      return (
                        <div key={key} className="rounded-lg border border-indigo-100 bg-white p-2.5">
                          <div className="mb-2 flex items-start gap-2">
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
                              {done ? <PiCheckBold aria-hidden /> : i + 1}
                            </span>
                            <span className="text-sm font-semibold leading-6">{item.label}</span>
                            <span className={`ml-auto shrink-0 text-sm font-bold tabular-nums leading-6 ${done && v ? 'text-orange-600' : 'text-gray-400'}`}>
                              {done ? `+${v}` : '–'}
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

                {/* ── ผลการประเมิน (สีตามระดับ) ── */}
                <section className={`mb-3 rounded-xl border p-3 ${resultTone.sec}`} aria-label="ผลการประเมิน" aria-live="polite">
                  <SectionHead className={resultTone.head} icon={<PiWarningBold />} title="ผลการประเมิน"
                    right={complete ? liveRiskCfg.label : `ยังขาด ${MORSE_KEYS.length - answered} ข้อ`} />
                  <div className="flex items-center gap-4">
                    <div className="w-20 shrink-0 text-center">
                      <div className={`text-4xl font-bold leading-none tabular-nums ${resultTone.num}`}>{complete ? liveScore : '–'}</div>
                      <div className="mt-1 text-xs text-gray-500">คะแนน</div>
                    </div>
                    {/* แถบระดับ 0–125 · ลูกศรชี้คะแนนตอนนี้ */}
                    <div className="min-w-0 flex-1">
                      <div className="relative h-4">
                        {complete && (
                          <PiCaretDownFill className="absolute top-0 -translate-x-1/2 text-base text-gray-700" aria-hidden
                            style={{ left: `${(Math.min(liveScore, MAX_SCORE) / MAX_SCORE) * 100}%` }} />
                        )}
                      </div>
                      <div className="flex h-2.5 overflow-hidden rounded-full">
                        <div className="bg-emerald-400" style={{ width: `${(25 / MAX_SCORE) * 100}%` }} />
                        <div className="bg-orange-400" style={{ width: `${(20 / MAX_SCORE) * 100}%` }} />
                        <div className="flex-1 bg-red-400" />
                      </div>
                      <div className="relative mt-1 h-4 text-[11px] tabular-nums text-gray-500">
                        <span className="absolute left-0">0</span>
                        <span className="absolute -translate-x-1/2" style={{ left: `${(25 / MAX_SCORE) * 100}%` }}>25</span>
                        <span className="absolute -translate-x-1/2" style={{ left: `${(45 / MAX_SCORE) * 100}%` }}>45</span>
                        <span className="absolute right-0">{MAX_SCORE}</span>
                      </div>
                      {!complete && <div className="text-xs text-gray-500">ตอบให้ครบทั้ง 6 ข้อก่อน จึงจะคิดคะแนน</div>}
                    </div>
                  </div>
                </section>

                {/* ── มาตรการ: กดเลือกตามระดับ + พิมพ์เพิ่มเอง ── */}
                <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="มาตรการที่ดำเนินการ">
                  <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiShieldCheckBold />} title="มาตรการที่ดำเนินการ"
                    right={ivPicked.size ? `${ivPicked.size} รายการ` : undefined} />
                  {complete ? IV_GROUPS[liveRisk].map(g => (
                    <div key={g.title} className="mb-2.5">
                      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-teal-800">
                        {g.title}
                        <button type="button" onClick={() => pickAllIv(g.items)}
                          className="ml-auto cursor-pointer rounded px-1.5 py-0.5 text-xs font-semibold text-teal-700 hover:bg-teal-100">
                          เลือกทั้งหมด
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {g.items.map(item => {
                          const on = ivPicked.has(item);
                          return (
                            <button key={item} type="button" aria-pressed={on} onClick={() => toggleIv(item)}
                              className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-left text-xs font-medium transition-colors ${on
                                ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                                : 'border-teal-200 bg-white text-teal-800 hover:bg-teal-50'}`}>
                              {on ? <PiCheckBold aria-hidden /> : <PiPlusBold aria-hidden />}
                              {item}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )) : (
                    <div className="mb-2 text-xs text-gray-500">ตอบครบ 6 ข้อแล้ว จะมีมาตรการตามระดับความเสี่ยงให้กดเลือก</div>
                  )}
                  <Form.Item name="interventions" label="บันทึกมาตรการ (แก้ไข/พิมพ์เพิ่มได้)">
                    <TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder="กดเลือกจากรายการด้านบน หรือพิมพ์มาตรการที่ทำจริง..." />
                  </Form.Item>
                </section>

                <Form.Item label="พยาบาลผู้ประเมิน" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" className="mb-2!">
                  <Input disabled />
                </Form.Item>

                {/* ปุ่มบันทึกติดล่างจอ ไม่ต้องเลื่อนหาท้ายฟอร์มยาว (สำคัญบนมือถือ) */}
                <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
                  <div className="text-xs text-center mb-1.5 font-semibold text-gray-600">{complete ? `${liveScore} คะแนน · ${liveRiskCfg.label}` : `ตอบแล้ว ${answered}/6 ข้อ — คะแนนจะขึ้นเมื่อตอบครบทุกข้อ`}</div>
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving}
                    className="bg-orange-500 hover:bg-orange-600 w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมิน'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ขวา: แนวโน้ม (กราฟเส้นคะแนนรวม + กราฟรายข้อ) และประวัติ (ตาราง แก้/ลบ/ดูลงนาม) */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiChartLineUpBold aria-hidden /> แนวโน้ม Morse Fall Scale <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
              <ScoreTrendCharts points={trendPoints} zones={FALL_ZONES} min={0} max={fallYMax} totalTitle="คะแนนรวม"
                items={MORSE_KEYS.map(k => ({ key: k, label: morseItems[k].short, min: 0, max: Math.max(...morseItems[k].options.map(o => o.score)) }))}
                onPick={id => { const r = records.find(x => x.id === id); if (r) startEdit(r); }} selectedId={editing?.id ?? null} />

              <div className="mb-2 mt-4 flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการประเมิน</div>
              <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 560 }} locale={{ emptyText: 'ยังไม่มีการประเมิน' }}
                rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                /* กดเครื่องหมาย + หน้าแถว: คะแนนรายข้อ · มาตรการ · ผู้ลงนาม */
                expandable={{
                  expandedRowRender: r => (
                    <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
                      <div className="grid w-full grid-cols-2 gap-1 @md:grid-cols-3">
                        {MORSE_KEYS.map(k => (
                          <div key={k} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${r[k] > 0 ? 'bg-orange-50 text-orange-800' : 'bg-gray-50 text-gray-500'}`}>
                            <span className="truncate">{morseItems[k].short}</span>
                            <b className="tabular-nums">{r[k]}</b>
                          </div>
                        ))}
                      </div>
                      <div className="min-w-0 whitespace-pre-line text-gray-700">
                        <span className="font-bold text-teal-800">มาตรการ: </span>{r.interventions || '-'}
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
    </div>
  );
}
