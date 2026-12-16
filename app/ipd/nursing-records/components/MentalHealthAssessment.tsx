'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert } from 'antd';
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
import {
  PiSmileySadBold, PiListBulletsBold, PiChartLineUpBold, PiPencilSimpleBold, PiClockBold, PiCaretDownFill, PiNotePencilBold,
  PiClipboardTextBold, PiChatCircleDotsBold, PiFirstAidKitBold, PiWarningOctagonBold, PiArrowRightBold, PiLightbulbBold,
} from 'react-icons/pi';
import ScoreTrendCharts from './ScoreTrendCharts';
import { ChoiceButtons, type Choice } from './formKit';
import { MH_QUESTIONS, type MhQuestion } from './chartLabels';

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

const Q_KEYS = ['q1_score', 'q2_score', 'q3_score', 'q4_score', 'q5_score', 'q6_score', 'q7_score', 'q8_score', 'q9_score'] as const;
type QKey = typeof Q_KEYS[number];

interface MentalHealthRecord extends SignatureMeta, Partial<Record<QKey, number>> {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  assessment_tool: string;
  total_score: number;
  risk_level: string;
  mood?: string;
  sleep_pattern?: string;
  appetite?: string;
  social_interaction?: string;
  interventions?: string;
  referral?: string;
  nurse_name?: string;
}

type Tool = 'ST-5' | '2Q' | '9Q';

/* ป้ายคะแนนของตัวเลือก: 0 เขียว ไล่ไปแดงเมื่อคะแนนสูง (คะแนนสูง = มีปัญหามาก) */
const YES_NO: Choice<number>[] = [
  { value: 0, label: 'ไม่มี', badge: 0, badgeTone: 'bg-emerald-100 text-emerald-700', onTone: 'border-emerald-600 bg-emerald-600 text-white' },
  { value: 1, label: 'มี', badge: 1, badgeTone: 'bg-red-100 text-red-700', onTone: 'border-red-600 bg-red-600 text-white' },
];
const NINE_Q_OPTIONS: Choice<number>[] = [
  { value: 0, label: 'ไม่เลย', badge: 0, badgeTone: 'bg-emerald-100 text-emerald-700' },
  { value: 1, label: 'เป็นบางวัน', sub: '1–7 วัน', badge: 1, badgeTone: 'bg-amber-100 text-amber-700' },
  { value: 2, label: 'เป็นบ่อย', sub: 'มากกว่า 7 วัน', badge: 2, badgeTone: 'bg-orange-100 text-orange-700' },
  { value: 3, label: 'เป็นทุกวัน', badge: 3, badgeTone: 'bg-red-100 text-red-700' },
];

interface Question extends MhQuestion { key: QKey }
/* คำถามอยู่ที่ chartLabels (ใช้ร่วมกับใบพิมพ์เวชระเบียน) · เนื้อหา/การให้คะแนนเดิมทุกข้อ */
const qs = (t: Tool): Question[] => MH_QUESTIONS[t].map((q, i) => ({ ...q, key: Q_KEYS[i] }));
const TOOLS: Record<Tool, { title: string; sub: string; max: number; options: Choice<number>[]; questions: Question[] }> = {
  'ST-5': {
    title: 'ST-5', sub: 'Suicidal Tendency', max: 5, options: YES_NO,
    questions: qs('ST-5'),
  },
  '2Q': {
    title: '2Q', sub: 'คัดกรองซึมเศร้า', max: 2, options: YES_NO,
    questions: qs('2Q'),
  },
  '9Q': {
    title: '9Q', sub: 'ประเมินซึมเศร้า (PHQ-9)', max: 27, options: NINE_Q_OPTIONS,
    questions: qs('9Q'),
  },
};
const TOOL_CHOICES: Choice<Tool>[] = (Object.keys(TOOLS) as Tool[]).map(t => ({
  value: t, label: TOOLS[t].title, sub: `${TOOLS[t].sub} · ${TOOLS[t].questions.length} ข้อ`,
}));

const getRiskLevel = (score: number, tool: string): string => {
  if (tool === 'ST-5') {
    if (score === 0) return 'no_risk';
    if (score <= 2) return 'low';
    if (score <= 4) return 'moderate';
    return 'high';
  }
  if (tool === '2Q') return score >= 1 ? 'positive' : 'negative';
  // 9Q (PHQ-9)
  if (score <= 6) return 'no_depression';
  if (score <= 12) return 'mild';
  if (score <= 18) return 'moderate';
  return 'severe';
};

/** ระดับ → ป้าย + สีกล่องผล (สีเขียน class เต็มให้ Tailwind หาเจอ · ไม่ใส่ dark: globals.css สลับให้แล้ว) */
type Tone = 'green' | 'gold' | 'orange' | 'red';
const riskConfig: Record<string, { label: string; color: string; tone: Tone }> = {
  no_risk: { label: 'ไม่มีความเสี่ยง', color: 'green', tone: 'green' },
  low: { label: 'ความเสี่ยงต่ำ', color: 'gold', tone: 'gold' },
  moderate: { label: 'ความเสี่ยงปานกลาง', color: 'orange', tone: 'orange' },
  high: { label: 'ความเสี่ยงสูง', color: 'red', tone: 'red' },
  negative: { label: 'ผลลบ (Negative)', color: 'green', tone: 'green' },
  positive: { label: 'ผลบวก (Positive)', color: 'red', tone: 'red' },
  no_depression: { label: 'ไม่มีอาการ (0-6)', color: 'green', tone: 'green' },
  mild: { label: 'เล็กน้อย (7-12)', color: 'gold', tone: 'gold' },
  severe: { label: 'รุนแรง (19-27)', color: 'red', tone: 'red' },
};
/* ระดับ moderate ใช้ร่วมกันระหว่าง ST-5 กับ 9Q — 9Q แสดงช่วงคะแนนของตัวเอง */
const levelLabel = (level: string, tool: string) => (tool === '9Q' && level === 'moderate' ? 'ปานกลาง (13-18)' : riskConfig[level]?.label ?? level);
const TONE: Record<Tone | 'none', { sec: string; head: string; num: string; cell: string }> = {
  green: { sec: 'border-emerald-200 bg-emerald-50/60', head: 'border-emerald-200 bg-emerald-100 text-emerald-800', num: 'text-emerald-700', cell: 'bg-emerald-400' },
  gold: { sec: 'border-yellow-200 bg-yellow-50/60', head: 'border-yellow-200 bg-yellow-100 text-yellow-800', num: 'text-yellow-700', cell: 'bg-yellow-400' },
  orange: { sec: 'border-orange-200 bg-orange-50/60', head: 'border-orange-200 bg-orange-100 text-orange-800', num: 'text-orange-700', cell: 'bg-orange-400' },
  red: { sec: 'border-red-200 bg-red-50/60', head: 'border-red-200 bg-red-100 text-red-800', num: 'text-red-700', cell: 'bg-red-500' },
  none: { sec: 'border-gray-200 bg-gray-50', head: 'border-gray-200 bg-gray-100 text-gray-600', num: 'text-gray-400', cell: 'bg-gray-300' },
};
const ZONE_HEX: Record<Tone, string> = { green: '#16a34a', gold: '#ca8a04', orange: '#ea580c', red: '#dc2626' };
/** โซนของกราฟแนวโน้ม ตามเกณฑ์ของแต่ละเครื่องมือ */
const ZONES: Record<Tool, { from: number; to: number; label: string; color: string }[]> = {
  'ST-5': [
    { from: 0, to: 0, label: 'ไม่มี', color: ZONE_HEX.green }, { from: 1, to: 2, label: 'ต่ำ', color: ZONE_HEX.gold },
    { from: 3, to: 4, label: 'ปานกลาง', color: ZONE_HEX.orange }, { from: 5, to: 5, label: 'สูง', color: ZONE_HEX.red },
  ],
  '2Q': [{ from: 0, to: 0, label: 'ลบ', color: ZONE_HEX.green }, { from: 1, to: 2, label: 'บวก', color: ZONE_HEX.red }],
  '9Q': [
    { from: 0, to: 6, label: 'ไม่มี', color: ZONE_HEX.green }, { from: 7, to: 12, label: 'เล็กน้อย', color: ZONE_HEX.gold },
    { from: 13, to: 18, label: 'ปานกลาง', color: ZONE_HEX.orange }, { from: 19, to: 27, label: 'รุนแรง', color: ZONE_HEX.red },
  ],
};

const MOODS = ['สงบ ปกติ', 'วิตกกังวล', 'เศร้า หดหู่', 'โกรธ หงุดหงิด', 'กลัว', 'สับสน', 'เฉยเมย ไม่สนใจ', 'อื่นๆ'];
const MOOD_CHOICES: Choice<string>[] = MOODS.map(m => ({ value: m, label: m }));

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
const isTool = (t: unknown): t is Tool => t === 'ST-5' || t === '2Q' || t === '9Q';

type FormValues = Partial<Record<QKey, number>> & {
  record_datetime?: Dayjs; assessment_tool?: Tool; mood?: string; sleep_pattern?: string; appetite?: string;
  social_interaction?: string; interventions?: string; referral?: string; nurse_name?: string;
};
/**
 * ขั้นต่อไปที่แนะนำจากผลครั้งล่าสุด (แนะนำเท่านั้น ไม่บังคับ):
 * 2Q ผลบวก → 9Q · 9Q ตั้งแต่ 7 คะแนน → ST-5 ประเมินความเสี่ยงฆ่าตัวตาย
 */
const nextStep = (last?: MentalHealthRecord | null): { tool: Tool; why: string } | null => {
  if (!last) return null;
  if (last.assessment_tool === '2Q' && last.risk_level === 'positive') return { tool: '9Q', why: '2Q ครั้งล่าสุดผลบวก' };
  if (last.assessment_tool === '9Q' && last.total_score >= 7) return { tool: 'ST-5', why: `9Q ครั้งล่าสุด ${last.total_score} คะแนน` };
  return null;
};

const toFormValues = (r: MentalHealthRecord | null, tool: Tool): FormValues => {
  const t = r && isTool(r.assessment_tool) ? r.assessment_tool : tool;
  return {
    record_datetime: r ? dayjs(r.record_datetime) : dayjs(),
    assessment_tool: t,
    ...Object.fromEntries(TOOLS[t].questions.map(q => [q.key, r ? r[q.key] ?? undefined : undefined])),
    mood: r?.mood ?? undefined,
    sleep_pattern: r?.sleep_pattern ?? undefined,
    appetite: r?.appetite ?? undefined,
    social_interaction: r?.social_interaction ?? undefined,
    interventions: r?.interventions ?? undefined,
    referral: r?.referral ?? undefined,
    nurse_name: r?.nurse_name || defaultNurse(),
  };
};

/**
 * แบบประเมินสุขภาพจิต / ความวิตกกังวล (ST-5 · 2Q · 9Q)
 * embedded = ฝังใน Workspace แบบประเมิน (ไม่มี Navbar/หัวหน้า จัดคอลัมน์ตามความกว้างกล่อง)
 * onSaved = แจ้งผู้เรียกให้โหลดผลล่าสุดใหม่หลังบันทึก/แก้/ลบ
 */
export default function MentalHealthAssessment({ an, embedded = false, onSaved }: {
  an: string;
  embedded?: boolean;
  onSaved?: () => void;
}) {
  const [form] = Form.useForm<FormValues>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<MentalHealthRecord[]>([]);
  /** รายการที่กำลังแก้ (null = ประเมินครั้งใหม่) */
  const [editing, setEditing] = useState<MentalHealthRecord | null>(null);
  /** เครื่องมือเริ่มต้นตอนเปิดหน้า: ตามขั้นที่แนะนำ ไม่มีก็ตามครั้งล่าสุด */
  const [initialTool, setInitialTool] = useState<Tool>('ST-5');
  const formTop = useRef<HTMLSpanElement>(null);

  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as FormValues;
  const tool: Tool = isTool(watched.assessment_tool) ? watched.assessment_tool : 'ST-5';
  const def = TOOLS[tool];
  const answered = def.questions.filter(q => watched[q.key] !== undefined && watched[q.key] !== null).length;
  const complete = answered === def.questions.length;
  const liveScore = def.questions.reduce((s, q) => s + (Number(watched[q.key]) || 0), 0);
  const liveLevel = getRiskLevel(liveScore, tool);
  const tone = TONE[complete ? riskConfig[liveLevel]?.tone ?? 'green' : 'none'];
  const selfHarmYes = def.questions.some(q => q.selfHarm && Number(watched[q.key]) > 0);
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<MentalHealthRecord[]> => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/mental-health/${an}`, { headers: getHeaders() });
      const rows: MentalHealthRecord[] = res.data?.success ? (res.data.data || []) : [];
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
        const last = [...rows].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix())[0];
        const t = nextStep(last)?.tool ?? (last && isTool(last.assessment_tool) ? last.assessment_tool : undefined);
        if (t) setInitialTool(t);
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords]);

  const startEdit = (r: MentalHealthRecord) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, tool));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const startNew = (nextTool: Tool = tool) => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, nextTool));
  };

  const onFinish = async (values: FormValues) => {
    const t: Tool = isTool(values.assessment_tool) ? values.assessment_tool : 'ST-5';
    const questions = TOOLS[t].questions;
    const totalScore = questions.reduce((s, q) => s + (Number(values[q.key]) || 0), 0);
    const riskLevel = getRiskLevel(totalScore, t);
    const at = values.record_datetime ? dayjs(values.record_datetime) : dayjs();
    setSaving(true);
    try {
      const headers = getHeaders();
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at),
        assessment_tool: t,
        /* ข้อที่ไม่อยู่ในเครื่องมือนี้เก็บเป็น 0 เหมือนเดิม */
        ...Object.fromEntries(Q_KEYS.map(k => [k, Number(values[k]) || 0])),
        total_score: totalScore,
        risk_level: riskLevel,
        mood: values.mood || null,
        sleep_pattern: values.sleep_pattern || null,
        appetite: values.appetite || null,
        social_interaction: values.social_interaction || null,
        interventions: values.interventions || null,
        referral: values.referral || null,
        nurse_name: values.nurse_name || null,
      };
      if (editing) {
        const res = await withAmendReason(reason =>
          axios.put(`/api/v1/nursing-records/mental-health/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/mental-health', payload, { headers });
      /* 2Q ผลบวก → เตรียม 9Q · 9Q ≥ 7 → เตรียม ST-5 (เปลี่ยนเครื่องมือเองได้) */
      const next = editing ? null : nextStep({ assessment_tool: t, risk_level: riskLevel, total_score: totalScore } as MentalHealthRecord);
      Swal.fire({
        icon: 'success', title: 'สำเร็จ',
        text: editing ? 'แก้ไขการประเมินสำเร็จ' : next ? `บันทึก ${t} แล้ว (${levelLabel(riskLevel, t)}) — เปิดแบบ ${next.tool} ให้ประเมินต่อ` : 'บันทึกการประเมินสำเร็จ',
        confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง',
      });
      await fetchRecords();
      startNew(next?.tool ?? t);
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
      const res = await deleteWithReason(`/api/v1/nursing-records/mental-health/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      if (editing?.id === id) startNew();
      await fetchRecords();
      onSaved?.();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sortedRecords = [...records].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix());
  const latestRecord = sortedRecords[0];
  const latestBy = (t: Tool) => sortedRecords.find(r => r.assessment_tool === t);
  const countBy = (t: Tool) => records.filter(r => r.assessment_tool === t).length;
  /** ขั้นต่อไปจากผลครั้งล่าสุด · liveNext = ขั้นต่อไปถ้าบันทึกผลที่กำลังกรอก */
  const suggest = nextStep(latestRecord);
  const liveNext = complete ? nextStep({ assessment_tool: tool, risk_level: liveLevel, total_score: liveScore } as MentalHealthRecord) : null;
  /* กราฟแนวโน้มแยกตามเครื่องมือ (คะแนนเต็มต่างกัน รวมกราฟเดียวอ่านผิด) */
  const toolRecords = records.filter(r => r.assessment_tool === tool);
  const trendPoints = toolRecords.map(r => ({
    id: r.id, at: r.record_datetime, shift: r.shift, total: r.total_score, nurse: r.nurse_name,
    items: Object.fromEntries(def.questions.map(q => [q.key, Number(r[q.key] ?? 0)])),
  }));
  const scale = Array.from({ length: def.max + 1 }, (_, i) => i);

  const columns: ColumnsType<MentalHealthRecord> = [
    /* คอลัมน์ขวากว้าง 2/5 ของหน้า: เวรรวมไว้ใต้วันที่ · อารมณ์/พยาบาลแสดงเฉพาะจอกว้างมาก (ดูได้ในแถวที่กางออก) */
    {
      title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 108,
      render: (v, r) => v ? (
        <span className="text-xs leading-tight">
          <span className="block whitespace-nowrap tabular-nums text-sm">{dayjs(v).format('DD/MM/YY HH:mm')}</span>
          {r.shift && <span className="text-gray-500">เวร{r.shift}</span>}
        </span>
      ) : '-',
    },
    { title: 'เครื่องมือ', dataIndex: 'assessment_tool', key: 'assessment_tool', width: 62, align: 'center' },
    { title: 'คะแนน', dataIndex: 'total_score', key: 'total_score', width: 56, align: 'center', render: (v) => <b className="text-base tabular-nums">{v}</b> },
    {
      title: 'ผล', key: 'risk_level', width: 124,
      render: (_, r) => <Tag color={riskConfig[r.risk_level]?.color || 'default'} className="m-0 whitespace-normal text-xs font-bold">{levelLabel(r.risk_level, r.assessment_tool)}</Tag>,
    },
    { title: 'อารมณ์', dataIndex: 'mood', key: 'mood', width: 100, ellipsis: true, responsive: ['xxl'] },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 110, ellipsis: true, responsive: ['xxl'] },
    {
      title: '', key: 'action', width: 64, align: 'center',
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
        {/* Header (ใน Workspace ใช้หัวของ Workspace แทน) */}
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiSmileySadBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบประเมินสุขภาพจิต/ความวิตกกังวล</h1>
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
            <div className={`rounded-lg px-4 py-1.5 text-center ${riskConfig[latestRecord.risk_level]?.tone === 'red' ? 'bg-red-500/30' : riskConfig[latestRecord.risk_level]?.tone === 'orange' ? 'bg-orange-400/30' : 'bg-green-500/30'}`}>
              <div className="text-white/70 text-xs">ล่าสุด ({latestRecord.assessment_tool})</div>
              <div className="text-white font-bold text-lg">{latestRecord.total_score} คะแนน</div>
            </div>
          )}
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <div className={embedded ? 'grid grid-cols-1 items-start gap-4 @3xl:grid-cols-5' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-5'}>
            {/* ── ฟอร์ม (กว้าง 3/5 แบบหน้า Braden) ── */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 @container ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-teal-700'}`}>{editing ? `แก้ไขการประเมิน ${editing.assessment_tool}` : 'ประเมินสุขภาพจิต'}</span>}>
              {editing && (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้การประเมิน <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ประเมินโดย {editing.nurse_name || '-'}</span>}
                  action={<Button size="small" onClick={() => startNew()}>ประเมินครั้งใหม่</Button>} />
              )}
              <Form form={form} layout="vertical" onFinish={onFinish}
                initialValues={toFormValues(null, initialTool)}
                /* เปลี่ยนเครื่องมือ = ชุดคำถามใหม่ ล้างคำตอบเดิม (คะแนนคนละเกณฑ์) */
                onValuesChange={(changed: FormValues) => {
                  if (changed.assessment_tool) form.resetFields([...Q_KEYS]);
                }}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">

                {/* เวลา + เครื่องมือ: เคียงกันเมื่อกว้างพอ */}
                <div className="mb-3 grid grid-cols-1 items-stretch gap-3 @2xl:grid-cols-5 [&>section]:mb-0!">
                  <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 @2xl:col-span-2" aria-label="เวลาที่ประเมิน">
                    <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ประเมิน"
                      right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                    <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}
                      extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก</span>}>
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ประเมิน" />
                    </Form.Item>
                  </section>

                  <section className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 @2xl:col-span-3" aria-label="เครื่องมือประเมิน">
                    <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiClipboardTextBold />} title="เครื่องมือประเมิน" />
                    <Form.Item name="assessment_tool" rules={[{ required: true, message: 'เลือกเครื่องมือ' }]}>
                      <ChoiceButtons<Tool> options={TOOL_CHOICES} cols={3} size="sm" onTone="border-teal-600 bg-teal-600 text-white" />
                    </Form.Item>
                    {suggest && !editing && suggest.tool !== tool && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                        <PiLightbulbBold className="shrink-0 text-sm" aria-hidden />
                        <span className="min-w-0 flex-1">แนะนำประเมิน <b>{suggest.tool}</b> ต่อ เพราะ{suggest.why}</span>
                        <Button size="small" onClick={() => startNew(suggest.tool)}>ใช้ {suggest.tool}</Button>
                      </div>
                    )}
                  </section>
                </div>

                {/* คำถาม: ข้อความกับปุ่มตอบอยู่แถวเดียวกันเมื่อกว้างพอ (ใช่/ไม่ใช่) */}
                <section className="mb-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3 @container/q" aria-label={`คำถาม ${def.title}`}>
                  <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiChatCircleDotsBold />} title={`${def.title} · ${def.sub}`}
                    right={`ตอบแล้ว ${answered}/${def.questions.length}`} />
                  {tool === '9Q' && <div className="mb-2 text-xs text-gray-600">ในช่วง 2 สัปดาห์ที่ผ่านมา รวมทั้งวันนี้ ท่านมีอาการเหล่านี้บ่อยแค่ไหน</div>}
                  <div className="space-y-2">
                    {def.questions.map((q, i) => {
                      const v = watched[q.key];
                      const done = v !== undefined && v !== null;
                      const danger = q.selfHarm && Number(v) > 0;
                      const yesNo = def.options.length === 2;
                      return (
                        <div key={`${tool}-${q.key}`}
                          className={`rounded-lg border bg-white p-2.5 ${yesNo ? '@xl/q:flex @xl/q:items-center @xl/q:gap-3' : ''} ${danger ? 'border-red-300 ring-1 ring-red-200' : q.selfHarm ? 'border-red-100' : 'border-violet-100'}`}>
                          <div className={`flex items-start gap-2 ${yesNo ? 'mb-2 @xl/q:mb-0 @xl/q:flex-1' : 'mb-2'}`}>
                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-violet-600 text-white' : 'bg-violet-100 text-violet-700'}`}>{i + 1}</span>
                            <span className="min-w-0 flex-1 text-sm font-semibold leading-relaxed">
                              {q.label}
                              {q.selfHarm && <Tag color="red" className="ml-1.5! align-middle text-[10px]!">ทำร้ายตนเอง</Tag>}
                            </span>
                          </div>
                          <Form.Item name={q.key} rules={[{ required: true, message: 'กรุณาเลือกข้อนี้' }]} className={yesNo ? '@xl/q:w-56 @xl/q:shrink-0' : ''}>
                            <ChoiceButtons<number> options={def.options} cols={yesNo ? 2 : 24} size="sm" onTone="border-violet-600 bg-violet-600 text-white" />
                          </Form.Item>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* ผล */}
                <section className={`mb-3 rounded-xl border p-3 ${tone.sec}`} aria-label="ผลการประเมิน" aria-live="polite">
                  <SectionHead className={tone.head} icon={<PiSmileySadBold />} title="ผลการประเมิน"
                    right={complete ? levelLabel(liveLevel, tool) : `ยังขาด ${def.questions.length - answered} ข้อ`} />
                  <div className="flex items-center gap-4">
                    <div className="w-20 shrink-0 text-center">
                      <div className={`text-4xl font-bold leading-none tabular-nums ${tone.num}`}>{complete ? liveScore : '–'}</div>
                      <div className="mt-1 text-xs text-gray-500">เต็ม {def.max}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex gap-px">
                        {scale.map(n => (
                          <div key={n} className="relative flex-1">
                            <div className="h-4">{complete && n === liveScore && <PiCaretDownFill className="absolute left-1/2 top-0 -translate-x-1/2 text-base text-gray-700" aria-hidden />}</div>
                            <div className={`h-2.5 ${TONE[riskConfig[getRiskLevel(n, tool)]?.tone ?? 'green'].cell} ${n === 0 ? 'rounded-l-full' : ''} ${n === def.max ? 'rounded-r-full' : ''} ${complete && n !== liveScore ? 'opacity-60' : ''}`} />
                          </div>
                        ))}
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-gray-500"><span>0</span><span>{def.max}</span></div>
                      {!complete && <div className="text-xs text-gray-500">ตอบให้ครบทุกข้อก่อน จึงจะแปลผล</div>}
                    </div>
                  </div>
                  {/* ขั้นต่อไปตามผล */}
                  {complete && !editing && liveNext && (
                    <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-red-800">
                      <PiArrowRightBold aria-hidden /> {levelLabel(liveLevel, tool)} — บันทึกแล้วระบบจะเปิดแบบ {liveNext.tool} ให้ประเมินต่อ
                    </div>
                  )}
                  {selfHarmYes && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-800">
                      <PiWarningOctagonBold className="mt-0.5 shrink-0 text-sm" aria-hidden />
                      ตอบว่ามีความคิดทำร้ายตนเอง — แจ้งหัวหน้าเวร/แพทย์ และบันทึกการดูแลด้านล่าง
                    </div>
                  )}
                </section>

                {/* ข้อมูลเพิ่มเติม + การดูแล: เคียงกันเมื่อกว้างพอ */}
                <div className="mb-3 grid grid-cols-1 items-start gap-3 @2xl:grid-cols-2 [&>section]:mb-0!">
                  <section className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 @container" aria-label="ข้อมูลเพิ่มเติม">
                    <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiNotePencilBold />} title="ข้อมูลเพิ่มเติม" />
                    <Form.Item label="อารมณ์ (Mood)" name="mood" className="mb-2!">
                      <ChoiceButtons<string> options={MOOD_CHOICES} cols={24} size="sm" allowClear onTone="border-sky-600 bg-sky-600 text-white" />
                    </Form.Item>
                    <div className="grid grid-cols-1 gap-2">
                      <Form.Item label="การนอนหลับ" name="sleep_pattern">
                        <Input placeholder="เช่น นอนหลับได้ 6-7 ชม." />
                      </Form.Item>
                      <Form.Item label="ความอยากอาหาร" name="appetite">
                        <Input placeholder="เช่น รับประทานได้ปกติ" />
                      </Form.Item>
                      <Form.Item label="ปฏิสัมพันธ์สังคม" name="social_interaction">
                        <Input placeholder="เช่น คุยกับญาติได้" />
                      </Form.Item>
                    </div>
                  </section>

                  <section className="rounded-xl border border-gray-200 bg-gray-50/60 p-3" aria-label="การพยาบาลและการส่งต่อ">
                    <SectionHead className="border-gray-200 bg-gray-100 text-gray-700" icon={<PiFirstAidKitBold />} title="การพยาบาลและการส่งต่อ" />
                    <Form.Item label="การจัดการ/การพยาบาล" name="interventions" className="mb-2!">
                      <TextArea autoSize={{ minRows: 4, maxRows: 8 }} placeholder="เช่น รับฟัง ให้กำลังใจ ดูแลความปลอดภัย" />
                    </Form.Item>
                    <Form.Item label="การส่งต่อ (Referral)" name="referral" className="mb-2!">
                      <Input placeholder="เช่น ส่งต่อจิตแพทย์ นักจิตวิทยา" />
                    </Form.Item>
                    <Form.Item label="พยาบาลผู้ประเมิน" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ">
                      <Input disabled />
                    </Form.Item>
                  </section>
                </div>

                {/* ปุ่มบันทึกติดล่างจอ ไม่ต้องเลื่อนหาท้ายฟอร์มยาว (สำคัญบนมือถือ) */}
                <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
                  <div className="text-xs text-center mb-1.5 font-semibold text-gray-600">
                    {complete ? `${def.title} ${liveScore} คะแนน · ${levelLabel(liveLevel, tool)}` : `ตอบแล้ว ${answered}/${def.questions.length} — คะแนนจะขึ้นเมื่อตอบครบทุกข้อ`}
                  </div>
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมิน'}
                  </Button>
                </div>
              </Form>
            </Card>

            {/* ── ผลล่าสุดแต่ละเครื่องมือ + แนวโน้ม + ประวัติ ── */}
            <div className={`min-w-0 space-y-4 ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}>
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiChartLineUpBold aria-hidden /> ผลล่าสุดและแนวโน้ม</span>}>
                {/* กดการ์ด = เปลี่ยนเครื่องมือในฟอร์มและกราฟ */}
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="ผลล่าสุดแต่ละเครื่องมือ">
                  {(Object.keys(TOOLS) as Tool[]).map(t => {
                    const last = latestBy(t);
                    const cfg = last ? riskConfig[last.risk_level] : undefined;
                    const tn = TONE[cfg?.tone ?? 'none'];
                    const on = t === tool;
                    const rec = suggest?.tool === t && !editing;
                    return (
                      <button key={t} type="button" aria-pressed={on} onClick={() => { if (!on) startNew(t); }}
                        className={`relative cursor-pointer rounded-xl border p-2 text-left transition-shadow hover:shadow-md ${on ? 'border-teal-500 ring-2 ring-teal-200' : 'border-gray-200'} ${last ? tn.sec : 'bg-white'}`}>
                        {rec && <span className="absolute -top-2 right-1.5 rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">แนะนำ</span>}
                        <div className="text-xs font-bold text-gray-700">{t}</div>
                        {last ? (
                          <>
                            <div className={`text-2xl font-bold leading-tight tabular-nums ${tn.num}`}>{last.total_score}<span className="text-xs font-normal text-gray-500">/{TOOLS[t].max}</span></div>
                            <div className="truncate text-[11px] font-semibold text-gray-700">{levelLabel(last.risk_level, t)}</div>
                            <div className="text-[11px] text-gray-500 tabular-nums">{dayjs(last.record_datetime).format('DD/MM HH:mm')} · {countBy(t)} ครั้ง</div>
                          </>
                        ) : (
                          <div className="mt-1 text-[11px] text-gray-400">ยังไม่เคยประเมิน</div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4">
                  {toolRecords.length > 0 ? (
                    <ScoreTrendCharts points={trendPoints} zones={ZONES[tool]} min={0} max={def.max} totalTitle={`แนวโน้ม ${def.title} (${toolRecords.length} ครั้ง)`}
                      /* กราฟรายข้อมีประโยชน์เมื่อมีอย่างน้อย 2 ครั้ง */
                      items={toolRecords.length >= 2 ? def.questions.map((q, i) => ({ key: q.key, label: `ข้อ ${i + 1}`, min: 0, max: tool === '9Q' ? 3 : 1 })) : []}
                      onPick={id => { const r = records.find(x => x.id === id); if (r) startEdit(r); }} selectedId={editing?.id ?? null} />
                  ) : (
                    <div className="py-6 text-center text-sm text-gray-500">
                      ยังไม่มีการประเมินด้วย {def.title}
                      <div className="mt-1 text-xs text-gray-400">กราฟแยกตามเครื่องมือ เพราะคะแนนเต็มต่างกัน</div>
                    </div>
                  )}
                </div>
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการประเมินทั้งหมด <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
                <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                  pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 420 }} locale={{ emptyText: 'ยังไม่มีการประเมิน' }}
                  rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                  expandable={{
                    expandedRowRender: r => (
                      <div className="space-y-0.5 text-xs text-gray-700">
                        {r.mood && <div><b>อารมณ์:</b> {r.mood}</div>}
                        {r.sleep_pattern && <div><b>นอน:</b> {r.sleep_pattern}</div>}
                        {r.appetite && <div><b>อาหาร:</b> {r.appetite}</div>}
                        {r.social_interaction && <div><b>ปฏิสัมพันธ์:</b> {r.social_interaction}</div>}
                        <div className="whitespace-pre-line"><b>การจัดการ:</b> {r.interventions || '-'}</div>
                        {r.referral && <div><b>ส่งต่อ:</b> {r.referral}</div>}
                        <div className="flex justify-end pt-1"><SignatureLine rec={r} table="assessments" id={r.id} label="ประเมินโดย" /></div>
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
