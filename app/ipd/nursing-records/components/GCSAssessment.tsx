'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert, Tooltip } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import SectionHead from '@/app/components/SectionHead';
import type { ColumnsType } from 'antd/es/table';
import Input from 'antd/es/input';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash } from 'react-icons/vsc';
import { PiBrainBold, PiListBulletsBold, PiChartLineUpBold, PiPencilSimpleBold, PiClockBold, PiEyeBold, PiCaretDownFill, PiNotePencilBold, PiCopyBold, PiPrinterBold } from 'react-icons/pi';
import ScoreTrendCharts from './ScoreTrendCharts';
import { ChoiceButtons, type Choice } from './formKit';
import type { PatientRow } from '@/app/lib/pdfFormHeader';
import { GCS_KEYS, GCS_SCALE, getGCSLevel, pupilText, type GcsKey } from './gcsData';

const { TextArea } = Input;
/* @react-pdf ทำงานเฉพาะเบราว์เซอร์ และโหลดเมื่อกดพิมพ์เท่านั้น */
const GCSPrintModal = dynamic(() => import('./GCSPrintModal'), { ssr: false });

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

interface GCSRecord extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  eye_opening: number;
  verbal_response: number;
  motor_response: number;
  total_score: number;
  level: string;
  pupil_left?: string;
  pupil_right?: string;
  pupil_reaction_left?: string;
  pupil_reaction_right?: string;
  additional_notes?: string;
  nurse_name?: string;
}


/** คะแนนต่ำ = แย่ → ป้ายคะแนนสีแดง ไล่ไปเขียวเมื่อคะแนนเต็ม */
const scoreTone = (v: number, max: number) => (v === max ? 'bg-emerald-100 text-emerald-700' : v === 1 ? 'bg-red-100 text-red-700' : v <= max / 2 ? 'bg-orange-100 text-orange-700' : 'bg-amber-100 text-amber-700');
const opt = (value: number, label: string, sub: string, max: number): Choice<number> => ({ value, label, sub, badge: value, badgeTone: scoreTone(value, max) });

const gcsItems: Record<GcsKey, { letter: string; label: string; short: string; max: number; options: Choice<number>[] }> = Object.fromEntries(
  GCS_KEYS.map(k => {
    const it = GCS_SCALE[k];
    return [k, { letter: it.letter, label: `${it.label} (${it.en})`, short: it.letter, max: it.max, options: it.options.map(o => opt(o.value, o.label, o.sub, it.max)) }];
  }),
) as Record<GcsKey, { letter: string; label: string; short: string; max: number; options: Choice<number>[] }>;

const gcsLevelConfig: Record<string, { label: string; color: string; textColor: string }> = {
  coma_deep: { label: 'Deep Coma (3)', color: 'red', textColor: 'text-red-700' },
  severe: { label: 'Severe (4-8)', color: 'volcano', textColor: 'text-red-700' },
  moderate: { label: 'Moderate (9-12)', color: 'orange', textColor: 'text-orange-700' },
  mild: { label: 'Mild (13-15)', color: 'green', textColor: 'text-green-700' },
};
/** สีกล่องผลตามระดับ (none = ยังเลือกไม่ครบ) */
const RISK_TONE: Record<string, { sec: string; head: string; num: string; cell: string }> = {
  coma_deep: { sec: 'border-red-200 bg-red-50/60', head: 'border-red-200 bg-red-100 text-red-800', num: 'text-red-700', cell: 'bg-red-500' },
  severe: { sec: 'border-red-200 bg-red-50/60', head: 'border-red-200 bg-red-100 text-red-800', num: 'text-red-700', cell: 'bg-red-400' },
  moderate: { sec: 'border-orange-200 bg-orange-50/60', head: 'border-orange-200 bg-orange-100 text-orange-800', num: 'text-orange-700', cell: 'bg-orange-300' },
  mild: { sec: 'border-emerald-200 bg-emerald-50/60', head: 'border-emerald-200 bg-emerald-100 text-emerald-800', num: 'text-emerald-700', cell: 'bg-emerald-400' },
  none: { sec: 'border-gray-200 bg-gray-50', head: 'border-gray-200 bg-gray-100 text-gray-600', num: 'text-gray-400', cell: 'bg-gray-300' },
};
const GCS_ZONES = [
  { from: 3, to: 8, label: 'Severe', color: '#dc2626' },
  { from: 9, to: 12, label: 'Moderate', color: '#ea580c' },
  { from: 13, to: 15, label: 'Mild', color: '#16a34a' },
];

const PUPIL_SIZES = ['1 mm', '2 mm', '3 mm', '4 mm', '5 mm', '6 mm', '7 mm', '8 mm', 'Pinpoint'];
const pupilSizeChoices: Choice<string>[] = PUPIL_SIZES.map(s => ({ value: s, label: s === 'Pinpoint' ? 'P' : s.replace(' mm', '') }));
const REACTIONS: Choice<string>[] = [
  { value: 'brisk', label: 'ไวปกติ', sub: 'Brisk', onTone: 'border-emerald-600 bg-emerald-600 text-white' },
  { value: 'sluggish', label: 'ช้า', sub: 'Sluggish', onTone: 'border-orange-500 bg-orange-500 text-white' },
  { value: 'fixed', label: 'ไม่หด', sub: 'Fixed', onTone: 'border-red-600 bg-red-600 text-white' },
];
/** ข้อความสำเร็จรูปของบันทึกเพิ่มเติม · กดเพื่อเติมต่อท้าย กดซ้ำเพื่อเอาออก (ข้อความที่พิมพ์เองไม่หาย) */
const NOTE_GROUPS: { title: string; items: string[] }[] = [
  { title: 'ประเมินไม่ได้', items: ['ใส่ท่อช่วยหายใจ ประเมิน V ไม่ได้ (VT)', 'ได้รับยาระงับประสาท (Sedation)', 'ตาบวม/ปิดตา ประเมิน E ไม่ได้ (EC)', 'ได้รับยาหย่อนกล้ามเนื้อ'] },
  { title: 'อาการ', items: ['ซึมลงจากเดิม', 'ปลุกตื่นง่าย', 'กระสับกระส่าย', 'มีอาการชัก', 'แขนขาอ่อนแรงซีกซ้าย', 'แขนขาอ่อนแรงซีกขวา', 'รูม่านตาไม่เท่ากัน', 'ปวดศีรษะ อาเจียน'] },
  { title: 'การดูแล', items: ['รายงานแพทย์แล้ว', 'จัดท่าศีรษะสูง 30°', 'เฝ้าระวัง neuro signs ทุก 1 ชม.', 'ดูแลความปลอดภัย ยกไม้กั้นเตียง'] },
];
const NOTE_SEP = ' · ';
/** เติม/เอาออกข้อความสำเร็จรูปในบันทึก แล้วเก็บกวาดตัวคั่นที่เหลือ */
const toggleNote = (cur: string | undefined, t: string) => {
  const text = (cur ?? '').trim();
  if (!text.includes(t)) return text ? `${text}${NOTE_SEP}${t}` : t;
  return text.replace(t, '').replace(/(\s*·\s*){2,}/g, NOTE_SEP).replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
};

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
/** ช่องเวลาบนฟอร์มปรอท (ช่องละ 4 ชม. เหมือนสัญญาณชีพ) */
const slotOf = (d: Dayjs) => Math.floor(d.hour() / 4);
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
const toFormValues = (r: GCSRecord | null, at: Dayjs) => ({
  record_datetime: r ? dayjs(r.record_datetime) : at,
  ...Object.fromEntries(GCS_KEYS.map(k => [k, r ? r[k] : undefined])),
  pupil_left: r?.pupil_left ?? undefined, pupil_right: r?.pupil_right ?? undefined,
  pupil_reaction_left: r?.pupil_reaction_left ?? undefined, pupil_reaction_right: r?.pupil_reaction_right ?? undefined,
  additional_notes: r?.additional_notes ?? undefined,
  nurse_name: r?.nurse_name || defaultNurse(),
});
const latestInSlot = (rows: GCSRecord[], at: Dayjs) => rows
  .filter(r => { const d = dayjs(r.record_datetime); return d.isSame(at, 'day') && slotOf(d) === slotOf(at); })
  .sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix()).pop();

/**
 * embedded = เปิดในลิ้นชักของฟอร์มปรอท (ไม่มี Navbar/หัวหน้า)
 * initialAt = เวลาของช่องที่คลิกมา — ช่องนั้นประเมินแล้ว เปิดรายการล่าสุดของช่องมาแก้
 * onSaved = ให้ฟอร์มปรอทโหลดใหม่หลังบันทึก/แก้/ลบ
 */
export default function GCSAssessment({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<GCSRecord[]>([]);
  const [editing, setEditing] = useState<GCSRecord | null>(null);
  /** ครั้งที่กำลังเปิดดูใบพิมพ์ */
  const [printing, setPrinting] = useState<GCSRecord | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  /* คะแนนรวมขึ้นเมื่อเลือกครบ E V M — ข้อที่ยังไม่เลือกไม่นับ (เดิมนับเป็นค่าสูงสุด หน้าจอขึ้น 15 ตั้งแต่ยังไม่ประเมิน) */
  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as Partial<Record<GcsKey, number>> & {
    record_datetime?: Dayjs; pupil_left?: string; pupil_right?: string; pupil_reaction_left?: string; pupil_reaction_right?: string; additional_notes?: string;
  };
  const answered = GCS_KEYS.filter(k => !!watched[k]).length;
  const complete = answered === 3;
  const liveScore = GCS_KEYS.reduce((s, k) => s + (Number(watched[k]) || 0), 0);
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<GCSRecord[]> => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/gcs/${an}`, { headers: getHeaders() });
      const rows: GCSRecord[] = res.data?.success ? (res.data.data || []) : [];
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
        const patientRes = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: getHeaders() });
        if (patientRes.data?.success && patientRes.data.data) {
          const p = Array.isArray(patientRes.data.data) ? patientRes.data.data[0] : patientRes.data.data;
          setPatient(p);
        }
        const rows = await fetchRecords();
        // เปิดจากช่องเวลาบนฟอร์มปรอท: ช่องนั้นประเมินแล้ว → เปิดรายการล่าสุดของช่องมาแก้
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

  const startEdit = (r: GCSRecord) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const startNew = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, initialAt ?? dayjs()));
  };
  /** รูม่านตาขวาเหมือนซ้าย (กรณีปกติ กดครั้งเดียว) */
  const copyLeftToRight = () => form.setFieldsValue({ pupil_right: form.getFieldValue('pupil_left'), pupil_reaction_right: form.getFieldValue('pupil_reaction_left') });

  const onFinish = async (values: Partial<Record<GcsKey, number>> & {
    record_datetime?: Dayjs; pupil_left?: string; pupil_right?: string; pupil_reaction_left?: string; pupil_reaction_right?: string;
    additional_notes?: string; nurse_name?: string;
  }) => {
    const totalScore = GCS_KEYS.reduce((s, k) => s + Number(values[k] ?? 0), 0);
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
        ...Object.fromEntries(GCS_KEYS.map(k => [k, Number(values[k])])),
        total_score: totalScore,
        level: getGCSLevel(totalScore),
        pupil_left: values.pupil_left || null,
        pupil_right: values.pupil_right || null,
        pupil_reaction_left: values.pupil_reaction_left || null,
        pupil_reaction_right: values.pupil_reaction_right || null,
        additional_notes: values.additional_notes || null,
        nurse_name: values.nurse_name || null,
      };
      if (editing) {
        const res = await withAmendReason(reason =>
          axios.put(`/api/v1/nursing-records/gcs/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/gcs', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขการประเมินสำเร็จ' : 'บันทึกการประเมินสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      if (embedded) {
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
      const res = await deleteWithReason(`/api/v1/nursing-records/gcs/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      if (editing?.id === id) startNew();
      await fetchRecords();
      onSaved?.();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const liveLevel = getGCSLevel(liveScore);
  const liveCfg = gcsLevelConfig[liveLevel];
  const tone = RISK_TONE[complete ? liveLevel : 'none'];
  const sortedRecords = [...records].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix());
  const latestRecord = sortedRecords[0];
  const trendPoints = records.map(r => ({
    id: r.id, at: r.record_datetime, shift: r.shift, total: r.total_score, nurse: r.nurse_name,
    items: { eye_opening: r.eye_opening, verbal_response: r.verbal_response, motor_response: r.motor_response },
  }));

  const columns: ColumnsType<GCSRecord> = [
    /* คอลัมน์ขวากว้าง 2/5: เวรรวมใต้วันที่ · ชื่อพยาบาลแสดงเฉพาะจอกว้างมาก (ดูได้ในแถวที่กางออก) */
    {
      title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 108,
      render: (v, r) => v ? (
        <span className="text-xs leading-tight">
          <span className="block whitespace-nowrap tabular-nums text-sm">{dayjs(v).format('DD/MM/YY HH:mm')}</span>
          <span className="text-gray-500">เวร{r.shift || shiftOfTime(dayjs(v))}</span>
        </span>
      ) : '-',
    },
    {
      title: 'GCS', key: 'total', width: 112, align: 'center',
      render: (_, r) => <span className="whitespace-nowrap tabular-nums"><span className="text-xs text-gray-500">E{r.eye_opening}V{r.verbal_response}M{r.motor_response} = </span><b className={`text-base ${gcsLevelConfig[r.level]?.textColor ?? ''}`}>{r.total_score}</b></span>,
    },
    {
      title: 'Pupil L / R', key: 'pupils', width: 110, align: 'center',
      render: (_, r) => <span className={`whitespace-nowrap text-xs ${r.pupil_reaction_left === 'fixed' || r.pupil_reaction_right === 'fixed' ? 'font-bold text-red-700' : ''}`}>{pupilText(r.pupil_left, r.pupil_reaction_left)} / {pupilText(r.pupil_right, r.pupil_reaction_right)}</span>,
    },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 110, ellipsis: true, responsive: ['xxl'] },
    {
      title: '', key: 'action', width: 92, align: 'center',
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
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';
  const scale = Array.from({ length: 13 }, (_, i) => 3 + i);

  /** กล่องรูม่านตาข้างเดียว: ขนาด (ปุ่มเล็ก 9 ค่า) + ปฏิกิริยา */
  const pupilSide = (side: 'left' | 'right', title: string) => (
    <div className="min-w-0 rounded-lg border border-sky-100 bg-white p-2.5">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
        {title}
        <span className="ml-auto text-xs font-bold text-sky-800">{pupilText(watched[`pupil_${side}`], watched[`pupil_reaction_${side}`])}</span>
      </div>
      <Form.Item name={`pupil_${side}`} className="mb-2!">
        <ChoiceButtons<string> options={pupilSizeChoices} cols={5} size="sm" allowClear onTone="border-sky-600 bg-sky-600 text-white" />
      </Form.Item>
      <Form.Item name={`pupil_reaction_${side}`}>
        <ChoiceButtons<string> options={REACTIONS} cols={3} size="sm" allowClear />
      </Form.Item>
    </div>
  );

  return (
    <div className={embedded ? 'font-sans @container' : 'bg-slate-50 min-h-screen font-sans'}>
      {!embedded && <Navbar />}
      <div className={embedded ? '' : 'p-4 max-w-7xl mx-auto'}>
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiBrainBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบประเมินระดับความรู้สึกตัว (Glasgow Coma Scale)</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="text-white/90 text-sm font-semibold">{patientName}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bed || patient?.bedno || '-'}</span>
                <span className="text-white/70 text-xs">Admit: {formattedAdmitDate}</span>
              </div>
            </div>
          </div>
          {latestRecord && (
            <div className={`rounded-lg px-4 py-1.5 text-center ${latestRecord.total_score <= 8 ? 'bg-red-500/30' : latestRecord.total_score <= 12 ? 'bg-orange-400/30' : 'bg-green-500/30'}`}>
              <div className="text-white/70 text-xs">ล่าสุด</div>
              <div className="text-white font-bold text-lg">E{latestRecord.eye_opening}V{latestRecord.verbal_response}M{latestRecord.motor_response} = {latestRecord.total_score}</div>
            </div>
          )}
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <div className={embedded ? 'grid grid-cols-1 items-start gap-4 @3xl:grid-cols-5' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-5'}>
            {/* ── ฟอร์ม (กว้าง 3/5 แบบหน้า Braden) ── */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 @container ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-indigo-700'}`}>{editing ? 'แก้ไขการประเมิน GCS' : 'ประเมิน Glasgow Coma Scale'}</span>}>
              {editing && (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้การประเมิน <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ประเมินโดย {editing.nurse_name || '-'}</span>}
                  action={<Button size="small" onClick={startNew}>ลงครั้งใหม่</Button>} />
              )}
              <Form form={form} layout="vertical" onFinish={onFinish}
                initialValues={toFormValues(editing, initialAt ?? dayjs())}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">

                {/* เวลา + ผล: เห็นคะแนนตั้งแต่บนสุดขณะเลือก E V M */}
                <div className="mb-3 grid grid-cols-1 items-stretch gap-3 @2xl:grid-cols-5 [&>section]:mb-0!">
                  <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 @2xl:col-span-2" aria-label="เวลาที่ประเมิน">
                    <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ประเมิน"
                      right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                    <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}
                      extra={<span className="text-xs">ฟอร์มปรอทแสดงครั้งล่าสุดของแต่ละช่องเวลา (ช่องละ 4 ชม.)</span>}>
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ประเมิน" />
                    </Form.Item>
                  </section>

                  <section className={`rounded-xl border p-3 @2xl:col-span-3 ${tone.sec}`} aria-label="ผลการประเมิน" aria-live="polite">
                    <SectionHead className={tone.head} icon={<PiBrainBold />} title="ผลการประเมิน"
                      right={complete ? liveCfg.label : `ยังขาด ${3 - answered} ข้อ`} />
                    <div className="flex items-center gap-4">
                      <div className="w-24 shrink-0 text-center">
                        <div className={`text-4xl font-bold leading-none tabular-nums ${tone.num}`}>{complete ? liveScore : '–'}</div>
                        <div className="mt-1 text-xs text-gray-500 tabular-nums">{complete ? `E${watched.eye_opening}V${watched.verbal_response}M${watched.motor_response}` : 'คะแนน'}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex gap-px">
                          {scale.map(n => (
                            <div key={n} className="relative flex-1">
                              <div className="h-4">{complete && n === liveScore && <PiCaretDownFill className="absolute left-1/2 top-0 -translate-x-1/2 text-base text-gray-700" aria-hidden />}</div>
                              <div className={`h-2.5 ${RISK_TONE[getGCSLevel(n)].cell} ${n === 3 ? 'rounded-l-full' : ''} ${n === 15 ? 'rounded-r-full' : ''} ${complete && n !== liveScore ? 'opacity-60' : ''}`} />
                              <div className="mt-1 h-4 text-center text-[11px] tabular-nums text-gray-500">{[3, 8, 12, 15].includes(n) ? n : ''}</div>
                            </div>
                          ))}
                        </div>
                        {!complete && <div className="text-xs text-gray-500">เลือก E V M ให้ครบก่อน จึงจะคิดคะแนน</div>}
                        {complete && latestRecord && !editing && (
                          <div className="text-xs text-gray-600">
                            ครั้งก่อน {latestRecord.total_score} ({dayjs(latestRecord.record_datetime).format('DD/MM HH:mm')})
                            {liveScore !== latestRecord.total_score && (
                              <b className={liveScore < latestRecord.total_score ? 'ml-1 text-red-700' : 'ml-1 text-emerald-700'}>
                                {liveScore < latestRecord.total_score ? `ลดลง ${latestRecord.total_score - liveScore}` : `เพิ่มขึ้น ${liveScore - latestRecord.total_score}`}
                              </b>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </div>

                {/* E V M: 3 คอลัมน์เมื่อกว้างพอ · ตัวเลือกเรียงลงตามคะแนน */}
                <section className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3" aria-label="Glasgow Coma Scale">
                  <SectionHead className="border-indigo-200 bg-indigo-100 text-indigo-800" icon={<PiBrainBold />} title="Glasgow Coma Scale"
                    right={`เลือกแล้ว ${answered}/3`} />
                  <div className="grid grid-cols-1 gap-2 @2xl:grid-cols-3">
                    {GCS_KEYS.map(key => {
                      const item = gcsItems[key];
                      const v = watched[key];
                      return (
                        <div key={key} className="rounded-lg border border-indigo-100 bg-white p-2.5 @container">
                          <div className="mb-2 flex items-center gap-2">
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${v ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-700'}`}>{item.letter}</span>
                            <span className="min-w-0 text-sm font-semibold leading-tight">{item.label.split(' (')[0]}<span className="block text-[11px] font-normal text-gray-500">{item.label.match(/\((.*)\)/)?.[1]}</span></span>
                            <span className={`ml-auto rounded-md px-1.5 text-sm font-bold tabular-nums leading-6 ${v ? scoreTone(v, item.max) : 'text-gray-400'}`}>{v ? `${item.letter}${v}` : '–'}</span>
                          </div>
                          <Form.Item name={key} rules={[{ required: true, message: `กรุณาเลือก ${item.letter}` }]}>
                            <ChoiceButtons<number> options={item.options} cols={12} size="sm" />
                          </Form.Item>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="รูม่านตา">
                  <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiEyeBold />} title="รูม่านตา (Pupils)"
                    right={<button type="button" onClick={copyLeftToRight} className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-sky-200/60"><PiCopyBold aria-hidden /> ขวาเท่าซ้าย</button>} />
                  <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
                    {pupilSide('left', 'ซ้าย (L)')}
                    {pupilSide('right', 'ขวา (R)')}
                  </div>
                  <div className="mt-1.5 text-xs text-gray-500">ตัวเลข = ขนาด mm · P = Pinpoint · กดซ้ำเพื่อล้าง</div>
                </section>

                <section className="mb-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3" aria-label="บันทึกเพิ่มเติม">
                  <SectionHead className="border-gray-200 bg-gray-100 text-gray-700" icon={<PiNotePencilBold />} title="บันทึกเพิ่มเติม" />
                  <div className="grid grid-cols-1 gap-2 @2xl:grid-cols-3">
                    <div className="@2xl:col-span-2">
                      <Form.Item name="additional_notes">
                        <TextArea autoSize={{ minRows: 2, maxRows: 8 }} placeholder="กดตัวเลือกด้านล่าง หรือพิมพ์เอง เช่น อาการชัก แขนขาอ่อนแรงข้างใด..." />
                      </Form.Item>
                      <div className="mt-2 space-y-1.5">
                        {NOTE_GROUPS.map(g => (
                          <div key={g.title} className="flex items-start gap-1.5">
                            <span className="w-16 shrink-0 pt-0.5 text-[11px] font-semibold text-gray-500">{g.title}</span>
                            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                            {g.items.map(t => {
                              const on = (watched.additional_notes ?? '').includes(t);
                              return (
                                <button key={t} type="button" aria-pressed={on}
                                  onClick={() => form.setFieldValue('additional_notes', toggleNote(form.getFieldValue('additional_notes'), t))}
                                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 hover:bg-indigo-50'}`}>
                                  {on ? '✓ ' : '+ '}{t}
                                </button>
                              );
                            })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <Form.Item label="พยาบาลผู้ประเมิน" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ">
                      <Input disabled />
                    </Form.Item>
                  </div>
                </section>

                <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
                  <div className="text-xs text-center mb-1.5 font-semibold text-gray-600">{complete ? `GCS ${liveScore} (E${watched.eye_opening}V${watched.verbal_response}M${watched.motor_response}) · ${liveCfg.label}` : `เลือกแล้ว ${answered}/3 — คะแนนจะขึ้นเมื่อเลือกครบ E V M`}</div>
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมิน'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ── แนวโน้ม + ประวัติ ── */}
            <div className={`min-w-0 space-y-4 ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}>
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiChartLineUpBold aria-hidden /> แนวโน้ม GCS <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
                {records.length > 0 ? (
                  <ScoreTrendCharts points={trendPoints} zones={GCS_ZONES} min={3} max={15} totalTitle="GCS รวม"
                    /* กราฟรายข้อมีประโยชน์เมื่อมีอย่างน้อย 2 ครั้ง */
                    items={records.length >= 2 ? GCS_KEYS.map(k => ({ key: k, label: gcsItems[k].label.split(' (')[0], min: 1, max: gcsItems[k].max })) : []}
                    onPick={id => { const r = records.find(x => x.id === id); if (r) startEdit(r); }} selectedId={editing?.id ?? null} />
                ) : (
                  <div className="py-8 text-center text-sm text-gray-500">ยังไม่มีการประเมิน GCS</div>
                )}
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการประเมิน <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
                <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                  pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 420 }} locale={{ emptyText: 'ยังไม่มีการประเมิน' }}
                  rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                  expandable={{
                    expandedRowRender: r => (
                      <div className="space-y-1 text-xs text-gray-700">
                        <div className="whitespace-pre-line"><span className="font-bold">บันทึก: </span>{r.additional_notes || '-'}</div>
                        <div className="flex justify-end"><SignatureLine rec={r} table="assessments" id={r.id} label="ประเมินโดย" /></div>
                      </div>
                    ),
                  }}
                  className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-50! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!" />
              </Card>
            </div>
          </div>
        )}
      </div>
      {printing && (
        <GCSPrintModal open onClose={() => setPrinting(null)} rec={printing}
          printedBy={defaultNurse() || '-'}
          an={an} patient={patient as unknown as PatientRow | null}
          followUps={[...records].filter(x => dayjs(x.record_datetime).isAfter(dayjs(printing.record_datetime)))
            .sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix())} />
      )}
    </div>
  );
}
