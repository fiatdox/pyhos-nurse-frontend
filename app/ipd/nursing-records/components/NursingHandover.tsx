'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Alert, App, Card, Checkbox, Form, Input, DatePicker, Button, Modal, Row, Col, Tag, Table, Popconfirm, Segmented, Flex, Empty, Tooltip } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import dynamic from 'next/dynamic';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, deleteWithReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave, VscTrash, VscEdit } from 'react-icons/vsc';
import { PiArrowsLeftRightBold, PiListBulletsBold, PiCardsBold, PiClockCounterClockwiseBold, PiArrowRightBold, PiPlusBold, PiHeartbeatBold, PiCopyBold, PiUserBold, PiListChecksBold, PiPrinterBold } from 'react-icons/pi';
const HandoverPrintModal = dynamic(() => import('./HandoverPrintModal'), { ssr: false });
import type { PatientRow } from '@/app/lib/pdfFormHeader';
import { buildHandoverDraft, type ChartSection, type DraftField, type HandoverDraft } from './handoverDraft';

const { TextArea } = Input;

const BRAND = '#006b5f';
const SHIFTS = ['ดึก', 'เช้า', 'บ่าย'] as const;
const SHIFT_HINT: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };

/** ส่งเวรมักทำช่วงท้ายเวร — เดาเวรส่ง/รับจากเวลา ผู้ใช้เปลี่ยนเองได้ */
const shiftsAt = (d: dayjs.Dayjs) => {
  const h = d.hour();
  const from = h < 8 ? 'ดึก' : h < 16 ? 'เช้า' : 'บ่าย';
  return { shift_from: from, shift_to: SHIFTS[(SHIFTS.indexOf(from) + 1) % 3] };
};

/* SBAR สี่ช่อง — สีเดียวกันทั้งฟอร์มและการ์ดประวัติ */
const SBAR = [
  { key: 'situation', letter: 'S', title: 'Situation', th: 'สถานการณ์ปัจจุบัน', color: '#dc2626', tag: 'red', required: true,
    placeholder: 'ผู้ป่วยเป็นใคร วินิจฉัย สภาพปัจจุบัน V/S' },
  { key: 'background', letter: 'B', title: 'Background', th: 'ประวัติ/ภูมิหลัง', color: '#ea580c', tag: 'orange', required: false,
    placeholder: 'โรคประจำตัว แพ้ยา ยาที่ได้รับ ประวัติที่เกี่ยวข้อง' },
  { key: 'assessment', letter: 'A', title: 'Assessment', th: 'การประเมิน', color: '#2563eb', tag: 'blue', required: false,
    placeholder: 'ผลตรวจ แผล ปัญหาที่พบ การเปลี่ยนแปลง' },
  { key: 'recommendation', letter: 'R', title: 'Recommendation', th: 'ข้อเสนอแนะ', color: '#16a34a', tag: 'green', required: false,
    placeholder: '1. สิ่งที่ต้องทำต่อ\n2. สิ่งที่ต้องเฝ้าระวัง\n3. แผนการรักษา' },
] as const;

/*
  ตัวช่วยป้อนข้อมูล — กดแล้วเติมลงช่อง (แบบเดียวกับบันทึกทางการพยาบาล)
  … = ตำแหน่งที่ต้องกรอกตัวเลข/รายละเอียดเอง
*/
const PHRASES: Record<string, string[]> = {
  situation: ['อาการคงที่', 'รู้สึกตัวดี ถามตอบรู้เรื่อง', 'มีไข้ T … °C', 'ปวดแผล pain score …/10', 'หายใจเหนื่อย on O2 …', 'ซึมลง'],
  background: ['ไม่มีโรคประจำตัว', 'แพ้ยา …', 'ไม่มีประวัติแพ้ยา', 'Post-op day …', 'DM / HT'],
  assessment: ['V/S อยู่ในเกณฑ์ปกติ', 'แผลแห้งดี ไม่มีซึม', 'I/O สมดุล', 'เสี่ยงพลัดตกหกล้ม', 'ยังมีไข้', 'อาการดีขึ้น'],
  recommendation: ['ติดตาม V/S ทุก 4 ชม.', 'ประเมิน pain score ซ้ำ', 'ติดตามผล lab', 'ดูแลให้ได้รับยาตามแผนการรักษา', 'เฝ้าระวังพลัดตก', 'เตรียมจำหน่าย'],
};
const EXTRA_PHRASES: Record<string, string[]> = {
  diet: ['NPO', 'อาหารธรรมดา', 'อาหารอ่อน', 'อาหารเหลว', 'อาหารทางสายยาง', 'อาหารเบาหวาน'],
  activity: ['Bed rest', 'นั่งข้างเตียง', 'Ambulate', 'ช่วยพลิกตะแคงตัวทุก 2 ชม.'],
  safety_concerns: ['เสี่ยงพลัดตก', 'ยกไม้กั้นเตียง', 'ผูกยึด', 'เสี่ยงแผลกดทับ'],
};
/** ส่งเวรรอบหน้ามักใช้ข้อมูลพื้นหลังเดิม — ช่องเหล่านี้คัดลอกจากเวรก่อนได้ (S/A/R เป็นของเวรนี้ ไม่คัดลอก) */
const CARRY_FIELDS = ['background', 'iv_fluid_status', 'diet', 'activity', 'safety_concerns', 'pending_orders', 'family_issues'] as const;

/** สัญญาณชีพล่าสุด (เฉพาะที่ใช้ในการส่งเวร) */
interface LatestVital {
  record_datetime: string;
  vital_t?: string | number; vital_p?: number; vital_r?: number; vital_bp_s?: number; vital_bp_d?: number;
  vital_o2sat?: number; pain_score?: number;
}
const vitalLine = (v: LatestVital) => {
  const has = (x: unknown) => x !== undefined && x !== null && x !== '';
  const parts = [
    has(v.vital_t) && `T ${v.vital_t} °C`,
    has(v.vital_p) && `P ${v.vital_p}/min`,
    has(v.vital_r) && `R ${v.vital_r}/min`,
    has(v.vital_bp_s) && `BP ${v.vital_bp_s}/${v.vital_bp_d ?? '-'} mmHg`,
    has(v.vital_o2sat) && `SpO₂ ${v.vital_o2sat}%`,
    has(v.pain_score) && `Pain ${v.pain_score}/10`,
  ].filter(Boolean);
  return `V/S ${dayjs(v.record_datetime).format('HH:mm')} น.: ${parts.join(', ')}`;
};

/** ชิปทางลัด — หน้าตาเดียวกับบันทึกทางการพยาบาล */
const chip = (key: string, text: React.ReactNode, onClick: () => void, tone = 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50') => (
  <button key={key} type="button" onClick={onClick}
    className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors ${tone}`}>
    {text}
  </button>
);

const EXTRA = [
  { key: 'iv_fluid_status', label: 'IV Fluid', short: 'IV', placeholder: 'ชนิด rate เหลือ' },
  { key: 'diet', label: 'อาหาร', short: 'อาหาร', placeholder: 'เช่น Soft diet' },
  { key: 'activity', label: 'กิจกรรม', short: 'กิจกรรม', placeholder: 'เช่น Bed rest, Ambulate' },
  { key: 'safety_concerns', label: 'ความปลอดภัย', short: 'ความปลอดภัย', placeholder: 'เช่น Fall Risk' },
  { key: 'pending_orders', label: 'คำสั่งที่ค้างอยู่', short: 'คำสั่งค้าง', placeholder: 'เช่น lab ที่รอผล, order ใหม่' },
  { key: 'family_issues', label: 'เรื่องญาติ/ครอบครัว', short: 'ญาติ', placeholder: 'เช่น ญาติจะมารับเวลา...' },
] as const;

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
  /** patient-by-an ส่งชื่อหอมาในชื่อนี้ */
  ward_name?: string;
  birthday?: string;
  sex?: string;
}

interface HandoverRecord extends SignatureMeta {
  id: number;
  an: string;
  handover_datetime: string;
  shift_from: string;
  shift_to: string;
  nurse_from: string;
  nurse_to?: string;
  // SBAR
  situation: string;
  background?: string;
  assessment?: string;
  recommendation?: string;
  // Additional
  pending_orders?: string;
  pending_labs?: string;
  iv_fluid_status?: string;
  diet?: string;
  activity?: string;
  safety_concerns?: string;
  family_issues?: string;
  ward_code?: string | null;
  ward_name?: string | null;
}


/** ลำดับกลุ่มในหน้าต่างสรุป — ช่องปลายทางเดียวกับฟอร์ม */
const DRAFT_GROUPS: { field: DraftField; title: string; letter?: string; tag?: string }[] = [
  { field: 'situation', title: 'Situation', letter: 'S', tag: 'red' },
  { field: 'assessment', title: 'Assessment', letter: 'A', tag: 'blue' },
  { field: 'recommendation', title: 'Recommendation', letter: 'R', tag: 'green' },
  { field: 'safety_concerns', title: 'ความปลอดภัย' },
  { field: 'pending_orders', title: 'คำสั่งที่ค้างอยู่' },
];

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };

export default function NursingHandover({ an }: { an: string }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<HandoverRecord[]>([]);
  const [editingRecord, setEditingRecord] = useState<HandoverRecord | null>(null);
  const [rightTab, setRightTab] = useState('cards');
  const [latestVital, setLatestVital] = useState<LatestVital | null>(null);
  /** ร่างสรุปจากบันทึกในเวร — เปิดเป็นหน้าต่างให้ติ๊กเลือกก่อนเติม */
  const [draft, setDraft] = useState<HandoverDraft | null>(null);
  const [draftPick, setDraftPick] = useState<Set<number>>(new Set());
  const [draftLoading, setDraftLoading] = useState(false);
  /** ใบที่กำลังพิมพ์ — ใบเดียวหรือทุกใบ */
  const [printing, setPrinting] = useState<HandoverRecord[] | null>(null);
  const { message } = App.useApp();

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async () => {
    try {
      const headers = getHeaders();
      const res = await axios.get(`/api/v1/nursing-records/handover/${an}`, { headers });
      if (res.data?.success) setRecords(res.data.data || []);
    } catch (error) {
      setRecords([]);
      Swal.fire({ icon: 'error', title: 'โหลดบันทึกไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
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
        // สัญญาณชีพครั้งล่าสุด — กดเติมลงช่อง S ได้ ไม่ต้องพิมพ์ตัวเลขซ้ำ
        try {
          const vr = await axios.get(`/api/v1/nursing-records/vital/${an}`, { headers });
          const rows: LatestVital[] = vr.data?.success ? (vr.data.data ?? []) : [];
          setLatestVital([...rows].sort((a, b) => dayjs(b.record_datetime).valueOf() - dayjs(a.record_datetime).valueOf())[0] ?? null);
        } catch {
          setLatestVital(null);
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

  const resetForm = () => {
    setEditingRecord(null);
    form.resetFields();
    form.setFieldsValue({ handover_datetime: dayjs(), ...shiftsAt(dayjs()), nurse_from: (getUserProfile()?.fullname || getUserProfile()?.name) || '' });
  };

  const onFinish = async (values: any) => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        /* ตึกที่ส่งเวร = ตึกที่ผู้ป่วยอยู่ ไม่ใช่ตึกในโปรไฟล์ผู้ใช้ (ผู้ใช้ข้ามไปช่วยตึกอื่นได้) */
        ward_name: patient?.ward_name || patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        handover_datetime: values.handover_datetime ? dayjs(values.handover_datetime).format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss'),
        shift_from: values.shift_from, shift_to: values.shift_to,
        nurse_from: values.nurse_from || null, nurse_to: values.nurse_to || null,
        situation: values.situation, background: values.background || null,
        assessment: values.assessment || null, recommendation: values.recommendation || null,
        pending_orders: values.pending_orders || null, pending_labs: values.pending_labs || null,
        iv_fluid_status: values.iv_fluid_status || null, diet: values.diet || null,
        activity: values.activity || null, safety_concerns: values.safety_concerns || null,
        family_issues: values.family_issues || null,
      };
      if (editingRecord?.id) {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/handover/${editingRecord.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else {
        await axios.post('/api/v1/nursing-records/handover', payload, { headers });
      }
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      resetForm();
      await fetchRecords();
    } catch (error: any) {
      const status = error?.response?.status;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: serverMessage(error, 'เกิดข้อผิดพลาด'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (record: HandoverRecord) => {
    setEditingRecord(record);
    form.setFieldsValue({ ...record, handover_datetime: record.handover_datetime ? dayjs(record.handover_datetime) : dayjs() });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await deleteWithReason(`/api/v1/nursing-records/handover/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      await fetchRecords();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sortedRecords = [...records].sort((a, b) => dayjs(b.handover_datetime).unix() - dayjs(a.handover_datetime).unix());

  const columns: ColumnsType<HandoverRecord> = [
    { title: 'วันที่/เวลา', dataIndex: 'handover_datetime', key: 'handover_datetime', width: 120, render: (v) => v ? dayjs(v).format('DD/MM/YY HH:mm') : '-' },
    {
      title: 'ส่งเวร', key: 'shift', width: 120, align: 'center',
      render: (_, r) => (
        <span className="flex items-center gap-1 justify-center">
          <Tag color={shiftColor[r.shift_from] || 'default'} className="m-0 text-xs">{r.shift_from}</Tag>
          <span className="text-gray-400">→</span>
          <Tag color={shiftColor[r.shift_to] || 'default'} className="m-0 text-xs">{r.shift_to}</Tag>
        </span>
      ),
    },
    { title: 'ผู้ส่ง', dataIndex: 'nurse_from', key: 'nurse_from', width: 100 },
    { title: 'ผู้รับ', dataIndex: 'nurse_to', key: 'nurse_to', width: 100 },
    { title: 'Situation', dataIndex: 'situation', key: 'situation', ellipsis: true },
    {
      title: '', key: 'action', width: 80, align: 'center',
      render: (_, r) => (
        <div className="flex gap-1 justify-center">
          <Button type="text" size="small" icon={<VscEdit />} onClick={() => handleEdit(r)} className="text-blue-500" />
          <Popconfirm title="ยืนยันลบ?" onConfirm={() => handleDelete(r.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
            <Button type="text" danger size="small" icon={<VscTrash />} />
          </Popconfirm>
        </div>
      ),
    },
  ];

  /** เติมเป็นบรรทัดใหม่ท้ายช่อง (มีบรรทัดนี้แล้วไม่เติมซ้ำ) */
  const appendLine = (field: string, text: string) => {
    const cur = String(form.getFieldValue(field) ?? '');
    if (cur.split('\n').some(l => l.trim() === text.trim())) return;
    form.setFieldValue(field, cur.trim() ? `${cur.replace(/\s+$/, '')}\n${text}` : text);
  };
  /** ช่องบรรทัดเดียว — ต่อท้ายด้วยจุลภาค */
  const appendInline = (field: string, text: string) => {
    const cur = String(form.getFieldValue(field) ?? '').trim();
    if (cur.split(',').some(x => x.trim() === text)) return;
    form.setFieldValue(field, cur ? `${cur}, ${text}` : text);
  };
  const lastRecord = sortedRecords.find(r => r.id !== editingRecord?.id) ?? null;

  /** ดึงทุกแบบบันทึกของ AN แล้วสรุปเฉพาะเวรที่ส่ง (ตามเวรและเวลาที่เลือกในฟอร์ม) */
  const openDraft = async () => {
    const shift = String(form.getFieldValue('shift_from') ?? '');
    const at = form.getFieldValue('handover_datetime') ? dayjs(form.getFieldValue('handover_datetime')) : dayjs();
    setDraftLoading(true);
    try {
      const res = await axios.get(`/api/v1/nursing-records/chart/${an}`, { headers: getHeaders() });
      const sections: ChartSection[] = res.data?.success ? (res.data.data?.sections ?? []) : [];
      const d = buildHandoverDraft(sections, { shift, at });
      if (d.lines.length === 0) {
        message.info(`ไม่พบบันทึกในเวร${shift} (${d.start.format('DD/MM HH:mm')}–${d.end.format('HH:mm')} น.)`);
        return;
      }
      setDraft(d);
      setDraftPick(new Set(d.lines.map((_, i) => i)));
    } catch (error) {
      message.error(serverMessage(error, 'ดึงบันทึกในเวรไม่สำเร็จ'));
    } finally {
      setDraftLoading(false);
    }
  };
  const applyDraft = () => {
    if (!draft) return;
    draft.lines.forEach((l, i) => {
      if (!draftPick.has(i)) return;
      if (l.field === 'safety_concerns' || l.field === 'pending_orders') {
        /* ข้อความสรุปมีจุลภาคในตัวได้ appendInline เทียบทีละท่อนจึงจับซ้ำไม่ได้ */
        if (!String(form.getFieldValue(l.field) ?? '').includes(l.text)) appendInline(l.field, l.text);
      }
      else appendLine(l.field, l.text);
    });
    message.success(`เติม ${draftPick.size} บรรทัดแล้ว — ตรวจทานก่อนบันทึก`);
    setDraft(null);
  };
  const copyFromLast = () => {
    if (!lastRecord) return;
    const vals: Record<string, string> = {};
    CARRY_FIELDS.forEach(k => { if (lastRecord[k]) vals[k] = String(lastRecord[k]); });
    form.setFieldsValue(vals);
    message.info(`ดึง B และข้อมูลเพิ่มเติมจากเวร${lastRecord.shift_from} ${dayjs(lastRecord.handover_datetime).format('DD/MM HH:mm')} แล้ว — ตรวจทานก่อนบันทึก`);
  };
  /** ข้อมูลผู้ป่วยขึ้นต้นช่อง S เช่น "ผู้ป่วยหญิง อายุ 66 ปี นอน รพ. วันที่ 3" */
  const patientIntro = (() => {
    const sex = patient?.sex === '1' ? 'ชาย' : patient?.sex === '2' ? 'หญิง' : '';
    const age = patient?.birthday ? `อายุ ${dayjs().diff(dayjs(patient.birthday), 'year')} ปี` : '';
    const reg = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
    const day = reg ? `นอน รพ. วันที่ ${dayjs().startOf('day').diff(dayjs(reg).startOf('day'), 'day') + 1}` : '';
    return [`ผู้ป่วย${sex}`, age, day].filter(Boolean).join(' ');
  })();
  /** ชื่อเพื่อนร่วมงานที่เคยส่ง/รับเวรกับผู้ป่วยรายนี้ — กดเลือกเป็นผู้รับได้ */
  const me = (getUserProfile()?.fullname || getUserProfile()?.name) || '';
  const colleagues = [...new Set(records.flatMap(r => [r.nurse_to, r.nurse_from]).filter((n): n is string => Boolean(n) && n !== me))].slice(0, 5);

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const headerItems = [
    { key: 'hn', label: 'HN', value: patient?.hn || '-' },
    { key: 'an', label: 'AN', value: an },
    { key: 'bed', label: 'เตียง', value: patient?.bed || patient?.bedno || '-' },
    { key: 'ward', label: 'หอผู้ป่วย', value: patient?.wardName || (patient as { ward_name?: string } | null)?.ward_name || patient?.ward || '-' },
    { key: 'doctor', label: 'แพทย์', value: (patient as { doctor_name?: string } | null)?.doctor_name || '-' },
    { key: 'admit', label: 'วันที่รับไว้', value: admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-' },
  ];

  const shiftTags = (r: HandoverRecord) => (
    <Flex align="center" gap={4}>
      <Tag color={shiftColor[r.shift_from] || 'default'} style={{ margin: 0 }}>{r.shift_from}</Tag>
      <PiArrowRightBold style={{ opacity: 0.45, fontSize: 11 }} />
      <Tag color={shiftColor[r.shift_to] || 'default'} style={{ margin: 0 }}>{r.shift_to}</Tag>
    </Flex>
  );

  return (
    <div style={{ background: 'var(--app-bg)', minHeight: '100vh' }}>
      <Navbar />
      <div style={{ padding: 16, maxWidth: 1600, margin: '0 auto' }}>
        {/* ── แถบผู้ป่วยบรรทัดเดียว (แบบเดียวกับบันทึกทางการพยาบาล) ── */}
        <Flex align="center" gap={12} wrap className="rounded-xl text-white"
          style={{ background: `linear-gradient(90deg, ${BRAND}, #00897b)`, padding: '10px 16px', marginBottom: 20 }}>
          <Flex align="center" gap={8} className="shrink-0">
            <PiArrowsLeftRightBold className="text-xl opacity-90" />
            <span className="font-bold">บันทึกการส่งเวร (SBAR)</span>
          </Flex>
          <span className="h-5 w-px bg-white/30 max-sm:hidden" />
          <span className="text-[15px] font-bold">{patientName}</span>
          <Flex gap={14} wrap className="text-xs">
            {headerItems.map(it => (
              <span key={it.key}><span className="opacity-70">{it.label}</span> <b className="font-semibold tabular-nums">{it.value}</b></span>
            ))}
          </Flex>
        </Flex>

        {loading ? (
          <FormSkeleton />
        ) : (
          <Row gutter={[16, 16]}>
            {/* ── ฟอร์ม ── */}
            <Col xs={24} xl={14}>
              <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false} className="ho-form"
                initialValues={{ handover_datetime: dayjs(), ...shiftsAt(dayjs()), nurse_from: (getUserProfile()?.fullname || getUserProfile()?.name) || '' }}
                onValuesChange={changed => {
                  /* เปลี่ยนเวลาแล้วเดาเวรใหม่ให้ — เฉพาะตอนเขียนใบใหม่ ไม่ทับค่าของใบที่กำลังแก้ */
                  if (changed.handover_datetime && !editingRecord) form.setFieldsValue(shiftsAt(dayjs(changed.handover_datetime)));
                }}
                /* Ctrl+Enter (⌘+Enter) = บันทึก ไม่ต้องเลื่อนหาปุ่ม */
                onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); form.submit(); } }}>
                <style>{`
                  .ho-form .ant-form-item-label > label { font-weight: 600; font-size: 13px; }
                  .ho-form .ant-form-item { margin-bottom: 12px; }
                `}</style>
                <Flex vertical gap={16}>
                  {editingRecord && (
                    <Alert type="warning" showIcon
                      title={`กำลังแก้ไขบันทึกส่งเวรวันที่ ${dayjs(editingRecord.handover_datetime).format('DD/MM/YYYY HH:mm')}`}
                      description="ระบบจะเก็บฉบับก่อนแก้ไว้ในประวัติ และต้องระบุเหตุผลก่อนบันทึก"
                      action={<Button size="small" onClick={resetForm}>ยกเลิกการแก้ไข</Button>} />
                  )}

                  <Card size="small" title={editingRecord ? 'แก้ไขบันทึกส่งเวร' : 'ส่งเวรใหม่'}
                    extra={!editingRecord && lastRecord && (
                      <Tooltip title="คัดลอก Background และข้อมูลเพิ่มเติมจากใบล่าสุด (S, A, R เขียนใหม่ของเวรนี้)">
                        <Button size="small" icon={<PiCopyBold />} onClick={copyFromLast}>
                          ดึงจากเวรก่อน ({lastRecord.shift_from} {dayjs(lastRecord.handover_datetime).format('DD/MM HH:mm')})
                        </Button>
                      </Tooltip>
                    )}>
                    {/* เวลา + เวรส่ง → เวรรับ แถวเดียว */}
                    <Flex gap={16} wrap align="flex-end">
                      <Form.Item label="วันที่/เวลา" name="handover_datetime" rules={[{ required: true, message: 'กรุณาระบุ' }]}>
                        <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: 175 }} allowClear={false} />
                      </Form.Item>
                      <div style={{ marginBottom: 14 }}>
                        {chip('now', 'ตอนนี้', () => { const d = dayjs(); form.setFieldsValue({ handover_datetime: d, ...(editingRecord ? {} : shiftsAt(d)) }); }, 'border-sky-200 bg-white text-sky-800 hover:bg-sky-50')}
                      </div>
                      <Form.Item label="เวรที่ส่ง" name="shift_from" rules={[{ required: true, message: 'กรุณาเลือก' }]}>
                        <Segmented options={SHIFTS.map(v => ({ value: v, label: <Tooltip title={SHIFT_HINT[v]}><span>{v}</span></Tooltip> }))} />
                      </Form.Item>
                      <PiArrowRightBold style={{ marginBottom: 20, opacity: 0.45 }} />
                      <Form.Item label="เวรที่รับ" name="shift_to" rules={[{ required: true, message: 'กรุณาเลือก' }]}>
                        <Segmented options={SHIFTS.map(v => ({ value: v, label: <Tooltip title={SHIFT_HINT[v]}><span>{v}</span></Tooltip> }))} />
                      </Form.Item>
                    </Flex>
                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item label="พยาบาลผู้ส่ง" name="nurse_from" tooltip="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" style={{ marginBottom: 0 }}>
                          <Input disabled />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item label="พยาบาลผู้รับ" name="nurse_to" style={{ marginBottom: 0 }}
                          extra={colleagues.length > 0 && (
                            <Flex gap={4} wrap style={{ marginTop: 6 }}>
                              {colleagues.map(n => chip(`n${n}`, <><PiUserBold style={{ opacity: 0.5 }} /> {n}</>, () => form.setFieldValue('nurse_to', n)))}
                            </Flex>
                          )}>
                          <Input placeholder="ชื่อผู้รับเวร" allowClear />
                        </Form.Item>
                      </Col>
                    </Row>
                  </Card>

                  {/* SBAR — 2×2 เมื่อจอกว้างพอ */}
                  <Card size="small" title="SBAR"
                    extra={
                      <Tooltip title="ดึงสัญญาณชีพ ความปวด แบบประเมิน I/O ยา Focus และบันทึกทางการพยาบาลที่บันทึกในเวรที่ส่ง มาให้เลือกเติมลงช่อง">
                        <Button size="small" type="primary" ghost data-view-only icon={<PiListChecksBold />} loading={draftLoading} onClick={openDraft}>
                          สรุปจากบันทึกเวรนี้
                        </Button>
                      </Tooltip>
                    }>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '4px 16px' }}>
                      {SBAR.map(f => (
                        <Form.Item key={f.key} name={f.key}
                          label={<Flex align="center" gap={6}><Tag color={f.tag} style={{ margin: 0, fontWeight: 700 }}>{f.letter}</Tag>{f.title} <span style={{ fontWeight: 400, opacity: 0.65 }}>({f.th})</span>{f.required && <span style={{ color: '#dc2626' }}>*</span>}</Flex>}
                          rules={f.required ? [{ required: true, message: 'กรุณาระบุ' }] : undefined}
                          extra={
                            <Flex gap={4} wrap style={{ marginTop: 6 }}>
                              {f.key === 'situation' && patientIntro && chip('pt', <><PiUserBold /> {patientIntro}</>,
                                () => appendLine('situation', patientIntro), 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 font-semibold')}
                              {f.key === 'situation' && latestVital && chip('vs', <><PiHeartbeatBold /> ใส่ V/S ล่าสุด {dayjs(latestVital.record_datetime).format('DD/MM HH:mm')}</>,
                                () => appendLine('situation', vitalLine(latestVital)), 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 font-semibold')}
                              {(PHRASES[f.key] ?? []).map(t => chip(`${f.key}${t}`, <><PiPlusBold style={{ opacity: 0.5 }} /> {t}</>, () => appendLine(f.key, t)))}
                            </Flex>
                          }>
                          <TextArea autoSize={{ minRows: 3, maxRows: 8 }} placeholder={f.placeholder} />
                        </Form.Item>
                      ))}
                    </div>
                  </Card>

                  <Card size="small" title="ข้อมูลเพิ่มเติม">
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 16px' }}>
                      {EXTRA.map(f => (
                        <Form.Item key={f.key} label={f.label} name={f.key}
                          extra={EXTRA_PHRASES[f.key] && (
                            <Flex gap={4} wrap style={{ marginTop: 6 }}>
                              {EXTRA_PHRASES[f.key].map(t => chip(`${f.key}${t}`, t, () => appendInline(f.key, t)))}
                            </Flex>
                          )}>
                          <Input placeholder={f.placeholder} allowClear />
                        </Form.Item>
                      ))}
                    </div>
                  </Card>

                  {/* แถบบันทึกติดขอบล่าง — ไม่ต้องเลื่อนหาปุ่ม */}
                  <Flex align="center" gap={8} style={{ position: 'sticky', bottom: 0, zIndex: 5, padding: '10px 0', background: 'var(--app-bg)' }}>
                    <Button type="primary" size="large" htmlType="submit" icon={<VscSave />} loading={saving} style={{ flex: 1 }}>
                      {editingRecord ? 'บันทึกการแก้ไข' : 'บันทึกการส่งเวร'}
                      <span style={{ fontSize: 11, opacity: 0.75, marginLeft: 8 }}>Ctrl+Enter</span>
                    </Button>
                    {editingRecord && <Button size="large" onClick={resetForm}>ยกเลิก</Button>}
                  </Flex>
                </Flex>
              </Form>
            </Col>

            {/* ── ประวัติ — ค้างอยู่ในจอขณะเลื่อนฟอร์ม ── */}
            <Col xs={24} xl={10}>
              <div className="xl:sticky xl:top-[calc(5rem+var(--nav-extra,0px))]">
                <Card size="small"
                  title={<Flex align="center" gap={6}><PiClockCounterClockwiseBold style={{ color: '#6366f1' }} />ประวัติการส่งเวร ({sortedRecords.length})</Flex>}
                  extra={
                    <Flex gap={6} align="center">
                    {sortedRecords.length > 0 && (
                      <Tooltip title="พิมพ์ทุกใบของผู้ป่วยรายนี้ (แบบฟอร์มเดียวกับสรุปเวชระเบียน)">
                        <Button size="small" icon={<PiPrinterBold />} onClick={() => setPrinting(sortedRecords)}>พิมพ์ทั้งหมด</Button>
                      </Tooltip>
                    )}
                    <Segmented data-view-only size="small" value={rightTab} onChange={v => setRightTab(String(v))}
                      options={[
                        { value: 'cards', label: <Flex align="center" gap={4}><PiCardsBold />การ์ด</Flex> },
                        { value: 'table', label: <Flex align="center" gap={4}><PiListBulletsBold />ตาราง</Flex> },
                      ]} />
                    </Flex>
                  }
                  styles={{ body: { padding: 12, maxHeight: 'calc(100vh - 170px)', overflowY: 'auto' } }}>
                  {sortedRecords.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีบันทึกการส่งเวร" />
                  ) : rightTab === 'table' ? (
                    <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                      pagination={{ pageSize: 10, size: 'small' }} scroll={{ x: 700 }} />
                  ) : (
                    <Flex vertical gap={10}>
                      {sortedRecords.map(rec => {
                        const extras = EXTRA.filter(f => rec[f.key]);
                        return (
                          <div key={rec.id} style={{
                            border: `1px solid ${editingRecord?.id === rec.id ? '#faad14' : 'var(--color-slate-200)'}`,
                            borderRadius: 10, padding: '10px 12px',
                            background: editingRecord?.id === rec.id ? 'rgba(250, 173, 20, 0.08)' : undefined,
                          }}>
                            {/* หัวการ์ด: เวลา เวร ผู้ส่ง→ผู้รับ และปุ่ม (เห็นตลอด ใช้บนแท็บเล็ตได้) */}
                            <Flex align="center" gap={8} wrap>
                              <b style={{ fontSize: 13 }} className="tabular-nums">{dayjs(rec.handover_datetime).format('DD/MM/YY HH:mm')}</b>
                              {shiftTags(rec)}
                              {(rec.ward_name || rec.ward_code) && <Tag style={{ margin: 0 }}>{rec.ward_name || `หอ ${rec.ward_code}`}</Tag>}
                              <span style={{ fontSize: 12, opacity: 0.7 }}>{rec.nurse_from} → {rec.nurse_to || '…'}</span>
                              <Flex gap={0} style={{ marginLeft: 'auto' }}>
                                <Tooltip title="พิมพ์ใบนี้"><Button type="text" size="small" icon={<PiPrinterBold />} aria-label="พิมพ์ใบนี้" onClick={() => setPrinting([rec])} /></Tooltip>
                                <Tooltip title="แก้ไข"><Button type="text" size="small" icon={<VscEdit />} onClick={() => handleEdit(rec)} /></Tooltip>
                                <Popconfirm title="ยืนยันลบ?" onConfirm={() => handleDelete(rec.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
                                  <Tooltip title="ลบ"><Button type="text" danger size="small" icon={<VscTrash />} /></Tooltip>
                                </Popconfirm>
                              </Flex>
                            </Flex>

                            {/* SBAR แถวละตัวอักษร — อ่านไล่ลงได้เร็ว ไม่กินที่เท่ากล่องสี */}
                            <div style={{ display: 'grid', gridTemplateColumns: '22px 1fr', gap: '4px 8px', marginTop: 8, fontSize: 13 }}>
                              {SBAR.filter(f => rec[f.key]).map(f => (
                                <React.Fragment key={f.key}>
                                  <Tooltip title={`${f.title} (${f.th})`}>
                                    <span style={{ width: 22, height: 22, borderRadius: 6, background: f.color, color: '#fff', fontWeight: 700, fontSize: 12, display: 'grid', placeItems: 'center' }}>{f.letter}</span>
                                  </Tooltip>
                                  <span style={{ whiteSpace: 'pre-line', lineHeight: '22px' }}>{rec[f.key]}</span>
                                </React.Fragment>
                              ))}
                            </div>

                            {extras.length > 0 && (
                              <Flex wrap gap="2px 14px" style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--color-slate-200)', fontSize: 12 }}>
                                {extras.map(f => (
                                  <span key={f.key}>
                                    <span style={{ opacity: 0.6, color: f.key === 'safety_concerns' ? '#dc2626' : undefined }}>{f.short}:</span> {rec[f.key]}
                                  </span>
                                ))}
                              </Flex>
                            )}

                            <div style={{ marginTop: 6 }}><SignatureLine rec={rec} table="forms" id={rec.id} label="ผู้ส่งเวรลงนาม" /></div>
                          </div>
                        );
                      })}
                    </Flex>
                  )}
                </Card>
              </div>
            </Col>
          </Row>
        )}
      </div>
      {printing && (
        <HandoverPrintModal open onClose={() => setPrinting(null)} records={printing} an={an}
          patient={patient as unknown as PatientRow | null} printedBy={me || '-'} />
      )}
      <Modal open={!!draft} onCancel={() => setDraft(null)} onOk={applyDraft} width={720}
        okText={`เติมลงช่อง (${draftPick.size})`} cancelText="ยกเลิก" okButtonProps={{ disabled: draftPick.size === 0 }}
        title={draft && <Flex align="center" gap={8}><PiListChecksBold style={{ color: BRAND }} />สรุปจากบันทึกเวร{form.getFieldValue('shift_from')} {draft.start.format('DD/MM HH:mm')}–{draft.end.format('HH:mm')} น.</Flex>}>
        {draft && (
          <Flex vertical gap={12}>
            <div style={{ fontSize: 12, opacity: 0.75 }}>
              สรุปจาก {draft.counts.map(c => `${c.title} ${c.n}`).join(' · ')} · ติ๊กออกบรรทัดที่ไม่ต้องการ ระบบเติมต่อท้ายข้อความเดิม ไม่ลบของที่พิมพ์ไว้ และยังไม่บันทึกจนกว่าจะกดบันทึกการส่งเวร
            </div>
            {DRAFT_GROUPS.map(g => {
              const items = draft.lines.map((l, i) => ({ l, i })).filter(x => x.l.field === g.field);
              if (items.length === 0) return null;
              const all = items.every(x => draftPick.has(x.i));
              return (
                <div key={g.field}>
                  <Flex align="center" gap={6} style={{ marginBottom: 4 }}>
                    <Checkbox checked={all} indeterminate={!all && items.some(x => draftPick.has(x.i))}
                      onChange={e => setDraftPick(prev => { const n = new Set(prev); items.forEach(x => (e.target.checked ? n.add(x.i) : n.delete(x.i))); return n; })} />
                    {g.letter && <Tag color={g.tag} style={{ margin: 0, fontWeight: 700 }}>{g.letter}</Tag>}
                    <b style={{ fontSize: 13 }}>{g.title}</b>
                  </Flex>
                  <Flex vertical gap={2} style={{ paddingLeft: 22 }}>
                    {items.map(({ l, i }) => (
                      <Checkbox key={i} checked={draftPick.has(i)}
                        onChange={e => setDraftPick(prev => { const n = new Set(prev); if (e.target.checked) n.add(i); else n.delete(i); return n; })}>
                        <span style={{ fontSize: 13 }}>{l.text}</span> <span style={{ fontSize: 11, opacity: 0.5 }}>· {l.source}</span>
                      </Checkbox>
                    ))}
                  </Flex>
                </div>
              );
            })}
          </Flex>
        )}
      </Modal>
    </div>
  );
}
