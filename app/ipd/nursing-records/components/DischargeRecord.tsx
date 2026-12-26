'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, Form, Input, DatePicker, Button, Row, Col, Checkbox, Flex, Progress } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import axios from 'axios';
import dayjs from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { SignatureLine, withAmendReason, serverMessage, type SignatureMeta } from '../../../lib/recordSign';
import { VscSave } from 'react-icons/vsc';
import { PiSignOutBold, PiCheckCircleBold, PiHeartbeatBold, PiBookOpenBold, PiClockBold, PiPlusBold, PiArrowDownBold } from 'react-icons/pi';

const { TextArea } = Input;
const BRAND = '#006b5f';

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
  doctorName?: string;
  incharge_doctor?: string;
  ward?: string;
  wardName?: string;
  ward_name?: string;
  /** วันเวลาจำหน่ายจาก HIS (ipt.dchdate + dchtime) — ยังไม่จำหน่าย = null */
  dchdate?: string | null;
}

interface DischargeData extends SignatureMeta {
  id?: number;
  an: string;
  admission_list_id?: number;
  discharge_datetime?: string;
  discharge_type?: string;
  discharge_condition?: string;
  // Vital Signs at discharge
  vital_t?: string;
  vital_p?: string;
  vital_r?: string;
  vital_bp?: string;
  vital_o2sat?: string;
  // Discharge summary
  diagnosis_summary?: string;
  treatment_summary?: string;
  procedure_done?: string;
  // Discharge instructions
  medication_instructions?: string;
  diet_instructions?: string;
  activity_instructions?: string;
  wound_care_instructions?: string;
  warning_signs?: string;
  follow_up_appointment?: string;
  // Readiness
  education_completed?: boolean;
  medication_provided?: boolean;
  documents_given?: boolean;
  transportation_arranged?: boolean;
  referral_arranged?: boolean;
  // Caregiver
  discharged_with?: string;
  caregiver_name?: string;
  caregiver_phone?: string;
  discharge_destination?: string;
  // Nurse
  nurse_name?: string;
  record_datetime?: string;
}

const dischargeTypes = [
  { value: 'physician_order', label: 'แพทย์อนุญาต' },
  { value: 'against_advice', label: 'ขัดคำแนะนำแพทย์ (AMA)' },
  { value: 'transfer', label: 'ส่งต่อ/Refer' },
  { value: 'death', label: 'เสียชีวิต' },
  { value: 'escape', label: 'หนีกลับ' },
];

const dischargedWith = [
  { value: 'relative', label: 'ญาติ' },
  { value: 'self', label: 'ตนเอง' },
  { value: 'ambulance', label: 'รถพยาบาล' },
  { value: 'refer_team', label: 'ทีมส่งต่อ' },
];

const CHECKLIST = [
  { name: 'education_completed', label: 'ให้ความรู้/สอนผู้ป่วยและญาติแล้ว' },
  { name: 'medication_provided', label: 'จ่ายยากลับบ้านแล้ว' },
  { name: 'documents_given', label: 'มอบเอกสาร/ใบนัด/ใบรับรองแพทย์แล้ว' },
  { name: 'transportation_arranged', label: 'จัดเตรียมการเดินทางกลับแล้ว' },
  { name: 'referral_arranged', label: 'จัดเตรียมการส่งต่อแล้ว (ถ้ามี)' },
] as const;

/** คำแนะนำที่ใช้บ่อย — line = ต่อบรรทัดใหม่ (ช่องหลายบรรทัด) · inline = ต่อด้วยจุลภาค */
const INSTRUCTIONS: { name: string; label: string; placeholder: string; rows?: number; mode: 'line' | 'inline'; phrases: string[] }[] = [
  { name: 'medication_instructions', label: 'ยาที่ต้องรับประทาน', placeholder: 'ชื่อยา ขนาด วิธีรับประทาน', rows: 2, mode: 'line',
    phrases: ['รับประทานยาตามแพทย์สั่งให้ครบ', 'ไม่ซื้อยารับประทานเอง', 'นำยาเดิมมาด้วยเมื่อมาตามนัด'] },
  { name: 'diet_instructions', label: 'อาหาร', placeholder: 'เช่น อาหารอ่อน งดของทอด', mode: 'inline',
    phrases: ['อาหารอ่อน ย่อยง่าย', 'ลดหวาน', 'ลดเค็ม', 'งดของมัน ของทอด', 'ดื่มน้ำ 2,000 ml/วัน'] },
  { name: 'activity_instructions', label: 'กิจกรรม/การปฏิบัติตัว', placeholder: 'เช่น พักผ่อน งดยกของหนัก 2 สัปดาห์', rows: 2, mode: 'line',
    phrases: ['พักผ่อนให้เพียงพอ', 'งดยกของหนัก 2 สัปดาห์', 'ลุกนั่งก่อนยืนช้าๆ ป้องกันพลัดตก', 'งดสูบบุหรี่ ดื่มสุรา'] },
  { name: 'wound_care_instructions', label: 'การดูแลแผล', placeholder: 'วิธีดูแลแผล ทำแผล', rows: 2, mode: 'line',
    phrases: ['ระวังแผลไม่ให้โดนน้ำ', 'ทำแผลวันละครั้งที่สถานพยาบาลใกล้บ้าน', 'ตัดไหม 7 วัน'] },
  { name: 'warning_signs', label: 'อาการผิดปกติที่ต้องมาพบแพทย์', placeholder: 'เช่น ไข้สูง, แผลบวมแดง, ปวดมาก', rows: 2, mode: 'inline',
    phrases: ['ไข้สูง', 'แผลบวมแดง มีหนอง', 'ปวดมากขึ้น', 'เหนื่อยหอบ', 'ซึมลง', 'ถ่ายดำ/อาเจียนเป็นเลือด'] },
  { name: 'follow_up_appointment', label: 'นัดติดตาม', placeholder: 'เช่น OPD ศัลยกรรม 7 วัน', mode: 'inline',
    phrases: ['OPD 1 สัปดาห์', 'OPD 2 สัปดาห์', 'OPD 1 เดือน'] },
];

const DESTINATIONS = ['บ้าน', 'สถานพักฟื้น', 'รพ.อื่น (Refer)'];

/** สัญญาณชีพล่าสุดจากฟอร์มปรอท */
interface LatestVital {
  record_datetime: string;
  vital_t?: string | number; vital_p?: number; vital_r?: number; vital_bp_s?: number; vital_bp_d?: number; vital_o2sat?: number;
}

/** ปุ่มตัวเลือกแบบชิป ใช้เป็นลูกของ Form.Item ได้ (value/onChange) — กดซ้ำเพื่อยกเลิก */
function ChipPick({ value, onChange, options }: {
  value?: string; onChange?: (v: string | undefined) => void; options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(o => {
        const on = value === o.value;
        return (
          <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange?.(on ? undefined : o.value)}
            className={`min-h-8 cursor-pointer rounded-full border px-3 py-1 text-[13px] transition-colors ${on ? 'font-semibold text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-[#006b5f] hover:text-[#006b5f]'}`}
            style={on ? { background: BRAND, borderColor: BRAND } : undefined}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** ชิปทางลัด — หน้าตาเดียวกับบันทึกทางการพยาบาล / ส่งเวร */
const chip = (key: string, text: React.ReactNode, onClick: () => void, tone = 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50') => (
  <button key={key} type="button" onClick={onClick}
    className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors ${tone}`}>
    {text}
  </button>
);

const dischargeConditions = [
  { value: 'improved', label: 'ดีขึ้น' },
  { value: 'recovered', label: 'หายดี' },
  { value: 'unchanged', label: 'เหมือนเดิม' },
  { value: 'worse', label: 'แย่ลง' },
  { value: 'death', label: 'เสียชีวิต' },
];

export default function DischargeRecord({ an }: { an: string }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [existingRecord, setExistingRecord] = useState<DischargeData | null>(null);
  const [latestVital, setLatestVital] = useState<LatestVital | null>(null);
  const checks = Form.useWatch([], form) as Record<string, unknown> | undefined;

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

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
        /* สัญญาณชีพล่าสุด — ใช้กับปุ่มดึง V/S ไม่ได้ก็ไม่เป็นไร */
        axios.get(`/api/v1/nursing-records/vital/${an}`, { headers })
          .then(vr => {
            const rows: LatestVital[] = vr.data?.success ? (vr.data.data ?? []) : [];
            setLatestVital([...rows].sort((a, b) => dayjs(b.record_datetime).valueOf() - dayjs(a.record_datetime).valueOf())[0] ?? null);
          })
          .catch(() => setLatestVital(null));
        /* ยังไม่มีใบจำหน่าย (server ตอบ data: null) → ค่าเริ่มต้นของใบใหม่ */
        const blank = () => form.setFieldsValue({ discharge_datetime: dayjs(), record_datetime: dayjs(), nurse_name: (getUserProfile()?.fullname || getUserProfile()?.name) || '' });
        try {
          const recordRes = await axios.get(`/api/v1/nursing-records/discharge/${an}`, { headers });
          if (recordRes.data?.success && recordRes.data.data) {
            const record = recordRes.data.data;
            setExistingRecord(record);
            form.setFieldsValue({
              ...record,
              discharge_datetime: record.discharge_datetime ? dayjs(record.discharge_datetime) : dayjs(),
              record_datetime: record.record_datetime ? dayjs(record.record_datetime) : dayjs(),
            });
          } else blank();
        } catch (error) {
          blank();
          Swal.fire({ icon: 'error', title: 'โหลดบันทึกการจำหน่ายไม่สำเร็จ', text: serverMessage(error, 'กรุณาลองใหม่อีกครั้ง'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
        }
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, form]);

  const onFinish = async (values: any) => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const payload: DischargeData = {
        ...values,
        /* สรุปการวินิจฉัย/การรักษา/หัตถการเป็นงานของแพทย์ — ตัดออกจากหน้าพยาบาลแล้ว
           แต่ใบเก่าที่เคยกรอกไว้ต้องไม่หายตอนแก้ (server สร้างข้อมูลใหม่จากที่ส่งไปทั้งก้อน) */
        diagnosis_summary: existingRecord?.diagnosis_summary,
        treatment_summary: existingRecord?.treatment_summary,
        procedure_done: existingRecord?.procedure_done,
        an,
        admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: getUserProfile()?.staff_id || '',
        discharge_datetime: values.discharge_datetime ? dayjs(values.discharge_datetime).format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss'),
        record_datetime: values.record_datetime ? dayjs(values.record_datetime).format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss'),
      };
      let saved;
      if (existingRecord?.id) {
        const id = existingRecord.id;
        saved = await withAmendReason(reason =>
          axios.put(`/api/v1/nursing-records/discharge/${id}`, { ...payload, amend_reason: reason }, { headers }));
        if (!saved) return;
      } else {
        saved = await axios.post('/api/v1/nursing-records/discharge', payload, { headers });
      }
      // เก็บแถวที่ server ตอบกลับ (id, การลงนาม, ฉบับที่) ครั้งต่อไปจะเป็นการแก้ใบเดิม ไม่สร้างใบซ้ำ
      if (saved?.data?.data) setExistingRecord(saved.data.data);
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกข้อมูลการจำหน่ายสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } catch (error: any) {
      const status = error?.response?.status;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: serverMessage(error, 'เกิดข้อผิดพลาดในการบันทึก'), confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';

  const hisDch = patient?.dchdate ? dayjs(patient.dchdate) : null;
  const headerItems = [
    { k: 'hn', label: 'HN', value: patient?.hn || '-' },
    { k: 'an', label: 'AN', value: an },
    { k: 'bed', label: 'เตียง', value: patient?.bed || patient?.bedno || '-' },
    ...(patient?.ward_name || patient?.wardName ? [{ k: 'ward', label: 'หอ', value: patient?.ward_name || patient?.wardName }] : []),
    { k: 'admit', label: 'Admit', value: formattedAdmitDate },
    ...(hisDch ? [{ k: 'dch', label: 'จำหน่าย (HIS)', value: hisDch.format('DD/MM/YYYY HH:mm') }] : []),
  ];
  const doneCount = CHECKLIST.filter(c => !!checks?.[c.name]).length;

  /** ต่อคำแนะนำ: ช่องหลายบรรทัดขึ้นบรรทัดใหม่ · ช่องบรรทัดเดียวต่อด้วยจุลภาค · มีอยู่แล้วไม่ใส่ซ้ำ */
  const appendText = (field: string, text: string, mode: 'line' | 'inline') => {
    const cur = String(form.getFieldValue(field) ?? '');
    const sep = mode === 'line' ? '\n' : ',';
    if (cur.split(sep).some(x => x.trim() === text)) return;
    form.setFieldValue(field, cur.trim() ? `${cur.replace(/\s+$/, '')}${mode === 'line' ? '\n' : ', '}${text}` : text);
  };
  const fillVital = () => {
    if (!latestVital) return;
    const v = latestVital;
    const s = (x: unknown) => (x === undefined || x === null || x === '' ? undefined : String(x));
    form.setFieldsValue({
      vital_t: s(v.vital_t), vital_p: s(v.vital_p), vital_r: s(v.vital_r),
      vital_bp: v.vital_bp_s ? `${v.vital_bp_s}/${v.vital_bp_d ?? ''}` : undefined, vital_o2sat: s(v.vital_o2sat),
    });
  };

  const cardTitle = (icon: React.ReactNode, text: string, extra?: React.ReactNode) => (
    <Flex align="center" gap={8} wrap className="py-1">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg text-white" style={{ background: BRAND }}>{icon}</span>
      <span className="font-bold">{text}</span>
      {extra}
    </Flex>
  );

  return (
    <div className="min-h-screen font-sans" style={{ background: 'var(--app-bg)' }}>
      <Navbar />
      <div className="mx-auto p-4" style={{ maxWidth: 1600 }}>
        {/* ── แถบผู้ป่วยบรรทัดเดียว (แบบเดียวกับบันทึกทางการพยาบาล / ส่งเวร) ── */}
        <Flex align="center" gap={12} wrap className="rounded-xl text-white"
          style={{ background: `linear-gradient(90deg, ${BRAND}, #00897b)`, padding: '10px 16px', marginBottom: 20 }}>
          <Flex align="center" gap={8} className="shrink-0">
            <PiSignOutBold className="text-xl opacity-90" />
            <span className="font-bold">บันทึกการจำหน่าย</span>
          </Flex>
          <span className="h-5 w-px bg-white/30 max-sm:hidden" />
          <span className="text-[15px] font-bold">{patientName}</span>
          <Flex gap={14} wrap className="text-xs">
            {headerItems.map(it => (
              <span key={it.k}><span className="opacity-70">{it.label}</span> <b className="font-semibold tabular-nums">{it.value}</b></span>
            ))}
          </Flex>
        </Flex>

        {loading ? (
          <FormSkeleton />
        ) : (
          <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false} className="dc-form"
            /* Ctrl+Enter (⌘+Enter) = บันทึก */
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); form.submit(); } }}
            onValuesChange={changed => {
              /* เลือกจำหน่ายแบบเสียชีวิต → สภาพเมื่อจำหน่ายต้องเป็นเสียชีวิต */
              if (changed.discharge_type === 'death') form.setFieldValue('discharge_condition', 'death');
            }}>
            <style>{`
              .dc-form .ant-form-item-label > label { font-weight: 600; font-size: 13px; }
              .dc-form .ant-form-item { margin-bottom: 12px; }
              .dc-form .ant-form-item-extra { margin-top: 6px; }
            `}</style>
            <Row gutter={[16, 16]}>
              {/* ── ฟอร์มหลัก ── */}
              <Col xs={24} xl={16}>
                <Flex vertical gap={16}>
                  <Card size="small" className="rounded-xl shadow-sm" title={cardTitle(<PiSignOutBold />, 'การจำหน่าย')}>
                    <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                      <Form.Item label="วันที่/เวลาจำหน่าย"
                        extra={
                          <Flex gap={6} wrap>
                            {chip('now', <><PiClockBold /> ตอนนี้</>, () => form.setFieldValue('discharge_datetime', dayjs()))}
                            {hisDch && chip('his', <><PiClockBold /> ตาม HIS {hisDch.format('DD/MM HH:mm')}</>, () => form.setFieldValue('discharge_datetime', hisDch),
                              'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100')}
                          </Flex>
                        }>
                        <Form.Item name="discharge_datetime" noStyle>
                          <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" />
                        </Form.Item>
                      </Form.Item>
                      <Form.Item label="ประเภทการจำหน่าย" name="discharge_type">
                        <ChipPick options={dischargeTypes} />
                      </Form.Item>
                      <Form.Item label="สภาพผู้ป่วยเมื่อจำหน่าย" name="discharge_condition">
                        <ChipPick options={dischargeConditions} />
                      </Form.Item>
                      <Form.Item label="จำหน่ายไปกับ" name="discharged_with">
                        <ChipPick options={dischargedWith} />
                      </Form.Item>
                      <Form.Item label="สถานที่จำหน่ายไป"
                        extra={<Flex gap={6} wrap>{DESTINATIONS.map(d => chip(d, d, () => form.setFieldValue('discharge_destination', d)))}</Flex>}>
                        <Form.Item name="discharge_destination" noStyle><Input placeholder="เช่น บ้าน, สถานพักฟื้น, รพ.อื่น" /></Form.Item>
                      </Form.Item>
                      <div className="grid grid-cols-2 gap-x-3">
                        <Form.Item label="ชื่อผู้รับ" name="caregiver_name"><Input placeholder="ระบุชื่อ" /></Form.Item>
                        <Form.Item label="เบอร์โทร" name="caregiver_phone"><Input placeholder="0xx-xxx-xxxx" inputMode="tel" /></Form.Item>
                      </div>
                    </div>
                  </Card>

                  <Card size="small" className="rounded-xl shadow-sm"
                    title={cardTitle(<PiHeartbeatBold />, 'สัญญาณชีพขณะจำหน่าย')}
                    extra={latestVital && chip('vs', <><PiArrowDownBold /> ดึง V/S ล่าสุด {dayjs(latestVital.record_datetime).format('DD/MM HH:mm')}</>, fillVital,
                      'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 font-semibold')}>
                    <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-5">
                      <Form.Item label="T" name="vital_t"><Input placeholder="36.5" suffix={<span className="text-xs text-gray-400">°C</span>} inputMode="decimal" /></Form.Item>
                      <Form.Item label="P" name="vital_p"><Input placeholder="80" suffix={<span className="text-xs text-gray-400">/min</span>} inputMode="numeric" /></Form.Item>
                      <Form.Item label="R" name="vital_r"><Input placeholder="20" suffix={<span className="text-xs text-gray-400">/min</span>} inputMode="numeric" /></Form.Item>
                      <Form.Item label="BP" name="vital_bp"><Input placeholder="120/80" suffix={<span className="text-xs text-gray-400">mmHg</span>} /></Form.Item>
                      <Form.Item label="SpO₂" name="vital_o2sat"><Input placeholder="98" suffix={<span className="text-xs text-gray-400">%</span>} inputMode="numeric" /></Form.Item>
                    </div>
                  </Card>

                  <Card size="small" className="rounded-xl shadow-sm" title={cardTitle(<PiBookOpenBold />, 'คำแนะนำเมื่อจำหน่าย')}>
                    <div className="grid grid-cols-1 gap-x-4 md:grid-cols-2">
                      {INSTRUCTIONS.map(f => (
                        <Form.Item key={f.name} label={f.label}
                          extra={<Flex gap={6} wrap>{f.phrases.map(t => chip(`${f.name}${t}`, <><PiPlusBold style={{ opacity: 0.5 }} /> {t}</>, () => appendText(f.name, t, f.mode)))}</Flex>}>
                          <Form.Item name={f.name} noStyle>
                            {f.rows ? <TextArea autoSize={{ minRows: f.rows, maxRows: 8 }} placeholder={f.placeholder} /> : <Input placeholder={f.placeholder} />}
                          </Form.Item>
                        </Form.Item>
                      ))}
                    </div>
                  </Card>
                </Flex>
              </Col>

              {/* ── ความพร้อม + บันทึก (ติดอยู่ด้านขวาขณะเลื่อน) ── */}
              <Col xs={24} xl={8}>
                <div className="flex flex-col gap-4 xl:sticky xl:top-[calc(5rem+var(--nav-extra,0px))]">
                  <Card size="small" className="rounded-xl shadow-sm"
                    title={cardTitle(<PiCheckCircleBold />, 'ความพร้อมก่อนจำหน่าย')}
                    extra={<span className="text-xs font-semibold tabular-nums" style={{ color: doneCount === CHECKLIST.length ? BRAND : undefined }}>{doneCount}/{CHECKLIST.length}</span>}>
                    <Progress percent={Math.round((doneCount / CHECKLIST.length) * 100)} showInfo={false} size="small" strokeColor={BRAND} className="mb-2!" />
                    <Flex vertical gap={6}>
                      {CHECKLIST.map(c => (
                        <Form.Item key={c.name} name={c.name} valuePropName="checked" noStyle>
                          <Checkbox className={`w-full rounded-lg border ${checks?.[c.name] ? 'border-teal-300 bg-teal-50' : 'border-gray-200'}`} style={{ padding: '7px 12px', marginInlineStart: 0 }}>{c.label}</Checkbox>
                        </Form.Item>
                      ))}
                    </Flex>
                  </Card>

                  <Card size="small" className="rounded-xl shadow-sm">
                    <div className="grid grid-cols-2 gap-x-3">
                      <Form.Item label="พยาบาลผู้บันทึก" name="nurse_name" extra="ลงนามด้วยบัญชีที่เข้าสู่ระบบ"><Input disabled /></Form.Item>
                      <Form.Item label="วันที่/เวลาบันทึก" name="record_datetime"><DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" /></Form.Item>
                    </div>
                    <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving} size="large" block>
                      {existingRecord?.id ? 'บันทึกการแก้ไข' : 'บันทึกการจำหน่าย'}
                    </Button>
                    <div className="mt-1.5 text-center text-[11px] text-gray-400">Ctrl+Enter เพื่อบันทึก</div>
                    {existingRecord?.id && (
                      <div className="mt-3 border-t border-gray-100 pt-2">
                        <SignatureLine rec={existingRecord} table="forms" id={existingRecord.id} label="บันทึกโดย" />
                      </div>
                    )}
                  </Card>
                </div>
              </Col>
            </Row>
          </Form>
        )}
      </div>
    </div>
  );
}
