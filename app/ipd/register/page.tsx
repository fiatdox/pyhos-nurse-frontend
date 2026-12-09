'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { App, Card, Input, InputNumber, Button, Table, Drawer, Form, Select, DatePicker, Tag, Tooltip, Segmented } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import 'dayjs/locale/th';
import Navbar from '../../components/Navbar';
import SectionHead from '@/app/components/SectionHead';
import { VscSearch, VscSave, VscRefresh } from "react-icons/vsc";
import { PiUserPlusBold, PiClockBold, PiStethoscopeBold, PiHospitalBold, PiArrowsLeftRightBold, PiBabyBold, PiInfoBold, PiScalesBold } from 'react-icons/pi';
import Swal from 'sweetalert2';
import { ChoiceButtons } from '../nursing-records/components/formKit';

dayjs.locale('th');

const { Option } = Select;

// --- Interfaces ---
interface Patient {
  hn: string;
  an: string;
  ptname: string;
  bedno?: string;
  doctor_name?: string;
  regdate?: string;
  ward?: string;
  sex?: string;
  birthday?: string;
  /* รหัสแผนกที่ HIS บันทึกไว้ (ipt.spclty) คนละชุดกับ spclty ของระบบพยาบาล */
  his_spclty?: string | null;
  his_spclty_name?: string | null;
}

interface AdmissionType {
  admission_type_id: number;
  admission_type_name: string;
}

interface Specialty {
  spclty: string;
  name: string;
  /* รหัสเดียวกับ ipt.spclty ของ HIS ใช้เทียบว่าแผนกที่ HIS ลงไว้ตรงกับตัวเลือกไหน */
  code?: string | null;
}

interface Ward {
  ward: string | number;
  name?: string;
  ward_name?: string;
  his_code?: string;
  is_labor_room?: string | null;
}

interface ShiftType {
  admission_change_shift_type_id: number;
  shift_name: string;
}

interface RegisterPayload {
  // required
  an: string;
  hn: string;
  patient_name: string;
  reg_datetime: string;
  ward: string;
  // optional
  before_ward?: string | null;
  birth_date?: string | null;
  spclty?: string | null;
  gender?: string | null;
  bedno?: string | null;
  admission_type_id?: number | null;
  status?: number | null;
  admission_change_shift_type_id?: number | null;
  incharge_doctor?: string;
  weight_kg?: number | null;
  height_cm?: number | null;
  body_measure_source?: string | null;
}

/** น้ำหนัก/ส่วนสูงที่มีอยู่แล้วของ AN (GET /patients/body-measure/:an) */
interface BodyValue { weight_kg: number | null; height_cm: number | null; bmi: number | null }
interface BodyMeasure {
  register: (BodyValue & { source: string | null; ward: string | null; reg_datetime: string | null }) | null;
  his: (BodyValue & { vstdate: string | null }) | null;
}
/** ที่มาของค่า ต้องตรงกับ BODY_SOURCES ฝั่ง backend */
type BodySource = 'measured' | 'reported' | 'his' | 'carried';
const beYmd = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${String(Number(d.slice(0, 4)) + 543).slice(-2)}` : '');

interface RegisterForm {
  wardId: string;
  admissionTypeId?: number;
  referFromWardId?: string;
  specialtyCode?: string;
  doctor_name?: string;
  admitDate?: dayjs.Dayjs;
  shiftTypeId?: number;
  bed?: string;
  birthDate?: dayjs.Dayjs;
  weight_kg?: number | null;
  height_cm?: number | null;
}

/** หอที่เลือกล่าสุด — ใช้ร่วมกับหน้าทะเบียนผู้ป่วย (ค่าของเครื่องนี้เท่านั้น) */
const WARD_KEY = 'patients.ward';
const SHIFT_COLOR: Record<number, string> = { 1: 'purple', 2: 'blue', 3: 'orange' };
const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
/** วันที่แบบ พ.ศ. 2 หลัก เช่น 03/12/69 09:30 */
const beShort = (d: dayjs.Dayjs) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)} ${d.format('HH:mm')}`;
const wardValue = (w: Ward) => w.his_code || String(w.ward);
const wardLabel = (w: Ward) => w.ward_name || w.name || String(w.ward);

export default function RegisterPage() {
  /* message จาก <App> (ThemeProvider ที่ layout ราก) ให้ใช้ธีม/โหมดมืดเดียวกับหน้า — ตัว static ของ antd อ่าน context ไม่ได้ */
  const { message } = App.useApp();
  const [form] = Form.useForm<RegisterForm>();
  const router = useRouter();

  const [selectedWard, setSelectedWard] = useState<string>('');
  const [anInput, setAnInput] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  /** รายชื่อที่แสดงอยู่มาจากการค้น AN (ไม่ใช่รายชื่อของหอ) */
  const [searchMode, setSearchMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /* น้ำหนัก/ส่วนสูงแรกรับ: ที่มาของค่า และค่าที่ระบบหาได้ (สำหรับบอกที่มาใต้ช่อง) */
  const [bodySource, setBodySource] = useState<BodySource>('measured');
  const [bodyFound, setBodyFound] = useState<BodyMeasure | null>(null);
  const [bodyReady, setBodyReady] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  const [admissionTypes, setAdmissionTypes] = useState<AdmissionType[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([]);

  const admissionTypeIdValue = Form.useWatch('admissionTypeId', form);
  const shiftIdValue = Form.useWatch('shiftTypeId', form);
  const drawerWard = Form.useWatch('wardId', form);
  const weightValue = Form.useWatch('weight_kg', form) as number | null | undefined;
  const heightValue = Form.useWatch('height_cm', form) as number | null | undefined;
  const bmiValue = weightValue && heightValue ? Math.round((weightValue / (heightValue / 100) ** 2) * 10) / 10 : null;

  // --- Fetch Dropdown Data ---
  useEffect(() => {
    const fetchData = async () => {
      try {
        const headers = authHeaders();
        const [admTypeRes, spcltyRes, wardRes, shiftRes] = await Promise.all([
          axios.get('/api/v1/system/admission-types', { headers }).catch(() => ({ data: { data: [] } })),
          axios.get('/api/v1/system/spclty', { headers }).catch(() => ({ data: { data: [] } })),
          axios.get('/api/v1/system/wardsV1', { headers }).catch(() => axios.get('/api/v1/system/wards', { headers }).catch(() => ({ data: { data: [] } }))),
          axios.get('/api/v1/system/admission-change-shift-types', { headers }).catch(() => ({ data: { data: [] } })),
        ]);

        setAdmissionTypes(admTypeRes.data.data || []);
        /*
          บังคับให้ spclty เป็นสตริงตั้งแต่ตอนรับเข้ามา
          ฝั่งฐานข้อมูลเก็บเป็น integer JSON จึงส่งมาเป็นตัวเลข แต่ค่าที่ฟอร์มถือไว้
          ถูกแปลงเป็นสตริงก่อนเสมอ พอชนิดไม่ตรงกัน Select หาตัวเลือกที่ตรงไม่เจอ
          แล้วแสดงค่าดิบออกมาเป็นเลข 1 แทนชื่อแผนก ทั้งที่แปลงรหัสถูกแล้ว
          แปลงที่ขอบทางเข้าที่เดียว ข้างในจะได้เป็นสตริงตรงกับที่ interface ประกาศไว้
        */
        setSpecialties((spcltyRes.data.data || []).map((sp: { spclty: string | number; code?: string | number | null; name: string }) => ({
          spclty: String(sp.spclty),
          code: sp.code == null ? null : String(sp.code),
          name: sp.name,
        })));
        const wardList: Ward[] = Array.isArray(wardRes.data) ? wardRes.data : wardRes.data.data || [];
        setWards(wardList);
        setShiftTypes(shiftRes.data.data || []);
        // มาจากปุ่ม "รับผู้ป่วย / รับย้าย" ในทะเบียนผู้ป่วย (?ward=) ใช้หอนั้น ไม่งั้นเปิดหอเดิมของเครื่องนี้ (ถ้ายังมีอยู่ในรายการ)
        let saved: string | null = new URLSearchParams(window.location.search).get('ward');
        if (!saved) {
          try { saved = localStorage.getItem(WARD_KEY); } catch { /* โหมดส่วนตัว/ปิด storage */ }
        }
        if (saved && wardList.some(w => wardValue(w) === saved)) void handleWardChange(saved);
      } catch (error) {
        console.error('Error fetching dropdown data:', error);
        mockDropdownData();
      }
    };
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวตอนเปิดหน้า
  }, []);

  const mockDropdownData = () => {
    setAdmissionTypes([
      { admission_type_id: 1, admission_type_name: 'รับใหม่' },
      { admission_type_id: 2, admission_type_name: 'รับย้ายจากหอผู้ป่วยอื่น' },
    ]);
    setSpecialties([
      { spclty: '1', name: 'กุมารเวชกรรม', code: '01' },
      { spclty: '4', name: 'ศัลยกรรม', code: '05' },
      { spclty: '10', name: 'อายุรกรรม', code: '09' },
    ]);
    setShiftTypes([
      { admission_change_shift_type_id: 1, shift_name: 'ดึก' },
      { admission_change_shift_type_id: 2, shift_name: 'เช้า' },
      { admission_change_shift_type_id: 3, shift_name: 'บ่าย' },
    ]);
  };

  const sessionExpired = () => Swal.fire({
    icon: 'error', title: 'เซสชันหมดอายุ', text: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง', confirmButtonText: 'ตกลง',
  }).then(() => router.push('/'));

  // --- Ward Change ---
  async function handleWardChange(ward: string) {
    setSelectedWard(ward);
    setSearchMode(false);
    try { localStorage.setItem(WARD_KEY, ward); } catch { /* ไม่มี storage ก็ใช้ได้ แค่ไม่จำ */ }
    setLoading(true);
    try {
      const response = await axios.post('/api/v1/patients/patients-list-by-ward', { ward }, { headers: authHeaders() });
      if (response.data.success && Array.isArray(response.data.data)) {
        setPatients(response.data.data);
      } else if (Array.isArray(response.data)) {
        setPatients(response.data);
      } else {
        setPatients([]);
        message.info('ไม่พบผู้ป่วยใน Ward นี้');
      }
    } catch (error) {
      console.error('Error fetching patients by ward:', error);
      message.error('เกิดข้อผิดพลาดในการดึงข้อมูลผู้ป่วย');
      if (axios.isAxiosError(error) && error.response?.status === 401) sessionExpired();
    } finally {
      setLoading(false);
    }
  }

  // --- Check Labor Room on Ward Change ---
  const handleDrawerWardChange = (value: string) => {
    const selectedWardObj = wards.find(w => String(w.his_code) === String(value) || String(w.ward) === String(value));
    if (selectedWardObj && selectedWardObj.is_labor_room === 'Y') {
      Swal.fire({
        icon: 'info',
        title: 'แจ้งเตือนห้องคลอด',
        text: 'หอผู้ป่วยที่เลือกเป็นห้องคลอด (Labor Room)',
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'รับทราบ',
      });
    }
  };

  // --- Search ---
  const handleSearch = async () => {
    const an = anInput.trim();
    if (!an) { message.warning('กรุณากรอกเลข AN'); return; }
    setLoading(true);
    try {
      const response = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: authHeaders() });
      if (response.data.success && response.data.data) {
        setPatients(response.data.data);
        setSearchMode(true);
        if (response.data.data.length === 0) {
          message.info('ไม่พบข้อมูลผู้ป่วยสำหรับ AN นี้');
        } else {
          openRegisterDrawer(response.data.data[0]);
        }
      } else {
        message.error('ไม่สามารถดึงข้อมูลผู้ป่วยได้');
        setPatients([]);
      }
    } catch (error) {
      console.error('Error fetching patient data:', error);
      message.error('เกิดข้อผิดพลาดในการค้นหาผู้ป่วย');
      if (axios.isAxiosError(error) && error.response?.status === 401) sessionExpired();
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  // --- Shift helper ---
  const getShiftIdFromTime = (date: dayjs.Dayjs) => {
    const h = date.hour();
    if (h >= 8 && h < 16) return 2; // เช้า
    if (h >= 16) return 3;           // บ่าย
    return 1;                         // ดึก
  };

  const handleAdmitDateChange = (date: dayjs.Dayjs | null) => {
    if (date) form.setFieldsValue({ shiftTypeId: getShiftIdFromTime(date) });
  };

  /**
   * แปลงรหัสแผนกของ HIS มาเป็นรหัสของระบบพยาบาล
   *
   * สองฝั่งใช้คนละชุดรหัส (ฝั่งนี้ 1-12 ฝั่ง HIS 01-43) และเลขที่บังเอิญตรงกัน
   * ก็คนละแผนก เช่น 10 ที่นี่คืออายุรกรรม แต่ 10 ของ HIS คือแพทย์ทางเลือก
   * จึงต้องเทียบผ่านคอลัมน์ code เท่านั้น ห้ามเอาเลขมาใช้ตรง ๆ
   *
   * คืน undefined เมื่อ HIS ใช้แผนกที่ยังไม่มีในรายการของระบบพยาบาล
   * (เช่น Stroke Unit, ไตเทียม) ปล่อยให้ว่างไว้ให้พยาบาลเลือกเอง
   * ดีกว่าเดาให้แล้วบันทึกแผนกผิดโดยไม่มีใครรู้
   *
   * หนึ่งรหัสของ HIS ชี้มาได้หลายแถว เพราะ NICU กับกุมารเวชกรรมใช้ 01 เหมือนกัน
   * (NICU เป็นหอผู้ป่วย ไม่ใช่แผนก ผู้ป่วยอยู่ใต้กุมารเวชกรรม)
   * ขากลับจึงต้องมีกติกาตัดสิน ใช้ชื่อที่ HIS ส่งมาเทียบก่อน
   * HIS ส่ง "กุมารเวชกรรม" มา ก็ต้องได้กุมารเวชกรรม ไม่ใช่ NICU
   * ถ้าเทียบชื่อไม่ได้ค่อยเอาแถวที่เลขน้อยสุด เพื่อให้ผลคงที่ไม่ขึ้นกับลำดับที่โหลดมา
   */
  const toLocalSpclty = (hisCode?: string | null, hisName?: string | null): string | undefined => {
    if (!hisCode) return undefined;
    const matches = specialties.filter(sp => String(sp.code ?? '') === String(hisCode));
    if (matches.length === 0) return undefined;
    if (matches.length === 1) return String(matches[0].spclty);

    const byName = hisName && matches.find(sp => sp.name.trim() === hisName.trim());
    if (byName) return String(byName.spclty);
    return String(matches.reduce((a, b) => (Number(a.spclty) <= Number(b.spclty) ? a : b)).spclty);
  };

  const openRegisterDrawer = (patient: Patient) => {
    setSelectedPatient(patient);
    form.resetFields();
    const admitDate = patient.regdate ? dayjs(patient.regdate) : dayjs();
    form.setFieldsValue({
      admitDate: admitDate,
      shiftTypeId: getShiftIdFromTime(admitDate),
      bed: patient.bedno,
      doctor_name: patient.doctor_name,
      wardId: patient.ward || selectedWard,
      birthDate: patient.birthday ? dayjs(patient.birthday) : undefined,
      // แผนกตามที่แพทย์ลงไว้ใน HIS ไม่ต้องให้พยาบาลเลือกซ้ำแล้วเสี่ยงไม่ตรงกัน
      specialtyCode: toLocalSpclty(patient.his_spclty, patient.his_spclty_name),
    });
    setIsDrawerOpen(true);
    /*
      เติมน้ำหนัก/ส่วนสูงให้ก่อน: ที่ลงไว้ตอนรับเข้าหอก่อนหน้า (รับย้าย) > ซักประวัติใน HIS
      พยาบาลแก้ได้ แก้แล้วที่มาเปลี่ยนเป็น "ชั่ง/วัดจริง" เอง
    */
    setBodyFound(null);
    setBodySource('measured');
    const an = patient.an;
    axios.get(`/api/v1/patients/body-measure/${encodeURIComponent(an)}`, { headers: authHeaders() })
      .then(res => {
        const d: BodyMeasure | null = res.data?.data ?? null;
        setBodyReady(res.data?.ready !== false);
        setBodyFound(d);
        if (form.getFieldValue('weight_kg') != null || form.getFieldValue('height_cm') != null) return;
        const reg = d?.register, his = d?.his;
        const w = reg?.weight_kg ?? his?.weight_kg ?? null;
        const h = reg?.height_cm ?? his?.height_cm ?? null;
        if (w === null && h === null) return;
        form.setFieldsValue({ weight_kg: w, height_cm: h });
        setBodySource(reg && (reg.weight_kg !== null || reg.height_cm !== null) ? 'carried' : 'his');
      })
      .catch(() => setBodyFound(null));
  };

  const onCloseDrawer = () => {
    setIsDrawerOpen(false);
    setSelectedPatient(null);
  };

  // --- Submit ---
  const onFinish = async (values: RegisterForm) => {
    // Guard: required patient fields
    if (!selectedPatient?.an || !selectedPatient?.hn || !selectedPatient?.ptname) {
      Swal.fire({
        icon: 'error',
        title: 'ข้อมูลไม่ครบ',
        text: 'ไม่พบข้อมูล AN / HN / ชื่อผู้ป่วย กรุณาค้นหาผู้ป่วยใหม่อีกครั้ง',
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'ตกลง',
      });
      return;
    }

    // Guard: ห้ามรับย้ายจาก ward เดียวกัน
    if (values.admissionTypeId === 2 && values.wardId === values.referFromWardId) {
      Swal.fire({
        icon: 'error',
        title: 'ข้อมูลไม่ถูกต้อง',
        text: 'หอผู้ป่วยที่รับเข้า ต้องไม่เป็นหอผู้ป่วยเดียวกับที่ย้ายมา',
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'ตกลง',
      });
      return;
    }

    // reg_datetime: guaranteed string เสมอ
    const regDatetime: string = values.admitDate
      ? dayjs(values.admitDate).format('YYYY-MM-DD HH:mm:ss')
      : dayjs().format('YYYY-MM-DD HH:mm:ss');

    // Build payload ตาม Elysia schema อย่างเคร่งครัด
    const payload: RegisterPayload = {
      an: selectedPatient.an,
      hn: selectedPatient.hn,
      patient_name: selectedPatient.ptname,
      reg_datetime: regDatetime,
      before_ward: values.referFromWardId != null ? String(values.referFromWardId) : null,
      ward: String(values.wardId),
      birth_date: values.birthDate ? dayjs(values.birthDate).format('YYYY-MM-DD') : null,

      spclty: values.specialtyCode != null ? String(values.specialtyCode) : null,
      gender: selectedPatient.sex != null ? String(selectedPatient.sex) : null,
      bedno: values.bed != null ? String(values.bed) : null,

      admission_type_id: values.admissionTypeId ?? null,
      status: 1,
      admission_change_shift_type_id: values.shiftTypeId ?? null,

      ...(values.doctor_name?.trim()
        ? { incharge_doctor: values.doctor_name.trim() }
        : {}
      ),

      weight_kg: values.weight_kg ?? null,
      height_cm: values.height_cm ?? null,
      body_measure_source: values.weight_kg != null || values.height_cm != null ? bodySource : null,
    };

    setSubmitting(true);
    try {
      await axios.post('/api/v1/patients/register', payload, { headers: authHeaders() });

      onCloseDrawer();
      Swal.fire({
        icon: 'success',
        title: 'สำเร็จ',
        text: 'ลงทะเบียนสำเร็จ',
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'ตกลง',
      });
      if (selectedWard) handleWardChange(selectedWard);
    } catch (error: unknown) {
      const res = axios.isAxiosError(error) ? error.response : undefined;
      const status = res?.status;
      const detail = res?.data;
      console.error('Register error:', status, JSON.stringify(detail, null, 2));

      let errorText = 'เกิดข้อผิดพลาดในการบันทึกข้อมูล';
      if (status === 422) errorText = `ข้อมูลไม่ถูกต้อง (422): ${JSON.stringify(detail)}`;
      else if (status === 401) {
        errorText = 'Session หมดอายุ กรุณา Login ใหม่';
        Swal.fire({
          icon: 'error', title: 'เซสชันหมดอายุ', text: errorText, confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง',
        }).then(() => router.push('/'));
      }
      else if (status === 404) errorText = 'ไม่พบข้อมูลผู้ป่วยในระบบ HIS';
      else if (status === 500) errorText = 'เกิดข้อผิดพลาดที่ Server (500)';

      Swal.fire({
        icon: 'error',
        title: `ผิดพลาด (${status ?? 'Network Error'})`,
        text: errorText,
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'ตกลง',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const wardName = wards.find(w => wardValue(w) === selectedWard);
  const sortedPatients = [...patients].sort((a, b) => String(a.bedno ?? '').localeCompare(String(b.bedno ?? ''), undefined, { numeric: true }));
  const isLaborRoom = !!wards.find(w => wardValue(w) === drawerWard && w.is_labor_room === 'Y');
  const shiftName = shiftTypes.find(s => s.admission_change_shift_type_id === shiftIdValue)?.shift_name;

  // --- Table Columns ---
  const columns: ColumnsType<Patient> = [
    {
      title: 'เตียง', key: 'bedno', width: 76, align: 'center',
      render: (_, r) => (
        <span className="inline-flex min-w-11 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-base font-bold text-teal-800 tabular-nums">
          {r.bedno || '–'}
        </span>
      ),
    },
    {
      title: 'ผู้ป่วย', key: 'patient',
      render: (_, r) => (
        <div className="min-w-0">
          <div className="font-semibold">{r.ptname}</div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-500 tabular-nums">
            <span>HN <b className="font-semibold text-gray-700">{r.hn}</b></span>
            <span>AN <b className="font-semibold text-gray-700">{r.an}</b></span>
          </div>
        </div>
      ),
    },
    {
      title: 'Admit (HIS)', key: 'regdate', width: 150,
      render: (_, r) => {
        if (!r.regdate) return '-';
        const d = dayjs(r.regdate);
        const today = d.isSame(dayjs(), 'day');
        return (
          <div>
            <div className="text-sm tabular-nums">{beShort(d)}</div>
            {today && <Tag color="green" className="m-0 mt-0.5">รับวันนี้</Tag>}
          </div>
        );
      },
    },
    {
      title: 'แผนก / แพทย์ (HIS)', key: 'doctor', width: 240,
      render: (_, r) => (
        <div className="min-w-0">
          {r.his_spclty_name && <Tag color="cyan" className="m-0">{r.his_spclty_name}</Tag>}
          <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-600">
            <PiStethoscopeBold className="shrink-0 text-gray-400" aria-hidden />
            <span className="truncate">{r.doctor_name || '-'}</span>
          </div>
        </div>
      ),
    },
    {
      title: '', key: 'action', width: 140, align: 'right',
      render: (_, record) => (
        <Button type="primary" icon={<PiUserPlusBold />} onClick={() => openRegisterDrawer(record)}>
          ลงทะเบียน
        </Button>
      ),
    },
  ];

  // --- Render ---
  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-7xl mx-auto">
        {/* หัวหน้า: ชื่อ · หอ (จำหอเดิมไว้) */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiUserPlusBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ลงทะเบียนรับผู้ป่วย / รับย้าย</h1>
              <div className="text-white/80 text-sm">ดึงรายชื่อผู้ป่วยในจาก HIS แล้วลงทะเบียนเข้าระบบพยาบาล</div>
            </div>
          </div>
          <Select
            size="large"
            placeholder="เลือกหอผู้ป่วย..."
            className="w-full sm:w-72"
            value={selectedWard || undefined}
            onChange={handleWardChange}
            showSearch
            optionFilterProp="children"
            aria-label="หอผู้ป่วย"
          >
            {wards.map(w => <Option key={w.ward} value={wardValue(w)}>{wardLabel(w)}</Option>)}
          </Select>
        </div>

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* ค้นด้วย AN (ผู้ป่วยที่ HIS ยังไม่ได้ลงหอนี้ หรือรับย้าย) */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              size="large"
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นด้วยเลข AN แล้วกด Enter"
              value={anInput}
              onChange={e => setAnInput(e.target.value)}
              onPressEnter={handleSearch}
              allowClear
              inputMode="numeric"
              className="w-full! sm:w-72!"
              aria-label="เลข AN"
            />
            <Button size="large" type="primary" onClick={handleSearch} loading={loading && !!anInput} icon={<VscSearch />}>ค้นหา</Button>
            <div className="ml-auto flex items-center gap-2 text-sm text-gray-500">
              {searchMode
                ? <><Tag color="blue" className="m-0">ผลค้น AN</Tag>{selectedWard && <Button size="small" onClick={() => handleWardChange(selectedWard)}>กลับไปรายชื่อหอ</Button>}</>
                : selectedWard && <><span>{wardName ? wardLabel(wardName) : ''} · {patients.length} คน</span>
                  <Tooltip title="โหลดรายชื่อจาก HIS ใหม่"><Button icon={<VscRefresh />} onClick={() => handleWardChange(selectedWard)} loading={loading} aria-label="รีเฟรช" /></Tooltip></>}
            </div>
          </div>

          <Table
            columns={columns}
            dataSource={sortedPatients}
            rowKey="an"
            pagination={false}
            size="middle"
            scroll={{ x: 760 }}
            loading={loading}
            locale={{ emptyText: selectedWard || searchMode ? 'ไม่พบผู้ป่วย' : 'เลือกหอผู้ป่วยด้านบน หรือค้นด้วยเลข AN' }}
            onRow={r => ({ onDoubleClick: () => openRegisterDrawer(r) })}
            className="[&_.ant-table-thead_.ant-table-cell]:bg-teal-50! [&_.ant-table-thead_.ant-table-cell]:text-teal-900! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
          />
        </Card>

        {/* ---------- ลิ้นชักลงทะเบียน ---------- */}
        <Drawer
          title={<span className="text-white font-bold text-lg">ลงทะเบียนรับผู้ป่วย</span>}
          placement="right"
          size="min(540px, 100vw)"
          onClose={onCloseDrawer}
          open={isDrawerOpen}
          className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-close]:text-white"
          footer={(
            <div className="flex items-center justify-end gap-2">
              <Button onClick={onCloseDrawer}>ยกเลิก</Button>
              <Button type="primary" size="large" icon={<VscSave />} loading={submitting} onClick={() => form.submit()}>บันทึกการลงทะเบียน</Button>
            </div>
          )}
        >
          {selectedPatient && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-700 text-white leading-none">
                <span className="text-[10px] opacity-80">เตียง</span>
                <span className="text-lg font-bold">{selectedPatient.bedno || '–'}</span>
              </div>
              <div className="min-w-0">
                <div className="truncate text-base font-bold">{selectedPatient.ptname}</div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-600 tabular-nums">
                  <span>HN <b className="text-gray-800">{selectedPatient.hn}</b></span>
                  <span>AN <b className="text-gray-800">{selectedPatient.an}</b></span>
                  {selectedPatient.regdate && <span>Admit {beShort(dayjs(selectedPatient.regdate))}</span>}
                </div>
              </div>
            </div>
          )}

          <Form layout="vertical" form={form} onFinish={onFinish} className="[&_.ant-form-item]:mb-3!">
            <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="การรับเข้า">
              <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiHospitalBold />} title="การรับเข้า" />
              <Form.Item label="ประเภทการรับเข้า" name="admissionTypeId" rules={[{ required: true, message: 'กรุณาเลือกประเภทการรับเข้า' }]}>
                <ChoiceButtons<number> cols={2} onTone="border-teal-600 bg-teal-600 text-white"
                  options={admissionTypes.map(t => ({
                    value: t.admission_type_id, label: t.admission_type_name,
                    badge: t.admission_type_id === 2 ? <PiArrowsLeftRightBold /> : <PiUserPlusBold />, badgeTone: 'bg-teal-100 text-teal-700',
                  }))} />
              </Form.Item>
              <Form.Item label="รับเข้าตึก" name="wardId" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วย' }]}
                extra={isLaborRoom ? <span className="flex items-center gap-1 text-xs text-pink-700"><PiBabyBold aria-hidden /> หอนี้เป็นห้องคลอด (Labor Room)</span> : undefined}>
                <Select placeholder="เลือกหอผู้ป่วย" showSearch optionFilterProp="children" onChange={handleDrawerWardChange}>
                  {wards.map(w => <Option key={w.ward} value={wardValue(w)}>{wardLabel(w)}</Option>)}
                </Select>
              </Form.Item>
              {admissionTypeIdValue === 2 && (
                <Form.Item label="รับย้ายจากหอผู้ป่วย" name="referFromWardId" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วยต้นทาง' }]}>
                  <Select placeholder="เลือกหอผู้ป่วยต้นทาง" showSearch optionFilterProp="children">
                    {wards.filter(w => wardValue(w) !== drawerWard).map(w => <Option key={w.ward} value={wardValue(w)}>{wardLabel(w)}</Option>)}
                  </Select>
                </Form.Item>
              )}
            </section>

            <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="วันเวลารับเข้า">
              <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClockBold />} title="วันเวลารับเข้า"
                right={shiftName ? <Tag color={SHIFT_COLOR[shiftIdValue ?? 0]} className="m-0 font-bold">เวร{shiftName}</Tag> : undefined} />
              <Form.Item name="admitDate" rules={[{ required: true, message: 'กรุณาระบุวันที่' }]} extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก · ค่าเริ่มต้นมาจากเวลา admit ใน HIS</span>}>
                <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" placeholder="เลือกวันเวลา" onChange={handleAdmitDateChange} allowClear={false} aria-label="วันเวลารับเข้า" />
              </Form.Item>
              <Form.Item name="shiftTypeId" hidden rules={[{ required: true, message: 'กรุณาเลือกเวร' }]}><Input /></Form.Item>
            </section>

            <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-3" aria-label="การรักษาและเตียง">
              <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiStethoscopeBold />} title="การรักษาและเตียง" />
              <Form.Item
                label="แผนกการรักษา"
                name="specialtyCode"
                rules={[{ required: true, message: 'กรุณาเลือกแผนก' }]}
                /*
                  บอกที่มาของค่าไว้ใต้ช่อง เพราะค่าที่ถูกเลือกไว้ให้แล้วมักถูกกดผ่านโดยไม่ดู
                  ถ้าวันหนึ่ง HIS ลงผิด จะได้มีจุดให้สังเกตว่าเลขนี้ไม่ได้มาจากคนกรอก
                */
                extra={
                  selectedPatient?.his_spclty
                    ? toLocalSpclty(selectedPatient.his_spclty, selectedPatient.his_spclty_name)
                      ? <span className="flex items-center gap-1 text-xs text-gray-500"><PiInfoBold aria-hidden /> เลือกไว้ตามที่ HIS บันทึก ({selectedPatient.his_spclty_name || selectedPatient.his_spclty})</span>
                      : <span className="text-xs text-orange-600">
                          HIS ระบุว่า &quot;{selectedPatient.his_spclty_name || selectedPatient.his_spclty}&quot; ซึ่งยังไม่มีในรายการนี้ กรุณาเลือกแผนกที่ใกล้เคียงที่สุด
                        </span>
                    : undefined
                }
              >
                <Select placeholder="เลือกแผนก" showSearch optionFilterProp="children">
                  {specialties.map(s => <Option key={s.spclty} value={s.spclty}>{s.name}</Option>)}
                </Select>
              </Form.Item>
              <Form.Item label="แพทย์เจ้าของไข้" name="doctor_name">
                <Input placeholder="ระบุชื่อแพทย์" />
              </Form.Item>
              <div className="grid grid-cols-2 gap-3">
                <Form.Item label="เตียง" name="bed" rules={[{ required: true, message: 'ระบุเตียง' }]} className="mb-0!">
                  <Input placeholder="เลขเตียง" />
                </Form.Item>
                <Form.Item label="วันเกิด (จาก HIS)" name="birthDate" className="mb-0!">
                  <DatePicker format="DD/MM/YYYY" className="w-full" placeholder="ไม่ระบุ" disabled />
                </Form.Item>
              </div>
            </section>

            {/* น้ำหนัก ส่วนสูง แรกรับ — งานโภชนาการใช้ต่อ (NAF, SPENT, BMI) */}
            <section className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3" aria-label="น้ำหนัก ส่วนสูง">
              <SectionHead className="border-blue-200 bg-blue-100 text-blue-800" icon={<PiScalesBold />} title="น้ำหนัก ส่วนสูง"
                right={<span className="text-xs font-normal text-blue-800">ใช้ต่อในงานโภชนาการ</span>} />
              <div className="grid grid-cols-3 gap-3">
                <Form.Item label="น้ำหนัก (กก.)" name="weight_kg" className="mb-0!">
                  <InputNumber min={0.3} max={400} step={0.1} className="w-full!" placeholder="กก."
                    onChange={() => setBodySource(s => (s === 'reported' ? s : 'measured'))} />
                </Form.Item>
                <Form.Item label="ส่วนสูง (ซม.)" name="height_cm" className="mb-0!">
                  <InputNumber min={20} max={250} step={0.5} className="w-full!" placeholder="ซม."
                    onChange={() => setBodySource(s => (s === 'reported' ? s : 'measured'))} />
                </Form.Item>
                <div>
                  <div className="mb-2 text-sm">BMI</div>
                  <div className="flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 font-semibold tabular-nums">{bmiValue ?? '–'}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-gray-600">ที่มา</span>
                <Segmented<BodySource> size="small" value={bodySource}
                  onChange={setBodySource}
                  options={[
                    { value: 'measured', label: 'ชั่ง/วัดจริง' },
                    { value: 'reported', label: 'ผู้ป่วย/ญาติบอก' },
                    ...(bodySource === 'his' ? [{ value: 'his' as const, label: 'จาก HIS' }] : []),
                    ...(bodySource === 'carried' ? [{ value: 'carried' as const, label: 'จากหอก่อนหน้า' }] : []),
                  ]} aria-label="ที่มาของน้ำหนัก/ส่วนสูง" />
              </div>
              <div className="mt-1.5 text-[11px] text-gray-500">
                {bodyFound?.register && (bodyFound.register.weight_kg !== null || bodyFound.register.height_cm !== null)
                  ? <>รับเข้าหอก่อนหน้า: {bodyFound.register.weight_kg ?? '–'} กก. · {bodyFound.register.height_cm ?? '–'} ซม. · </>
                  : null}
                {bodyFound?.his && (bodyFound.his.weight_kg !== null || bodyFound.his.height_cm !== null)
                  ? <>HIS (ซักประวัติ {beYmd(bodyFound.his.vstdate)}): {bodyFound.his.weight_kg ?? '–'} กก. · {bodyFound.his.height_cm ?? '–'} ซม.</>
                  : bodyFound ? 'ไม่มีน้ำหนัก/ส่วนสูงใน HIS — ชั่ง/วัด แล้วกรอก' : 'กำลังดึงจาก HIS…'}
                {!bodyReady && <span className="ml-1 text-orange-600">· ฐานข้อมูลยังไม่พร้อมเก็บค่านี้ (ต้องรัน sql/2026-12-09_admission_body_measure.sql)</span>}
              </div>
            </section>
          </Form>
        </Drawer>
      </div>
    </div>
  );
}
