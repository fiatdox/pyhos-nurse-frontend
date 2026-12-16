'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Card, Form, DatePicker, Button, Tag, Table, Popconfirm, Alert, Switch, Tooltip } from 'antd';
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
import { PiHandGrabbingBold, PiListBulletsBold, PiPencilSimpleBold, PiClockBold, PiHeartbeatBold, PiNotePencilBold, PiWarningBold, PiCheckCircleBold, PiPrinterBold } from 'react-icons/pi';
import { ChoiceButtons, ChipSelect, asText, type Choice } from './formKit';
import type { PatientRow } from '@/app/lib/pdfFormHeader';
import { restraintTypes, restraintSites, indications, MONITOR } from './restraintData';

const { TextArea } = Input;
/* @react-pdf ทำงานเฉพาะเบราว์เซอร์ และโหลดเมื่อกดพิมพ์เท่านั้น */
const RestraintPrintModal = dynamic(() => import('./RestraintPrintModal'), { ssr: false });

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

interface RestraintRec extends SignatureMeta {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  restraint_type: string;
  restraint_site: string[];
  indication: string;
  physician_order: boolean;
  start_time: string;
  release_time?: string;
  duration?: string;
  circulation_check: boolean;
  skin_check: boolean;
  rom_exercise: boolean;
  repositioning: boolean;
  nutrition_hydration: boolean;
  toileting: boolean;
  patient_response?: string;
  complications?: string;
  status: 'active' | 'released' | 'discontinued';
  nurse_name?: string;
}

/** สถานะ: สีแยกชัด (ผูกอยู่ = แดง · ปลดชั่วคราว = ส้ม · หยุดผูกยึด = เขียว) */
const STATUS: Choice<RestraintRec['status']>[] = [
  { value: 'active', label: 'กำลังผูกยึด', sub: 'Active', onTone: 'border-red-600 bg-red-600 text-white' },
  { value: 'released', label: 'ปลดชั่วคราว', sub: 'Released', onTone: 'border-orange-500 bg-orange-500 text-white' },
  { value: 'discontinued', label: 'หยุดผูกยึด', sub: 'Discontinued', onTone: 'border-emerald-600 bg-emerald-600 text-white' },
];
const statusConfig: Record<string, { label: string; color: string }> = {
  active: { label: 'กำลังผูกยึด', color: 'red' },
  released: { label: 'ปลดชั่วคราว', color: 'orange' },
  discontinued: { label: 'หยุดผูกยึด', color: 'green' },
};

const shiftColor: Record<string, string> = { 'ดึก': 'purple', 'เช้า': 'blue', 'บ่าย': 'orange' };
const SHIFT_TIME: Record<string, string> = { 'ดึก': '00–08', 'เช้า': '08–16', 'บ่าย': '16–24' };
const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
/** ระยะเวลาเป็นข้อความ เช่น 2 วัน 3 ชม. · 45 นาที */
const span = (from: Dayjs, to: Dayjs) => {
  const m = Math.max(0, to.diff(from, 'minute'));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d && `${d} วัน`, h && `${h} ชม.`, !d && mm && `${mm} นาที`].filter(Boolean).join(' ') || '0 นาที';
};
const sameShift = (r: RestraintRec, at: Dayjs) => {
  const d = dayjs(r.record_datetime);
  return d.isSame(at, 'day') && (r.shift || shiftOfTime(d)) === shiftOfTime(at);
};
const byTime = (a: RestraintRec, b: RestraintRec) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix();

/** ค่าในฟอร์ม · ลงใหม่ระหว่างผูกยึดต่อเนื่อง: ใช้ข้อมูลการผูกยึดจากบันทึกล่าสุด (ชนิด ตำแหน่ง ข้อบ่งชี้ เวลาเริ่ม) ไม่ต้องกรอกซ้ำทุกเวร
    การเฝ้าระวังและการตอบสนองไม่คัดลอก (ต้องประเมินใหม่ทุกครั้ง) */
const toFormValues = (r: RestraintRec | null, at: Dayjs, carry?: RestraintRec | null) => {
  const base = r ?? carry ?? null;
  return {
    record_datetime: r ? dayjs(r.record_datetime) : at,
    status: r?.status ?? (carry ? 'active' : undefined),
    restraint_type: base?.restraint_type ?? undefined,
    restraint_site: base?.restraint_site ?? [],
    indication: base?.indication ?? undefined,
    physician_order: base?.physician_order ?? false,
    start_time: base?.start_time ? dayjs(base.start_time) : (r || carry ? undefined : at),
    release_time: r?.release_time ? dayjs(r.release_time) : undefined,
    duration: r?.duration ?? undefined,
    monitoring: r ? MONITOR.filter(m => r[m.key]).map(m => String(m.key)) : [],
    patient_response: r?.patient_response ?? undefined,
    complications: r?.complications ?? undefined,
    nurse_name: r?.nurse_name || defaultNurse(),
  };
};

/**
 * embedded = เปิดในลิ้นชักของฟอร์มปรอท · initialAt = เวรที่คลิกมา (เวรนั้นมีบันทึกแล้ว = เปิดครั้งล่าสุดมาแก้)
 * onSaved = ให้ฟอร์มปรอทโหลดใหม่
 */
export default function RestraintRecord({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<RestraintRec[]>([]);
  const [editing, setEditing] = useState<RestraintRec | null>(null);
  /** บันทึกที่กำลังเปิดดูใบพิมพ์ */
  const [printing, setPrinting] = useState<RestraintRec | null>(null);
  /** บันทึกล่าสุดที่ยังผูกยึดอยู่ — ใช้เติมข้อมูลการผูกยึดให้ตอนลงเวรใหม่ */
  const [carry, setCarry] = useState<RestraintRec | null>(null);
  const formTop = useRef<HTMLSpanElement>(null);

  const watched = (Form.useWatch([], { form, preserve: true }) ?? {}) as {
    record_datetime?: Dayjs; status?: string; start_time?: Dayjs; release_time?: Dayjs; monitoring?: string[];
  };
  const shiftNow = watched.record_datetime ? shiftOfTime(dayjs(watched.record_datetime)) : undefined;
  const monitored = new Set(watched.monitoring ?? []);
  const mustMissing = MONITOR.filter(m => m.must && !monitored.has(String(m.key)));

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<RestraintRec[]> => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/restraint/${an}`, { headers: getHeaders() });
      const rows: RestraintRec[] = res.data?.success ? (res.data.data || []) : [];
      setRecords(rows);
      return rows;
    } catch (error) {
      setRecords([]);
      Swal.fire({ icon: 'error', title: 'โหลดบันทึกไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      return [];
    }
  }, [an, getHeaders]);

  const lastActive = (rows: RestraintRec[], before: Dayjs) => {
    const last = [...rows].filter(r => !dayjs(r.record_datetime).isAfter(before)).sort(byTime).pop();
    return last?.status === 'active' ? last : null;
  };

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
        const hit = initialAt ? rows.filter(r => sameShift(r, initialAt)).sort(byTime).pop() : undefined;
        if (hit) setEditing(hit);
        else setCarry(lastActive(rows, at));
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords, initialAt]);

  const startEdit = (r: RestraintRec) => {
    setEditing(r);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const startNew = (rows = records) => {
    const at = initialAt ?? dayjs();
    const c = lastActive(rows, at);
    setEditing(null);
    setCarry(c);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, at, c));
  };

  const onFinish = async (values: {
    record_datetime?: Dayjs; status?: string; restraint_type?: string; restraint_site?: string[]; indication?: string; physician_order?: boolean;
    start_time?: Dayjs; release_time?: Dayjs; duration?: string; monitoring?: string[]; patient_response?: string; complications?: string; nurse_name?: string;
  }) => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const at = values.record_datetime ? dayjs(values.record_datetime) : dayjs();
      const mon = new Set(values.monitoring ?? []);
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        record_datetime: at.format('YYYY-MM-DD HH:mm:ss'),
        shift: shiftOfTime(at),
        restraint_type: values.restraint_type,
        restraint_site: values.restraint_site || [],
        indication: values.indication,
        physician_order: !!values.physician_order,
        start_time: values.start_time ? dayjs(values.start_time).format('YYYY-MM-DD HH:mm:ss') : null,
        release_time: values.release_time ? dayjs(values.release_time).format('YYYY-MM-DD HH:mm:ss') : null,
        duration: values.duration || null,
        ...Object.fromEntries(MONITOR.map(m => [m.key, mon.has(String(m.key))])),
        patient_response: values.patient_response || null,
        complications: values.complications || null,
        status: values.status || 'active',
        nurse_name: values.nurse_name || null,
      };
      if (editing) {
        const res = await withAmendReason(reason => axios.put(`/api/v1/nursing-records/restraint/${editing.id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!res) return;
      } else await axios.post('/api/v1/nursing-records/restraint', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขสำเร็จ' : 'บันทึกสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      const same = embedded ? rows.filter(r => sameShift(r, at)).sort(byTime).pop() : undefined;
      if (same) startEdit(same); else startNew(rows);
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
      const res = await deleteWithReason(`/api/v1/nursing-records/restraint/${id}`);
      if (!res) return;
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      const rows = await fetchRecords();
      if (editing?.id === id) startNew(rows);
      onSaved?.();
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', text: serverMessage(error, ''), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const sortedRecords = [...records].sort((a, b) => byTime(b, a));
  const latest = sortedRecords[0];
  const ongoing = latest?.status === 'active' ? latest : null;
  /** เริ่มผูกยึดของช่วงปัจจุบัน: เวลาเริ่มที่บันทึกไว้ หรือบันทึกแรกของช่วงที่ active ต่อเนื่อง */
  const episodeStart = (() => {
    if (!ongoing) return null;
    if (ongoing.start_time) return dayjs(ongoing.start_time);
    let first = ongoing;
    for (const r of sortedRecords) { if (r.status !== 'active') break; first = r; }
    return dayjs(first.record_datetime);
  })();
  const checksOf = (r: RestraintRec) => MONITOR.filter(m => r[m.key]).length;
  /** 6 บันทึกล่าสุด (ใหม่ → เก่า) สำหรับตารางเช็กการเฝ้าระวัง */
  const recentChecks = sortedRecords.slice(0, 6);

  const columns: ColumnsType<RestraintRec> = [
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
    { title: 'สถานะ', dataIndex: 'status', key: 'status', width: 110, align: 'center', render: (v) => <Tag color={statusConfig[v]?.color} className="m-0 font-bold text-xs">{statusConfig[v]?.label ?? v}</Tag> },
    {
      title: 'เฝ้าระวัง', key: 'checks', width: 110, align: 'center',
      render: (_, r) => {
        const ok = r.circulation_check && r.skin_check;
        return <span className={`whitespace-nowrap text-xs font-semibold ${r.status === 'active' && !ok ? 'text-red-700' : 'text-gray-700'}`}>{checksOf(r)}/{MONITOR.length}{r.status === 'active' && !ok ? ' · ยังไม่ตรวจ' : ''}</span>;
      },
    },
    { title: 'พยาบาล', dataIndex: 'nurse_name', key: 'nurse_name', width: 110, ellipsis: true, responsive: ['xxl'] },
    {
      title: '', key: 'action', width: 92, align: 'center',
      render: (_, r) => (
        <span className="inline-flex">
          <Tooltip title="พิมพ์ใบบันทึก"><Button type="text" size="small" icon={<PiPrinterBold />} aria-label="พิมพ์ใบบันทึก" onClick={() => setPrinting(r)} /></Tooltip>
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
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiHandGrabbingBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">บันทึกการผูกยึด (Restraint)</h1>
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
          <div className={embedded ? 'grid grid-cols-1 items-start gap-4 @3xl:grid-cols-5' : 'grid grid-cols-1 items-start gap-4 lg:grid-cols-5'}>
            {/* ── ฟอร์ม (กว้าง 3/5 แบบหน้า Braden) ── */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 @container ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}
              title={<span ref={formTop} className={`font-bold text-sm ${editing ? 'text-blue-700' : 'text-rose-700'}`}>{editing ? 'แก้ไขบันทึกการผูกยึด' : 'บันทึกการผูกยึด'}</span>}>
              {editing ? (
                <Alert type="info" showIcon className="mb-2!"
                  title={<span className="text-sm">กำลังแก้บันทึก <b>{dayjs(editing.record_datetime).format('DD/MM/YYYY HH:mm')}</b> · บันทึกจะทับรายการเดิม</span>}
                  action={<Button size="small" onClick={() => startNew()}>ลงครั้งใหม่</Button>} />
              ) : carry ? (
                <Alert type="warning" showIcon className="mb-2!"
                  title={<span className="text-sm">ผู้ป่วยยังผูกยึดอยู่ — เติมชนิด ตำแหน่ง ข้อบ่งชี้ และเวลาเริ่มจากบันทึก {dayjs(carry.record_datetime).format('DD/MM HH:mm')} ให้แล้ว</span>}
                  description={<span className="text-xs">ลงการเฝ้าระวังของเวรนี้ หรือเปลี่ยนสถานะเป็นปลด/หยุดผูกยึด</span>} />
              ) : null}
              <Form form={form} layout="vertical" onFinish={onFinish}
                initialValues={toFormValues(editing, initialAt ?? dayjs(), editing ? null : carry)}
                className="[&_.ant-form-item]:mb-0! [&_.ant-form-item-label]:pb-0.5 [&_.ant-form-item-label_label]:text-xs [&_.ant-form-item-label_label]:font-semibold [&_.ant-form-item-label_label]:text-gray-600">

                {/* เวลา + สถานะ */}
                <div className="mb-3 grid grid-cols-1 items-stretch gap-3 @2xl:grid-cols-5 [&>section]:mb-0!">
                  <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 @2xl:col-span-2" aria-label="เวลาที่บันทึก">
                    <SectionHead className="border-slate-200 bg-slate-100 text-slate-700" icon={<PiClockBold />} title="เวลาที่บันทึก"
                      right={shiftNow ? <Tag color={shiftColor[shiftNow]} className="m-0 font-bold">เวร{shiftNow} {SHIFT_TIME[shiftNow]} น.</Tag> : undefined} />
                    <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุวันที่/เวลา' }]}>
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false} aria-label="วันที่/เวลาที่บันทึก" />
                    </Form.Item>
                  </section>
                  <section className="rounded-xl border border-red-200 bg-red-50/50 p-3 @2xl:col-span-3" aria-label="สถานะ">
                    <SectionHead className="border-red-200 bg-red-100 text-red-800" icon={<PiHandGrabbingBold />} title={<><span className="text-red-500">* </span>สถานะ</>} />
                    <Form.Item name="status" rules={[{ required: true, message: 'เลือกสถานะ' }]}>
                      <ChoiceButtons<RestraintRec['status']> options={STATUS} cols={3} size="sm" />
                    </Form.Item>
                  </section>
                </div>

                {/* การผูกยึด: อุปกรณ์/ตำแหน่ง | ข้อบ่งชี้/คำสั่งแพทย์ */}
                <section className="mb-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3" aria-label="การผูกยึด">
                  <SectionHead className="border-rose-200 bg-rose-100 text-rose-800" icon={<PiHandGrabbingBold />} title="การผูกยึด" />
                  <div className="grid grid-cols-1 gap-x-4 @2xl:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs font-semibold text-gray-600"><span className="text-red-500">* </span>ชนิดอุปกรณ์</div>
                      <Form.Item name="restraint_type" rules={[{ required: true, message: 'เลือกชนิดอุปกรณ์' }]}>
                        <ChipSelect single options={restraintTypes} onTone="border-rose-600 bg-rose-600 text-white" />
                      </Form.Item>
                      <div className="mb-1 mt-3 text-xs font-semibold text-gray-600">ตำแหน่งที่ผูกยึด (เลือกได้หลายตำแหน่ง)</div>
                      <Form.Item name="restraint_site">
                        <ChipSelect options={restraintSites} onTone="border-rose-600 bg-rose-600 text-white" />
                      </Form.Item>
                    </div>
                    <div className="mt-3 @2xl:mt-0">
                      <div className="mb-1 text-xs font-semibold text-gray-600"><span className="text-red-500">* </span>ข้อบ่งชี้</div>
                      <Form.Item name="indication" rules={[{ required: true, message: 'เลือกข้อบ่งชี้' }]}>
                        <ChipSelect single options={indications} onTone="border-rose-600 bg-rose-600 text-white" />
                      </Form.Item>
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-100 bg-white px-3 py-2">
                        <Form.Item name="physician_order" valuePropName="checked"><Switch /></Form.Item>
                        <span className="text-sm font-semibold">มีคำสั่งแพทย์ (Physician order)</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* เวลาผูก/ปลด + การเฝ้าระวัง */}
                <div className="mb-3 grid grid-cols-1 items-stretch gap-3 @2xl:grid-cols-2 [&>section]:mb-0!">
                  <section className="rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="เวลาผูกยึด">
                    <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClockBold />} title="เวลาผูก / ปลด" />
                    {watched.start_time && (
                      <div className="mb-2 text-xs font-semibold text-sky-900">
                        {watched.release_time ? 'ผูกรวม' : 'ถึงเวลาบันทึก ผูกมาแล้ว'} {span(dayjs(watched.start_time), dayjs(watched.release_time ?? watched.record_datetime ?? dayjs()))}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <Form.Item label="เวลาเริ่มผูก" name="start_time">
                        <DatePicker showTime format="DD/MM/YY HH:mm" className="w-full" />
                      </Form.Item>
                      <Form.Item label="เวลาปลด" name="release_time">
                        <DatePicker showTime format="DD/MM/YY HH:mm" className="w-full" />
                      </Form.Item>
                    </div>
                    <Form.Item label="ระยะเวลาที่ปลด (เช่น ปลดทุก 2 ชม. ครั้งละ 15 นาที)" name="duration" className="mt-2!">
                      <Input placeholder="เช่น 15 นาที" />
                    </Form.Item>
                  </section>

                  <section className="rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="การเฝ้าระวัง">
                    <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiHeartbeatBold />} title="การเฝ้าระวังในเวรนี้"
                      right={`${monitored.size}/${MONITOR.length}`} />
                    <Form.Item name="monitoring">
                      <ChipSelect options={MONITOR.map(m => ({ value: String(m.key), label: <>{m.label}{m.must && <span className="ml-0.5 text-red-500">*</span>}</> }))} />
                    </Form.Item>
                    <Button size="small" className="mt-2" onClick={() => form.setFieldValue('monitoring', MONITOR.map(m => String(m.key)))}>ทำครบทุกข้อ</Button>
                    {watched.status === 'active' && mustMissing.length > 0 && (
                      <div className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-red-700">
                        <PiWarningBold className="mt-0.5 shrink-0" aria-hidden /> ยังผูกยึดอยู่ ควรตรวจ: {mustMissing.map(m => m.label).join(' · ')} (ฟอร์มปรอทจะขึ้น ! ในเวรนี้)
                      </div>
                    )}
                  </section>
                </div>

                <section className="mb-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3" aria-label="การตอบสนอง">
                  <SectionHead className="border-gray-200 bg-gray-100 text-gray-700" icon={<PiNotePencilBold />} title="การตอบสนองและภาวะแทรกซ้อน" />
                  <div className="grid grid-cols-1 gap-2 @2xl:grid-cols-2">
                    <Form.Item label="การตอบสนองของผู้ป่วย" name="patient_response">
                      <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="เช่น สงบลง ไม่ดึงสาย..." />
                    </Form.Item>
                    <Form.Item label="ภาวะแทรกซ้อน" name="complications">
                      <TextArea autoSize={{ minRows: 2, maxRows: 6 }} placeholder="เช่น ผิวหนังถลอก บวม ปลายมือเย็น (ไม่มีเว้นว่าง)" />
                    </Form.Item>
                  </div>
                  <Form.Item label="พยาบาลผู้บันทึก" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ" className="mt-2!">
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

            {/* ── สถานะตอนนี้ + การเฝ้าระวังล่าสุด + ประวัติ ── */}
            <div className={`min-w-0 space-y-4 ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}>
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiHandGrabbingBold aria-hidden /> สถานะการผูกยึด</span>}>
                {ongoing && episodeStart ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-600 text-xl text-white"><PiHandGrabbingBold aria-hidden /></span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-red-800">กำลังผูกยึด</div>
                        <div className="text-2xl font-bold leading-tight text-red-700">{span(episodeStart, dayjs())}</div>
                      </div>
                    </div>
                    <dl className="mt-2 space-y-0.5 text-xs text-gray-700">
                      <div className="flex gap-1.5"><dt className="w-16 shrink-0 font-bold text-gray-500">อุปกรณ์</dt><dd className="m-0">{asText(ongoing.restraint_type)}{ongoing.restraint_site?.length ? ` · ${ongoing.restraint_site.join(', ')}` : ''}</dd></div>
                      <div className="flex gap-1.5"><dt className="w-16 shrink-0 font-bold text-gray-500">ข้อบ่งชี้</dt><dd className="m-0">{asText(ongoing.indication)}</dd></div>
                      <div className="flex gap-1.5"><dt className="w-16 shrink-0 font-bold text-gray-500">เริ่มผูก</dt><dd className="m-0 tabular-nums">{episodeStart.format('DD/MM/YYYY HH:mm')}</dd></div>
                      <div className="flex gap-1.5"><dt className="w-16 shrink-0 font-bold text-gray-500">คำสั่งแพทย์</dt><dd className={`m-0 font-semibold ${ongoing.physician_order ? 'text-emerald-700' : 'text-red-700'}`}>{ongoing.physician_order ? 'มี' : 'ยังไม่มี'}</dd></div>
                      <div className="flex gap-1.5"><dt className="w-16 shrink-0 font-bold text-gray-500">ล่าสุด</dt><dd className="m-0 tabular-nums">{dayjs(ongoing.record_datetime).format('DD/MM HH:mm')} ({span(dayjs(ongoing.record_datetime), dayjs())} ที่แล้ว)</dd></div>
                    </dl>
                  </div>
                ) : latest ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
                    <PiCheckCircleBold className="shrink-0 text-2xl text-emerald-600" aria-hidden />
                    <span>ตอนนี้ไม่ได้ผูกยึด · บันทึกล่าสุด {dayjs(latest.record_datetime).format('DD/MM/YYYY HH:mm')} ({statusConfig[latest.status]?.label})</span>
                  </div>
                ) : (
                  <div className="py-8 text-center text-sm text-gray-500">ยังไม่มีบันทึกการผูกยึดของผู้ป่วยรายนี้</div>
                )}

                {/* ตารางเช็กการเฝ้าระวัง: แถว = บันทึกล่าสุด · คอลัมน์ = ข้อเฝ้าระวัง */}
                {recentChecks.length > 0 && (
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center gap-1.5 text-sm font-bold"><PiHeartbeatBold aria-hidden /> การเฝ้าระวัง {recentChecks.length} ครั้งล่าสุด</div>
                    <div className="overflow-x-auto">
                      <table className="w-full table-fixed border-separate border-spacing-0.5 text-[11px]">
                        <thead>
                          <tr>
                            <th className="w-16 text-left font-semibold text-gray-500">เวร</th>
                            {MONITOR.map(m => (
                              <th key={String(m.key)} className="break-words px-0.5 text-center align-bottom font-semibold leading-tight text-gray-500">{m.label}{m.must && <span className="text-red-500">*</span>}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {recentChecks.map(r => (
                            <tr key={r.id}>
                              <td className="whitespace-nowrap pr-1 tabular-nums text-gray-700">
                                {dayjs(r.record_datetime).format('DD/MM')} <span className="text-gray-500">{r.shift || shiftOfTime(dayjs(r.record_datetime))}</span>
                              </td>
                              {MONITOR.map(m => {
                                const ok = !!r[m.key];
                                const miss = !ok && m.must && r.status === 'active';
                                return (
                                  <td key={String(m.key)} className={`h-6 rounded text-center font-bold ${ok ? 'bg-teal-500 text-white' : miss ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-300'}`}
                                    aria-label={`${m.label}: ${ok ? 'ทำแล้ว' : 'ไม่ได้ทำ'}`}>
                                    {ok ? '✓' : miss ? '!' : '–'}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </Card>

              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                title={<span className="flex items-center gap-1.5 text-sm font-bold"><PiListBulletsBold aria-hidden /> ประวัติการผูกยึด <span className="font-normal text-gray-500">({records.length} ครั้ง)</span></span>}>
                <Table columns={columns} dataSource={sortedRecords} rowKey="id" size="small"
                  pagination={{ pageSize: 15, size: 'small', hideOnSinglePage: true }} scroll={{ x: 400 }} locale={{ emptyText: 'ยังไม่มีบันทึก' }}
                  rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : '')}
                  expandable={{
                    expandedRowRender: r => (
                      <div className="space-y-1.5 text-xs text-gray-700">
                        <div><b>ชนิด:</b> {asText(r.restraint_type)}{r.restraint_site?.length ? ` · ${r.restraint_site.join(', ')}` : ''}</div>
                        <div><b>ข้อบ่งชี้:</b> {asText(r.indication)}{r.physician_order ? ' · มีคำสั่งแพทย์' : ''}</div>
                        <div><b>เวลา:</b> เริ่ม {r.start_time ? dayjs(r.start_time).format('DD/MM HH:mm') : '-'} · ปลด {r.release_time ? dayjs(r.release_time).format('DD/MM HH:mm') : '-'}{r.duration ? ` · ${r.duration}` : ''}</div>
                        <div className="flex flex-wrap gap-1">{MONITOR.map(m => (
                          <span key={String(m.key)} className={`rounded px-1.5 py-0.5 ${r[m.key] ? 'bg-teal-100 text-teal-800' : 'bg-gray-100 text-gray-400 line-through'}`}>{m.label}</span>
                        ))}</div>
                        {r.patient_response && <div className="whitespace-pre-line"><b>การตอบสนอง:</b> {r.patient_response}</div>}
                        {r.complications && <div className="whitespace-pre-line"><b>ภาวะแทรกซ้อน:</b> {r.complications}</div>}
                        <div className="flex justify-end pt-1"><SignatureLine rec={r} table="forms" id={r.id} label="บันทึกโดย" /></div>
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
        <RestraintPrintModal open onClose={() => setPrinting(null)} rec={printing}
          printedBy={defaultNurse() || '-'}
          an={an} patient={patient as unknown as PatientRow | null}
          followUps={[...records].filter(x => dayjs(x.record_datetime).isAfter(dayjs(printing.record_datetime)))
            .sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix())} />
      )}
    </div>
  );
}
