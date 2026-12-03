'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import SectionHead from '@/app/components/SectionHead';
import ScoreTrendCharts from './ScoreTrendCharts';
import type { ColumnsType } from 'antd/es/table';
import Input from 'antd/es/input';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash } from 'react-icons/vsc';
import {
  PiShieldWarningBold, PiListBulletsBold, PiChartLineUpBold, PiPencilSimpleBold, PiListChecksBold,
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
}

const BRADEN_KEYS = ['sensory_perception', 'moisture', 'activity', 'mobility', 'nutrition', 'friction_shear'] as const;
type BradenKey = typeof BRADEN_KEYS[number];
type BradenOption = { value: number; title: string; desc: string };

/** Braden Scale · label = หัวข้อ · short = ชื่อย่อในประวัติ/ตาราง · ตัวเลือก: คะแนน · ชื่อระดับ · คำอธิบาย */
const bradenItems: Record<BradenKey, { label: string; short: string; options: BradenOption[] }> = {
  sensory_perception: {
    label: 'การรับรู้ความรู้สึก (Sensory Perception)', short: 'รับรู้',
    options: [
      { value: 1, title: 'จำกัดทั้งหมด', desc: 'ไม่ตอบสนองต่อความเจ็บปวด' },
      { value: 2, title: 'จำกัดมาก', desc: 'ตอบสนองต่อความเจ็บปวดเท่านั้น' },
      { value: 3, title: 'จำกัดเล็กน้อย', desc: 'ตอบสนองต่อคำพูดแต่สื่อสารไม่ได้เสมอ' },
      { value: 4, title: 'ไม่จำกัด', desc: 'ตอบสนองต่อคำพูดได้ดี' },
    ],
  },
  moisture: {
    label: 'ความชื้น (Moisture)', short: 'ความชื้น',
    options: [
      { value: 1, title: 'ชื้นตลอดเวลา', desc: 'ผิวหนังเปียกชื้นตลอด' },
      { value: 2, title: 'ชื้นมาก', desc: 'ต้องเปลี่ยนผ้าปูทุก 8 ชม.' },
      { value: 3, title: 'ชื้นบางครั้ง', desc: 'ต้องเปลี่ยนผ้าปูทุก 12 ชม.' },
      { value: 4, title: 'ไม่ค่อยชื้น', desc: 'ผิวหนังแห้ง เปลี่ยนตามปกติ' },
    ],
  },
  activity: {
    label: 'กิจกรรม (Activity)', short: 'กิจกรรม',
    options: [
      { value: 1, title: 'นอนบนเตียงตลอด', desc: 'Bedfast' },
      { value: 2, title: 'นั่งบนเก้าอี้', desc: 'Chairfast' },
      { value: 3, title: 'เดินได้บางครั้ง', desc: 'Walks occasionally' },
      { value: 4, title: 'เดินได้บ่อย', desc: 'Walks frequently' },
    ],
  },
  mobility: {
    label: 'การเคลื่อนไหว (Mobility)', short: 'เคลื่อนไหว',
    options: [
      { value: 1, title: 'ไม่เคลื่อนไหวเลย', desc: 'Completely immobile' },
      { value: 2, title: 'จำกัดมาก', desc: 'Very limited' },
      { value: 3, title: 'จำกัดเล็กน้อย', desc: 'Slightly limited' },
      { value: 4, title: 'ไม่จำกัด', desc: 'No limitations' },
    ],
  },
  nutrition: {
    label: 'โภชนาการ (Nutrition)', short: 'โภชนาการ',
    options: [
      { value: 1, title: 'แย่มาก', desc: 'รับประทานได้น้อยกว่า 1/3 ของอาหาร' },
      { value: 2, title: 'ไม่เพียงพอ', desc: 'รับประทานได้น้อยกว่า 1/2' },
      { value: 3, title: 'เพียงพอ', desc: 'รับประทานได้มากกว่า 1/2' },
      { value: 4, title: 'ดีมาก', desc: 'รับประทานได้ทุกมื้อ' },
    ],
  },
  friction_shear: {
    label: 'แรงเสียดทาน (Friction & Shear)', short: 'เสียดทาน',
    options: [
      { value: 1, title: 'มีปัญหา', desc: 'ต้องช่วยเหลือมาก เลื่อนไถลบ่อย' },
      { value: 2, title: 'มีปัญหาเล็กน้อย', desc: 'เคลื่อนตัวได้บ้าง ต้องช่วยบ้าง' },
      { value: 3, title: 'ไม่มีปัญหา', desc: 'เคลื่อนตัวได้เอง' },
    ],
  },
};
const MIN_SCORE = 6;
const MAX_SCORE = 23;

type Risk = 'very_high' | 'high' | 'moderate' | 'mild' | 'no_risk';
const getRiskLevel = (score: number): Risk => {
  if (score <= 9) return 'very_high';
  if (score <= 12) return 'high';
  if (score <= 14) return 'moderate';
  if (score <= 18) return 'mild';
  return 'no_risk';
};

const riskConfig: Record<string, { label: string; color: string; textColor: string }> = {
  very_high: { label: 'Very High Risk (≤9)', color: 'red', textColor: 'text-red-700' },
  high: { label: 'High Risk (10-12)', color: 'volcano', textColor: 'text-orange-700' },
  moderate: { label: 'Moderate Risk (13-14)', color: 'orange', textColor: 'text-amber-700' },
  mild: { label: 'Mild Risk (15-18)', color: 'gold', textColor: 'text-yellow-700' },
  no_risk: { label: 'No Risk (19-23)', color: 'green', textColor: 'text-green-700' },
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
  { from: 6, to: 9, label: 'Very high', color: riskColorMap.very_high },
  { from: 10, to: 12, label: 'High', color: riskColorMap.high },
  { from: 13, to: 14, label: 'Moderate', color: riskColorMap.moderate },
  { from: 15, to: 18, label: 'Mild', color: riskColorMap.mild },
  { from: 19, to: 23, label: 'No risk', color: riskColorMap.no_risk },
];
/** สีป้ายคะแนนรายข้อ: 1 แดง · 2 ส้ม · 3 เหลืองอำพัน · 4 เขียว (คะแนนต่ำ = เสี่ยง) */
const ITEM_CHIP: Record<number, string> = {
  1: 'bg-red-100 text-red-700', 2: 'bg-orange-100 text-orange-700', 3: 'bg-amber-100 text-amber-700', 4: 'bg-emerald-100 text-emerald-700',
};

/* มาตรการมาตรฐานตามระดับ — กดเลือกแล้วเติมลงช่องมาตรการ (เก็บเป็นข้อความเหมือนเดิม แก้/พิมพ์เพิ่มเองได้) */
const IV: Record<Risk, string[]> = {
  very_high: ['พลิกตัวทุก 1-2 ชม.', 'ใช้ที่นอนลม/ที่นอนลดแรงกด', 'ดูแลผิวหนังให้สะอาดแห้ง', 'ประเมินโภชนาการและเสริมอาหาร', 'ปรึกษา Wound Care Nurse', 'ประเมินซ้ำทุกเวร'],
  high: ['พลิกตัวทุก 2 ชม.', 'ใช้ที่นอนลดแรงกด', 'ทาครีมบำรุงผิวหนัง', 'ดูแลโภชนาการ', 'ประเมินซ้ำทุกเวร'],
  moderate: ['พลิกตัวทุก 2-3 ชม.', 'ใช้หมอนรองจุดกดทับ', 'ดูแลผิวหนังให้ชุ่มชื้น', 'ส่งเสริมโภชนาการ', 'ประเมินซ้ำทุกวัน'],
  mild: ['พลิกตัวทุก 3-4 ชม.', 'ดูแลผิวหนังทั่วไป', 'ประเมินซ้ำทุกวัน'],
  no_risk: ['มาตรฐานการดูแลผิวหนังทั่วไป', 'ประเมินซ้ำทุกสัปดาห์หรือเมื่อสภาพเปลี่ยน'],
};
/** บรรทัดในช่องมาตรการ → ข้อความล้วน (ตัด • - * หน้าบรรทัด) */
const ivLine = (l: string) => l.replace(/^\s*[•\-*]\s*/, '').trim();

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
});
const sameSlot = (r: BradenRecord, at: Dayjs) => {
  const d = dayjs(r.record_datetime);
  return d.isSame(at, 'day') && (r.shift || shiftOfTime(d)) === shiftOfTime(at);
};
const latestInSlot = (rows: BradenRecord[], at: Dayjs) =>
  rows.filter(r => sameSlot(r, at)).sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix()).pop();

/** ปุ่มคำตอบขนาดใหญ่ (แทน radio เล็ก) วาง 2 คอลัมน์ให้ฟอร์มสั้นลง: คะแนนอยู่หน้า สีตามความเสี่ยงของคะแนนนั้น · ใช้เป็นลูกของ Form.Item */
function ScoreOptions({ value, onChange, options, id }: { value?: number; onChange?: (v: number) => void; options: BradenOption[]; id?: string }) {
  return (
    <div id={id} role="radiogroup" className="grid grid-cols-2 gap-1.5">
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
              <span className="block text-sm font-semibold">{o.title}</span>
              <span className={`block text-xs ${on ? 'text-white/85' : 'text-gray-500'}`}>{o.desc}</span>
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
  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as Partial<Record<BradenKey, number>> & { record_datetime?: Dayjs; interventions?: string };
  const answered = BRADEN_KEYS.filter(k => !!watched[k]).length;
  const complete = answered === BRADEN_KEYS.length;
  const liveScore = BRADEN_KEYS.reduce((sum, k) => sum + (Number(watched[k]) || 0), 0);
  const ivPicked = new Set((watched.interventions ?? '').split('\n').map(ivLine).filter(Boolean));
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;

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

  const onFinish = async (values: { record_datetime?: Dayjs; interventions?: string; nurse_name?: string } & Partial<Record<BradenKey, number>>) => {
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
    { title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 120, render: (v) => v ? <span className="whitespace-nowrap tabular-nums">{dayjs(v).format('DD/MM/YY HH:mm')}</span> : '-' },
    { title: 'เวร', dataIndex: 'shift', key: 'shift', width: 60, align: 'center', render: (v) => v ? <Tag color={shiftColor[v] || 'default'} className="m-0 text-xs">{v}</Tag> : '-' },
    {
      title: 'คะแนน', dataIndex: 'total_score', key: 'total_score', width: 70, align: 'center',
      render: (v) => <span className="font-bold text-lg">{v}</span>,
    },
    {
      title: 'ระดับ', dataIndex: 'risk_level', key: 'risk_level', width: 130, align: 'center',
      render: (v) => <Tag color={riskConfig[v]?.color} className="m-0 font-bold text-xs">{riskConfig[v]?.label?.split('(')[0]}</Tag>,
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
  /** คะแนนทุกค่า 6–23 สำหรับแถบระดับ */
  const scale = Array.from({ length: MAX_SCORE - MIN_SCORE + 1 }, (_, i) => MIN_SCORE + i);

  return (
    <div className={embedded ? 'font-sans @container' : 'bg-slate-50 min-h-screen font-sans'}>
      {!embedded && <Navbar />}
      <div className={embedded ? '' : 'p-4 max-w-7xl mx-auto'}>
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
            {/* Form - Left 2 cols */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 @container ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-violet-700'}`}>{editing ? 'แก้ไขการประเมิน Braden Scale' : 'ประเมิน Braden Scale'}</span>}>
              {editing && (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้การประเมิน <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> (เวร{editing.shift || shiftOfTime(dayjs(editing.record_datetime))}) · บันทึกจะทับรายการเดิม</span>}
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
                  <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}
                    extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก · ประเมินได้หลายครั้งต่อวัน (ฟอร์มปรอทแสดงครั้งล่าสุดของแต่ละเวร)</span>}>
                    <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ประเมิน" />
                  </Form.Item>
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
                            <span className="text-sm font-semibold leading-6">{item.label}</span>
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
                </section>

                {/* ── มาตรการ: กดเลือกตามระดับ + พิมพ์เพิ่มเอง ── */}
                <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="มาตรการที่ดำเนินการ">
                  <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiShieldCheckBold />} title="มาตรการที่ดำเนินการ"
                    right={ivPicked.size ? `${ivPicked.size} รายการ` : undefined} />
                  {complete ? (
                    <div className="mb-2.5">
                      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-teal-800">
                        มาตรการ {liveRiskCfg.label}
                        <button type="button" onClick={() => pickAllIv(IV[liveRisk])}
                          className="ml-auto cursor-pointer rounded px-1.5 py-0.5 text-xs font-semibold text-teal-700 hover:bg-teal-100">
                          เลือกทั้งหมด
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {IV[liveRisk].map(item => {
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
                  ) : (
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
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมิน'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ขวา: แนวโน้ม (กราฟเส้นคะแนนรวม + กราฟรายข้อ) และประวัติ (ตาราง แก้/ลบ/ดูลงนาม) */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiChartLineUpBold aria-hidden /> แนวโน้ม Braden Scale <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
              <ScoreTrendCharts points={trendPoints} zones={BRADEN_ZONES} min={MIN_SCORE} max={MAX_SCORE} totalTitle="คะแนนรวม" note="คะแนนต่ำ = เสี่ยงสูง"
                items={BRADEN_KEYS.map(k => ({ key: k, label: bradenItems[k].short, min: 1, max: bradenItems[k].options.length }))}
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
                        {BRADEN_KEYS.map(k => (
                          <div key={k} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${ITEM_CHIP[r[k]] ?? 'bg-gray-50 text-gray-500'}`}>
                            <span className="truncate">{bradenItems[k].short}</span>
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
