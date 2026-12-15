'use client';

/**
 * Workspace รับผู้ป่วย: ลงทะเบียนรับเข้า + แบบบันทึกการรับผู้ป่วยใหม่ ในหน้าเดียว
 *
 * ใช้ทั้งหน้าลงทะเบียน (mode="register") และทะเบียนผู้ป่วย (mode="edit") ให้หน้าตาและกติกาเหมือนกันเสมอ
 *   ซ้าย  เมนูหมวด พร้อมสถานะ ครบ / บางส่วน / ยังไม่กรอก — กดกระโดดไปหมวดนั้น (มือถือเป็นแถบชิปด้านบน)
 *   ขวา   ลงทะเบียนรับเข้า (admission_list) ต่อด้วยแบบบันทึกทุกหมวด (nursing_admit_records) เลื่อนต่อกันเป็นเอกสารเดียว
 *   ล่าง  ความครบของแบบบันทึก + ปุ่มบันทึกปุ่มเดียว
 *
 * น้ำหนัก/ส่วนสูงกรอกในส่วนลงทะเบียนที่เดียว แล้วใช้ค่าเดียวกันในแบบบันทึก ไม่ให้สองที่ขัดกัน
 * แบบบันทึกบันทึกเฉพาะเมื่อพยาบาลแก้ช่องใดช่องหนึ่ง — เปิดดูเฉย ๆ ไม่สร้างใบเปล่า
 *
 * หน้าที่เรียกต้องใส่ key ใหม่ทุกครั้งที่เปิดผู้ป่วยคนใหม่ ฟอร์มจะเริ่มจากค่า initial ใหม่หมด
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { App, Button, DatePicker, Drawer, Form, Input, InputNumber, Select, Switch, Skeleton, Tag } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import Swal from 'sweetalert2';
import { VscSave } from 'react-icons/vsc';
import {
  PiArrowsLeftRightBold, PiBabyBold, PiCheckCircleFill, PiCircleBold, PiCircleHalfFill, PiClipboardTextBold,
  PiClockBold, PiForkKnifeBold, PiHospitalBold, PiInfoBold, PiScalesBold, PiStethoscopeBold, PiUserPlusBold,
} from 'react-icons/pi';
import SectionHead from '@/app/components/SectionHead';
import { ChoiceButtons } from '../nursing-records/components/formKit';
import { ADMIT_SECTIONS, sectionDomId, type AdmitRecordState, type AdmitSaveFn } from '../nursing-records/components/AdmitRecord';

/* แบบบันทึกเป็นฟอร์มใหญ่ — แยก chunk ไม่ให้หน้ารายชื่อโหลดช้า */
const AdmitRecordForm = dynamic(
  () => import('../nursing-records/components/AdmitRecord').then(m => m.AdmitRecordForm),
  { ssr: false, loading: () => <Skeleton active paragraph={{ rows: 10 }} /> },
);

export interface AdmissionPatient {
  an: string;
  hn: string;
  name: string;
  sex?: string | null;
  /** แถวทะเบียน (โหมดแก้ไข) */
  admission_list_id?: number | null;
}

export interface WardOption { value: string; label: string; laborRoom?: boolean }
export interface SpecialtyOption { value: string; label: string }
export interface AdmissionTypeOption { admission_type_id: number; admission_type_name: string }

export interface AdmissionValues {
  admissionTypeId?: number;
  wardId?: string;
  referFromWardId?: string;
  specialtyCode?: string;
  doctor_name?: string;
  admitDate?: dayjs.Dayjs;
  shiftTypeId?: number;
  bed?: string;
  birthDate?: dayjs.Dayjs;
  weight_kg?: number | null;
  height_cm?: number | null;
  /* คัดกรองภาวะโภชนาการ (สวิตช์ เปิด = ใช่) และวิธีประเมินน้ำหนัก */
  ns_weight_loss?: boolean;
  ns_intake_less?: boolean;
  ns_critical?: boolean;
  ns_method?: WeightMethod;
}

type WeightMethod = 'weighed' | 'asked' | 'estimated';
/** คำตอบคัดกรองภาวะโภชนาการของ AN (1 ชุดต่อ AN) — ตรงกับ backend utils/nutritionScreen.ts */
interface NutritionScreen {
  weight_loss_6m: boolean; intake_less_7d: boolean; critical_illness: boolean; weight_method: WeightMethod;
  first_ward?: string | null; created_at?: string | null; updated_at?: string | null;
}
const SCREEN_QUESTIONS = [
  { name: 'ns_weight_loss', label: '1. ผู้ป่วยมีน้ำหนักตัวลดลงโดยไม่ตั้งใจในช่วง 6 เดือนที่ผ่านมาหรือไม่' },
  { name: 'ns_intake_less', label: '2. ผู้ป่วยได้รับอาหารน้อยกว่าที่เคยได้ (> 7 วัน)' },
  { name: 'ns_critical', label: '3. ผู้ป่วยมีภาวะวิกฤต หรือกึ่งวิกฤตร่วมด้วยหรือไม่' },
] as const;
const METHOD_OPTIONS = [
  { value: 'weighed' as const, label: 'ชั่ง' },
  { value: 'asked' as const, label: 'ซักถาม' },
  { value: 'estimated' as const, label: 'กะประมาณ' },
];
const screenToForm = (s: NutritionScreen) => ({
  ns_weight_loss: s.weight_loss_6m, ns_intake_less: s.intake_less_7d, ns_critical: s.critical_illness, ns_method: s.weight_method,
});

/** ที่มาของน้ำหนัก/ส่วนสูง ต้องตรงกับ BODY_SOURCES ฝั่ง backend */
type BodySource = 'measured' | 'reported' | 'his' | 'carried';
const BODY_SOURCES: BodySource[] = ['measured', 'reported', 'his', 'carried'];
interface BodyValue { weight_kg: number | null; height_cm: number | null; bmi: number | null }
interface BodyMeasure {
  register: (BodyValue & { source: string | null }) | null;
  his: (BodyValue & { vstdate: string | null }) | null;
  row?: (BodyValue & { source: string | null }) | null;
}
const hasBody = (v: BodyValue | null | undefined): v is BodyValue => !!v && (v.weight_kg !== null || v.height_cm !== null);

const SHIFT_NAME: Record<number, string> = { 1: 'ดึก', 2: 'เช้า', 3: 'บ่าย' };
const SHIFT_COLOR: Record<number, string> = { 1: 'purple', 2: 'blue', 3: 'orange' };
const shiftOf = (d: dayjs.Dayjs) => {
  const h = d.hour();
  if (h >= 8 && h < 16) return 2;
  if (h >= 16) return 3;
  return 1;
};
const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
/** วันที่แบบ พ.ศ. 2 หลัก เช่น 03/12/69 09:30 */
const beShort = (d: dayjs.Dayjs, time = true) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)}${time ? d.format(' HH:mm') : ''}`;
const beYmd = (d: string | null | undefined) => (d ? beShort(dayjs(d), false) : '');
const BRAND = '#006b5f';

const REG_ID = 'admission-sec-reg';
const ADMIT_HEAD_ID = 'admission-sec-admit';
/** ค่าที่ถือว่ากรอกแล้ว (pain 0 = กรอกแล้ว · tags ว่าง = ยัง) */
const filled = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

type Fill = 'full' | 'partial' | 'empty';
const fillOf = (n: number, total: number): Fill => (n === 0 ? 'empty' : n >= total ? 'full' : 'partial');
function FillIcon({ fill, className = '' }: { fill: Fill; className?: string }) {
  if (fill === 'full') return <PiCheckCircleFill className={`shrink-0 text-emerald-600 ${className}`} aria-label="ครบ" />;
  if (fill === 'partial') return <PiCircleHalfFill className={`shrink-0 text-amber-500 ${className}`} aria-label="กรอกบางส่วน" />;
  return <PiCircleBold className={`shrink-0 text-gray-300 ${className}`} aria-label="ยังไม่กรอก" />;
}

interface RailItem { domId: string; title: string; short: string; n: number; total: number }

export default function AdmissionDrawer({
  open,
  mode,
  patient,
  initial,
  wards,
  specialties,
  admissionTypes,
  specialtyExtra,
  admitDateHint,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'register' | 'edit';
  patient: AdmissionPatient | null;
  /** ค่าเริ่มต้นของส่วนลงทะเบียน (อ่านครั้งเดียวตอนเปิด) */
  initial: AdmissionValues;
  wards: WardOption[];
  specialties: SpecialtyOption[];
  admissionTypes: AdmissionTypeOption[];
  /** ข้อความใต้ช่องแผนก เช่น ที่มาจาก HIS */
  specialtyExtra?: React.ReactNode;
  admitDateHint?: string;
  onClose: () => void;
  /** บันทึกสำเร็จอย่างน้อยหนึ่งส่วน — ให้หน้าโหลดรายชื่อใหม่ */
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const router = useRouter();
  const [regForm] = Form.useForm<AdmissionValues>();
  const [admitForm] = Form.useForm();
  const admitSave = useRef<AdmitSaveFn | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  const [active, setActive] = useState(REG_ID);
  const [admitDirty, setAdmitDirty] = useState(false);
  const [admitState, setAdmitState] = useState<AdmitRecordState | null>(null);
  /** แถวทะเบียน: โหมดแก้ไขมีอยู่แล้ว · โหมดลงทะเบียนได้หลังบันทึกสำเร็จ */
  const [listId, setListId] = useState<number | null>(patient?.admission_list_id ?? null);
  const [saving, setSaving] = useState(false);

  const [bodySource, setBodySource] = useState<BodySource>('measured');
  const [bodyFound, setBodyFound] = useState<BodyMeasure | null | undefined>(undefined);
  const [bodyReady, setBodyReady] = useState(true);
  /* คัดกรองภาวะโภชนาการ: undefined = กำลังโหลด · null = AN นี้ยังไม่เคยตอบ (บังคับตอบตอนลงทะเบียน) */
  const [screenFound, setScreenFound] = useState<NutritionScreen | null | undefined>(undefined);
  const [screenReady, setScreenReady] = useState(true);

  const admissionTypeId = Form.useWatch('admissionTypeId', regForm);
  const wardId = Form.useWatch('wardId', regForm);
  const referFromWardId = Form.useWatch('referFromWardId', regForm);
  const specialtyCode = Form.useWatch('specialtyCode', regForm);
  const shiftId = Form.useWatch('shiftTypeId', regForm);
  const bed = Form.useWatch('bed', regForm);
  const admitDate = Form.useWatch('admitDate', regForm);
  const weight = Form.useWatch('weight_kg', regForm) as number | null | undefined;
  const height = Form.useWatch('height_cm', regForm) as number | null | undefined;
  const bmi = weight && height ? Math.round((weight / (height / 100) ** 2) * 10) / 10 : null;
  const nsWeightLoss = Form.useWatch('ns_weight_loss', regForm);
  const nsIntakeLess = Form.useWatch('ns_intake_less', regForm);
  const nsCritical = Form.useWatch('ns_critical', regForm);
  const nsMethod = Form.useWatch('ns_method', regForm);
  const admitValues = Form.useWatch([], admitForm) as Record<string, unknown> | undefined;

  const ward = wards.find(w => w.value === wardId);
  const registered = listId != null;
  const admitLoading = !admitState || admitState.loading;
  const admitExists = !!admitState?.exists;

  /* น้ำหนัก/ส่วนสูง: ค่าของแถวนี้ (แก้ไข) > หอก่อนหน้า (รับย้าย) > ซักประวัติ HIS — เติมให้ แก้ได้ */
  useEffect(() => {
    if (!patient) return;
    let alive = true;
    const id = mode === 'edit' ? patient.admission_list_id : undefined;
    axios.get(`/api/v1/patients/body-measure/${encodeURIComponent(patient.an)}`, { params: id ? { id } : undefined, headers: authHeaders() })
      .then(res => {
        if (!alive) return;
        const d: BodyMeasure | null = res.data?.data ?? null;
        setBodyReady(res.data?.ready !== false);
        setBodyFound(d);
        setScreenReady(res.data?.screen_ready !== false);
        const scr: NutritionScreen | null = res.data?.data?.screen ?? null;
        setScreenFound(scr);
        if (scr) regForm.setFieldsValue(screenToForm(scr));
        if (regForm.getFieldValue('weight_kg') != null || regForm.getFieldValue('height_cm') != null) return;
        const row = d?.row, reg = d?.register, his = d?.his;
        const pick = hasBody(row) ? row : hasBody(reg) ? reg : hasBody(his) ? his : null;
        if (!pick) return;
        regForm.setFieldsValue({ weight_kg: pick.weight_kg, height_cm: pick.height_cm });
        if (pick === row) {
          const src = row?.source as BodySource;
          setBodySource(BODY_SOURCES.includes(src) ? src : 'measured');
        } else setBodySource(pick === reg ? 'carried' : 'his');
      })
      .catch(() => { if (alive) { setBodyFound(null); setScreenFound(null); } });
    return () => { alive = false; };
  }, [patient, mode, regForm]);

  /* รับย้าย → แบบบันทึก "รับจาก" = Ward อื่น (เฉพาะเมื่อยังว่าง · ระบบเติมให้ ไม่นับว่าพยาบาลแก้) */
  useEffect(() => {
    if (admitLoading || admissionTypeId !== 2) return;
    if (!filled(admitForm.getFieldValue('admit_from'))) admitForm.setFieldsValue({ admit_from: 'WARD' });
  }, [admitLoading, admissionTypeId, admitForm]);

  const admitBody = useMemo(
    () => (bodyReady ? { weight_kg: weight ?? null, height_cm: height ?? null } : null),
    [bodyReady, weight, height],
  );

  /* ---------- เมนูหมวด: นับช่องที่กรอกแล้วของแต่ละหมวด ---------- */
  const regFields: unknown[] = [admissionTypeId, wardId, admitDate, specialtyCode, bed, weight, height,
    ...(screenReady ? [nsWeightLoss, nsIntakeLess, nsCritical, nsMethod] : []), ...(admissionTypeId === 2 ? [referFromWardId] : [])];
  const regItem: RailItem = { domId: REG_ID, title: 'ลงทะเบียนรับเข้า', short: 'ลงทะเบียน', n: regFields.filter(filled).length, total: regFields.length };
  const showMaternity = !!admitValues?.is_maternity || !!ward?.laborRoom;
  const admitItems: RailItem[] = ADMIT_SECTIONS.filter(sec => !sec.maternity || showMaternity).map(sec => ({
    domId: sectionDomId(sec.key),
    title: sec.title,
    short: sec.short,
    n: admitValues ? sec.fields.filter(f => filled(admitValues[f])).length : 0,
    total: sec.fields.length,
  }));
  const rail = [regItem, ...admitItems];
  const admitFull = admitItems.filter(i => fillOf(i.n, i.total) === 'full').length;
  const admitTouched = admitItems.filter(i => i.n > 0).length;
  const admitPct = Math.round((admitItems.reduce((a, i) => a + i.n, 0) / Math.max(1, admitItems.reduce((a, i) => a + i.total, 0))) * 100);

  const goTo = (domId: string) => {
    setActive(domId);
    document.getElementById(domId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /** ไฮไลต์หมวดที่กำลังอ่านอยู่ตามตำแหน่งเลื่อน */
  const onScroll = () => {
    const root = mainRef.current;
    if (!root) return;
    if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) { setActive(rail[rail.length - 1].domId); return; }
    const line = root.getBoundingClientRect().top + 120;
    let cur = rail[0].domId;
    for (const it of rail) {
      const el = document.getElementById(it.domId);
      if (el && el.getBoundingClientRect().top <= line) cur = it.domId;
    }
    setActive(cur);
  };

  /* มือถือ: เลื่อนแถบชิปให้เห็นหมวดที่กำลังอ่าน */
  useEffect(() => {
    const box = chipsRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-chip="${active}"]`);
    if (!box || !el || box.scrollWidth <= box.clientWidth) return;
    const left = el.offsetLeft - 12;
    const right = el.offsetLeft + el.offsetWidth - box.clientWidth + 12;
    if (box.scrollLeft > left) box.scrollLeft = left;
    else if (box.scrollLeft < right) box.scrollLeft = right;
  }, [active]);

  const sessionExpired = () => Swal.fire({
    icon: 'error', title: 'เซสชันหมดอายุ', text: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง', confirmButtonColor: BRAND, confirmButtonText: 'ตกลง',
  }).then(() => router.push('/'));

  const onWardChange = (v: string) => {
    if (wards.find(w => w.value === v)?.laborRoom) {
      Swal.fire({ icon: 'info', title: 'แจ้งเตือนห้องคลอด', text: 'หอผู้ป่วยที่เลือกเป็นห้องคลอด (Labor Room)', confirmButtonColor: BRAND, confirmButtonText: 'รับทราบ' });
    }
  };

  /** ตรวจส่วนลงทะเบียน — ไม่ผ่านก็เลื่อนกลับไปให้เห็นช่องที่ขาด */
  const validateReg = async (): Promise<AdmissionValues | null> => {
    try {
      const values = await regForm.validateFields();
      if (values.admissionTypeId === 2 && values.wardId === values.referFromWardId) {
        goTo(REG_ID);
        message.error('หอที่รับเข้า ต้องไม่ใช่หอเดียวกับที่ย้ายมา');
        return null;
      }
      return values;
    } catch {
      goTo(REG_ID);
      message.warning('กรอกข้อมูลลงทะเบียนให้ครบก่อน');
      return null;
    }
  };

  /** บันทึกขั้น 1: ยังไม่มีแถว → ลงทะเบียน · มีแล้ว → แก้ไขแถวเดิม · คืนเลขแถวทะเบียน (false = ไม่สำเร็จ) */
  const saveRegistration = async (values: AdmissionValues): Promise<number | null | false> => {
    if (!patient) return false;
    const common = {
      patient_name: patient.name,
      reg_datetime: dayjs(values.admitDate ?? dayjs()).format('YYYY-MM-DD HH:mm:ss'),
      ward: String(values.wardId),
      before_ward: values.admissionTypeId === 2 && values.referFromWardId != null ? String(values.referFromWardId) : null,
      birth_date: values.birthDate ? dayjs(values.birthDate).format('YYYY-MM-DD') : null,
      spclty: values.specialtyCode != null ? String(values.specialtyCode) : null,
      bedno: values.bed != null ? String(values.bed).trim() : null,
      admission_type_id: values.admissionTypeId ?? null,
      status: 1,
      admission_change_shift_type_id: values.shiftTypeId ?? null,
    };
    /* ส่งน้ำหนัก/ส่วนสูงเฉพาะเมื่อฐานข้อมูลพร้อม — ไม่ส่งจะไม่ไปลบค่าเดิม */
    /* ที่มาของน้ำหนัก: ค่าเติมจาก HIS/หอก่อนหน้าที่ไม่ได้แก้ คงที่มาเดิม · กรอกเอง ตามวิธีประเมิน (ชั่ง = วัดจริง) */
    const source: BodySource = bodySource === 'his' || bodySource === 'carried' ? bodySource
      : values.ns_method && values.ns_method !== 'weighed' ? 'reported' : 'measured';
    const body = bodyReady ? {
      weight_kg: values.weight_kg ?? null,
      height_cm: values.height_cm ?? null,
      body_measure_source: values.weight_kg != null || values.height_cm != null ? source : null,
    } : {};
    /* คัดกรองภาวะโภชนาการ: ส่งเมื่อ AN นี้ยังไม่เคยตอบ หรือแก้คำตอบเดิม — รับย้ายที่ไม่แก้ ไม่ต้องส่ง */
    /* สวิตช์มีค่าเสมอ (ปิด = ไม่ใช่) — ถือว่าตอบแล้วเมื่อเลือกวิธีประเมินน้ำหนัก */
    const screenNow = values.ns_method ? {
      weight_loss_6m: !!values.ns_weight_loss, intake_less_7d: !!values.ns_intake_less,
      critical_illness: !!values.ns_critical, weight_method: values.ns_method,
    } : null;
    const screenChanged = !!screenNow && (!screenFound
      || screenNow.weight_loss_6m !== screenFound.weight_loss_6m || screenNow.intake_less_7d !== screenFound.intake_less_7d
      || screenNow.critical_illness !== screenFound.critical_illness || screenNow.weight_method !== screenFound.weight_method);
    const screen = screenReady && screenChanged ? { nutrition_screen: screenNow } : {};
    try {
      if (listId == null) {
        const res = await axios.post('/api/v1/patients/register', {
          an: patient.an,
          hn: patient.hn,
          gender: patient.sex != null ? String(patient.sex) : null,
          ...common,
          ...(values.doctor_name?.trim() ? { incharge_doctor: values.doctor_name.trim() } : {}),
          ...body,
          ...screen,
        }, { headers: authHeaders() });
        const id = res.data?.data?.admission_list_id;
        const newId = id != null ? Number(id) : null;
        setListId(newId);
        if (screenNow) setScreenFound(screenNow);
        return newId;
      } else {
        await axios.put('/api/v1/patients/update-patient', {
          admission_list_id: listId,
          ...common,
          incharge_doctor: values.doctor_name?.trim() || '',
          ...body,
          ...screen,
        }, { headers: authHeaders() });
        if (screenNow) setScreenFound(screenNow);
        return listId;
      }
    } catch (error) {
      const res = axios.isAxiosError(error) ? error.response : undefined;
      if (res?.status === 401) { void sessionExpired(); return false; }
      const detail = (res?.data as { message?: string } | undefined)?.message;
      const text = res?.status === 404 ? 'ไม่พบข้อมูลผู้ป่วยในระบบ HIS'
        : res?.status === 422 ? `ข้อมูลไม่ถูกต้อง: ${detail ?? ''}`
        : detail ?? 'เกิดข้อผิดพลาดในการบันทึกข้อมูลลงทะเบียน';
      goTo(REG_ID);
      Swal.fire({ icon: 'error', title: `บันทึกการลงทะเบียนไม่สำเร็จ (${res?.status ?? 'Network Error'})`, text, confirmButtonColor: BRAND, confirmButtonText: 'ตกลง' });
      return false;
    }
  };

  /* ---------- ส่วนลงทะเบียนรับเข้า ---------- */
  const regFormView = (
    <Form form={regForm} layout="vertical" initialValues={initial} className="[&_.ant-form-item]:mb-3!">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <section className="rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="การรับเข้า">
            <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiHospitalBold />} title="การรับเข้า" />
            <Form.Item label="ประเภทการรับเข้า" name="admissionTypeId" rules={[{ required: true, message: 'กรุณาเลือกประเภทการรับเข้า' }]}>
              <ChoiceButtons<number> cols={2} onTone="border-teal-600 bg-teal-600 text-white"
                options={admissionTypes.map(t => ({
                  value: t.admission_type_id, label: t.admission_type_name,
                  badge: t.admission_type_id === 2 ? <PiArrowsLeftRightBold /> : <PiUserPlusBold />, badgeTone: 'bg-teal-100 text-teal-700',
                }))} />
            </Form.Item>
            <Form.Item label="รับเข้าตึก" name="wardId" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วย' }]}
              extra={ward?.laborRoom ? <span className="flex items-center gap-1 text-xs text-pink-700"><PiBabyBold aria-hidden /> หอนี้เป็นห้องคลอด — กรอกหมวดแรกรับผู้คลอดในแบบบันทึกด้านล่าง</span> : undefined}>
              <Select placeholder="เลือกหอผู้ป่วย" showSearch={{ optionFilterProp: 'label' }} onChange={onWardChange} options={wards} />
            </Form.Item>
            {admissionTypeId === 2 && (
              <Form.Item label="รับย้ายจากหอผู้ป่วย" name="referFromWardId" className="mb-0!" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วยต้นทาง' }]}>
                <Select placeholder="เลือกหอผู้ป่วยต้นทาง" showSearch={{ optionFilterProp: 'label' }} options={wards.filter(w => w.value !== wardId)} />
              </Form.Item>
            )}
          </section>

          {/* คัดกรองภาวะโภชนาการ — บังคับตอบครั้งแรกของ AN · รับย้ายดึงคำตอบเดิมมาแสดง (แก้ได้) */}
          {screenReady && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-3" aria-label="คัดกรองภาวะโภชนาการ">
              <SectionHead className="border-amber-200 bg-amber-100 text-amber-900" icon={<PiForkKnifeBold />} title={<>คัดกรองภาวะโภชนาการ <span className="text-red-500" aria-label="ต้องกรอก">*</span></>}
                right={screenFound
                  ? <Tag color="blue" className="m-0">ตอบไว้แล้ว{screenFound.first_ward ? ` · ${wards.find(w => w.value === screenFound.first_ward)?.label ?? `หอ ${screenFound.first_ward}`}` : ''}{screenFound.created_at ? ` ${beYmd(screenFound.created_at.slice(0, 10))}` : ''}</Tag>
                  : undefined} />
              {screenFound === null && <div className="mb-2 text-xs text-orange-700">บังคับตอบก่อนบันทึก (1 ครั้งต่อ AN) · รับย้ายหอจะดึงคำตอบนี้ไปแสดง</div>}
              <div className="flex flex-col gap-3">
                <div className="divide-y divide-amber-100 rounded-lg border border-amber-100 bg-white">
                  {SCREEN_QUESTIONS.map(q => (
                    <label key={q.name} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-3 py-2">
                      <span className="text-sm text-gray-800">{q.label}</span>
                      <Form.Item name={q.name} valuePropName="checked" initialValue={false} noStyle>
                        <Switch checkedChildren="ใช่" unCheckedChildren="ไม่ใช่" className="shrink-0 bg-gray-400! [&.ant-switch-checked]:bg-orange-500!" />
                      </Form.Item>
                    </label>
                  ))}
                </div>
                <Form.Item name="ns_method" label="4. วิธีประเมินน้ำหนัก" className="mb-0!"
                  rules={[{ required: true, message: 'กรุณาเลือกวิธีประเมิน' }]}>
                  <ChoiceButtons<WeightMethod> size="sm" cols={3} onTone="border-blue-600 bg-blue-600 text-white" options={METHOD_OPTIONS} />
                </Form.Item>
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <section className="rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="วันเวลารับเข้า">
            <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClockBold />} title="วันเวลารับเข้า"
              right={shiftId ? <Tag color={SHIFT_COLOR[shiftId]} className="m-0 font-bold">เวร{SHIFT_NAME[shiftId]}</Tag> : undefined} />
            <Form.Item name="admitDate" className="mb-0!" rules={[{ required: true, message: 'กรุณาระบุวันที่' }]}
              extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก{admitDateHint ? ` · ${admitDateHint}` : ''}</span>}>
              <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" placeholder="เลือกวันเวลา" allowClear={false} aria-label="วันเวลารับเข้า"
                onChange={d => { if (d) regForm.setFieldsValue({ shiftTypeId: shiftOf(d) }); }} />
            </Form.Item>
            <Form.Item name="shiftTypeId" hidden rules={[{ required: true, message: 'กรุณาเลือกเวร' }]}><Input /></Form.Item>
          </section>
          <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-3" aria-label="การรักษาและเตียง">
            <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiStethoscopeBold />} title="การรักษาและเตียง" />
            <Form.Item label="แผนกการรักษา" name="specialtyCode" rules={[{ required: true, message: 'กรุณาเลือกแผนก' }]} extra={specialtyExtra}>
              <Select placeholder="เลือกแผนก" showSearch={{ optionFilterProp: 'label' }} options={specialties} />
            </Form.Item>
            <Form.Item label="แพทย์เจ้าของไข้" name="doctor_name">
              <Input placeholder="ระบุชื่อแพทย์" />
            </Form.Item>
            <div className="grid grid-cols-2 gap-3">
              <Form.Item label="เตียง" name="bed" rules={[{ required: true, whitespace: true, message: 'ระบุเตียง' }]} className="mb-0!">
                <Input placeholder="เลขเตียง" />
              </Form.Item>
              <Form.Item label="วันเกิด (จาก HIS)" name="birthDate" className="mb-0!">
                <DatePicker format="DD/MM/YYYY" className="w-full" placeholder="ไม่ระบุ" disabled />
              </Form.Item>
            </div>
          </section>

          {/* น้ำหนัก ส่วนสูง แรกรับ — ใช้ทั้งแบบบันทึกขั้น 2 และงานโภชนาการ (NAF, BMI) */}
          <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-3" aria-label="น้ำหนัก ส่วนสูง">
            <SectionHead className="border-blue-200 bg-blue-100 text-blue-800" icon={<PiScalesBold />} title="น้ำหนัก ส่วนสูง"
              right={<span className="text-xs font-normal text-blue-800">ใช้ในแบบบันทึกและงานโภชนาการ</span>} />
            <div className="grid grid-cols-3 gap-3">
              <Form.Item label="น้ำหนัก (กก.)" name="weight_kg" className="mb-0!" rules={[{ required: bodyReady, message: 'กรอกน้ำหนัก' }]}>
                <InputNumber min={0.3} max={400} step={0.1} className="w-full!" placeholder="กก." disabled={!bodyReady}
                  onChange={() => setBodySource(s => (s === 'reported' ? s : 'measured'))} />
              </Form.Item>
              <Form.Item label="ส่วนสูง (ซม.)" name="height_cm" className="mb-0!" rules={[{ required: bodyReady, message: 'กรอกส่วนสูง' }]}>
                <InputNumber min={20} max={250} step={0.5} className="w-full!" placeholder="ซม." disabled={!bodyReady}
                  onChange={() => setBodySource(s => (s === 'reported' ? s : 'measured'))} />
              </Form.Item>
              <div>
                <div className="mb-2 text-sm">BMI</div>
                <div className="flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 font-semibold tabular-nums">{bmi ?? '–'}</div>
              </div>
            </div>
            <div className="mt-1.5 text-[11px] text-gray-500">
              {hasBody(bodyFound?.row)
                ? <>บันทึกไว้แล้ว: {bodyFound.row.weight_kg ?? '–'} กก. · {bodyFound.row.height_cm ?? '–'} ซม. · </>
                : hasBody(bodyFound?.register)
                  ? <>รับเข้าหอก่อนหน้า: {bodyFound.register.weight_kg ?? '–'} กก. · {bodyFound.register.height_cm ?? '–'} ซม. · </>
                  : null}
              {hasBody(bodyFound?.his)
                ? <>HIS (ซักประวัติ {beYmd(bodyFound.his.vstdate)}): {bodyFound.his.weight_kg ?? '–'} กก. · {bodyFound.his.height_cm ?? '–'} ซม.</>
                : bodyFound === undefined ? 'กำลังดึงข้อมูล…' : 'ไม่มีน้ำหนัก/ส่วนสูงใน HIS — ชั่ง/วัด แล้วกรอก'}
              {!bodyReady && <span className="ml-1 text-orange-600">· ฐานข้อมูลยังไม่พร้อมเก็บค่านี้</span>}
            </div>
          </section>
        </div>
      </div>

    </Form>
  );

  /** บันทึก: ลงทะเบียน/ข้อมูลรับเข้าก่อน แล้วแบบบันทึก (เฉพาะเมื่อมีการแก้) */
  const saveAll = async () => {
    const values = await validateReg();
    if (!values) return;
    setSaving(true);
    const wasRegistered = registered;
    const savedId = await saveRegistration(values);
    if (savedId === false) { setSaving(false); return; }

    let admitSaved = false;
    if (admitDirty) {
      admitSaved = (await admitSave.current?.({ admissionListId: savedId })) ?? false;
      if (!admitSaved) {
        /* ข้อมูลรับเข้าบันทึกแล้ว แต่แบบบันทึกไม่ผ่าน — คงหน้าไว้ให้แก้แล้วกดบันทึกอีกครั้ง */
        setSaving(false);
        goTo(ADMIT_HEAD_ID);
        onSaved();
        message.warning(mode === 'register' && !wasRegistered
          ? 'ลงทะเบียนแล้ว แต่แบบบันทึกการรับผู้ป่วยยังบันทึกไม่สำเร็จ'
          : 'บันทึกข้อมูลรับเข้าแล้ว แต่แบบบันทึกการรับผู้ป่วยยังบันทึกไม่สำเร็จ');
        return;
      }
      setAdmitDirty(false);
    }
    setSaving(false);
    onSaved();
    onClose();
    const what = mode === 'register' && !wasRegistered ? 'ลงทะเบียน' : 'บันทึกข้อมูลการรับเข้า';
    Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ',
      text: admitSaved ? `${what}และแบบบันทึกการรับผู้ป่วยใหม่เรียบร้อย` : `${what}เรียบร้อย`,
      confirmButtonColor: BRAND,
      confirmButtonText: 'ตกลง',
    });
  };

  const admitDay = admitDate ? dayjs(admitDate) : null;

  /* ---------- หัว: ผู้ป่วย ---------- */
  const title = patient && (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-white/15 leading-none text-white">
        <span className="text-[10px] opacity-80">เตียง</span>
        <span className="text-base font-bold">{bed || '–'}</span>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-normal text-white/70">{mode === 'register' ? 'รับผู้ป่วยใหม่' : 'แก้ไขข้อมูลการรับเข้า'}</div>
        <div className="truncate text-base font-bold leading-snug text-white">{patient.name}</div>
        <div className="flex flex-wrap gap-x-3 text-xs font-normal text-white/80 tabular-nums">
          <span>HN {patient.hn}</span>
          <span>AN {patient.an}</span>
          {ward && <span>{ward.label}</span>}
          {admitDay && <span>รับเข้า {beShort(admitDay)}</span>}
        </div>
      </div>
    </div>
  );
  const extra = (
    <div className="hidden items-center gap-1.5 sm:flex">
      <Tag className="m-0" color={registered ? 'green' : 'default'}>{registered ? 'ลงทะเบียนแล้ว' : 'ยังไม่ลงทะเบียน'}</Tag>
      <Tag className="m-0" color={admitExists ? 'green' : 'default'}>{admitLoading ? 'กำลังโหลดแบบบันทึก…' : admitExists ? 'มีแบบบันทึกแล้ว' : 'ยังไม่มีแบบบันทึก'}</Tag>
    </div>
  );

  /* ---------- เมนูหมวด ---------- */
  const railButton = (it: RailItem) => {
    const on = active === it.domId;
    return (
      <button key={it.domId} type="button" onClick={() => goTo(it.domId)} aria-current={on ? 'true' : undefined}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${on
          ? 'bg-white font-semibold text-teal-800 shadow-sm ring-1 ring-teal-200'
          : 'text-gray-700 hover:bg-white/70'}`}>
        <FillIcon fill={fillOf(it.n, it.total)} className="text-base" />
        <span className="min-w-0 flex-1 truncate">{it.title}</span>
        <span className="shrink-0 text-xs font-normal text-gray-400 tabular-nums">{it.n}/{it.total}</span>
      </button>
    );
  };
  const railNav = (
    <aside className="hidden w-72 shrink-0 flex-col border-r border-gray-200 bg-gray-50 lg:flex" aria-label="หมวดของการรับผู้ป่วย">
      <nav className="flex-1 overflow-y-auto p-3">
        <div className="mb-1 px-2.5 text-[11px] font-semibold tracking-wide text-gray-500">ลงทะเบียน</div>
        {railButton(regItem)}
        <div className="mt-4 mb-1 flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-gray-500">
          <PiClipboardTextBold aria-hidden /> แบบบันทึกการรับผู้ป่วยใหม่
        </div>
        <div className="flex flex-col gap-0.5">{admitItems.map(railButton)}</div>
      </nav>
      <div className="border-t border-gray-200 p-3 text-xs text-gray-600">
        <div className="mb-1.5 flex justify-between"><span>แบบบันทึก</span><b className="tabular-nums">{admitPct}%</b></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={admitPct} aria-valuemin={0} aria-valuemax={100} aria-label="ความครบของแบบบันทึก">
          <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${admitPct}%` }} />
        </div>
        <div className="mt-1.5 text-gray-500">ครบ {admitFull} · เริ่มกรอก {admitTouched - admitFull} · ยังไม่กรอก {admitItems.length - admitTouched} หมวด</div>
      </div>
    </aside>
  );
  /* มือถือ/แท็บเล็ต: แถบชิปเลื่อนแนวนอนติดด้านบน */
  const chips = (
    <div ref={chipsRef} className="sticky top-0 z-20 flex gap-1.5 overflow-x-auto border-b border-gray-200 bg-white px-3 py-2 lg:hidden" aria-label="หมวดของการรับผู้ป่วย">
      {rail.map(it => (
        <button key={it.domId} type="button" data-chip={it.domId} onClick={() => goTo(it.domId)}
          className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${active === it.domId ? 'border-teal-600 bg-teal-50 font-semibold text-teal-800' : 'border-gray-200 text-gray-600'}`}>
          <FillIcon fill={fillOf(it.n, it.total)} />
          {it.short}
        </button>
      ))}
    </div>
  );

  const sectionTitle = (no: number, text: string, sub: React.ReactNode, right?: React.ReactNode) => (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-bold text-white">{no}</span>
      <div className="min-w-0 flex-1">
        <h2 className="m-0 text-lg font-bold leading-tight">{text}</h2>
        <div className="text-xs text-gray-500">{sub}</div>
      </div>
      {right}
    </div>
  );

  /* ---------- ปุ่มล่าง ---------- */
  const saveLabel = mode === 'register' && !registered
    ? (admitDirty ? 'ลงทะเบียน + บันทึกแบบบันทึก' : 'ลงทะเบียน')
    : (admitDirty ? 'บันทึกทั้งหมด' : 'บันทึก');
  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto flex min-w-0 items-center gap-1.5 text-xs text-gray-500">
        <PiInfoBold className="shrink-0" aria-hidden />
        <span className="truncate">
          {admitDirty
            ? 'จะบันทึกข้อมูลรับเข้า และแบบบันทึกการรับผู้ป่วยใหม่'
            : <>ยังไม่ได้แก้แบบบันทึก — จะบันทึกเฉพาะข้อมูลรับเข้า<span className="hidden md:inline"> (กลับมากรอกแบบบันทึกทีหลังได้)</span></>}
        </span>
      </span>
      <Button onClick={onClose} disabled={saving}>ยกเลิก</Button>
      <Button type="primary" size="large" icon={<VscSave />} loading={saving} onClick={() => void saveAll()}>{saveLabel}</Button>
    </div>
  );

  return (
    <Drawer focusable={{ trap: false }}
      title={title}
      extra={extra}
      placement="right"
      size="100vw"
      open={open}
      onClose={onClose}
      maskClosable={false}
      className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-header]:py-2.5! [&_.ant-drawer-close]:text-white! [&_.ant-drawer-close:hover]:bg-white/15!"
      styles={{ body: { padding: 0, display: 'flex', overflow: 'hidden' } }}
      footer={footer}
    >
      {railNav}
      <div ref={mainRef} onScroll={onScroll} className="min-w-0 flex-1 overflow-y-auto">
        {chips}
        <div className="mx-auto max-w-5xl p-4 sm:p-6">
          <section id={REG_ID} className="scroll-mt-16 lg:scroll-mt-4" aria-label="ลงทะเบียนรับเข้า">
            {sectionTitle(1, 'ลงทะเบียนรับเข้า', 'หอ เวลารับ แผนก เตียง น้ำหนัก/ส่วนสูง — ช่องที่มี * ต้องกรอก',
              registered ? <Tag color="green" className="m-0">{mode === 'register' ? 'ลงทะเบียนแล้ว' : 'อยู่ในทะเบียน'}</Tag> : <Tag className="m-0">ยังไม่ลงทะเบียน</Tag>)}
            {regFormView}
          </section>

          <section id={ADMIT_HEAD_ID} className="mt-8 scroll-mt-16 lg:scroll-mt-4" aria-label="แบบบันทึกการรับผู้ป่วยใหม่">
            {sectionTitle(2, 'แบบบันทึกการรับผู้ป่วยใหม่',
              admitLoading ? 'กำลังโหลด…'
                : admitExists ? `บันทึกแล้ว${admitState?.updatedAt ? ` · แก้ไขล่าสุด ${beShort(dayjs(admitState.updatedAt))}` : ''} — แก้ไขต่อได้`
                : 'ยังไม่มีแบบบันทึก — กรอกเท่าที่ประเมินได้ตอนนี้ แล้วกลับมาเติมทีหลังได้',
              admitDirty ? <Tag color="orange" className="m-0">มีการแก้ ยังไม่บันทึก</Tag> : undefined)}
            {mode === 'register' && admitExists && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <PiInfoBold className="mt-0.5 shrink-0" aria-hidden />
                <span>AN นี้มีแบบบันทึกการรับผู้ป่วยอยู่แล้ว (เช่น จากหอก่อนหน้า) — หนึ่ง AN มีแบบบันทึกใบเดียว การบันทึกจะแก้ไขใบเดิม</span>
              </div>
            )}
            {patient && (
              <AdmitRecordForm
                an={patient.an}
                embedded
                form={admitForm}
                saveRef={admitSave}
                wardCode={wardId}
                wardName={ward?.label}
                admissionListId={listId}
                body={admitBody}
                onState={setAdmitState}
                onDirty={() => setAdmitDirty(true)}
              />
            )}
          </section>
        </div>
      </div>
    </Drawer>
  );
}
