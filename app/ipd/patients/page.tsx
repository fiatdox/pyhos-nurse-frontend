'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, Card, Select, Input, InputNumber, Button, Drawer, Tag, DatePicker, message, Form, Tabs, Dropdown, Tooltip, Segmented } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import axios from 'axios';
import type { ColumnsType } from 'antd/es/table';
import { VscSearch, VscRefresh, VscSave } from "react-icons/vsc";
import {
  PiPrinterBold, PiHouseBold, PiFolderOpenBold, PiClipboardTextBold, PiHeartbeatBold,
  PiChartLineBold, PiNotePencilBold, PiListChecksBold, PiPillBold, PiStarBold, PiBookOpenBold, PiArrowsLeftRightBold,
  PiSignOutBold, PiPersonSimpleBold, PiShieldWarningBold, PiThermometerBold, PiScissorsBold, PiLinkBold, PiBrainBold,
  PiSmileyNervousBold, PiUsersThreeBold, PiUserPlusBold, PiBedBold, PiCalendarBlankBold, PiPencilSimpleBold,
  PiCaretDownBold, PiAmbulanceBold, PiClockBold, PiStethoscopeBold, PiCheckBold, PiVirusBold, PiCubeBold,
  PiHospitalBold, PiScalesBold,
} from 'react-icons/pi';
import dayjs from 'dayjs';
import SectionHead from '@/app/components/SectionHead';
import { colorOfResistance } from '@/app/components/ic/resistance';
import Navbar from '../../components/Navbar';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { IoFastFoodOutline } from 'react-icons/io5';
import { WARD_PRESETS } from './wardPresets';
import { ChoiceButtons } from '../nursing-records/components/formKit';

/* three.js หนัก ~600 KB และใช้ WebGL — โหลดเฉพาะตอนเปิดผัง 3D และฝั่งเบราว์เซอร์เท่านั้น */
const WardMdr3D = dynamic(() => import('./WardMdr3D'), {
  ssr: false,
  loading: () => <div className="flex h-[60vh] items-center justify-center text-gray-500">กำลังโหลดผัง 3D…</div>,
});
import Swal from 'sweetalert2';

interface PatientRecord {
  admission_list_id: number;
  hn: string;
  an: string;
  // API ส่งกลับ field ชื่อต่างกัน
  name: string;
  patient_name?: string;
  age?: number;
  ward?: string;
  wardName?: string;
  bed?: string;
  bedno?: string;
  admitDate?: string;
  admitDateTimeIso?: string;
  reg_datetime?: string;
  spcltyName?: string;
  spclty_name?: string;
  doctorName?: string;
  incharge_doctor?: string;
  admission_type_id?: number;
  admission_type_name?: string;
  spclty?: number | string;
  before_ward?: string;
  birth_date?: string;
  gender?: string;
  admission_change_shift_type_id?: number;
  discharge_datetime?: string;
  discharge_type_name?: string;
  /** ผลเพาะเชื้อดื้อยาใน 90 วันจาก HIS · [] = ไม่พบ · null/ไม่มี = ตรวจไม่ได้ (HIS ไม่ตอบ) */
  mdr?: MdrHit[] | null;
}

interface MdrHit {
  group: string;
  resistance: string;
  organism: string;
  /** สิ่งส่งตรวจตามแล็บ เช่น "Blood II" */
  specimen: string;
  /** แหล่งเชื้อแบบย่อ เช่น Blood, Urine, Stool (backend ส่งมา — ของเก่าไม่มีใช้ specimen) */
  source?: string;
  /** ตำแหน่งที่เก็บ เช่น c-line, PCN Rt. */
  site?: string;
  confirm_date: string;
}

/** กลุ่มที่ต้องแยกผู้ป่วยทันที (ตรงกับงาน IC) */
const MDR_CRITICAL = ['CRE', 'CRAB', 'CRPA', 'VRE'];

interface Ward {
  ward: number;
  ward_name: string;
  his_code: string;
  /** จำนวนเตียงของหอ (ตาราง ward) — ไม่มี = เดาจากเลขเตียงที่ใช้อยู่ */
  bed?: number | null;
}

interface AdmissionType {
  admission_type_id: number;
  admission_type_name: string;
}

interface Specialty {
  spclty: string;
  name: string;
}

const { Option } = Select;
/** หอที่เลือกล่าสุด — เปิดหน้าใหม่ไม่ต้องเลือกซ้ำ (ค่าของเครื่องนี้เท่านั้น) */
const WARD_KEY = 'patients.ward';

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
/** API ส่ง reg_datetime เป็นปี พ.ศ. (บวก 543 มาแล้ว) — แปลงกลับเป็น ค.ศ. ก่อนคำนวณ */
const toCE = (raw?: string) => {
  if (!raw) return null;
  const d = dayjs(raw);
  if (!d.isValid()) return null;
  return d.year() > 2500 ? d.year(d.year() - 543) : d;
};
const admitOf = (r: PatientRecord) => toCE(r.admitDateTimeIso || r.reg_datetime);
/** วันที่แบบ พ.ศ. 2 หลัก เช่น 03/12/69 09:30 */
const beShort = (d: dayjs.Dayjs, time = true) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)}${time ? d.format(' HH:mm') : ''}`;
/** วันนอน: นับวันปฏิทิน วันที่รับ = วันที่ 1 */
const dayOfStay = (admit: dayjs.Dayjs, at = dayjs()) => Math.max(1, at.startOf('day').diff(admit.startOf('day'), 'day') + 1);
const nameOf = (r: PatientRecord) => r.name || r.patient_name || '';
const bedOf = (r: PatientRecord) => r.bed || r.bedno || '';

/**
 * ป้ายเชื้อดื้อยา: ไอคอนเชื้อโรค + กลุ่มดื้อยา (สีเดียวกับงาน IC) ตามด้วยแหล่งเชื้อ เช่น "CRE Urine, Blood"
 * ชี้/แตะเพื่อดูชื่อเชื้อ สิ่งส่งตรวจ ตำแหน่งที่เก็บ และวันที่ผลออก
 * กลุ่ม CRE/CRAB/CRPA/VRE ต้องแยกผู้ป่วยทันที → ไอคอนพื้นแดงทึบ · กลุ่มอื่นพื้นแดงอ่อน
 * แสดงกลุ่มละป้ายเดียว (เชื้อหลายตัวกลุ่มเดียวกันไม่ต้องซ้ำ) แหล่งเชื้อของกลุ่มนั้นต่อท้าย
 */
const MdrBadge = ({ hits }: { hits: MdrHit[] }) => {
  const critical = hits.some(h => MDR_CRITICAL.includes(h.group));
  const keyOf = (h: MdrHit) => h.resistance.split(',').map(x => x.trim()).filter(Boolean).join(',') || h.group;
  const bySrc = new Map<string, string[]>();
  for (const h of hits) {
    const list = bySrc.get(keyOf(h)) ?? [];
    const src = h.source || h.specimen;
    if (!list.includes(src)) list.push(src);
    bySrc.set(keyOf(h), list);
  }
  const groups = [...bySrc.keys()];
  const tip = (
    <div className="text-xs leading-relaxed">
      <div className="mb-1 font-semibold">ผลเพาะเชื้อดื้อยาใน 90 วัน{critical ? ' · ต้องแยกผู้ป่วย' : ''}</div>
      {hits.map((h, i) => (
        <div key={i}>
          <i>{h.organism}</i> <b>({h.resistance})</b>
          <span className="opacity-80"> · {h.specimen}{h.site ? ` (${h.site})` : ''} · ผลออก {beShort(dayjs(h.confirm_date), false)}</span>
        </div>
      ))}
    </div>
  );
  return (
    <Tooltip title={tip} styles={{ root: { maxWidth: 420 } }}>
      <span tabIndex={0} role="img" aria-label={`พบเชื้อดื้อยาใน 90 วัน: ${groups.map(g => `${g} จาก ${bySrc.get(g)!.join(', ')}`).join(' · ')}`}
        className="inline-flex cursor-help flex-wrap items-center gap-x-1.5 gap-y-1 font-normal">
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${critical ? 'bg-red-600 text-white' : 'bg-red-100 text-red-700'}`} aria-hidden>
          <PiVirusBold className="text-base" />
        </span>
        {groups.map(g => (
          <span key={g} className="inline-flex items-center gap-1" aria-hidden>
            <Tag color={colorOfResistance(g)} className="m-0! px-1.5! text-[11px]! leading-4.5!">{g}</Tag>
            <span className="text-xs text-gray-600">{bySrc.get(g)!.join(', ')}</span>
          </span>
        ))}
      </span>
    </Tooltip>
  );
};

const RECORD_MENU = [
  { key: 'admit', icon: <PiClipboardTextBold className="text-teal-700 text-base" />, label: 'การบันทึกการรับผู้ป่วย' },
  { key: 'vital', icon: <PiHeartbeatBold className="text-red-500 text-base" />, label: 'สัญญาณชีพ (Vital Signs)' },
  { key: 'graphic', icon: <PiChartLineBold className="text-blue-600 text-base" />, label: 'ฟอร์มปรอท / I/O (Graphic sheet)' },
  { key: 'nursing', icon: <PiNotePencilBold className="text-blue-600 text-base" />, label: 'บันทึกทางการพยาบาล (Progress Notes)' },
  { key: 'careplan', icon: <PiListChecksBold className="text-green-600 text-base" />, label: 'แผนการพยาบาล (Care Plan)' },
  { key: 'mar', icon: <PiPillBold className="text-purple-500 text-base" />, label: 'บันทึกการให้ยา (MAR)' },
  { key: 'special', icon: <PiStarBold className="text-amber-500 text-base" />, label: 'การดูแลพิเศษ (Special Care)' },
  { key: 'education', icon: <PiBookOpenBold className="text-indigo-500 text-base" />, label: 'การให้ความรู้ (Patient Education)' },
  { key: 'handover', icon: <PiArrowsLeftRightBold className="text-orange-500 text-base" />, label: 'การส่งเวร (Handover / SBAR)' },
  { key: 'discharge', icon: <PiSignOutBold className="text-rose-600 text-base" />, label: 'การจำหน่าย (Discharge)' },
  { type: 'divider' as const },
  { key: 'chart', icon: <PiPrinterBold className="text-slate-600 text-base" />, label: 'พิมพ์เวชระเบียนทั้งชุด (PDF)' },
];
const ASSESS_MENU = [
  { key: 'fall-risk', icon: <PiPersonSimpleBold className="text-orange-500 text-base" />, label: 'ความเสี่ยงพลัดตกหกล้ม (Fall Risk)' },
  { key: 'braden', icon: <PiShieldWarningBold className="text-yellow-600 text-base" />, label: 'แผลกดทับ (Braden Scale)' },
  { key: 'pain', icon: <PiThermometerBold className="text-red-400 text-base" />, label: 'ความปวด (Pain Assessment)' },
  { key: 'wound-care', icon: <PiScissorsBold className="text-pink-500 text-base" />, label: 'การทำแผล (Wound Care)' },
  { key: 'restraint', icon: <PiLinkBold className="text-gray-600 text-base" />, label: 'การผูกยึด (Restraint)' },
  { key: 'gcs', icon: <PiBrainBold className="text-violet-600 text-base" />, label: 'ระดับความรู้สึกตัว (GCS)' },
  { key: 'mental-health', icon: <PiSmileyNervousBold className="text-teal-500 text-base" />, label: 'สุขภาพจิต/ความวิตกกังวล' },
];
const MENU_CLASS = '[&_.ant-dropdown-menu]:rounded-xl [&_.ant-dropdown-menu]:shadow-2xl [&_.ant-dropdown-menu]:border [&_.ant-dropdown-menu]:border-gray-100 [&_.ant-dropdown-menu-item]:rounded-lg [&_.ant-dropdown-menu-item]:mx-1 [&_.ant-dropdown-menu-item:hover]:bg-teal-50';
const openRecord = (key: string, an: string) => window.open(`/ipd/nursing-records/${key}/${an}`, '_blank');

/** ประเภทการจำหน่าย: สีแยกชัด (ย้าย ฟ้า · กลับบ้าน เขียว · ส่งต่อ ส้ม) */
const DISCHARGE_TYPES = [
  { value: 'transfer', label: 'ย้ายหอผู้ป่วย', hint: 'ย้ายไปหออื่นใน รพ.', icon: <PiArrowsLeftRightBold />, on: 'border-sky-600 bg-sky-50 ring-1 ring-sky-600 text-sky-800', dot: 'bg-sky-600 text-white' },
  { value: 'discharge', label: 'จำหน่ายกลับบ้าน', hint: 'กลับบ้าน', icon: <PiHouseBold />, on: 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600 text-emerald-800', dot: 'bg-emerald-600 text-white' },
  { value: 'refer', label: 'ส่งต่อ รพ.อื่น', hint: 'Refer', icon: <PiAmbulanceBold />, on: 'border-orange-500 bg-orange-50 ring-1 ring-orange-500 text-orange-800', dot: 'bg-orange-500 text-white' },
] as const;
const dischargeTypeIdMap: Record<string, number> = { discharge: 1, transfer: 2, refer: 3 };

const SHIFT_NAME: Record<number, string> = { 1: 'ดึก', 2: 'เช้า', 3: 'บ่าย' };
const SHIFT_COLOR: Record<number, string> = { 1: 'purple', 2: 'blue', 3: 'orange' };

/** น้ำหนัก/ส่วนสูงของ AN (GET /patients/body-measure/:an?id=) — row = ค่าของแถวที่กำลังแก้ */
interface BodyValue { weight_kg: number | null; height_cm: number | null; bmi: number | null }
interface BodyMeasure {
  register: (BodyValue & { source: string | null }) | null;
  his: (BodyValue & { vstdate: string | null }) | null;
  row?: (BodyValue & { source: string | null }) | null;
}
/** ที่มาของค่า ต้องตรงกับ BODY_SOURCES ฝั่ง backend */
type BodySource = 'measured' | 'reported' | 'his' | 'carried';
const BODY_SOURCE_SET: BodySource[] = ['measured', 'reported', 'his', 'carried'];
const beYmd = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${String(Number(d.slice(0, 4)) + 543).slice(-2)}` : '');
const hasBody = (v: BodyValue | null | undefined) => !!v && (v.weight_kg !== null || v.height_cm !== null);
const getShiftIdFromTime = (date: dayjs.Dayjs) => {
  const hour = date.hour();
  if (hour >= 8 && hour < 16) return 2; // เช้า
  if (hour >= 16) return 3; // บ่าย
  return 1; // ดึก
};

/** หัวลิ้นชัก: ชื่อผู้ป่วย + HN/AN/เตียง (ใช้ทั้งจำหน่ายและแก้ไข) */
function PatientBanner({ p, wardName }: { p: PatientRecord; wardName: string }) {
  const admit = admitOf(p);
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-700 text-white leading-none">
        <span className="text-[10px] opacity-80">เตียง</span>
        <span className="text-lg font-bold">{bedOf(p) || '–'}</span>
      </div>
      <div className="min-w-0">
        <div className="truncate text-base font-bold">{nameOf(p)}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-600 tabular-nums">
          <span>HN <b className="text-gray-800">{p.hn}</b></span>
          <span>AN <b className="text-gray-800">{p.an}</b></span>
          <span>{wardName}</span>
          {admit && <span>Admit {beShort(admit)} · วันที่ {dayOfStay(admit)}</span>}
        </div>
      </div>
    </div>
  );
}

export default function PatientList() {
  const [activeTab, setActiveTab] = useState<string>('current');
  const [map3dOpen, setMap3dOpen] = useState(false);
  const [selectedWard, setSelectedWard] = useState<string>();
  const [searchText, setSearchText] = useState('');
  /** ตัวกรองด่วนจากการ์ดสรุป */
  const [quick, setQuick] = useState<'all' | 'new' | 'long' | 'mdr'>('all');
  /** HIS ตอบเรื่องผลเพาะเชื้อหรือไม่ — false = ไม่รู้ (ไม่ใช่ "ไม่พบเชื้อดื้อยา") */
  const [mdrChecked, setMdrChecked] = useState(true);
  const [wards, setWards] = useState<Ward[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);

  // ผู้ป่วยจำหน่าย
  const [dischargedPatients, setDischargedPatients] = useState<PatientRecord[]>([]);
  const [dischargedDateRange, setDischargedDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf('month'), dayjs()]);

  // ลิ้นชักแก้ไขผู้ป่วย
  const [editForm] = Form.useForm();
  const [isEditDrawerOpen, setIsEditDrawerOpen] = useState(false);
  const [editPatient, setEditPatient] = useState<PatientRecord | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [admissionTypes, setAdmissionTypes] = useState<AdmissionType[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const editAdmissionTypeIdValue = Form.useWatch('admissionTypeId', editForm);
  const editShiftId = Form.useWatch('shiftTypeId', editForm);
  const editWardValue = Form.useWatch('wardId', editForm);
  const editWeight = Form.useWatch('weight_kg', editForm) as number | null | undefined;
  const editHeight = Form.useWatch('height_cm', editForm) as number | null | undefined;
  const editBmi = editWeight && editHeight ? Math.round((editWeight / (editHeight / 100) ** 2) * 10) / 10 : null;
  const [editBodySource, setEditBodySource] = useState<BodySource>('measured');
  const [editBodyFound, setEditBodyFound] = useState<BodyMeasure | null>(null);
  const [editBodyReady, setEditBodyReady] = useState(true);

  // ลิ้นชักจำหน่าย/ย้าย
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<PatientRecord | null>(null);
  const [move_to_ward, setMoveToWard] = useState<string | undefined>();
  const [referHospital, setReferHospital] = useState<string>('');
  const [admitDateTime, setAdmitDateTime] = useState<dayjs.Dayjs | null>(null);
  const [dischargeDate, setDischargeDate] = useState<dayjs.Dayjs | null>(null);
  const [dischargeType, setDischargeType] = useState<string>('transfer');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shiftTypeId, setShiftTypeId] = useState<number | undefined>();

  // --- Dropdown ---
  useEffect(() => {
    const fetchDropdowns = async () => {
      try {
        const headers = authHeaders();
        if (!('Authorization' in headers)) return;
        const [admTypeRes, spcltyRes] = await Promise.all([
          axios.get('/api/v1/system/admission-types', { headers }).catch(() => ({ data: { data: [] } })),
          axios.get('/api/v1/system/spclty', { headers }).catch(() => ({ data: { data: [] } })),
        ]);
        setAdmissionTypes(admTypeRes.data.data || []);
        setSpecialties(spcltyRes.data.data || []);
      } catch (error) {
        console.error('Error fetching dropdowns:', error);
      }
    };
    fetchDropdowns();
  }, []);

  useEffect(() => {
    const fetchWards = async () => {
      try {
        const headers = authHeaders();
        if (!('Authorization' in headers)) return;
        const response = await axios.get('/api/v1/system/wardsV1', { headers });
        if (response.data) {
          // รองรับ response ทั้งแบบ Array ตรงๆ และแบบมี field data
          const wardList: Ward[] = Array.isArray(response.data) ? response.data : response.data.data || [];
          setWards(wardList);
          // เลือกหอเดิมของเครื่องนี้ให้เลย (ถ้ายังมีอยู่ในรายการ)
          let saved: string | null = null;
          try { saved = localStorage.getItem(WARD_KEY); } catch { /* โหมดส่วนตัว/ปิด storage */ }
          if (saved && wardList.some(w => w.his_code === saved)) setSelectedWard(cur => cur ?? saved);
        }
      } catch (error) {
        console.error("Error fetching wards:", error);
      }
    };
    fetchWards();
  }, []);

  /* โหลดรายชื่อ: กำลังโหลด = ชุดที่ได้มายังไม่ใช่ของ (หอ, รอบ) ปัจจุบัน — ไม่ต้อง setState ในเอฟเฟกต์
     รีเฟรช = เพิ่มรอบ · ผลที่มาช้าของหอเดิมถูกทิ้ง (alive) */
  const [tick, setTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const curKey = `${selectedWard}|${tick}`;
  const loading = !!selectedWard && loadedKey !== curKey;
  const fetchPatients = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    if (!selectedWard) return;
    let alive = true;
    const key = `${selectedWard}|${tick}`;
    axios.get(`/api/v1/patients/view-patient-by-ward/${selectedWard}`, { headers: authHeaders() })
      .then(res => res.data?.success
        ? { rows: (res.data.data || []) as PatientRecord[], checked: res.data.mdr_checked !== false }
        : { rows: [] as PatientRecord[], checked: true })
      .catch(error => { console.error('Error fetching patients:', error); return { rows: [] as PatientRecord[], checked: true }; })
      .then(({ rows, checked }) => { if (alive) { setPatients(rows); setMdrChecked(checked); setLoadedKey(key); } });
    return () => { alive = false; };
  }, [selectedWard, tick]);

  const ds1 = dischargedDateRange[0].format('YYYY-MM-DD');
  const ds2 = dischargedDateRange[1].format('YYYY-MM-DD');
  const [dTick, setDTick] = useState(0);
  const [dLoadedKey, setDLoadedKey] = useState('');
  const dKey = `${selectedWard}|${ds1}|${ds2}|${dTick}`;
  const dischargedLoading = !!selectedWard && dLoadedKey !== dKey;
  const fetchDischargedPatients = useCallback(() => setDTick(t => t + 1), []);
  useEffect(() => {
    if (!selectedWard) return;
    let alive = true;
    const key = `${selectedWard}|${ds1}|${ds2}|${dTick}`;
    axios.post('/api/v1/patients/view-discharged-patient-by-ward', { ward: selectedWard, ds1, ds2 }, { headers: authHeaders() })
      .then(res => res.data?.success ? (res.data.data || []) : [])
      .catch(error => { console.error('Error fetching discharged patients:', error); return []; })
      .then((rows: PatientRecord[]) => { if (alive) { setDischargedPatients(rows); setDLoadedKey(key); } });
    return () => { alive = false; };
  }, [selectedWard, ds1, ds2, dTick]);

  const handleWardChange = (value: string) => {
    setSelectedWard(value);
    setQuick('all');
    try { localStorage.setItem(WARD_KEY, value); } catch { /* ไม่มี storage ก็ใช้ได้ แค่ไม่จำ */ }
  };

  const los = useMemo(() => {
    if (!admitDateTime || !dischargeDate) return 0;
    const totalMinutes = dischargeDate.diff(admitDateTime, 'minute');
    if (totalMinutes < 0) return 0;
    const fullDays = Math.floor(totalMinutes / (24 * 60));
    const remainderHours = (totalMinutes % (24 * 60)) / 60;
    return fullDays + (remainderHours >= 6 ? 1 : 0);
  }, [admitDateTime, dischargeDate]);

  const handleDischargeDateChange = (date: dayjs.Dayjs | null) => {
    setDischargeDate(date);
    setShiftTypeId(date ? getShiftIdFromTime(date) : undefined);
  };

  const openDischarge = (record: PatientRecord) => {
    setSelectedPatient(record);
    setIsDrawerOpen(true);
    const now = dayjs();
    setAdmitDateTime(admitOf(record));
    setDischargeDate(now);
    setShiftTypeId(getShiftIdFromTime(now));
  };

  const handleConfirmShift = async () => {
    if (dischargeType === 'transfer' && !move_to_ward) return message.warning('กรุณาเลือกหอผู้ป่วยปลายทาง');
    if (dischargeType === 'refer' && !referHospital.trim()) return message.warning('กรุณาระบุโรงพยาบาลปลายทาง');
    if (!admitDateTime) return message.warning('กรุณาระบุวันที่เวลารับเข้าตึก');
    if (!dischargeDate) return message.warning('กรุณาเลือกวันและเวลาที่จำหน่าย/ย้าย');
    if (dischargeDate.isBefore(admitDateTime)) return message.warning('วันเวลาจำหน่ายต้องไม่ก่อนวันรับเข้าตึก');

    const payload = {
      admission_list_id: selectedPatient!.admission_list_id,
      discharge_type_id: dischargeTypeIdMap[dischargeType],
      discharge_datetime: dischargeDate.format('YYYY-MM-DD HH:mm:ss'),
      move_to_ward: dischargeType === 'transfer' ? (move_to_ward ?? '') : null,
      status: 2,
      los,
    };

    setIsSubmitting(true);
    try {
      await axios.post('/api/v1/patients/discharge', payload, { headers: authHeaders() });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกการจำหน่ายผู้ป่วยสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      handleCancelShift();
      fetchPatients();
      fetchDischargedPatients();
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: 'เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- ลิ้นชักแก้ไข ---
  const openEditDrawer = (record: PatientRecord) => {
    setEditPatient(record);
    editForm.resetFields();
    const admitDate = toCE(record.reg_datetime) ?? dayjs();
    editForm.setFieldsValue({
      wardId: record.ward || selectedWard,
      admissionTypeId: record.admission_type_id ?? undefined,
      referFromWardId: record.before_ward || undefined,
      specialtyCode: record.spclty ?? undefined,
      doctor_name: record.doctorName || record.incharge_doctor,
      admitDate: admitDate,
      shiftTypeId: record.admission_change_shift_type_id ?? getShiftIdFromTime(admitDate),
      bed: bedOf(record),
      birthDate: record.birth_date ? dayjs(record.birth_date) : undefined,
    });
    setIsEditDrawerOpen(true);
    /*
      น้ำหนัก/ส่วนสูง: ค่าที่ลงไว้ในแถวนี้ก่อน · ยังไม่มีก็เติมจากหอก่อนหน้า (รับย้าย) > ซักประวัติ HIS
      ค่าที่เติมให้ยังไม่ถูกบันทึกจนกดบันทึก
    */
    setEditBodyFound(null);
    setEditBodySource('measured');
    setEditBodyReady(true);
    const id = record.admission_list_id;
    axios.get(`/api/v1/patients/body-measure/${encodeURIComponent(record.an)}`, { params: { id }, headers: authHeaders() })
      .then(res => {
        if (editForm.getFieldValue('__id') !== id) return;
        const d: BodyMeasure | null = res.data?.data ?? null;
        setEditBodyReady(res.data?.ready !== false);
        setEditBodyFound(d);
        if (editForm.getFieldValue('weight_kg') != null || editForm.getFieldValue('height_cm') != null) return;
        const row = d?.row, reg = d?.register, his = d?.his;
        const pick = hasBody(row) ? row : hasBody(reg) ? reg : hasBody(his) ? his : null;
        if (!pick) return;
        editForm.setFieldsValue({ weight_kg: pick.weight_kg, height_cm: pick.height_cm });
        if (pick === row) {
          const src = row?.source as BodySource;
          setEditBodySource(BODY_SOURCE_SET.includes(src) ? src : 'measured');
        } else setEditBodySource(pick === reg ? 'carried' : 'his');
      })
      .catch(() => setEditBodyFound(null));
    editForm.setFieldsValue({ __id: id });
  };

  const closeEditDrawer = () => {
    setIsEditDrawerOpen(false);
    setEditPatient(null);
  };

  const handleAdmitDateChange = (date: dayjs.Dayjs | null) => {
    if (date) editForm.setFieldsValue({ shiftTypeId: getShiftIdFromTime(date) });
  };

  const onEditFinish = async (values: {
    admitDate?: dayjs.Dayjs; wardId: string; referFromWardId?: string; birthDate?: dayjs.Dayjs; specialtyCode?: string | number;
    bed?: string; admissionTypeId?: number; shiftTypeId?: number; doctor_name?: string;
    weight_kg?: number | null; height_cm?: number | null;
  }) => {
    if (!editPatient) return;

    const regDatetime = values.admitDate
      ? dayjs(values.admitDate).format('YYYY-MM-DD HH:mm:ss')
      : dayjs().format('YYYY-MM-DD HH:mm:ss');

    const payload = {
      admission_list_id: editPatient.admission_list_id,
      patient_name: nameOf(editPatient),
      reg_datetime: regDatetime,
      ward: String(values.wardId),
      before_ward: values.referFromWardId != null ? String(values.referFromWardId) : null,
      birth_date: values.birthDate ? dayjs(values.birthDate).format('YYYY-MM-DD') : null,
      spclty: values.specialtyCode != null ? String(values.specialtyCode) : null,
      bedno: values.bed != null ? String(values.bed) : null,
      admission_type_id: values.admissionTypeId ?? null,
      status: 1,
      admission_change_shift_type_id: values.shiftTypeId ?? null,
      incharge_doctor: values.doctor_name?.trim() || '',
      /* ส่งเฉพาะเมื่อฐานข้อมูลพร้อม — ไม่พร้อม backend ก็ข้ามอยู่แล้ว แต่ไม่ส่งจะไม่ไปลบค่าเดิมโดยไม่ตั้งใจ */
      ...(editBodyReady ? {
        weight_kg: values.weight_kg ?? null,
        height_cm: values.height_cm ?? null,
        body_measure_source: values.weight_kg != null || values.height_cm != null ? editBodySource : null,
      } : {}),
    };

    setEditSubmitting(true);
    try {
      await axios.put('/api/v1/patients/update-patient', payload, { headers: authHeaders() });
      closeEditDrawer();
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'แก้ไขข้อมูลสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      fetchPatients();
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: 'เกิดข้อผิดพลาดในการบันทึกข้อมูล', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleCancelShift = () => {
    setIsSubmitting(false);
    setSelectedPatient(null);
    setMoveToWard(undefined);
    setReferHospital('');
    setAdmitDateTime(null);
    setDischargeDate(null);
    setShiftTypeId(undefined);
    setDischargeType('transfer');
    setIsDrawerOpen(false);
  };

  const cancelDischarge = (record: PatientRecord) => {
    Swal.fire({
      title: 'ยกเลิกจำหน่าย',
      text: `ยืนยันยกเลิกจำหน่ายผู้ป่วย ${nameOf(record)} (AN: ${record.an}) ?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#006b5f',
      cancelButtonColor: '#d33',
      confirmButtonText: 'ยืนยัน',
      cancelButtonText: 'ปิด',
    }).then(async (result) => {
      if (!result.isConfirmed) return;
      try {
        await axios.patch(`/api/v1/patients/cancel-discharge/${record.admission_list_id}`, null, { headers: authHeaders() });
        Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'ยกเลิกจำหน่ายสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
        fetchPatients();
        fetchDischargedPatients();
      } catch (error: unknown) {
        const st = axios.isAxiosError(error) ? error.response?.status : undefined;
        Swal.fire({ icon: 'error', title: `ผิดพลาด (${st ?? 'Network Error'})`, text: 'เกิดข้อผิดพลาด กรุณาลองใหม่', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      }
    });
  };

  /* ค้นหา: ชื่อ / HN / AN / เตียง */
  const q = searchText.trim();
  const matches = (p: PatientRecord) => !q || nameOf(p).includes(q) || (p.hn || '').includes(q) || (p.an || '').includes(q) || bedOf(p) === q;

  const today = dayjs();
  const isNew = (p: PatientRecord) => { const a = admitOf(p); return !!a && a.isSame(today, 'day'); };
  const isLong = (p: PatientRecord) => { const a = admitOf(p); return !!a && dayOfStay(a, today) >= 7; };
  const newCount = patients.filter(isNew).length;
  const longCount = patients.filter(isLong).length;
  const hasMdr = (p: PatientRecord) => !!p.mdr?.length;
  const mdrCount = patients.filter(hasMdr).length;

  const filteredPatients = patients
    .filter(matches)
    .filter(p => quick === 'new' ? isNew(p) : quick === 'long' ? isLong(p) : quick === 'mdr' ? hasMdr(p) : true)
    .sort((a, b) => bedOf(a).localeCompare(bedOf(b), undefined, { numeric: true }));
  const filteredDischargedPatients = dischargedPatients.filter(matches);

  const currentWardName = wards.find(w => w.his_code === selectedWard)?.ward_name || '-';
  /** ลิงก์ไปหน้างานอื่นของหอเดียวกัน */
  const withWard = (path: string) => (selectedWard ? `${path}?ward=${encodeURIComponent(selectedWard)}` : path);

  /* ---- คอลัมน์ร่วม ---- */
  const bedCol: ColumnsType<PatientRecord>[number] = {
    title: 'เตียง', key: 'bed', width: 76, align: 'center',
    render: (_, r) => (
      <span className="inline-flex min-w-11 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-base font-bold text-teal-800 tabular-nums">
        {bedOf(r) || '–'}
      </span>
    ),
  };
  const patientCol = (muted = false): ColumnsType<PatientRecord>[number] => ({
    title: 'ผู้ป่วย', key: 'name',
    render: (_, r) => (
      <div className="min-w-0">
        <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold ${muted ? 'text-gray-600' : 'text-gray-900'}`}>
          <span>{nameOf(r) || '-'}</span>
          {r.age != null && <span className="text-xs font-normal text-gray-500">{r.age} ปี</span>}
          {!!r.mdr?.length && <MdrBadge hits={r.mdr} />}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-500 tabular-nums">
          <span>HN <b className="font-semibold text-gray-700">{r.hn}</b></span>
          <span>AN <b className="font-semibold text-gray-700">{r.an}</b></span>
        </div>
      </div>
    ),
  });
  const careCol: ColumnsType<PatientRecord>[number] = {
    title: 'แผนก / แพทย์', key: 'care', width: 230,
    render: (_, r) => (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1">
          {(r.spcltyName || r.spclty_name) && <Tag color="cyan" className="m-0">{r.spcltyName || r.spclty_name}</Tag>}
          {r.admission_type_name && <span className="text-xs text-gray-500">{r.admission_type_name}</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-600">
          <PiStethoscopeBold className="shrink-0 text-gray-400" aria-hidden />
          <span className="truncate">{r.doctorName || r.incharge_doctor || '-'}</span>
        </div>
      </div>
    ),
  };

  const columns: ColumnsType<PatientRecord> = [
    bedCol,
    patientCol(),
    {
      title: 'Admit', key: 'admitDate', width: 150,
      render: (_, r) => {
        const a = admitOf(r);
        if (!a) return r.admitDate || '-';
        const day = dayOfStay(a, today);
        return (
          <div>
            <div className="text-sm tabular-nums">{beShort(a)}</div>
            <Tag className="m-0 mt-0.5" color={isNew(r) ? 'green' : day >= 7 ? 'orange' : 'default'}>
              {isNew(r) ? 'รับใหม่วันนี้' : `นอนวันที่ ${day}`}
            </Tag>
          </div>
        );
      },
    },
    careCol,
    {
      title: 'ดำเนินการ', key: 'action', align: 'right', width: 520,
      render: (_, record) => (
        <div className="flex items-center justify-end gap-1.5 *:shrink-0">
          <Dropdown trigger={['click']} menu={{ items: RECORD_MENU, onClick: ({ key }) => openRecord(key, record.an), className: MENU_CLASS }}>
            <Button type="primary" icon={<PiClipboardTextBold />}>แบบบันทึก <PiCaretDownBold className="text-xs" /></Button>
          </Dropdown>
          <Dropdown trigger={['click']} menu={{ items: ASSESS_MENU, onClick: ({ key }) => openRecord(key, record.an), className: MENU_CLASS }}>
            <Button className="border-orange-300! text-orange-700!" icon={<PiShieldWarningBold />}>แบบประเมิน <PiCaretDownBold className="text-xs" /></Button>
          </Dropdown>
          <Tooltip title="สรุปข้อมูลผู้ป่วย">
            <Button icon={<PiFolderOpenBold className="text-base" />} aria-label="สรุปข้อมูลผู้ป่วย" onClick={() => window.open(`/ipd/summary/${record.an}`, '_blank')} />
          </Tooltip>
          <Tooltip title="แก้ไขข้อมูลการรับเข้า">
            <Button icon={<PiPencilSimpleBold className="text-base" />} aria-label="แก้ไขข้อมูลการรับเข้า" onClick={() => openEditDrawer(record)} />
          </Tooltip>
          <Button icon={<PiSignOutBold />} className="border-rose-300! text-rose-700!" onClick={() => openDischarge(record)}>จำหน่าย/ย้าย</Button>
        </div>
      ),
    },
  ];

  const dischargedColumns: ColumnsType<PatientRecord> = [
    bedCol,
    patientCol(true),
    {
      title: 'Admit → จำหน่าย', key: 'dates', width: 210,
      render: (_, r) => {
        const a = admitOf(r);
        const d = r.discharge_datetime ? dayjs(r.discharge_datetime) : null;
        return (
          <div className="text-sm tabular-nums">
            <div className="text-gray-500">{a ? beShort(a) : '-'}</div>
            <div className="font-semibold">{d ? beShort(d) : '-'}
              {a && d && <span className="ml-1.5 text-xs font-normal text-gray-500">({Math.max(0, d.startOf('day').diff(a.startOf('day'), 'day'))} วัน)</span>}
            </div>
          </div>
        );
      },
    },
    careCol,
    {
      title: 'ประเภทการจำหน่าย', dataIndex: 'discharge_type_name', key: 'discharge_type_name', width: 150,
      render: (text?: string) => text ? <Tag className="m-0" color={/ย้าย/.test(text) ? 'blue' : /refer|ส่งต่อ/i.test(text) ? 'orange' : 'green'}>{text}</Tag> : '-',
    },
    {
      title: 'ดำเนินการ', key: 'action', align: 'right', width: 200,
      render: (_, record) => (
        <div className="flex items-center justify-end gap-1.5">
          <Tooltip title="สรุปข้อมูลผู้ป่วย">
            <Button icon={<PiFolderOpenBold className="text-base" />} aria-label="สรุปข้อมูลผู้ป่วย" onClick={() => window.open(`/ipd/summary/${record.an}`, '_blank')} />
          </Tooltip>
          <Button danger onClick={() => cancelDischarge(record)}>ยกเลิกจำหน่าย</Button>
        </div>
      ),
    },
  ];

  /* การ์ดสรุปด้านบน — กดเพื่อกรอง (กดซ้ำ = ทั้งหมด) */
  const tiles: { key: 'all' | 'new' | 'long' | 'mdr' | 'out'; label: string; value: number | string; icon: React.ReactNode; tone: string }[] = [
    { key: 'all', label: 'ผู้ป่วยในหอ', value: selectedWard ? patients.length : '–', icon: <PiBedBold />, tone: 'bg-teal-100 text-teal-700' },
    { key: 'new', label: 'รับใหม่วันนี้', value: selectedWard ? newCount : '–', icon: <PiUserPlusBold />, tone: 'bg-emerald-100 text-emerald-700' },
    { key: 'long', label: 'นอน ≥ 7 วัน', value: selectedWard ? longCount : '–', icon: <PiClockBold />, tone: 'bg-orange-100 text-orange-700' },
    {
      key: 'mdr', label: mdrChecked ? 'เชื้อดื้อยาใน 90 วัน' : 'เชื้อดื้อยา: HIS ไม่ตอบ',
      value: !selectedWard ? '–' : mdrChecked ? mdrCount : '?', icon: <PiVirusBold />,
      tone: mdrCount > 0 ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500',
    },
    { key: 'out', label: `จำหน่าย ${beShort(dischargedDateRange[0], false)}–${beShort(dischargedDateRange[1], false)}`, value: selectedWard ? dischargedPatients.length : '–', icon: <PiSignOutBold />, tone: 'bg-slate-100 text-slate-600' },
  ];
  const onTile = (k: typeof tiles[number]['key']) => {
    if (k === 'out') { setActiveTab('discharged'); return; }
    setActiveTab('current');
    setQuick(cur => (cur === k ? 'all' : k));
  };

  const dischargeCfg = DISCHARGE_TYPES.find(t => t.value === dischargeType)!;

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-400 mx-auto">
        {/* หัวหน้า + เลือกหอ */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiUsersThreeBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ทะเบียนผู้ป่วย</h1>
              <div className="text-white/80 text-sm">
                {selectedWard ? currentWardName : 'เลือกหอผู้ป่วยเพื่อดูรายชื่อ'} · {today.toDate().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </div>
            </div>
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2">
          {/*
            ทางลัดไปหน้างานของหอเดียวกัน ส่งหอที่เลือกอยู่ไปด้วย (?ward=) ไม่ต้องเลือกหอซ้ำอีกรอบ
            - ลงทะเบียนรับใหม่/รับย้าย: /ipd/register (ดึงรายชื่อจาก HIS ของหอ)
            - สั่งอาหาร: /ipd/order-food
          */}
          <div className="order-last sm:order-first flex w-full sm:w-auto gap-2">
            <Link href={withWard('/ipd/register')} className="flex-1 sm:flex-none">
              <Button size="large" icon={<PiUserPlusBold />}
                className="w-full bg-white! border-white! text-[#006b5f]! font-semibold hover:bg-teal-50!">
                รับผู้ป่วย / รับย้าย
              </Button>
            </Link>
            <Link href={withWard('/ipd/order-food')} className="flex-1 sm:flex-none">
              <Button size="large" icon={<IoFastFoodOutline />}
                className="w-full bg-white! border-white! text-[#006b5f]! font-semibold hover:bg-teal-50!">
                สั่งอาหาร
              </Button>
            </Link>
          </div>
          <Select
            value={selectedWard}
            onChange={handleWardChange}
            className="w-full sm:w-72"
            size="large"
            placeholder="เลือกหอผู้ป่วย..."
            showSearch
            optionFilterProp="children"
            aria-label="หอผู้ป่วย"
          >
            {wards.map(w => <Option key={w.his_code} value={w.his_code}>{w.ward_name}</Option>)}
          </Select>
          </div>
        </div>

        {/* การ์ดสรุป */}
        <div className="mb-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {tiles.map(t => {
            const on = t.key === 'out' ? activeTab === 'discharged' : activeTab === 'current' && quick === t.key && t.key !== 'all';
            return (
              <button key={t.key} type="button" aria-pressed={on} onClick={() => onTile(t.key)} disabled={!selectedWard}
                className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition-colors cursor-pointer disabled:cursor-default ${on ? 'border-teal-600 ring-1 ring-teal-600' : 'border-gray-200 hover:border-teal-300'}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl ${t.tone}`} aria-hidden>{t.icon}</span>
                <span className="min-w-0">
                  <span className="block text-2xl font-bold leading-tight tabular-nums">{t.value}</span>
                  <span className="block truncate text-xs text-gray-500">{t.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* แถบค้นหา */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / HN / AN / เตียง"
              allowClear
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              /* antd ตั้ง width:100% นอก layer ของ Tailwind — ต้องใช้ ! */
              className="w-full! sm:w-80!"
              size="large"
              aria-label="ค้นหาผู้ป่วย"
            />
            {quick !== 'all' && activeTab === 'current' && (
              <Tag closable onClose={() => setQuick('all')} color="cyan" className="m-0 flex items-center gap-1 px-2 py-1 text-sm">
                <PiCheckBold aria-hidden /> {quick === 'new' ? 'รับใหม่วันนี้' : 'นอน ≥ 7 วัน'}
              </Tag>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {activeTab === 'discharged' && (
                <DatePicker.RangePicker
                  value={dischargedDateRange}
                  onChange={(dates) => { if (dates && dates[0] && dates[1]) setDischargedDateRange([dates[0], dates[1]]); }}
                  format="DD/MM/YYYY"
                  allowClear={false}
                  prefix={<PiCalendarBlankBold className="text-gray-400" />}
                  aria-label="ช่วงวันที่จำหน่าย"
                />
              )}
              <Button icon={<PiCubeBold />} onClick={() => setMap3dOpen(true)} disabled={!selectedWard || loading}
                className={mdrCount > 0 ? 'border-red-300! text-red-700!' : ''}>
                ผัง 3D เชื้อดื้อยา
              </Button>
              <Button icon={<VscRefresh />} onClick={activeTab === 'current' ? fetchPatients : fetchDischargedPatients}
                loading={activeTab === 'current' ? loading : dischargedLoading} disabled={!selectedWard}>
                รีเฟรช
              </Button>
            </div>
          </div>

          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            type="card"
            className="[&_.ant-tabs-tab-active]:bg-[#006b5f]! [&_.ant-tabs-tab-active_.ant-tabs-tab-btn]:text-white! [&_.ant-tabs-tab]:font-semibold [&_.ant-tabs-tab]:px-5 [&_.ant-tabs-nav]:mb-0!"
            items={[
              {
                key: 'current',
                label: `ผู้ป่วยปัจจุบัน (${filteredPatients.length})`,
                children: (
                  <Table
                    columns={columns}
                    dataSource={filteredPatients}
                    rowKey="admission_list_id"
                    pagination={{ defaultPageSize: 50, showSizeChanger: true, pageSizeOptions: [20, 50, 100], hideOnSinglePage: true }}
                    size="middle"
                    scroll={{ x: 1100 }}
                    sticky
                    {...tableLoading(loading, filteredPatients, selectedWard ? (q || quick !== 'all' ? 'ไม่พบผู้ป่วยที่ตรงกับการค้นหา' : 'ไม่มีผู้ป่วยในหอนี้') : 'เลือกหอผู้ป่วยด้านบนก่อน')}
                    className="[&_.ant-table-thead_.ant-table-cell]:bg-teal-50! [&_.ant-table-thead_.ant-table-cell]:text-teal-900! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
                  />
                ),
              },
              {
                key: 'discharged',
                label: `ผู้ป่วยจำหน่าย (${filteredDischargedPatients.length})`,
                children: (
                  <Table
                    columns={dischargedColumns}
                    dataSource={filteredDischargedPatients}
                    rowKey="admission_list_id"
                    pagination={{ defaultPageSize: 50, showSizeChanger: true, pageSizeOptions: [20, 50, 100], hideOnSinglePage: true }}
                    size="middle"
                    scroll={{ x: 1000 }}
                    sticky
                    {...tableLoading(dischargedLoading, filteredDischargedPatients, selectedWard ? 'ไม่พบผู้ป่วยจำหน่ายในช่วงวันที่นี้' : 'เลือกหอผู้ป่วยด้านบนก่อน')}
                    className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-100! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
                  />
                ),
              },
            ]}
          />
        </Card>

        {/* ---------- ผัง 3D การนอนของผู้ป่วยเชื้อดื้อยา (จำลอง ไม่บันทึก) ---------- */}
        <Drawer
          open={map3dOpen}
          onClose={() => setMap3dOpen(false)}
          placement="bottom"
          size="100vh"
          destroyOnHidden
          title={<span className="flex items-center gap-2"><PiCubeBold className="text-teal-700" aria-hidden /> ผัง 3D เชื้อดื้อยา
            <span className="text-sm font-normal text-gray-500">
              · {currentWardName} · {patients.length} คน
              {selectedWard && WARD_PRESETS[selectedWard] ? ` · ${WARD_PRESETS[selectedWard].note}` : ' · ผังเดาจากเลขเตียง'}
              {!mdrChecked && ' · HIS ไม่ตอบ (ไม่มีข้อมูลเชื้อ)'}
            </span></span>}
          classNames={{ body: 'bg-slate-50! p-3!' }}
        >
          {map3dOpen && (
            <WardMdr3D
              key={`${selectedWard}|${tick}`}
              wardName={currentWardName}
              totalBeds={wards.find(w => w.his_code === selectedWard)?.bed ?? null}
              preset={selectedWard ? WARD_PRESETS[selectedWard] ?? null : null}
              wardCode={selectedWard || null}
              patients={patients.map(p => ({ key: String(p.admission_list_id), name: nameOf(p), hn: p.hn, an: p.an, bedno: bedOf(p), mdr: p.mdr }))}
            />
          )}
        </Drawer>

        {/* ---------- ลิ้นชักจำหน่าย / ย้าย ---------- */}
        <Drawer
          title={<span className="text-white font-bold text-lg">จำหน่าย / ย้ายผู้ป่วย</span>}
          placement="right"
          size="min(520px, 100vw)"
          onClose={handleCancelShift}
          open={isDrawerOpen}
          className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-close]:text-white font-sans"
          footer={selectedPatient && (
            <div className="flex items-center justify-end gap-2">
              <Button onClick={handleCancelShift}>ยกเลิก</Button>
              <Button type="primary" icon={dischargeCfg.icon} onClick={handleConfirmShift} loading={isSubmitting} size="large">
                ยืนยัน{dischargeCfg.label}
              </Button>
            </div>
          )}
        >
          {selectedPatient && (
            <>
              <PatientBanner p={selectedPatient} wardName={currentWardName} />

              {/* ประเภท: การ์ดใหญ่ 3 ใบ */}
              <section className="mb-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3" aria-label="ประเภทการจำหน่าย">
                <SectionHead className="border-gray-200 bg-gray-100 text-gray-700" icon={<PiSignOutBold />} title="ประเภทการจำหน่าย" />
                <div role="radiogroup" className="grid grid-cols-3 gap-2">
                  {DISCHARGE_TYPES.map(t => {
                    const on = dischargeType === t.value;
                    return (
                      <button key={t.value} type="button" role="radio" aria-checked={on} onClick={() => setDischargeType(t.value)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors cursor-pointer ${on ? t.on : 'border-gray-200 bg-white hover:bg-gray-50'}`}>
                        <span className={`flex h-9 w-9 items-center justify-center rounded-full text-lg ${on ? t.dot : 'bg-gray-100 text-gray-500'}`} aria-hidden>{t.icon}</span>
                        <span className="text-sm font-semibold leading-tight">{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {dischargeType === 'transfer' && (
                  <div className="mt-3">
                    <label htmlFor="move-to-ward" className="mb-1 block text-sm font-semibold"><span className="text-red-500 mr-1">*</span>หอผู้ป่วยปลายทาง</label>
                    <Select id="move-to-ward" placeholder="เลือกหอผู้ป่วยปลายทาง" value={move_to_ward} onChange={setMoveToWard}
                      className="w-full" size="large" showSearch optionFilterProp="children">
                      {wards.filter(w => w.his_code !== selectedWard).map(w => <Option key={w.his_code} value={w.his_code}>{w.ward_name}</Option>)}
                    </Select>
                  </div>
                )}
                {dischargeType === 'refer' && (
                  <div className="mt-3">
                    <label htmlFor="refer-hosp" className="mb-1 block text-sm font-semibold"><span className="text-red-500 mr-1">*</span>โรงพยาบาลปลายทาง</label>
                    <Input id="refer-hosp" placeholder="ระบุชื่อโรงพยาบาลปลายทาง" value={referHospital} onChange={(e) => setReferHospital(e.target.value)} size="large" />
                  </div>
                )}
              </section>

              {/* เวลา + LOS */}
              <section className="rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="วันเวลา">
                <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClockBold />} title="วันเวลา"
                  right={shiftTypeId ? <Tag color="blue" className="m-0 font-bold">จำหน่ายเวร{SHIFT_NAME[shiftTypeId]}</Tag> : undefined} />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-gray-600">รับเข้าตึก</div>
                    <div className="flex h-10 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm tabular-nums text-gray-700">
                      {/* รูปแบบเดียวกับช่องเลือกวันจำหน่ายข้าง ๆ (ไม่ปน พ.ศ./ค.ศ. ในกล่องเดียวกัน) */}
                      {admitDateTime ? admitDateTime.format('DD/MM/YYYY HH:mm') : '-'}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="discharge-at" className="mb-1 block text-xs font-semibold text-gray-600"><span className="text-red-500 mr-1">*</span>จำหน่าย/ย้าย</label>
                    <DatePicker id="discharge-at" value={dischargeDate} onChange={handleDischargeDateChange} className="w-full" size="large"
                      showTime format="DD/MM/YYYY HH:mm" allowClear={false} />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-sky-200 bg-white px-3 py-2">
                  <span className="text-sm text-gray-600">จำนวนวันนอน (LOS)</span>
                  <span className="text-2xl font-bold text-sky-800 tabular-nums">{los} <span className="text-sm font-semibold">วัน</span></span>
                </div>
                <div className="mt-1 text-xs text-gray-500">เวรคิดจากเวลาที่จำหน่าย · LOS นับเศษตั้งแต่ 6 ชม. เป็น 1 วัน</div>
              </section>
            </>
          )}
        </Drawer>

        {/* ---------- ลิ้นชักแก้ไข ---------- */}
        <Drawer
          title={<span className="text-white font-bold text-lg">แก้ไขข้อมูลการรับเข้า</span>}
          placement="right"
          size="min(540px, 100vw)"
          onClose={closeEditDrawer}
          open={isEditDrawerOpen}
          className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-close]:text-white"
          footer={(
            <div className="flex items-center justify-end gap-2">
              <Button onClick={closeEditDrawer}>ยกเลิก</Button>
              <Button type="primary" icon={<VscSave />} loading={editSubmitting} onClick={() => editForm.submit()} size="large">บันทึกข้อมูล</Button>
            </div>
          )}
        >
          {editPatient && <PatientBanner p={editPatient} wardName={currentWardName} />}

          <Form layout="vertical" form={editForm} onFinish={onEditFinish} className="[&_.ant-form-item]:mb-3!">
            <Form.Item name="__id" hidden><Input /></Form.Item>
            <section className="mb-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3" aria-label="การรับเข้า">
              <SectionHead className="border-teal-200 bg-teal-100 text-teal-800" icon={<PiHospitalBold />} title="การรับเข้า" />
              <Form.Item label="ประเภทการรับเข้า" name="admissionTypeId" rules={[{ required: true, message: 'กรุณาเลือกประเภทการรับเข้า' }]}>
                <ChoiceButtons<number> cols={2} onTone="border-teal-600 bg-teal-600 text-white"
                  options={admissionTypes.map(t => ({
                    value: t.admission_type_id, label: t.admission_type_name,
                    badge: t.admission_type_id === 2 ? <PiArrowsLeftRightBold /> : <PiUserPlusBold />, badgeTone: 'bg-teal-100 text-teal-700',
                  }))} />
              </Form.Item>
              <Form.Item label="รับเข้าตึก" name="wardId" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วย' }]}>
                <Select placeholder="เลือกหอผู้ป่วย" showSearch optionFilterProp="children">
                  {wards.map(w => <Option key={w.his_code} value={w.his_code}>{w.ward_name}</Option>)}
                </Select>
              </Form.Item>
              {editAdmissionTypeIdValue === 2 && (
                <Form.Item label="รับย้ายจากหอผู้ป่วย" name="referFromWardId" rules={[{ required: true, message: 'กรุณาเลือกหอผู้ป่วยต้นทาง' }]}>
                  <Select placeholder="เลือกหอผู้ป่วยต้นทาง" showSearch optionFilterProp="children">
                    {wards.filter(w => w.his_code !== editWardValue).map(w => <Option key={w.his_code} value={w.his_code}>{w.ward_name}</Option>)}
                  </Select>
                </Form.Item>
              )}
            </section>

            <section className="mb-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3" aria-label="วันเวลารับเข้า">
              <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClockBold />} title="วันเวลารับเข้า"
                right={editShiftId ? <Tag color={SHIFT_COLOR[editShiftId]} className="m-0 font-bold">เวร{SHIFT_NAME[editShiftId]}</Tag> : undefined} />
              <Form.Item name="admitDate" rules={[{ required: true, message: 'กรุณาระบุวันที่' }]} extra={<span className="text-xs">เวรตั้งให้ตามเวลาที่เลือก</span>}>
                <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" placeholder="เลือกวันเวลา" onChange={handleAdmitDateChange} allowClear={false} aria-label="วันเวลารับเข้า" />
              </Form.Item>
              <Form.Item name="shiftTypeId" hidden rules={[{ required: true, message: 'กรุณาเลือกเวร' }]}><Input /></Form.Item>
            </section>

            <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-3" aria-label="การรักษาและเตียง">
              <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiStethoscopeBold />} title="การรักษาและเตียง" />
              <Form.Item label="แผนกการรักษา" name="specialtyCode" rules={[{ required: true, message: 'กรุณาเลือกแผนก' }]}>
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
                  <InputNumber min={0.3} max={400} step={0.1} className="w-full!" placeholder="กก." disabled={!editBodyReady}
                    onChange={() => setEditBodySource(s => (s === 'reported' ? s : 'measured'))} />
                </Form.Item>
                <Form.Item label="ส่วนสูง (ซม.)" name="height_cm" className="mb-0!">
                  <InputNumber min={20} max={250} step={0.5} className="w-full!" placeholder="ซม." disabled={!editBodyReady}
                    onChange={() => setEditBodySource(s => (s === 'reported' ? s : 'measured'))} />
                </Form.Item>
                <div>
                  <div className="mb-2 text-sm">BMI</div>
                  <div className="flex h-8 items-center rounded-md border border-gray-200 bg-white px-3 font-semibold tabular-nums">{editBmi ?? '–'}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-gray-600">ที่มา</span>
                <Segmented<BodySource> size="small" value={editBodySource}
                  onChange={setEditBodySource}
                  options={[
                    { value: 'measured', label: 'ชั่ง/วัดจริง' },
                    { value: 'reported', label: 'ผู้ป่วย/ญาติบอก' },
                    ...(editBodySource === 'his' ? [{ value: 'his' as const, label: 'จาก HIS' }] : []),
                    ...(editBodySource === 'carried' ? [{ value: 'carried' as const, label: 'จากหอก่อนหน้า' }] : []),
                  ]} aria-label="ที่มาของน้ำหนัก/ส่วนสูง" />
              </div>
              <div className="mt-1.5 text-[11px] text-gray-500">
                {hasBody(editBodyFound?.row)
                  ? <>บันทึกไว้แล้ว: {editBodyFound!.row!.weight_kg ?? '–'} กก. · {editBodyFound!.row!.height_cm ?? '–'} ซม. · </>
                  : hasBody(editBodyFound?.register)
                    ? <>รับเข้าหอก่อนหน้า: {editBodyFound!.register!.weight_kg ?? '–'} กก. · {editBodyFound!.register!.height_cm ?? '–'} ซม. · </>
                    : null}
                {hasBody(editBodyFound?.his)
                  ? <>HIS (ซักประวัติ {beYmd(editBodyFound!.his!.vstdate)}): {editBodyFound!.his!.weight_kg ?? '–'} กก. · {editBodyFound!.his!.height_cm ?? '–'} ซม.</>
                  : editBodyFound ? 'ไม่มีน้ำหนัก/ส่วนสูงใน HIS — ชั่ง/วัด แล้วกรอก' : 'กำลังดึงข้อมูล…'}
                {!editBodyReady && <span className="ml-1 text-orange-600">· ฐานข้อมูลยังไม่พร้อมเก็บค่านี้</span>}
              </div>
            </section>
          </Form>
        </Drawer>
      </div>
    </div>
  );
}
