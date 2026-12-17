'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert, Input } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import SectionHead from '@/app/components/SectionHead';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash } from 'react-icons/vsc';
import {
  PiBookOpenBold, PiListBulletsBold, PiPencilSimpleBold, PiClockBold, PiUsersThreeBold, PiChalkboardTeacherBold,
  PiTargetBold, PiNotePencilBold, PiArrowClockwiseBold, PiCheckCircleBold, PiWarningBold, PiPlusBold,
} from 'react-icons/pi';
import { ChoiceButtons, ChipSelect, type Choice } from './formKit';
import {
  EDU_CATEGORIES, categoryOf, UNDERSTANDING, understandingOf, TEACHING_METHODS, methodLabel,
  AUDIENCES, MATERIALS, BARRIERS, RESPONSE_HINTS, FOLLOW_HINTS, asList,
} from './educationData';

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

type TL = string | string[] | null | undefined;
interface EducationRecord extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  topic: string;
  category: string;
  /** ข้อความ (บันทึกเก่า) หรือรายการ */
  target_audience?: TL;
  teaching_method?: TL;
  content_taught?: string;
  materials_used?: TL;
  learner_response?: string;
  understanding_level?: string;
  barriers?: TL;
  follow_up_plan?: string;
  nurse_name?: string;
}

interface FormValues {
  record_datetime?: Dayjs; category?: string; topic?: string; target_audience?: string[]; teaching_method?: string[];
  content_taught?: string; materials_used?: string[]; learner_response?: string; understanding_level?: string;
  barriers?: string[]; follow_up_plan?: string; nurse_name?: string;
}

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
const byTime = (a: EducationRecord, b: EducationRecord) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix();
const ON = 'border-amber-600 bg-amber-600 text-white';

const UNDERSTAND_CHOICES: Choice<string>[] = UNDERSTANDING.map(u => ({ value: u.value, label: u.label, sub: u.sub, onTone: u.tone }));

const toFormValues = (r: EducationRecord | null, at: Dayjs, seed?: Partial<FormValues>): FormValues => ({
  record_datetime: r ? dayjs(r.record_datetime) : at,
  category: r?.category ?? seed?.category,
  topic: r?.topic ?? seed?.topic,
  target_audience: r ? asList(r.target_audience) : (seed?.target_audience ?? ['ผู้ป่วย']),
  teaching_method: r ? asList(r.teaching_method) : (seed?.teaching_method ?? []),
  content_taught: r?.content_taught ?? seed?.content_taught,
  materials_used: r ? asList(r.materials_used) : [],
  learner_response: r?.learner_response,
  understanding_level: r?.understanding_level,
  barriers: r ? asList(r.barriers) : [],
  follow_up_plan: r?.follow_up_plan,
  nurse_name: r?.nurse_name || defaultNurse(),
});

/** ชิปเลือกหลายข้อ + พิมพ์เพิ่มเอง · ค่าที่ไม่มีในชุด (บันทึกเก่า/พิมพ์เอง) แสดงเป็นชิปด้วย ไม่หายตอนบันทึกซ้ำ */
function ChipsWithOther({ value, onChange, options, id, placeholder }: {
  value?: string[]; onChange?: (v: string[]) => void; options: { value: string; label: string }[]; id?: string; placeholder: string;
}) {
  const [extra, setExtra] = useState('');
  const picked = value ?? [];
  const known = new Set(options.map(o => o.value));
  const all = [...options, ...picked.filter(v => !known.has(v)).map(v => ({ value: v, label: v }))];
  const add = () => {
    const t = extra.trim();
    if (t && !picked.includes(t)) onChange?.([...picked, t]);
    setExtra('');
  };
  return (
    <div id={id}>
      <ChipSelect value={picked} onChange={v => onChange?.((v as string[] | null) ?? [])} options={all} onTone={ON} />
      <Input size="small" value={extra} onChange={e => setExtra(e.target.value)} onPressEnter={e => { e.preventDefault(); add(); }}
        placeholder={placeholder} className="mt-1.5 max-w-64" aria-label={placeholder}
        suffix={<button type="button" onClick={add} aria-label="เพิ่ม" className="cursor-pointer text-gray-500 hover:text-amber-700"><PiPlusBold aria-hidden /></button>} />
    </div>
  );
}

/** ปุ่มข้อความช่วยกรอก: กดแล้วเพิ่มต่อท้ายช่องข้อความ (บรรทัดใหม่หรือคั่นด้วย " · ") */
function Hints({ hints, onPick, current }: { hints: string[]; onPick: (t: string) => void; current?: string }) {
  if (!hints.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {hints.map(h => {
        const used = !!current?.includes(h);
        return (
          <button key={h} type="button" disabled={used} onClick={() => onPick(h)}
            className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors ${used
              ? 'cursor-default border-amber-200 bg-amber-50 text-amber-800/60'
              : 'cursor-pointer border-gray-200 bg-white text-gray-700 hover:border-amber-300 hover:bg-amber-50'}`}>
            {used ? null : <PiPlusBold className="text-gray-400" aria-hidden />}{h}
          </button>
        );
      })}
    </div>
  );
}

export default function PatientEducation({ an }: { an: string }) {
  const [form] = Form.useForm<FormValues>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<EducationRecord[]>([]);
  const [editing, setEditing] = useState<EducationRecord | null>(null);
  /** สอนซ้ำจากรายการ "ต้องติดตาม" — บอกในฟอร์มว่าต่อจากครั้งไหน */
  const [repeatOf, setRepeatOf] = useState<EducationRecord | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as FormValues;
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;
  const cat = categoryOf(watched.category);

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async () => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/education/${an}`, { headers: getHeaders() });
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
  const startNew = (seed?: Partial<FormValues>, from?: EducationRecord) => {
    setEditing(null);
    setRepeatOf(from ?? null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, dayjs(), seed));
  };
  const startEdit = (r: EducationRecord) => {
    setEditing(r);
    setRepeatOf(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    scrollToForm();
  };
  /** สอนซ้ำ: หมวด หัวข้อ ผู้เรียน และเนื้อหาเดิม — ผลการสอนต้องประเมินใหม่ */
  const startRepeat = (r: EducationRecord) => {
    startNew({ category: r.category, topic: r.topic, target_audience: asList(r.target_audience), content_taught: r.content_taught }, r);
    scrollToForm();
  };

  /** เพิ่มข้อความต่อท้ายช่อง: เนื้อหาเป็นบรรทัดละข้อ · ช่องอื่นคั่นด้วย " · " */
  const appendTo = (field: 'content_taught' | 'learner_response' | 'follow_up_plan', text: string) => {
    const cur = (form.getFieldValue(field) as string | undefined)?.trimEnd() ?? '';
    if (field === 'content_taught') {
      const n = cur ? cur.split('\n').filter(l => l.trim()).length : 0;
      form.setFieldValue(field, `${cur ? `${cur}\n` : ''}${n + 1}. ${text}`);
    } else form.setFieldValue(field, cur ? `${cur} · ${text}` : text);
  };

  const onFinish = async (values: FormValues) => {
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
        topic: values.topic?.trim(), category: values.category,
        target_audience: values.target_audience?.length ? values.target_audience : null,
        teaching_method: values.teaching_method?.length ? values.teaching_method : null,
        content_taught: values.content_taught || null,
        materials_used: values.materials_used?.length ? values.materials_used : null,
        learner_response: values.learner_response || null,
        understanding_level: values.understanding_level || null,
        barriers: values.barriers?.length ? values.barriers : null,
        follow_up_plan: values.follow_up_plan || null,
        nurse_name: values.nurse_name || null,
      };
      if (editing) {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/education/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/education', payload, { headers });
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
      const res = await deleteWithReason(`/api/v1/nursing-records/education/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      await fetchRecords();
      if (editing?.id === id) startNew();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sorted = [...records].sort((a, b) => byTime(b, a));
  /** หมวด → จำนวนครั้ง + ครั้งล่าสุด */
  const perCat = new Map<string, { n: number; last: EducationRecord }>();
  for (const r of sorted) { const c = perCat.get(r.category); perCat.set(r.category, { n: (c?.n ?? 0) + 1, last: c?.last ?? r }); }
  /** หัวข้อที่ต้องติดตาม: ครั้งล่าสุดของแต่ละหัวข้อยังเข้าใจไม่ดีพอ */
  const latestByTopic = new Map<string, EducationRecord>();
  for (const r of sorted) { const k = `${r.category}|${r.topic.trim()}`; if (!latestByTopic.has(k)) latestByTopic.set(k, r); }
  const pending = [...latestByTopic.values()].filter(r => understandingOf(r.understanding_level)?.needsFollow);

  const columns: ColumnsType<EducationRecord> = [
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
      title: 'หัวข้อ', key: 'topic',
      render: (_, r) => (
        <span className="text-xs leading-tight">
          <span className="block text-sm font-semibold text-gray-800">{r.topic}</span>
          <span className="text-gray-500">{categoryOf(r.category)?.label ?? r.category}</span>
        </span>
      ),
    },
    {
      title: 'ความเข้าใจ', dataIndex: 'understanding_level', key: 'understanding_level', width: 104, align: 'center',
      render: v => { const u = understandingOf(v); return u ? <Tag color={u.color} className="m-0 text-xs font-semibold">{u.label}</Tag> : <span className="text-gray-400">-</span>; },
    },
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
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 max-w-7xl mx-auto">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiBookOpenBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">บันทึกการให้ความรู้ (Patient Education)</h1>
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
            {/* ── ฟอร์ม (กว้าง 3/5 แบบหน้า Braden) ── */}
            <Card size="small" className="shadow-sm rounded-xl border border-gray-100 @container lg:col-span-3"
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-amber-700'}`}>{editing ? 'แก้ไขบันทึกการให้ความรู้' : 'บันทึกการให้ความรู้'}</span>}>
              {editing ? (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้บันทึก <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
                  action={<Button size="small" onClick={() => startNew()}>ลงครั้งใหม่</Button>} />
              ) : repeatOf ? (
                <Alert type="warning" showIcon className="mb-2!"
                  title={<span className="text-sm">สอนซ้ำหัวข้อ <b>{repeatOf.topic}</b> (ครั้งก่อน {dayjs(repeatOf.record_datetime).format('DD/MM HH:mm')} · {understandingOf(repeatOf.understanding_level)?.label ?? '-'})</span>}
                  description={<span className="text-xs">เติมหมวด หัวข้อ ผู้เรียน และเนื้อหาเดิมให้แล้ว — ประเมินผลการสอนครั้งนี้ใหม่</span>}
                  action={<Button size="small" onClick={() => startNew()}>ล้าง</Button>} />
              ) : null}
              <Form form={form} layout="vertical" onFinish={onFinish} initialValues={toFormValues(null, dayjs())}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">

                {/* เวลา + ผู้เรียน */}
                <div className="mb-3 grid grid-cols-1 items-stretch gap-3 @2xl:grid-cols-5 [&>section]:mb-0!">
                  <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 @2xl:col-span-2" aria-label="เวลาที่สอน">
                    <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่สอน"
                      right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                    <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}>
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่สอน" />
                    </Form.Item>
                  </section>
                  <section className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 @2xl:col-span-3" aria-label="ผู้เรียน">
                    <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiUsersThreeBold />} title="ผู้เรียน (เลือกได้หลายคน)" />
                    <Form.Item name="target_audience">
                      <ChipsWithOther options={AUDIENCES.map(a => ({ value: a, label: a }))} placeholder="อื่น ๆ เช่น หลาน — Enter เพื่อเพิ่ม" />
                    </Form.Item>
                  </section>
                </div>

                {/* หมวด + หัวข้อ + เนื้อหา */}
                <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3" aria-label="เรื่องที่สอน">
                  <SectionHead className="border-amber-200 bg-amber-100 text-amber-900" icon={<PiBookOpenBold />} title={<><span className="text-red-500">* </span>เรื่องที่สอน</>} />
                  <div className="mb-1 text-xs font-semibold text-gray-600">หมวด</div>
                  <Form.Item name="category" rules={[{ required: true, message: 'เลือกหมวด' }]}>
                    <ChipSelect single options={EDU_CATEGORIES.map(c => ({ value: c.value, label: c.label }))} onTone={ON} />
                  </Form.Item>
                  <Form.Item label="หัวข้อ" name="topic" rules={[{ required: true, whitespace: true, message: 'ระบุหัวข้อ' }]} className="mt-3!">
                    <Input placeholder={cat?.topics[0] ? `เช่น ${cat.topics[0]}` : 'เลือกหมวดก่อน แล้วเลือกหัวข้อที่ใช้บ่อยหรือพิมพ์เอง'} maxLength={300} />
                  </Form.Item>
                  {cat && cat.topics.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1" aria-label="หัวข้อที่ใช้บ่อย">
                      {cat.topics.map(t => {
                        const on = watched.topic === t;
                        return (
                          <button key={t} type="button" onClick={() => form.setFieldValue('topic', t)} aria-pressed={on}
                            className={`min-h-7 cursor-pointer rounded-full border px-2.5 text-xs transition-colors ${on ? `${ON} shadow-sm` : 'border-gray-200 bg-white text-gray-700 hover:border-amber-300 hover:bg-amber-50'}`}>
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <Form.Item label="เนื้อหาที่สอน" name="content_taught" className="mt-3!">
                    <TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder={'1. ...\n2. ...'} />
                  </Form.Item>
                  {cat && <Hints hints={cat.points} current={watched.content_taught} onPick={t => appendTo('content_taught', t)} />}
                </section>

                {/* วิธีสอน + สื่อ */}
                <section className="mb-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3" aria-label="วิธีการสอน">
                  <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiChalkboardTeacherBold />} title="วิธีการสอนและสื่อ" />
                  <div className="grid grid-cols-1 gap-x-4 gap-y-3 @2xl:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs font-semibold text-gray-600">วิธีการสอน</div>
                      <Form.Item name="teaching_method">
                        <ChipSelect options={TEACHING_METHODS} onTone="border-violet-600 bg-violet-600 text-white" />
                      </Form.Item>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-semibold text-gray-600">สื่อ/อุปกรณ์ที่ใช้</div>
                      <Form.Item name="materials_used">
                        <ChipsWithOther options={MATERIALS.map(m => ({ value: m, label: m }))} placeholder="อื่น ๆ เช่น ชุดทำแผล — Enter เพื่อเพิ่ม" />
                      </Form.Item>
                    </div>
                  </div>
                </section>

                {/* ผลการสอน */}
                <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="ผลการสอน">
                  <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiTargetBold />} title="ผลการสอน"
                    right={understandingOf(watched.understanding_level)?.needsFollow ? <span className="text-xs text-red-700">ต้องติดตาม</span> : undefined} />
                  <div className="mb-1 text-xs font-semibold text-gray-600">ระดับความเข้าใจ</div>
                  <Form.Item name="understanding_level">
                    <ChoiceButtons<string> options={UNDERSTAND_CHOICES} cols={5} size="sm" allowClear />
                  </Form.Item>
                  <Form.Item label="การตอบสนองของผู้เรียน" name="learner_response" className="mt-3!">
                    <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="ผู้เรียนตอบสนองอย่างไร ทำ/ตอบได้แค่ไหน" />
                  </Form.Item>
                  <Hints hints={RESPONSE_HINTS} current={watched.learner_response} onPick={t => appendTo('learner_response', t)} />
                  <div className="mb-1 mt-3 text-xs font-semibold text-gray-600">อุปสรรค/ข้อจำกัดในการเรียนรู้</div>
                  <Form.Item name="barriers">
                    <ChipsWithOther options={BARRIERS.map(b => ({ value: b, label: b }))} placeholder="อื่น ๆ — Enter เพื่อเพิ่ม" />
                  </Form.Item>
                </section>

                <section className="mb-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3" aria-label="แผนติดตาม">
                  <SectionHead className="border-gray-200 bg-gray-100 text-gray-700" icon={<PiNotePencilBold />} title="แผนติดตาม" />
                  <Form.Item name="follow_up_plan">
                    <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="เช่น ให้สาธิตย้อนกลับก่อนจำหน่าย" aria-label="แผนติดตาม" />
                  </Form.Item>
                  <Hints hints={FOLLOW_HINTS} current={watched.follow_up_plan} onPick={t => appendTo('follow_up_plan', t)} />
                  <Form.Item label="พยาบาลผู้สอน" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" className="mt-3!">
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

            {/* ── ภาพรวม + ต้องติดตาม + ประวัติ ── */}
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiBookOpenBold aria-hidden /> ความครอบคลุมการให้ความรู้</span>}
                extra={<span className="text-xs text-gray-500">{perCat.size}/{EDU_CATEGORIES.length - 1} หมวด · {records.length} ครั้ง</span>}>
                <div className="grid grid-cols-2 gap-1.5">
                  {EDU_CATEGORIES.filter(c => c.value !== 'other' || perCat.has('other')).map(c => {
                    const hit = perCat.get(c.value);
                    const u = understandingOf(hit?.last.understanding_level);
                    return (
                      <button key={c.value} type="button"
                        onClick={() => { startNew({ category: c.value }); scrollToForm(); }}
                        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${hit
                          ? 'border-amber-200 bg-amber-50 hover:bg-amber-100' : 'border-dashed border-gray-300 bg-white hover:bg-gray-50'}`}
                        aria-label={`${c.label}: ${hit ? `สอนแล้ว ${hit.n} ครั้ง` : 'ยังไม่ได้สอน'} — กดเพื่อลงบันทึกหมวดนี้`}>
                        {hit
                          ? <PiCheckCircleBold className={`shrink-0 text-lg ${u?.needsFollow ? 'text-orange-500' : 'text-emerald-600'}`} aria-hidden />
                          : <span className="h-4 w-4 shrink-0 rounded-full border-2 border-gray-300" aria-hidden />}
                        <span className="min-w-0 leading-tight">
                          <span className={`block truncate text-xs font-semibold ${hit ? 'text-gray-800' : 'text-gray-500'}`}>{c.label}</span>
                          <span className="block text-[11px] text-gray-500">{hit ? `${hit.n} ครั้ง · ${dayjs(hit.last.record_datetime).format('DD/MM')}${u ? ` · ${u.label}` : ''}` : 'ยังไม่ได้สอน'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiWarningBold aria-hidden className="text-orange-500" /> ต้องสอนซ้ำ/ติดตาม <span className="font-normal text-gray-500">({pending.length})</span></span>}>
                {pending.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                    <PiCheckCircleBold className="shrink-0 text-lg" aria-hidden />
                    {records.length ? 'ทุกหัวข้อผู้เรียนเข้าใจดีแล้ว' : 'ยังไม่มีบันทึกการให้ความรู้'}
                  </div>
                ) : (
                  <ul className="m-0 list-none space-y-2 p-0">
                    {pending.map(r => {
                      const u = understandingOf(r.understanding_level);
                      return (
                        <li key={r.id} className="rounded-lg border border-orange-200 bg-orange-50/60 p-2.5">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-gray-800">{r.topic}</div>
                              <div className="text-xs text-gray-600">
                                {dayjs(r.record_datetime).format('DD/MM HH:mm')} · <Tag color={u?.color} className="m-0 text-[11px]">{u?.label}</Tag>
                              </div>
                              {r.follow_up_plan && <div className="mt-1 text-xs text-gray-700">แผน: {r.follow_up_plan}</div>}
                            </div>
                            <Button size="small" icon={<PiArrowClockwiseBold />} onClick={() => startRepeat(r)}>สอนซ้ำ</Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการให้ความรู้ <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
                <Table columns={columns} dataSource={sorted} rowKey="id" size="small"
                  pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 420 }} locale={{ emptyText: 'ยังไม่มีบันทึก' }}
                  rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                  expandable={{
                    expandedRowRender: r => (
                      <div className="space-y-1.5 text-xs text-gray-700">
                        <div><b>ผู้เรียน:</b> {asList(r.target_audience).join(', ') || '-'} · <b>วิธี:</b> {asList(r.teaching_method).map(methodLabel).join(', ') || '-'}{asList(r.materials_used).length ? <> · <b>สื่อ:</b> {asList(r.materials_used).join(', ')}</> : null}</div>
                        {r.content_taught && <div className="whitespace-pre-line rounded-md bg-amber-50 px-2 py-1.5"><b>เนื้อหา:</b>{'\n'}{r.content_taught}</div>}
                        {r.learner_response && <div className="whitespace-pre-line"><b>การตอบสนอง:</b> {r.learner_response}</div>}
                        {asList(r.barriers).length > 0 && <div><b>อุปสรรค:</b> {asList(r.barriers).join(', ')}</div>}
                        {r.follow_up_plan && <div className="whitespace-pre-line"><b>แผนติดตาม:</b> {r.follow_up_plan}</div>}
                        <div className="flex justify-end pt-1"><SignatureLine rec={r} table="forms" id={r.id} label="สอนโดย" /></div>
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
