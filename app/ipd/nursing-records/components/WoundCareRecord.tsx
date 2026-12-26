'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert, Drawer, Empty } from 'antd';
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
import { PiBandaidsBold, PiListBulletsBold, PiPencilSimpleBold, PiClockBold, PiFirstAidKitBold, PiDropBold, PiFlagBold, PiMapPinBold, PiPlusBold, PiArrowClockwiseBold } from 'react-icons/pi';
import { ChoiceButtons, ChipSelect, asText, type Choice } from './formKit';
import WoundBodyMap, { WoundMapThumb, type BodyType, type WoundMark } from './WoundBodyMap';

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
  /** HIS: 1 = ชาย 2 = หญิง — ใช้เลือกแบบจำลองแผนผังแผล ไม่แสดงบนจอ */
  sex?: string | number | null;
  gender?: string | number | null;
  birthday?: string | null;
}

/** แบบจำลองเริ่มต้นของแผนผังแผล: อายุต่ำกว่า 12 ปี = เด็ก · ไม่งั้นตามเพศ (ไม่ทราบ = ให้แผนผังใช้ค่าเดิม) */
const bodyForPatient = (p: PatientInfo | null): BodyType | undefined => {
  if (!p) return undefined;
  const bd = p.birthday ? dayjs(p.birthday) : null;
  if (bd?.isValid() && dayjs().diff(bd, 'year') < 12) return 'child';
  const s = String(p.sex ?? p.gender ?? '');
  return s === '2' ? 'female' : s === '1' ? 'male' : undefined;
};

/** ฟิลด์ข้อความบางตัว backend รับได้ทั้งข้อความหรือรายการ (บันทึกเก่า) */
type TL = string | string[];
interface WoundRecord extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  wound_type: TL;
  wound_location: TL;
  wound_size?: string;
  wound_stage?: string;
  wound_appearance: TL;
  exudate_type?: TL;
  exudate_amount?: string;
  surrounding_skin?: TL;
  odor?: string;
  pain_score?: number;
  cleansing_solution: TL;
  dressing_type: TL;
  procedure_detail?: string;
  wound_status: string;
  next_dressing?: string;
  /** แผนผังตำแหน่งแผลบนรูปร่างกาย (หมุด + เส้นรอบแผล) */
  wound_map?: WoundMark[] | null;
  nurse_name?: string;
}

const woundTypes = [
  'แผลผ่าตัด (Surgical wound)', 'แผลกดทับ (Pressure ulcer)', 'แผลเบาหวาน (Diabetic wound)',
  'แผลไฟไหม้/น้ำร้อนลวก (Burn)', 'แผลฉีกขาด (Laceration)', 'แผลถลอก (Abrasion)',
  'แผลเจาะคอ (Tracheostomy)', 'แผล Drain site', 'แผล IV site', 'อื่นๆ',
];
const woundLocations = [
  'ศีรษะ', 'หน้าผาก', 'หน้าอก', 'ท้อง', 'หลัง', 'ก้นกบ (Sacrum)', 'สะโพก',
  'แขนซ้าย', 'แขนขวา', 'มือซ้าย', 'มือขวา', 'ขาซ้าย', 'ขาขวา', 'เท้าซ้าย', 'เท้าขวา', 'อื่นๆ',
];
const woundAppearances = [
  { value: 'clean', label: 'สะอาด', onTone: 'border-emerald-600 bg-emerald-600 text-white' },
  { value: 'granulation', label: 'Granulation (แดง)', onTone: 'border-red-500 bg-red-500 text-white' },
  { value: 'slough', label: 'Slough (เหลือง)', onTone: 'border-amber-500 bg-amber-500 text-white' },
  { value: 'necrotic', label: 'Necrotic (ดำ)', onTone: 'border-gray-800 bg-gray-800 text-white' },
  { value: 'epithelializing', label: 'Epithelializing (ชมพู)', onTone: 'border-pink-500 bg-pink-500 text-white' },
  { value: 'infected', label: 'ติดเชื้อ', onTone: 'border-orange-600 bg-orange-600 text-white' },
  { value: 'mixed', label: 'แบบผสม', onTone: 'border-violet-600 bg-violet-600 text-white' },
];
const APPEAR_TH: Record<string, string> = Object.fromEntries(woundAppearances.map(a => [a.value, a.label]));
const woundStages = ['Stage I', 'Stage II', 'Stage III', 'Stage IV', 'Unstageable', 'DTI'];
const STAGE_HINT = 'I ผิวแดงไม่มีแผลเปิด · II แผลตื้น/ถลอก/พอง · III ลึกถึงชั้นไขมัน · IV ลึกถึงกล้ามเนื้อ/กระดูก · DTI = Deep tissue injury';
const exudateTypes = ['Serous', 'Sanguineous', 'Serosanguineous', 'Purulent'];
const exudateAmounts = ['ไม่มี', 'เล็กน้อย', 'ปานกลาง', 'มาก'];
const odors = [{ value: 'ไม่มี', label: 'ไม่มี' }, { value: 'มีกลิ่นเล็กน้อย', label: 'เล็กน้อย' }, { value: 'มีกลิ่นมาก', label: 'มาก' }];
const cleansingSolutions = ['NSS (Normal Saline)', 'Betadine', 'Chlorhexidine', 'H2O2 (Hydrogen Peroxide)', 'Acetic acid', 'น้ำประปาสะอาด', 'อื่นๆ'];
const dressingTypes = ['Dry dressing', 'Wet dressing', 'Foam dressing', 'Hydrocolloid', 'Hydrogel', 'Alginate', 'Silver dressing', 'Film dressing', 'Gauze packing', 'VAC dressing', 'อื่นๆ'];
const NEXT_QUICK = ['พรุ่งนี้เช้า', 'วันละ 1 ครั้ง', 'วันละ 2 ครั้ง', 'วันเว้นวัน', 'เมื่อซึม/เปียก', 'ทุก 3 วัน'];
const STATUS: Choice<string>[] = [
  { value: 'improving', label: 'ดีขึ้น', sub: 'Improving', onTone: 'border-emerald-600 bg-emerald-600 text-white' },
  { value: 'stable', label: 'คงที่', sub: 'Stable', onTone: 'border-sky-600 bg-sky-600 text-white' },
  { value: 'worsening', label: 'แย่ลง', sub: 'Worsening', onTone: 'border-red-600 bg-red-600 text-white' },
  { value: 'healed', label: 'หายแล้ว', sub: 'Healed', onTone: 'border-cyan-600 bg-cyan-600 text-white' },
];
const statusTag: Record<string, { label: string; color: string }> = {
  improving: { label: 'ดีขึ้น', color: 'green' }, stable: { label: 'คงที่', color: 'blue' },
  worsening: { label: 'แย่ลง', color: 'red' }, healed: { label: 'หายแล้ว', color: 'cyan' },
};
/** ความปวด 0-10: สีตามระดับ (0 เขียว · 1-3 เหลือง · 4-6 ส้ม · 7-10 แดง) */
const painTone = (n: number) => (n === 0 ? 'bg-emerald-100 text-emerald-700' : n <= 3 ? 'bg-yellow-100 text-yellow-800' : n <= 6 ? 'bg-orange-100 text-orange-700' : 'bg-red-100 text-red-700');
const PAIN: Choice<number>[] = Array.from({ length: 11 }, (_, n) => ({ value: n, label: n, badgeTone: painTone(n) }));

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
const byTime = (a: WoundRecord, b: WoundRecord) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix();
/** ค่าเดียว (ฟอร์มใช้ chip เลือกข้อเดียว) จากข้อความหรือรายการ */
const one = (v: TL | undefined | null) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * ค่าในฟอร์ม · ลงครั้งใหม่ของแผลเดิม: เติมชนิด ตำแหน่ง น้ำยา และวัสดุปิดแผลจากครั้งล่าสุด
 * ลักษณะแผล สถานะ ความปวด ไม่คัดลอก (ต้องประเมินใหม่ทุกครั้ง)
 */
const toFormValues = (r: WoundRecord | null, at: Dayjs, prev?: WoundRecord | null) => {
  const b = r ?? prev ?? null;
  return {
    record_datetime: r ? dayjs(r.record_datetime) : at,
    wound_type: one(b?.wound_type), wound_location: one(b?.wound_location),
    /* แผลเดิม: หมุดอยู่ที่เดิม ปรับได้ถ้าขนาด/ขอบแผลเปลี่ยน */
    wound_map: b?.wound_map?.length ? b.wound_map : undefined,
    wound_size: r?.wound_size ?? undefined, wound_stage: b?.wound_stage ?? undefined,
    wound_appearance: r ? one(r.wound_appearance) : undefined,
    exudate_type: r ? one(r.exudate_type) : undefined, exudate_amount: r?.exudate_amount ?? undefined,
    odor: r?.odor ?? undefined, surrounding_skin: r ? asText(r.surrounding_skin) || undefined : undefined,
    cleansing_solution: one(b?.cleansing_solution), dressing_type: one(b?.dressing_type),
    procedure_detail: r?.procedure_detail ?? undefined,
    wound_status: r?.wound_status ?? undefined, pain_score: r?.pain_score ?? undefined,
    next_dressing: r?.next_dressing ?? b?.next_dressing ?? undefined,
    nurse_name: r?.nurse_name || defaultNurse(),
  };
};

/**
 * embedded = เปิดในลิ้นชักของฟอร์มปรอท · initialAt = วันที่คลิกมา (วันนั้นมีบันทึกแล้ว = เปิดครั้งล่าสุดของวันมาแก้)
 * onSaved = ให้ฟอร์มปรอทโหลดใหม่
 */
export default function WoundCareRecord({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<WoundRecord[]>([]);
  const [editing, setEditing] = useState<WoundRecord | null>(null);
  /** ครั้งล่าสุดก่อนหน้า — ใช้เติมข้อมูลแผลเดิมตอนลงครั้งใหม่ */
  const [prev, setPrev] = useState<WoundRecord | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as { record_datetime?: Dayjs; wound_type?: string; wound_location?: string };
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;
  const isPressure = /กดทับ|pressure/i.test(watched.wound_type ?? '');

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<WoundRecord[]> => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/wound-care/${an}`, { headers: getHeaders() });
      const rows: WoundRecord[] = res.data?.success ? (res.data.data || []) : [];
      setRecords(rows);
      return rows;
    } catch (error) {
      setRecords([]);
      Swal.fire({ icon: 'error', title: 'โหลดบันทึกไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      return [];
    }
  }, [an, getHeaders]);

  const latestBefore = (rows: WoundRecord[], at: Dayjs) => [...rows].filter(r => !dayjs(r.record_datetime).isAfter(at)).sort(byTime).pop() ?? null;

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
        const at = initialAt ?? dayjs();
        const hit = initialAt ? rows.filter(r => dayjs(r.record_datetime).isSame(initialAt, 'day')).sort(byTime).pop() : undefined;
        if (hit) setEditing(hit);
        else setPrev(latestBefore(rows, at));
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords, initialAt]);

  /** หน้าเต็ม: ฟอร์มอยู่ในลิ้นชัก · embedded: ฟอร์มแสดงในหน้าเสมอ (อยู่ในลิ้นชักของหน้าอื่นอยู่แล้ว) */
  const [formOpen, setFormOpen] = useState(false);

  const startEdit = (r: WoundRecord) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    if (embedded) formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else setFormOpen(true);
  };
  /** ลงครั้งใหม่ · from = แผลที่เลือก (ไม่ระบุ = ครั้งล่าสุด) · show = เปิดลิ้นชัก */
  const startNew = (rows = records, from?: WoundRecord | null, show = true) => {
    const at = initialAt ?? dayjs();
    const p = from === undefined ? latestBefore(rows, at) : from;
    setEditing(null);
    setPrev(p);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, at, p));
    if (show && !embedded) setFormOpen(true);
  };
  const closeForm = () => { if (!saving) setFormOpen(false); };

  const onFinish = async (values: Record<string, unknown> & { record_datetime?: Dayjs; pain_score?: number | null }) => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const at = values.record_datetime ? dayjs(values.record_datetime) : dayjs();
      const s = (k: string) => (values[k] == null || values[k] === '' ? null : values[k]);
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at),
        wound_type: values.wound_type, wound_location: values.wound_location,
        wound_map: Array.isArray(values.wound_map) && values.wound_map.length ? values.wound_map : null,
        wound_size: s('wound_size'), wound_stage: s('wound_stage'), wound_appearance: values.wound_appearance,
        exudate_type: s('exudate_type'), exudate_amount: s('exudate_amount'), surrounding_skin: s('surrounding_skin'), odor: s('odor'),
        pain_score: values.pain_score ?? null,
        cleansing_solution: values.cleansing_solution, dressing_type: values.dressing_type,
        procedure_detail: s('procedure_detail'), wound_status: values.wound_status, next_dressing: s('next_dressing'),
        nurse_name: s('nurse_name'),
      };
      if (editing) {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/wound-care/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/wound-care', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขสำเร็จ' : 'บันทึกสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      const same = embedded ? rows.filter(r => dayjs(r.record_datetime).isSame(at, 'day')).sort(byTime).pop() : undefined;
      if (same) startEdit(same); else { setFormOpen(false); startNew(rows, undefined, false); }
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
      const res = await deleteWithReason(`/api/v1/nursing-records/wound-care/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      if (editing?.id === id) startNew(rows, undefined, false);
      onSaved?.();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sortedRecords = [...records].sort((a, b) => byTime(b, a));
  /** แผลที่ดูแลอยู่: แยกตามตำแหน่ง + ชนิด · สถานะจากครั้งล่าสุด */
  const woundsNow = (() => {
    const m = new Map<string, { key: string; loc: string; type: string; last: WoundRecord; count: number }>();
    for (const r of [...records].sort(byTime)) {
      const loc = asText(r.wound_location), type = asText(r.wound_type);
      const key = `${loc}|${type}`;
      const cur = m.get(key);
      m.set(key, { key, loc, type, last: r, count: (cur?.count ?? 0) + 1 });
    }
    return [...m.values()].sort((a, b) => byTime(b.last, a.last));
  })();

  const columns: ColumnsType<WoundRecord> = [
    { title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 120, render: (v) => v ? <span className="whitespace-nowrap tabular-nums">{dayjs(v).format('DD/MM/YY HH:mm')}</span> : '-' },
    { title: 'ตำแหน่ง / ชนิด', key: 'wound', width: 190, render: (_, r) => <span className="text-xs"><b>{asText(r.wound_location)}</b><br /><span className="text-gray-500">{asText(r.wound_type)}</span></span> },
    { title: 'ลักษณะแผล', key: 'appear', width: 140, responsive: ['lg'], render: (_, r) => <span className="text-xs">{APPEAR_TH[one(r.wound_appearance) ?? ''] ?? asText(r.wound_appearance)}{r.wound_size ? <span className="text-gray-500"> · {r.wound_size}</span> : null}</span> },
    { title: 'วัสดุปิดแผล', key: 'dressing', width: 140, ellipsis: true, responsive: ['xxl'], render: (_, r) => <span className="text-xs">{asText(r.dressing_type)}</span> },
    { title: 'สถานะ', dataIndex: 'wound_status', key: 'wound_status', width: 80, align: 'center', render: (v) => <Tag color={statusTag[v]?.color} className="m-0 text-xs">{statusTag[v]?.label ?? v}</Tag> },
    { title: 'ปวด', dataIndex: 'pain_score', key: 'pain_score', width: 55, align: 'center', render: (v) => v == null ? '-' : <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${painTone(Number(v))}`}>{v}</span> },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 110, ellipsis: true },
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
  /** ป้ายหัวข้อ · ฟอร์มสั่ง mb-0 ให้ทุก Form.Item จึงเว้นระยะที่ป้ายแทน (first = หัวข้อแรกของกล่อง) */
  const label = (t: string, req = false, first = false) => <div className={`mb-1 text-xs font-semibold text-gray-600 ${first ? '' : 'mt-3'}`}>{req && <span className="text-red-500">* </span>}{t}</div>;

  /** แผนผังรวม: หมุดของแผลที่ยังไม่หาย (จากครั้งล่าสุดของแต่ละแผล) เรียงเลขใหม่ · nos = เลขหมุดของแต่ละแผล ใช้จับคู่กับการ์ด */
  const overview = (() => {
    const marks: WoundMark[] = [];
    const nos = new Map<string, number[]>();
    const byRec = new Map<number, number[]>();
    for (const w of woundsNow) {
      if (w.last.wound_status === 'healed') continue;
      let ns = byRec.get(w.last.id);
      if (!ns) {
        ns = [];
        for (const m of w.last.wound_map ?? []) { const no = marks.length + 1; marks.push({ ...m, no }); ns.push(no); }
        byRec.set(w.last.id, ns);
      }
      nos.set(w.key, ns);
    }
    return { marks, nos };
  })();
  const activeCount = woundsNow.filter(w => w.last.wound_status !== 'healed').length;

  const alerts = editing ? (
    embedded ? (
      <Alert type="info" showIcon className="mb-2!"
        title={<span className="text-sm">กำลังแก้บันทึก <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
        action={<Button size="small" onClick={() => startNew()}>ลงครั้งใหม่</Button>} />
    ) : null
  ) : prev ? (
    <Alert type="info" showIcon className="mb-2!"
      title={<span className="text-sm">เติมชนิด ตำแหน่ง น้ำยา และวัสดุปิดแผลจากบันทึก {dayjs(prev.record_datetime).format('DD/MM HH:mm')} ให้แล้ว</span>}
      description={<span className="text-xs">ทำแผลอื่น เปลี่ยนตำแหน่ง/ชนิดได้เลย · ลักษณะแผลและสถานะต้องประเมินใหม่ทุกครั้ง</span>} />
  ) : null;

  const formBody = (
    <Form form={form} layout="vertical" onFinish={onFinish}
      initialValues={toFormValues(editing, initialAt ?? dayjs(), editing ? null : prev)}
      className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">
      <section className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" aria-label="เวลาที่ทำแผล">
        <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่ทำแผล"
          right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
        <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}>
          <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่ทำแผล" />
        </Form.Item>
      </section>

      <section className="mb-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3" aria-label="ข้อมูลแผล">
        <SectionHead className="border-rose-200 bg-rose-100 text-rose-800" icon={<PiMapPinBold />} title="แผล"
          right={watched.wound_location ? <span className="text-xs">{watched.wound_location}</span> : undefined} />
        {label('ตำแหน่งบนร่างกาย', false, true)}
        <Form.Item name="wound_map">
          {/* ปักหมุดแล้วเติมช่อง "ตำแหน่ง" ให้ถ้ายังว่าง (แก้ได้) */}
          <WoundBodyMap defaultBody={bodyForPatient(patient)} onPlaced={loc => { if (!form.getFieldValue('wound_location')) form.setFieldValue('wound_location', loc); }} />
        </Form.Item>
        {label('ตำแหน่ง', true)}
        <Form.Item name="wound_location" rules={[{ required: true, message: 'เลือกตำแหน่ง' }]}>
          <ChipSelect single options={woundLocations} onTone="border-rose-600 bg-rose-600 text-white" />
        </Form.Item>
        {label('ชนิดแผล', true)}
        <Form.Item name="wound_type" rules={[{ required: true, message: 'เลือกชนิดแผล' }]}>
          <ChipSelect single options={woundTypes} onTone="border-rose-600 bg-rose-600 text-white" />
        </Form.Item>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Form.Item label="ขนาด (ยาว x กว้าง x ลึก cm)" name="wound_size">
            <Input placeholder="เช่น 3x2x0.5" />
          </Form.Item>
          <Form.Item label="ผิวหนังรอบแผล" name="surrounding_skin">
            <Input placeholder="เช่น ปกติ แดง บวม" />
          </Form.Item>
        </div>
        {isPressure && (
          <div className="mt-3">
            {label('Stage (แผลกดทับ)')}
            <Form.Item name="wound_stage" extra={<span className="text-xs">{STAGE_HINT}</span>}>
              <ChipSelect single options={woundStages} onTone="border-rose-600 bg-rose-600 text-white" />
            </Form.Item>
          </div>
        )}
      </section>

      <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 @container" aria-label="ลักษณะแผล">
        <SectionHead className="border-amber-200 bg-amber-100 text-amber-800" icon={<PiDropBold />} title="ลักษณะแผล" />
        {label('พื้นแผล', true, true)}
        <Form.Item name="wound_appearance" rules={[{ required: true, message: 'เลือกลักษณะแผล' }]}>
          <ChipSelect single options={woundAppearances} />
        </Form.Item>
        {label('สารคัดหลั่ง (Exudate)')}
        <Form.Item name="exudate_type">
          <ChipSelect single options={exudateTypes} onTone="border-amber-600 bg-amber-600 text-white" />
        </Form.Item>
        <div className="grid grid-cols-1 gap-x-2 @md:grid-cols-2">
          <div>
            {label('ปริมาณ')}
            <Form.Item name="exudate_amount"><ChipSelect single options={exudateAmounts} onTone="border-amber-600 bg-amber-600 text-white" /></Form.Item>
          </div>
          <div>
            {label('กลิ่น')}
            <Form.Item name="odor"><ChipSelect single options={odors} onTone="border-amber-600 bg-amber-600 text-white" /></Form.Item>
          </div>
        </div>
      </section>

      <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="การทำแผล">
        <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiFirstAidKitBold />} title="การทำแผล" />
        {label('น้ำยาล้างแผล', true, true)}
        <Form.Item name="cleansing_solution" rules={[{ required: true, message: 'เลือกน้ำยาล้างแผล' }]}>
          <ChipSelect single options={cleansingSolutions} onTone="border-sky-600 bg-sky-600 text-white" />
        </Form.Item>
        {label('วัสดุปิดแผล', true)}
        <Form.Item name="dressing_type" rules={[{ required: true, message: 'เลือกวัสดุปิดแผล' }]}>
          <ChipSelect single options={dressingTypes} onTone="border-sky-600 bg-sky-600 text-white" />
        </Form.Item>
        <Form.Item label="รายละเอียดการทำแผล" name="procedure_detail" className="[&]:mt-3!">
          <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="ขั้นตอน/สิ่งที่พบเพิ่มเติม..." />
        </Form.Item>
      </section>

      <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="ผลและแผน">
        <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiFlagBold />} title="ผลและแผน" />
        {label('สถานะแผลเทียบครั้งก่อน', true, true)}
        <Form.Item name="wound_status" rules={[{ required: true, message: 'เลือกสถานะแผล' }]}>
          <ChoiceButtons<string> options={STATUS} cols={4} size="sm" />
        </Form.Item>
        {label('ความปวดขณะทำแผล (0-10)')}
        <Form.Item name="pain_score">
          <ChoiceButtons<number> options={PAIN.map(p => ({ ...p, label: '', badge: p.value }))} cols={11} size="sm" allowClear onTone="border-gray-700 bg-gray-700 text-white" />
        </Form.Item>
        {label('ทำแผลครั้งถัดไป')}
        <Form.Item name="next_dressing">
          <Input placeholder="เช่น ทำแผลซ้ำพรุ่งนี้เช้า" />
        </Form.Item>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {NEXT_QUICK.map(t => (
            <button key={t} type="button" onClick={() => form.setFieldValue('next_dressing', t)}
              className="cursor-pointer rounded-full border border-teal-200 bg-white px-2.5 py-0.5 text-xs text-teal-800 hover:bg-teal-50">{t}</button>
          ))}
        </div>
      </section>

      <Form.Item label="พยาบาลผู้ทำแผล" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ">
        <Input disabled />
      </Form.Item>

      {embedded && (
        <div className="sticky bottom-0 z-10 -mx-3 px-3 pt-2 pb-3 bg-white border-t border-gray-100">
          <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} className="w-full shadow-md" size="large">
            {editing ? 'บันทึกการแก้ไข' : 'บันทึกการทำแผล'}
          </Button>
        </div>
      )}
    </Form>
  );

  const statusBar = (s: string) => (s === 'worsening' ? 'border-l-red-500 border-red-200' : s === 'improving' ? 'border-l-emerald-500 border-gray-200' : s === 'healed' ? 'border-l-cyan-500 border-gray-200' : 'border-l-sky-500 border-gray-200');
  const pinBadge = (n: number) => (
    <span key={n} className="inline-flex size-5 items-center justify-center rounded-full bg-rose-600 text-[11px] font-bold text-white tabular-nums">{n}</span>
  );

  /** การ์ดแผลที่ดูแล · หน้าเต็มมีปุ่ม "ทำแผลนี้ต่อ" (ลงครั้งใหม่ของแผลนี้) และ "แก้ครั้งล่าสุด" */
  const woundCards = woundsNow.length === 0 ? (
    <div className="py-10 text-center text-sm text-gray-500">ยังไม่มีบันทึกการทำแผลของผู้ป่วยรายนี้</div>
  ) : (
    <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
      {woundsNow.map(w => {
        const st = statusTag[w.last.wound_status];
        const nos = overview.nos.get(w.key) ?? [];
        const healed = w.last.wound_status === 'healed';
        return (
          <article key={w.key} className={`flex flex-col rounded-xl border-l-4 border bg-white p-3 ${statusBar(w.last.wound_status)} ${healed ? 'opacity-75' : ''}`}>
            <div className="flex items-center gap-2">
              {nos.length > 0 && <span className="flex shrink-0 gap-0.5" aria-label={`หมุด ${nos.join(', ')}`}>{nos.map(pinBadge)}</span>}
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{w.loc}</span>
              {st && <Tag color={st.color} className="m-0 text-xs">{st.label}</Tag>}
            </div>
            <div className="truncate text-xs text-gray-500">{w.type}{w.last.wound_stage ? ` · ${w.last.wound_stage}` : ''}{w.last.wound_size ? ` · ${w.last.wound_size}` : ''}</div>
            <div className="mt-1.5 text-xs text-gray-700">
              ล่าสุด {dayjs(w.last.record_datetime).format('DD/MM HH:mm')} · {APPEAR_TH[one(w.last.wound_appearance) ?? ''] ?? asText(w.last.wound_appearance)} · ทำแล้ว {w.count} ครั้ง
            </div>
            <div className="mt-0.5 text-xs text-gray-500">{asText(w.last.dressing_type)}</div>
            {w.last.next_dressing && <div className="mt-0.5 text-xs font-semibold text-teal-700">ครั้งถัดไป: {w.last.next_dressing}</div>}
            <div className="mt-auto flex flex-wrap justify-end gap-1.5 pt-2">
              <Button size="small" icon={<PiPencilSimpleBold />} onClick={() => startEdit(w.last)}>แก้ครั้งล่าสุด</Button>
              {!healed && (
                <Button size="small" type="primary" ghost icon={<PiArrowClockwiseBold />} onClick={() => startNew(records, w.last)}>ทำแผลนี้ต่อ</Button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );

  const history = records.length > 0 && (
    <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
      pagination={{ pageSize: 10, size: 'small', hideOnSinglePage: true }} scroll={{ x: 600 }}
      rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
      expandable={{
        expandedRowRender: r => (
          <div className="flex flex-wrap items-start gap-4 text-xs text-gray-700">
            <WoundMapThumb marks={r.wound_map} height={140} />
            <div className="min-w-60 flex-1 space-y-1">
              <div><b>ลักษณะ:</b> {APPEAR_TH[one(r.wound_appearance) ?? ''] ?? asText(r.wound_appearance)}{r.wound_size ? ` · ขนาด ${r.wound_size}` : ''}{r.wound_stage ? ` · ${r.wound_stage}` : ''}{r.exudate_type ? ` · Exudate ${asText(r.exudate_type)} ${r.exudate_amount ?? ''}` : ''}{r.odor ? ` · กลิ่น ${r.odor}` : ''}{r.surrounding_skin ? ` · ผิวรอบแผล ${asText(r.surrounding_skin)}` : ''}</div>
              <div><b>ทำแผล:</b> {asText(r.cleansing_solution)} · {asText(r.dressing_type)}{r.procedure_detail ? ` · ${r.procedure_detail}` : ''}</div>
              {r.next_dressing && <div><b>ครั้งถัดไป:</b> {r.next_dressing}</div>}
              <div className="flex justify-end pt-1"><SignatureLine rec={r} table="forms" id={r.id} label="ทำแผลโดย" /></div>
            </div>
          </div>
        ),
      }}
      className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-50! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!" />
  );

  /* ---------- embedded: ฟอร์ม + ภาพรวมเคียงกันแบบเดิม (อยู่ในลิ้นชักของหน้าอื่นแล้ว) ---------- */
  if (embedded) {
    return (
      <div className="font-sans @container">
        {loading ? <FormSkeleton /> : (
          <div className="grid grid-cols-1 @3xl:grid-cols-5 gap-4">
            <Card size="small" className="shadow-sm rounded-xl border border-gray-100 @container @3xl:col-span-2"
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-teal-700'}`}>{editing ? 'แก้ไขบันทึกการทำแผล' : 'บันทึกการทำแผล'}</span>}>
              {alerts}
              {formBody}
            </Card>
            <Card size="small" className="shadow-sm rounded-xl border border-gray-100 @container @3xl:col-span-3"
              title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiBandaidsBold aria-hidden /> แผลที่ดูแล <span className="font-normal text-gray-500">({woundsNow.length} แผล · ทำแผล {records.length} ครั้ง)</span></span>}>
              <div className="mb-4">{woundCards}</div>
              {records.length > 0 && <div className="mb-2 flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการทำแผล</div>}
              {history}
            </Card>
          </div>
        )}
      </div>
    );
  }

  /* ---------- หน้าเต็ม: ภาพรวมเต็มความกว้าง · ฟอร์มอยู่ในลิ้นชักขวา ---------- */
  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 max-w-7xl mx-auto">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiBandaidsBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">บันทึกการทำแผล (Wound Care)</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="text-white/90 text-sm font-semibold">{patientName}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bed || patient?.bedno || '-'}</span>
                <span className="text-white/70 text-xs">Admit: {formattedAdmitDate}</span>
              </div>
            </div>
          </div>
          <Button size="large" icon={<PiPlusBold />} onClick={() => startNew(records, null)} disabled={loading}
            className="border-none! bg-white! font-bold text-[#006b5f]! shadow-sm hover:bg-teal-50!">
            ทำแผลใหม่
          </Button>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : records.length === 0 ? (
          <div className="rounded-xl border border-gray-100 bg-white py-14 shadow-sm">
            <Empty description="ยังไม่มีบันทึกการทำแผลของผู้ป่วยรายนี้">
              <Button type="primary" icon={<PiPlusBold />} onClick={() => startNew(records, null)}>บันทึกการทำแผลครั้งแรก</Button>
            </Empty>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
              <div className="lg:sticky lg:top-[calc(5rem+var(--nav-extra,0px))]"><Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiMapPinBold aria-hidden /> ตำแหน่งแผลปัจจุบัน</span>}>
                {overview.marks.length ? (
                  <>
                    <div className="flex justify-center"><WoundMapThumb marks={overview.marks} height={260} /></div>
                    <ul className="mt-3 space-y-1 text-xs">
                      {woundsNow.filter(w => w.last.wound_status !== 'healed').map(w => (
                        <li key={w.key} className="flex items-center gap-1.5">
                          <span className="flex shrink-0 gap-0.5">{(overview.nos.get(w.key) ?? []).map(pinBadge)}</span>
                          <span className="min-w-0 truncate"><b>{w.loc}</b> <span className="text-gray-500">· {w.type}</span></span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="py-10 text-center text-xs text-gray-500">{activeCount ? 'แผลที่ดูแลอยู่ยังไม่ได้ปักหมุดบนแผนผัง' : 'ไม่มีแผลที่ยังดูแลอยู่'}</div>
                )}
              </Card></div>

              <div className="min-w-0 space-y-4 lg:col-span-2">
                <Card size="small" className="shadow-sm rounded-xl border border-gray-100 @container"
                  title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiBandaidsBold aria-hidden /> แผลที่ดูแล <span className="font-normal text-gray-500">({activeCount} แผลที่ยังดูแล · ทำแผล {records.length} ครั้ง)</span></span>}>
                  {woundCards}
                </Card>
                <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                  title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการทำแผล</span>}>
                  {history}
                </Card>
              </div>
          </div>
        )}
      </div>

      {/* ---------- ลิ้นชักบันทึก/แก้ไขการทำแผล ---------- */}
      <Drawer focusable={{ trap: false }}
        open={formOpen}
        onClose={closeForm}
        placement="right"
        size="min(720px, 100vw)"
        forceRender
        title={
          <div className="leading-tight">
            <div className="font-bold">{editing ? 'แก้ไขบันทึกการทำแผล' : 'บันทึกการทำแผล'}</div>
            <div className="text-xs font-normal text-gray-500">
              {editing ? `บันทึก ${dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')} · บันทึกจะทับรายการเดิม` : `${patientName} · เตียง ${patient?.bed || patient?.bedno || '-'}`}
            </div>
          </div>
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button onClick={closeForm} disabled={saving}>ยกเลิก</Button>
            <Button type="primary" icon={<VscSave />} loading={saving} onClick={() => form.submit()}>
              {editing ? 'บันทึกการแก้ไข' : 'บันทึกการทำแผล'}
            </Button>
          </div>
        }
      >
        {alerts}
        {!loading && formBody}
      </Drawer>
    </div>
  );
}
