'use client';

/**
 * บันทึกการดูแลพิเศษ (Special Care)
 *
 * หน้าหลักเป็นรายการบันทึกแบบไทม์ไลน์รายวัน · ฟอร์มเพิ่ม/แก้อยู่ในลิ้นชักด้านขวา (แบบเดียวกับแบบบันทึกอื่นในฟอร์มปรอท)
 * ปุ่มแก้ไข/ลบ/ลงซ้ำ แสดงตลอด ไม่ซ่อนไว้รอเมาส์ชี้ (แท็บเล็ตและมือถือไม่มี hover)
 * เวรคำนวณจากเวลาที่บันทึก ไม่ต้องเลือกเอง
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Form, Input, DatePicker, Button, Tag, Table, Popconfirm, Drawer, Segmented, Empty, Tooltip } from 'antd';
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
import { VscSave, VscTrash, VscEdit } from 'react-icons/vsc';
import {
  PiShieldCheckBold, PiListBulletsBold, PiPlusBold, PiClockBold, PiFirstAidKitBold, PiNotePencilBold,
  PiArrowClockwiseBold, PiWrenchBold, PiCardsBold, PiWarningBold,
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

interface SpecialCare extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  care_type: string;
  care_detail: string;
  procedure_done?: string;
  patient_response?: string;
  complications?: string;
  equipment_used?: string;
  next_plan?: string;
  nurse_name?: string;
}

/**
 * ประเภทการดูแล — สีเขียนเป็น class เต็ม (Tailwind หา class จากข้อความ)
 * bar = แถบสีซ้ายของการ์ด · on = ปุ่มตอนเลือกในฟอร์ม · tag = สีป้ายของ antd · eq = ตัวอย่างอุปกรณ์
 */
const CARE_TYPES: { value: string; label: string; th: string; tag: string; bar: string; on: string; eq: string }[] = [
  { value: 'suction', label: 'Suction', th: 'ดูดเสมหะ', tag: 'blue', bar: 'border-l-blue-500', on: 'border-blue-600 bg-blue-600 text-white', eq: 'เช่น Suction catheter No.12' },
  { value: 'o2therapy', label: 'O2 Therapy', th: 'ให้ออกซิเจน', tag: 'cyan', bar: 'border-l-cyan-500', on: 'border-cyan-600 bg-cyan-600 text-white', eq: 'เช่น Cannula 3 LPM / Mask with bag 10 LPM' },
  { value: 'ventilator', label: 'Ventilator Care', th: 'เครื่องช่วยหายใจ', tag: 'red', bar: 'border-l-red-500', on: 'border-red-600 bg-red-600 text-white', eq: 'เช่น Ventilator mode / setting' },
  { value: 'tracheostomy', label: 'Tracheostomy Care', th: 'ดูแลท่อเจาะคอ', tag: 'volcano', bar: 'border-l-orange-600', on: 'border-orange-700 bg-orange-700 text-white', eq: 'เช่น Tracheostomy tube No.7.5' },
  { value: 'chest_tube', label: 'Chest Tube Care', th: 'ดูแลสายระบายทรวงอก', tag: 'orange', bar: 'border-l-orange-400', on: 'border-orange-500 bg-orange-500 text-white', eq: 'เช่น ICD No.28 ต่อขวด 2 ขวด' },
  { value: 'cvc', label: 'CVC / Central Line', th: 'ดูแลสายสวนหลอดเลือดดำใหญ่', tag: 'purple', bar: 'border-l-purple-500', on: 'border-purple-600 bg-purple-600 text-white', eq: 'เช่น Transparent dressing' },
  { value: 'ngt', label: 'NG Tube Care', th: 'ดูแลสายให้อาหาร', tag: 'green', bar: 'border-l-green-500', on: 'border-green-600 bg-green-600 text-white', eq: 'เช่น NG tube No.14 ระยะ 55 ซม.' },
  { value: 'foley', label: 'Foley Catheter', th: 'ดูแลสายสวนปัสสาวะ', tag: 'lime', bar: 'border-l-lime-500', on: 'border-lime-600 bg-lime-600 text-white', eq: 'เช่น Foley No.16' },
  { value: 'wound_vac', label: 'Wound VAC', th: 'แผลระบบสุญญากาศ', tag: 'magenta', bar: 'border-l-pink-500', on: 'border-pink-600 bg-pink-600 text-white', eq: 'เช่น -125 mmHg ต่อเนื่อง' },
  { value: 'dialysis', label: 'Dialysis Care', th: 'ฟอกเลือด/ล้างไต', tag: 'geekblue', bar: 'border-l-indigo-500', on: 'border-indigo-600 bg-indigo-600 text-white', eq: 'เช่น HD catheter / CAPD' },
  { value: 'blood_transfusion', label: 'Blood Transfusion', th: 'ให้เลือด/ส่วนประกอบของเลือด', tag: 'red', bar: 'border-l-rose-600', on: 'border-rose-700 bg-rose-700 text-white', eq: 'เช่น Blood set with filter' },
  { value: 'isolation', label: 'Isolation Precaution', th: 'แยกผู้ป่วย', tag: 'gold', bar: 'border-l-amber-500', on: 'border-amber-600 bg-amber-600 text-white', eq: 'เช่น Gown, Glove, N95' },
  { value: 'cpr', label: 'CPR / Resuscitation', th: 'ช่วยฟื้นคืนชีพ', tag: 'red', bar: 'border-l-red-700', on: 'border-red-800 bg-red-800 text-white', eq: 'เช่น รถ Emergency, Defibrillator' },
  { value: 'other', label: 'อื่น ๆ', th: 'ระบุในรายละเอียด', tag: 'default', bar: 'border-l-gray-400', on: 'border-gray-700 bg-gray-700 text-white', eq: 'ระบุอุปกรณ์ที่ใช้' },
];
const typeOf = (v: string) => CARE_TYPES.find(c => c.value === v);
const typeLabel = (v: string) => typeOf(v)?.label ?? v;

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');

const dayHead = new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
const NONE = 'ไม่มี';

type Mode = { kind: 'new'; from?: SpecialCare } | { kind: 'edit'; rec: SpecialCare };

export default function SpecialCareRecord({ an }: { an: string }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<SpecialCare[]>([]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [filter, setFilter] = useState<string>('all');

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async () => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/special/${an}`, { headers: getHeaders() });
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
        const patientRes = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: getHeaders() });
        if (patientRes.data?.success && patientRes.data.data) {
          const p = Array.isArray(patientRes.data.data) ? patientRes.data.data[0] : patientRes.data.data;
          setPatient(p);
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

  const myName = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';

  /** เปิดลิ้นชัก: ใหม่ · ลงซ้ำจากบันทึกเดิม (เติมประเภท/รายละเอียด/อุปกรณ์/แผน เวลาเป็นตอนนี้) · แก้ไข */
  const openForm = (m: Mode, presetType?: string) => {
    form.resetFields();
    if (m.kind === 'edit') {
      form.setFieldsValue({ ...m.rec, record_datetime: m.rec.record_datetime ? dayjs(m.rec.record_datetime) : dayjs() });
    } else {
      const f = m.from;
      form.setFieldsValue({
        record_datetime: dayjs(), nurse_name: myName(),
        care_type: f?.care_type ?? presetType, care_detail: f?.care_detail, equipment_used: f?.equipment_used, next_plan: f?.next_plan,
      });
    }
    setMode(m);
  };
  const closeForm = () => { if (!saving) setMode(null); };

  const onFinish = async (values: Record<string, unknown>) => {
    setSaving(true);
    try {
      const at = values.record_datetime ? dayjs(values.record_datetime as Dayjs) : dayjs();
      const s = (k: string) => (typeof values[k] === 'string' && (values[k] as string).trim() ? (values[k] as string).trim() : null);
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at), care_type: values.care_type, care_detail: s('care_detail'),
        procedure_done: s('procedure_done'), patient_response: s('patient_response'),
        complications: s('complications'), equipment_used: s('equipment_used'),
        next_plan: s('next_plan'), nurse_name: s('nurse_name'),
      };
      if (mode?.kind === 'edit') {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/special/${mode.rec.id}`, { ...payload, amend_reason: reason }, { headers: getHeaders() }));
        if (!res) return;
      } else {
        await axios.post('/api/v1/nursing-records/special', payload, { headers: getHeaders() });
      }
      setMode(null);
      Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ', timer: 1200, showConfirmButton: false });
      await fetchRecords();
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: serverMessage(error, 'เกิดข้อผิดพลาด'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await deleteWithReason(`/api/v1/nursing-records/special/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1200, showConfirmButton: false });
      await fetchRecords();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sorted = useMemo(() => [...records].sort((a, b) => dayjs(b.record_datetime).valueOf() - dayjs(a.record_datetime).valueOf()), [records]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of sorted) m.set(r.care_type, (m.get(r.care_type) ?? 0) + 1);
    return m;
  }, [sorted]);
  const shown = filter === 'all' ? sorted : sorted.filter(r => r.care_type === filter);
  const days = useMemo(() => {
    const g: { key: string; label: string; rows: SpecialCare[] }[] = [];
    for (const r of shown) {
      const d = dayjs(r.record_datetime);
      const key = d.format('YYYY-MM-DD');
      if (g.at(-1)?.key !== key) g.push({ key, label: dayHead.format(d.toDate()), rows: [] });
      g.at(-1)!.rows.push(r);
    }
    return g;
  }, [shown]);
  /** ประเภทที่ลงไว้ใน 24 ชม. ล่าสุด — ปุ่มลงซ้ำด่วนบนแถบเครื่องมือ */
  const recent = useMemo(() => {
    const since = dayjs().subtract(24, 'hour');
    const seen = new Map<string, SpecialCare>();
    for (const r of sorted) if (dayjs(r.record_datetime).isAfter(since) && !seen.has(r.care_type)) seen.set(r.care_type, r);
    return [...seen.values()];
  }, [sorted]);

  const actions = (r: SpecialCare, labels = false) => (
    <div className="flex items-center gap-1">
      <Tooltip title="ลงครั้งใหม่ด้วยประเภท รายละเอียด อุปกรณ์ และแผนเดิม">
        <Button size="small" icon={<PiArrowClockwiseBold />} onClick={() => openForm({ kind: 'new', from: r })} aria-label="ลงซ้ำ">{labels ? 'ลงซ้ำ' : null}</Button>
      </Tooltip>
      <Button size="small" icon={<VscEdit />} onClick={() => openForm({ kind: 'edit', rec: r })} aria-label="แก้ไข" className="text-blue-600!">{labels ? 'แก้ไข' : null}</Button>
      <Popconfirm title="ลบบันทึกนี้?" onConfirm={() => handleDelete(r.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
        <Button size="small" danger icon={<VscTrash />} aria-label="ลบ" />
      </Popconfirm>
    </div>
  );

  const columns: ColumnsType<SpecialCare> = [
    { title: 'วันที่/เวลา', dataIndex: 'record_datetime', key: 'record_datetime', width: 124, render: (v) => v ? <span className="tabular-nums whitespace-nowrap">{dayjs(v).format('DD/MM/YY HH:mm')}</span> : '-' },
    { title: 'เวร', dataIndex: 'shift', key: 'shift', width: 56, align: 'center', render: (v, r) => { const s = v || shiftOfTime(dayjs(r.record_datetime)); return <Tag color={shiftColor[s] || 'default'} className="m-0 text-xs">{s}</Tag>; } },
    { title: 'ประเภท', dataIndex: 'care_type', key: 'care_type', width: 150, render: (v) => <Tag color={typeOf(v)?.tag || 'default'} className="m-0 whitespace-normal">{typeLabel(v)}</Tag> },
    { title: 'รายละเอียด', dataIndex: 'care_detail', key: 'care_detail', ellipsis: { showTitle: true } },
    { title: 'ผู้บันทึก', dataIndex: 'nurse_name', key: 'nurse_name', width: 120, ellipsis: true, responsive: ['md'] },
    { title: '', key: 'action', width: 112, align: 'right', render: (_, r) => actions(r) },
  ];

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';

  const watchedAt = Form.useWatch('record_datetime', form) as Dayjs | undefined;
  const watchedType = Form.useWatch('care_type', form) as string | undefined;
  const shiftNow = watchedAt ? shiftOfTime(dayjs(watchedAt)) : undefined;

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
          <Button size="large" icon={<PiPlusBold />} onClick={() => openForm({ kind: 'new' })}
            className="border-none! bg-white! font-bold text-[#006b5f]! shadow-sm hover:bg-teal-50!">
            เพิ่มบันทึก
          </Button>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <>
            {/* แถบเครื่องมือ: กรองตามประเภท · ลงซ้ำด่วน · สลับมุมมอง */}
            <div className="mb-4 rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-gray-700">บันทึกทั้งหมด {sorted.length} รายการ</span>
                <Segmented size="small" className="ml-auto" value={view} onChange={v => setView(v as 'cards' | 'table')}
                  options={[
                    { value: 'cards', label: <span className="flex items-center gap-1"><PiCardsBold /> รายวัน</span> },
                    { value: 'table', label: <span className="flex items-center gap-1"><PiListBulletsBold /> ตาราง</span> },
                  ]} />
              </div>
              {counts.size > 1 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-gray-500">กรอง:</span>
                  <ChipSelect single value={filter === 'all' ? null : filter} onChange={v => setFilter((v as string | null) ?? 'all')}
                    options={[...counts.entries()].map(([k, n]) => ({ value: k, label: <>{typeLabel(k)} <span className="tabular-nums opacity-70">{n}</span></> }))} />
                </div>
              )}
              {recent.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2">
                  <span className="text-xs text-gray-500">ลงซ้ำด่วน (24 ชม.):</span>
                  {recent.map(r => (
                    <Button key={r.care_type} size="small" icon={<PiArrowClockwiseBold />} onClick={() => openForm({ kind: 'new', from: r })}>
                      {typeLabel(r.care_type)}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            {shown.length === 0 ? (
              <div className="rounded-xl border border-gray-100 bg-white py-14 shadow-sm">
                <Empty description="ยังไม่มีบันทึกการดูแลพิเศษ">
                  <Button type="primary" icon={<PiPlusBold />} onClick={() => openForm({ kind: 'new' })}>เพิ่มบันทึกแรก</Button>
                </Empty>
              </div>
            ) : view === 'table' ? (
              <div className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
                <Table columns={columns} dataSource={shown} rowKey="id" size="small" tableLayout="fixed"
                  pagination={{ pageSize: 15, size: 'small', hideOnSinglePage: true }} locale={{ emptyText: 'ยังไม่มีบันทึก' }}
                  className="[&_.ant-table-thead_.ant-table-cell]:bg-rose-50! [&_.ant-table-thead_.ant-table-cell]:text-rose-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!" />
              </div>
            ) : (
              <div className="space-y-5">
                {days.map(d => (
                  <section key={d.key} aria-label={d.label}>
                    <div className="mb-2 flex items-center gap-2">
                      <span className="text-sm font-bold text-gray-700">{d.label}</span>
                      <span className="text-xs text-gray-400">{d.rows.length} รายการ</span>
                      <span className="h-px flex-1 bg-gray-200" aria-hidden />
                    </div>
                    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                      {d.rows.map(rec => {
                        const t = typeOf(rec.care_type);
                        const at = dayjs(rec.record_datetime);
                        const s = rec.shift || shiftOfTime(at);
                        const comp = rec.complications && rec.complications.trim() !== NONE ? rec.complications : null;
                        return (
                          <article key={rec.id} className={`flex flex-col rounded-xl border border-l-4 border-gray-100 bg-white p-3 shadow-sm ${t?.bar ?? 'border-l-gray-400'}`}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-lg font-bold tabular-nums text-gray-800">{at.format('HH:mm')}</span>
                              <Tag color={shiftColor[s] || 'default'} className="m-0 text-xs">เวร{s}</Tag>
                              <Tag color={t?.tag || 'default'} className="m-0 text-xs font-semibold">{typeLabel(rec.care_type)}</Tag>
                              <div className="ml-auto">{actions(rec)}</div>
                            </div>
                            <div className="mt-1.5 text-sm font-semibold text-gray-800">{rec.care_detail || <span className="text-gray-400">ไม่ได้ระบุรายละเอียด</span>}</div>
                            <dl className="mt-2 space-y-1 text-xs">
                              {rec.procedure_done && <div className="flex gap-1.5"><dt className="w-20 shrink-0 font-bold text-gray-500">สิ่งที่ทำ</dt><dd className="m-0 text-gray-700 whitespace-pre-line">{rec.procedure_done}</dd></div>}
                              {rec.patient_response && <div className="flex gap-1.5"><dt className="w-20 shrink-0 font-bold text-gray-500">การตอบสนอง</dt><dd className="m-0 text-gray-700 whitespace-pre-line">{rec.patient_response}</dd></div>}
                              {rec.equipment_used && <div className="flex gap-1.5"><dt className="w-20 shrink-0 font-bold text-gray-500">อุปกรณ์</dt><dd className="m-0 text-gray-700">{rec.equipment_used}</dd></div>}
                              {comp ? (
                                <div className="flex gap-1.5 rounded-md bg-red-50 px-1.5 py-1"><dt className="flex w-[4.6rem] shrink-0 items-center gap-1 font-bold text-red-600"><PiWarningBold aria-hidden />แทรกซ้อน</dt><dd className="m-0 text-red-800 whitespace-pre-line">{comp}</dd></div>
                              ) : rec.complications ? (
                                <div className="flex gap-1.5"><dt className="w-20 shrink-0 font-bold text-gray-500">แทรกซ้อน</dt><dd className="m-0 text-gray-500">ไม่มี</dd></div>
                              ) : null}
                              {rec.next_plan && <div className="flex gap-1.5 rounded-md bg-amber-50 px-1.5 py-1"><dt className="w-[4.6rem] shrink-0 font-bold text-amber-700">แผนต่อไป</dt><dd className="m-0 text-gray-700 whitespace-pre-line">{rec.next_plan}</dd></div>}
                            </dl>
                            <div className="mt-auto border-t border-gray-50 pt-2">
                              <SignatureLine rec={rec} table="forms" id={rec.id} label="บันทึกโดย" />
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ---------- ลิ้นชักเพิ่ม/แก้บันทึก ---------- */}
      <Drawer focusable={{ trap: false }}
        open={mode !== null}
        onClose={closeForm}
        placement="right"
        size="min(680px, 100vw)"
        forceRender
        title={
          <div className="leading-tight">
            <div className="font-bold">{mode?.kind === 'edit' ? 'แก้ไขบันทึกการดูแลพิเศษ' : 'เพิ่มบันทึกการดูแลพิเศษ'}</div>
            <div className="text-xs font-normal text-gray-500">{patientName} · เตียง {patient?.bed || patient?.bedno || '-'}</div>
          </div>
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button onClick={closeForm} disabled={saving}>ยกเลิก</Button>
            <Button type="primary" icon={<VscSave />} loading={saving} onClick={() => form.submit()}>
              {mode?.kind === 'edit' ? 'บันทึกการแก้ไข' : 'บันทึก'}
            </Button>
          </div>
        }
      >
        {mode?.kind === 'new' && mode.from && (
          <div className="mb-3 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-800">
            เติมประเภท รายละเอียด อุปกรณ์ และแผนจากบันทึก {dayjs(mode.from.record_datetime).format('DD/MM HH:mm')} ให้แล้ว · กรอกสิ่งที่ทำและการตอบสนองของครั้งนี้
          </div>
        )}
        <Form form={form} layout="vertical" onFinish={onFinish}
          className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">
          <section className="mb-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" aria-label="เวลาที่บันทึก">
            <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่บันทึก"
              right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
            <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}>
              <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่บันทึก" />
            </Form.Item>
          </section>

          <section className="mb-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3 @container" aria-label="ประเภทการดูแล">
            <SectionHead className="border-rose-200 bg-rose-100 text-rose-800" icon={<PiFirstAidKitBold />} title={<><span className="text-red-500">* </span>ประเภทการดูแล</>} />
            <Form.Item name="care_type" rules={[{ required: true, message: 'เลือกประเภทการดูแล' }]}>
              <ChoiceButtons<string> size="sm" cols={2}
                options={CARE_TYPES.map(c => ({ value: c.value, label: c.label, sub: c.th, onTone: c.on }))} />
            </Form.Item>
            <Form.Item label="สรุปการดูแล" name="care_detail" className="mt-3!"
              rules={[{ required: true, whitespace: true, message: 'สรุปสั้น ๆ ว่าดูแลอะไร' }]}>
              <Input placeholder="เช่น ดูดเสมหะทาง ETT เสมหะขาวขุ่นปริมาณปานกลาง" maxLength={300} />
            </Form.Item>
          </section>

          <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="การดูแลและการตอบสนอง">
            <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiNotePencilBold />} title="การดูแลและการตอบสนอง" />
            <Form.Item label="สิ่งที่ทำ (Procedure)" name="procedure_done" className="mb-2!">
              <TextArea autoSize={{ minRows: 2, maxRows: 8 }} placeholder="ขั้นตอนที่ทำ..." />
            </Form.Item>
            <Form.Item label="การตอบสนองของผู้ป่วย" name="patient_response" className="mb-2!">
              <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="เช่น SpO2 ก่อน/หลัง สัญญาณชีพ อาการ..." />
            </Form.Item>
            <div className="flex items-end gap-2">
              <Form.Item label="ภาวะแทรกซ้อน" name="complications" className="flex-1">
                <TextArea autoSize={{ minRows: 1, maxRows: 4 }} placeholder="ระบุ หรือกด “ไม่มี”" />
              </Form.Item>
              <Button onClick={() => form.setFieldValue('complications', NONE)} className="mb-px">ไม่มี</Button>
            </div>
          </section>

          <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3" aria-label="อุปกรณ์และแผนต่อไป">
            <SectionHead className="border-amber-200 bg-amber-100 text-amber-800" icon={<PiWrenchBold />} title="อุปกรณ์และแผนต่อไป" />
            <Form.Item label="อุปกรณ์ที่ใช้" name="equipment_used" className="mb-2!">
              <Input placeholder={typeOf(watchedType ?? '')?.eq ?? 'เช่น Suction catheter No.12'} />
            </Form.Item>
            <Form.Item label="แผนต่อไป" name="next_plan">
              <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="แผนการดูแลต่อเนื่อง..." />
            </Form.Item>
          </section>

          <Form.Item label="พยาบาลผู้บันทึก" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ">
            <Input disabled />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}
