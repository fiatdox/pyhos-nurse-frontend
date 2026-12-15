'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Affix,
  Alert,
  App,
  Avatar,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Skeleton,
  Slider,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd';
import type { DescriptionsProps, FormInstance, SegmentedProps } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import { getUserProfile } from '../../../lib/auth';
import { VscSave } from 'react-icons/vsc';
import {
  PiCheckBold,
  PiClipboardTextBold,
  PiHeartbeatBold,
  PiUserBold,
  PiUsersFourBold,
  PiNotePencilBold,
  PiShieldWarningBold,
  PiPersonSimpleWalkBold,
  PiWheelchairBold,
  PiBedBold,
  PiAmbulanceBold,
  PiEyeBold,
  PiEyeClosedBold,
  PiMoonBold,
  PiPulseBold,
  PiShieldCheckBold,
  PiWarningBold,
  PiWarningOctagonBold,
  PiCigaretteBold,
  PiCigaretteSlashBold,
  PiThumbsUpBold,
  PiProhibitBold,
  PiBeerSteinBold,
  PiBeerBottleBold,
  PiBowlFoodBold,
  PiWarningCircleBold,
  PiTrendDownBold,
  PiSmileyBold,
  PiSmileyMehBold,
  PiSmileySadBold,
  PiPersonSimpleTaiChiBold,
  PiHandHeartBold,
  PiCheckCircleBold,
  PiSealCheckBold,
  PiWaveSineBold,
  PiWindBold,
  PiDotsThreeOutlineBold,
  PiDropHalfBold,
  PiDropBold,
  PiHandBold,
  PiPersonBold,
  PiEarBold,
  PiEarSlashBold,
  PiHeadphonesBold,
  PiEyeglassesBold,
  PiChatCircleTextBold,
  PiChatCircleDotsBold,
  PiChatCircleSlashBold,
  PiBrainBold,
  PiBabyBold,
  PiStethoscopeBold,
  PiWaveTriangleBold,
  PiWaveSquareBold,
  PiCircleHalfBold,
  PiArrowsInLineVerticalBold,
  PiArrowsOutLineVerticalBold,
  PiArrowDownBold,
  PiHeartBold,
  PiDropSimpleBold,
  PiGenderFemaleBold,
} from 'react-icons/pi';

const { TextArea } = Input;
const { Option } = Select;
const { Text, Title } = Typography;

const BRAND = '#006b5f';

interface PatientInfo {
  admission_list_id: number;
  hn: string;
  an: string;
  name?: string;
  patient_name?: string;
  ptname?: string;
  age?: number;
  gender?: string;
  sex?: string;
  ward?: string;
  wardName?: string;
  ward_name?: string;
  bed?: string;
  bedno?: string;
  admitDateTimeIso?: string;
  reg_datetime?: string;
  spcltyName?: string;
  spclty_name?: string;
  doctorName?: string;
  doctor_name?: string;
  incharge_doctor?: string;
  regdate?: string;
  admission_type_name?: string;
  birth_date?: string;
  before_ward?: string;
}

interface AdmitRecordData {
  id?: number;
  admission_list_id?: number;
  an: string;
  admit_from?: string;
  admit_method?: string;
  admit_reason?: string;
  chief_complaint?: string;
  present_illness?: string;
  past_illness?: string;
  allergies?: string;
  current_medications?: string;
  consciousness?: string;
  vital_t?: string;
  vital_p?: string;
  vital_r?: string;
  vital_bp?: string;
  vital_o2sat?: string;
  weight?: string;
  height?: string;
  bmi?: string;
  pain_score?: number;
  nutrition_screening?: string;
  diagnosis_summary?: string;
  treatment_summary?: string;
  general_appearance?: string;
  skin_condition?: string;
  mobility?: string;
  breathing?: string;
  breathing_other?: string;
  circulation?: string;
  edema?: string;
  edema_site?: string;
  hearing?: string;
  hearing_aid?: string;
  vision?: string;
  eyeglasses?: string;
  speech?: string;
  speech_other?: string;
  caregiver_name?: string;
  caregiver_relation?: string;
  caregiver_phone?: string;
  nursing_diagnosis?: string;
  nursing_plan?: string;
  nurse_name?: string;
  record_datetime?: string;
  smoking?: string;
  alcohol?: string;
  emotional_state?: string;
  emotional_note?: string;
  adl_level?: string;
  isolation_precaution?: string;
  informed_consent?: string;
  patient_identified?: string;
  discharge_plan_topics?: string;
  discharge_plan_note?: string;
  expected_los?: number;
  reviewed_by?: string;
  fall_risk_screen?: string;
  pressure_sore_screen?: string;
  devices?: string;
  valuables?: string;
  orientation_given?: string;
  // แรกรับผู้คลอด (เกณฑ์ตรวจประเมินคุณภาพการบันทึกทางการพยาบาลห้องคลอด ข้อ 1–2)
  is_maternity?: boolean;
  gravida?: number;
  parity?: number;
  abortion?: number;
  living_children?: number;
  lmp?: string;
  edc?: string;
  ga_weeks?: number;
  ga_days?: number;
  anc_place?: string;
  anc_visits?: number;
  previous_delivery?: string;
  risk_factors?: string;
  pregnancy_complication?: string;
  fundal_height?: number;
  fetal_presentation?: string;
  physical_exam_by?: string;
  physical_exam_note?: string;
  labour_assess_datetime?: string;
  uc_interval?: string;
  uc_duration?: number;
  uc_intensity?: string;
  cervical_dilation?: number;
  cervical_effacement?: number;
  membrane_status?: string;
  membrane_rupture_datetime?: string;
  amniotic_fluid?: string;
  fetal_heart_sound?: number;
  fhs_regularity?: string;
  fetal_station?: number;
  labour_complication?: string;
  // ใบบันทึกการรวบรวมข้อมูลแรกรับ (SD-IM-003.019)
  readmit_28_days?: string;
  refer_from?: string;
  initial_symptoms?: string;
  allergy_status?: string;
  surgery_status?: string;
  surgery_detail?: string;
  substance_status?: string;
  substance_detail?: string;
  chronic_status?: string;
  chronic_diseases?: string;
  chronic_other?: string;
  treatment_status?: string;
  treatment_detail?: string;
  social_role?: string;
  dependents_count?: number;
  social_other?: string;
  family_housing?: string;
  caregiver_status?: string;
  disability_status?: string;
  disability_detail?: string;
  environment_status?: string;
  environment_detail?: string;
  economic_status?: string;
  economic_detail?: string;
  spiritual_belief?: string;
  contact_address?: string;
  contact_phone?: string;
  updated_at?: string;
}

/** ระดับความปวดตามมาตรฐาน Numeric Rating Scale ไล่จากเขียว (ไม่ปวด) ไปแดง (ปวดมากที่สุด) */
const painLabel = (score: number) => {
  if (score === 0) return { text: 'ไม่ปวด', color: 'green', hex: '#22c55e' };
  if (score <= 3) return { text: 'ปวดเล็กน้อย', color: 'lime', hex: '#84cc16' };
  if (score <= 6) return { text: 'ปวดปานกลาง', color: 'gold', hex: '#f59e0b' };
  if (score <= 9) return { text: 'ปวดมาก', color: 'orange', hex: '#f97316' };
  return { text: 'ปวดมากที่สุด', color: 'red', hex: '#ef4444' };
};

/** ป้ายกำกับใต้แถบเลื่อน แสดงเลขคู่เพื่อไม่ให้ตัวเลขเบียดกัน */
const PAIN_MARKS: Record<number, React.ReactNode> = Object.fromEntries(
  [...Array(11)].map((_, i) => [
    i,
    <Text key={i} type="secondary" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
      {i % 2 === 0 ? i : ''}
    </Text>,
  ])
);

interface SegItem {
  label: string;
  value: string;
  icon: React.ReactNode;
  color: string;
}

/**
 * ตัวเลือกของช่องที่ใช้ Segmented
 * label ย่อให้สั้นเพราะป้ายของ Form.Item บอกบริบทอยู่แล้ว ส่วน value คงเดิมตามที่เก็บใน DB
 * ทุกชุดใช้สีเขียว → เหลือง/ฟ้า → ส้ม → แดง ไล่จากสภาพดีไปสภาพที่ต้องเฝ้าระวัง
 */

/** วิธีการมา — ไล่ตามระดับการช่วยเหลือที่ผู้ป่วยต้องการ */
const ADMIT_METHODS: SegItem[] = [
  { label: 'เดินมาเอง', value: 'walk', icon: <PiPersonSimpleWalkBold />, color: '#16a34a' },
  { label: 'Wheelchair', value: 'wheelchair', icon: <PiWheelchairBold />, color: '#0891b2' },
  { label: 'Stretcher', value: 'stretcher', icon: <PiBedBold />, color: '#ea580c' },
  { label: 'รถพยาบาล', value: 'ambulance', icon: <PiAmbulanceBold />, color: '#dc2626' },
];

/** ความรู้สึกตัว — ไล่จากตื่นรู้ตัวดีไปหมดสติ */
const CONSCIOUSNESS_LEVELS: SegItem[] = [
  { label: 'Alert', value: 'alert', icon: <PiEyeBold />, color: '#16a34a' },
  { label: 'Drowsy', value: 'drowsy', icon: <PiMoonBold />, color: '#ca8a04' },
  { label: 'Stupor', value: 'stupor', icon: <PiEyeClosedBold />, color: '#ea580c' },
  { label: 'Coma', value: 'coma', icon: <PiPulseBold />, color: '#dc2626' },
];

/** ระดับความเสี่ยง — ใช้ร่วมกันทั้งพลัดตกหกล้มและแผลกดทับ เพราะเป็นสเกลเดียวกัน */
const RISK_LEVELS: SegItem[] = [
  { label: 'ต่ำ', value: 'low', icon: <PiShieldCheckBold />, color: '#16a34a' },
  { label: 'ปานกลาง', value: 'moderate', icon: <PiWarningBold />, color: '#ea580c' },
  { label: 'สูง', value: 'high', icon: <PiWarningOctagonBold />, color: '#dc2626' },
];

/** สูบบุหรี่ */
const SMOKING_LEVELS: SegItem[] = [
  { label: 'ไม่สูบ', value: 'never', icon: <PiCigaretteSlashBold />, color: '#16a34a' },
  { label: 'เลิกแล้ว', value: 'quit', icon: <PiThumbsUpBold />, color: '#0891b2' },
  { label: 'สูบอยู่', value: 'current', icon: <PiCigaretteBold />, color: '#dc2626' },
];

/** ดื่มสุรา */
const ALCOHOL_LEVELS: SegItem[] = [
  { label: 'ไม่ดื่ม', value: 'never', icon: <PiProhibitBold />, color: '#16a34a' },
  { label: 'เป็นครั้งคราว', value: 'occasional', icon: <PiBeerSteinBold />, color: '#ca8a04' },
  { label: 'ประจำ', value: 'regular', icon: <PiBeerBottleBold />, color: '#dc2626' },
  { label: 'เลิกแล้ว', value: 'quit', icon: <PiThumbsUpBold />, color: '#0891b2' },
];

/** ภาวะโภชนาการ — ไล่จากปกติไปขาดสารอาหาร */
const NUTRITION_LEVELS: SegItem[] = [
  { label: 'ปกติ', value: 'normal', icon: <PiBowlFoodBold />, color: '#16a34a' },
  { label: 'เสี่ยง', value: 'risk', icon: <PiWarningCircleBold />, color: '#ea580c' },
  { label: 'ขาดสารอาหาร', value: 'malnutrition', icon: <PiTrendDownBold />, color: '#dc2626' },
];

/** สภาพจิตใจ / อารมณ์แรกรับ */
const EMOTIONAL_STATES: SegItem[] = [
  { label: 'สงบ', value: 'calm', icon: <PiSmileyBold />, color: '#16a34a' },
  { label: 'วิตกกังวล', value: 'anxious', icon: <PiSmileyMehBold />, color: '#ca8a04' },
  { label: 'ซึมเศร้า', value: 'depressed', icon: <PiSmileySadBold />, color: '#ea580c' },
  { label: 'สับสน/กระวนกระวาย', value: 'agitated', icon: <PiWarningCircleBold />, color: '#dc2626' },
];

/** ความสามารถในการทำกิจวัตรประจำวัน */
const ADL_LEVELS: SegItem[] = [
  { label: 'ช่วยตัวเองได้', value: 'independent', icon: <PiPersonSimpleTaiChiBold />, color: '#16a34a' },
  { label: 'ต้องช่วยบางส่วน', value: 'partial', icon: <PiHandHeartBold />, color: '#ca8a04' },
  { label: 'ต้องช่วยทั้งหมด', value: 'dependent', icon: <PiBedBold />, color: '#dc2626' },
];

/** การหายใจ — ตามแบบฟอร์มบันทึกสภาพร่างกายแรกรับ */
const BREATHING_LEVELS: SegItem[] = [
  { label: 'ปกติ', value: 'normal', icon: <PiWaveSineBold />, color: '#16a34a' },
  { label: 'หายใจหอบ', value: 'tachypnea', icon: <PiWindBold />, color: '#ca8a04' },
  { label: 'หายใจลำบาก', value: 'dyspnea', icon: <PiWarningBold />, color: '#ea580c' },
  { label: 'ไม่หายใจ', value: 'apnea', icon: <PiProhibitBold />, color: '#dc2626' },
  { label: 'อื่นๆ', value: 'other', icon: <PiDotsThreeOutlineBold />, color: '#64748b' },
];

/** การไหลเวียนโลหิต / สีผิว — ไล่จากปกติไปเขียวทั่วตัว */
const CIRCULATION_LEVELS: SegItem[] = [
  { label: 'ปกติ', value: 'normal', icon: <PiHeartbeatBold />, color: '#16a34a' },
  { label: 'ซีด', value: 'pale', icon: <PiDropHalfBold />, color: '#ca8a04' },
  { label: 'ปลายมือปลายเท้าเขียว', value: 'peripheral_cyanosis', icon: <PiHandBold />, color: '#ea580c' },
  { label: 'รอบปากเขียว', value: 'perioral_cyanosis', icon: <PiSmileyMehBold />, color: '#ea580c' },
  { label: 'เขียวทั่วตัว', value: 'central_cyanosis', icon: <PiPersonBold />, color: '#dc2626' },
];

/** อาการบวม */
const EDEMA_STATES: SegItem[] = [
  { label: 'ไม่มี', value: 'none', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'บวม', value: 'present', icon: <PiDropBold />, color: '#ea580c' },
];

/** การได้ยิน */
const HEARING_LEVELS: SegItem[] = [
  { label: 'ได้ยินชัดเจน', value: 'clear', icon: <PiEarBold />, color: '#16a34a' },
  { label: 'ได้ยินไม่ชัดเจน', value: 'impaired', icon: <PiEarSlashBold />, color: '#ea580c' },
];

/** อุปกรณ์ช่วยฟัง — ไม่ใช่สเกลดี/แย่ ใช้สีกลางกับฝั่ง "ไม่มี" */
const HEARING_AID_STATES: SegItem[] = [
  { label: 'ไม่ใช้', value: 'no', icon: <PiProhibitBold />, color: '#64748b' },
  { label: 'ใช้', value: 'yes', icon: <PiHeadphonesBold />, color: '#0891b2' },
];

/** การมองเห็น */
const VISION_LEVELS: SegItem[] = [
  { label: 'เห็นชัดเจน', value: 'clear', icon: <PiEyeBold />, color: '#16a34a' },
  { label: 'เห็นไม่ชัดเจน', value: 'impaired', icon: <PiEyeClosedBold />, color: '#ea580c' },
];

/** การสวมแว่นตา */
const EYEGLASSES_STATES: SegItem[] = [
  { label: 'ไม่สวม', value: 'no', icon: <PiProhibitBold />, color: '#64748b' },
  { label: 'สวมแว่น', value: 'yes', icon: <PiEyeglassesBold />, color: '#0891b2' },
];

/** การพูด */
const SPEECH_LEVELS: SegItem[] = [
  { label: 'ชัดเจน', value: 'clear', icon: <PiChatCircleTextBold />, color: '#16a34a' },
  { label: 'พูดติดอ่าง', value: 'stutter', icon: <PiChatCircleDotsBold />, color: '#ca8a04' },
  { label: 'เป็นใบ้', value: 'mute', icon: <PiChatCircleSlashBold />, color: '#dc2626' },
  { label: 'อื่นๆ', value: 'other', icon: <PiDotsThreeOutlineBold />, color: '#64748b' },
];

/** ท่าของทารกในครรภ์ — vertex คลอดทางช่องคลอดได้ตามปกติ นอกนั้นต้องเฝ้าระวัง */
const PRESENTATION_LEVELS: SegItem[] = [
  { label: 'ศีรษะ (Vertex)', value: 'vertex', icon: <PiArrowDownBold />, color: '#16a34a' },
  { label: 'ก้น (Breech)', value: 'breech', icon: <PiArrowsOutLineVerticalBold />, color: '#ea580c' },
  { label: 'ขวาง (Transverse)', value: 'transverse', icon: <PiArrowsInLineVerticalBold />, color: '#dc2626' },
  { label: 'อื่นๆ', value: 'other', icon: <PiDotsThreeOutlineBold />, color: '#64748b' },
];

/** ความแรงการหดรัดตัวของมดลูก — เป็นระดับความก้าวหน้า ไม่ใช่ระดับความรุนแรง จึงไล่เฉดน้ำเงิน-ม่วง */
const UC_INTENSITY_LEVELS: SegItem[] = [
  { label: 'เบา (Mild)', value: 'mild', icon: <PiWaveSineBold />, color: '#0891b2' },
  { label: 'ปานกลาง (Moderate)', value: 'moderate', icon: <PiWaveTriangleBold />, color: '#6366f1' },
  { label: 'แรง (Strong)', value: 'strong', icon: <PiWaveSquareBold />, color: '#7c3aed' },
];

/** ถุงน้ำคร่ำ */
const MEMBRANE_STATES: SegItem[] = [
  { label: 'ยังไม่แตก (Intact)', value: 'intact', icon: <PiCircleHalfBold />, color: '#16a34a' },
  { label: 'แตกเอง (SROM)', value: 'srom', icon: <PiDropSimpleBold />, color: '#ca8a04' },
  { label: 'เจาะถุงน้ำ (AROM)', value: 'arom', icon: <PiStethoscopeBold />, color: '#0891b2' },
];

/** สีน้ำคร่ำ — ขี้เทาและเลือดปนบ่งชี้ภาวะเสี่ยงของทารก */
const AMNIOTIC_STATES: SegItem[] = [
  { label: 'ใส', value: 'clear', icon: <PiDropSimpleBold />, color: '#16a34a' },
  { label: 'ขี้เทา (Meconium)', value: 'meconium', icon: <PiWarningBold />, color: '#ea580c' },
  { label: 'มีเลือดปน', value: 'bloody', icon: <PiDropBold />, color: '#dc2626' },
  { label: 'มีกลิ่นเหม็น', value: 'foul', icon: <PiWarningOctagonBold />, color: '#dc2626' },
];

/** จังหวะการเต้นหัวใจทารก */
const FHS_REGULARITY: SegItem[] = [
  { label: 'สม่ำเสมอ', value: 'regular', icon: <PiHeartBold />, color: '#16a34a' },
  { label: 'ไม่สม่ำเสมอ', value: 'irregular', icon: <PiWarningBold />, color: '#dc2626' },
];

/** ช่วงปกติของเสียงหัวใจทารกคือ 110–160 ครั้ง/นาที */
const fhsLabel = (fhs: number) => {
  if (fhs < 110) return { text: 'ช้ากว่าปกติ (Bradycardia)', color: 'red' };
  if (fhs > 160) return { text: 'เร็วกว่าปกติ (Tachycardia)', color: 'red' };
  return { text: 'ปกติ', color: 'green' };
};

/** ป้ายกำกับของแถบเลื่อนปากมดลูกเปิด 0–10 ซม. */
const DILATION_MARKS: Record<number, React.ReactNode> = Object.fromEntries(
  [...Array(11)].map((_, i) => [
    i,
    <Text key={i} type="secondary" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
      {i % 2 === 0 ? i : ''}
    </Text>,
  ])
);

/** ระดับส่วนนำเทียบ ischial spine (station) — 0 คือระดับ spine พอดี */
const STATION_MARKS: Record<number, React.ReactNode> = Object.fromEntries(
  [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => [
    i,
    <Text key={i} type="secondary" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>
      {i % 2 === 0 ? (i > 0 ? `+${i}` : i) : ''}
    </Text>,
  ])
);

/** สถานะดำเนินการของหัวข้อที่ต้องตรวจสอบตามมาตรฐาน */
/**
 * คู่ "ไม่มี / มี" ที่ฟอร์มกระดาษใช้ซ้ำหลายข้อ
 * ต้องแยก "ไม่มี" ออกจากการปล่อยว่าง เพราะไม่มีคือประเมินแล้ว ส่วนว่างคือยังไม่ได้ถาม
 */
const PRESENCE_STATES: SegItem[] = [
  { label: 'ไม่มี', value: 'none', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'มี', value: 'present', icon: <PiWarningCircleBold />, color: '#ea580c' },
];

/** ประวัติผ่าตัด — ฟอร์มใช้คำว่า ไม่เคย/เคย */
const EVER_STATES: SegItem[] = [
  { label: 'ไม่เคย', value: 'none', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'เคย', value: 'present', icon: <PiWarningCircleBold />, color: '#ea580c' },
];

/** ใช่/ไม่ใช่ สำหรับการกลับมานอนซ้ำภายใน 28 วัน */
const YESNO_STATES: SegItem[] = [
  { label: 'ไม่ใช่', value: 'no', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'ใช่', value: 'yes', icon: <PiWarningCircleBold />, color: '#dc2626' },
];

/** สถานภาพทางสังคมในครอบครัว */
const SOCIAL_ROLES: SegItem[] = [
  { label: 'หัวหน้าครอบครัว', value: 'head', icon: <PiUsersFourBold />, color: '#0891b2' },
  { label: 'สมาชิกในครอบครัว', value: 'member', icon: <PiHandHeartBold />, color: '#16a34a' },
  { label: 'อื่นๆ', value: 'other', icon: <PiWarningCircleBold />, color: '#ca8a04' },
];

/** ลักษณะครอบครัว — ที่อยู่อาศัย */
const HOUSING_STATES: SegItem[] = [
  { label: 'มีบ้านเป็นหลักแหล่ง', value: 'settled', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'ไม่มีบ้านเป็นหลักแหล่ง', value: 'homeless', icon: <PiWarningCircleBold />, color: '#dc2626' },
];

/** ลักษณะครอบครัว — ผู้ดูแล */
const CAREGIVER_STATES: SegItem[] = [
  { label: 'มีผู้ดูแล', value: 'has', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'ไม่มีผู้ดูแล', value: 'none', icon: <PiWarningCircleBold />, color: '#dc2626' },
];

const DONE_STATES: SegItem[] = [
  { label: 'ดำเนินการแล้ว', value: 'done', icon: <PiCheckCircleBold />, color: '#16a34a' },
  { label: 'ยังไม่ได้', value: 'pending', icon: <PiWarningCircleBold />, color: '#dc2626' },
];

/** แปลงเป็น options ของ Segmented — ตัวที่เลือกอยู่จะเน้นสีและตัวหนา */
const segOptions = (items: SegItem[], selected?: string) =>
  items.map(m => {
    const active = selected === m.value;
    return {
      value: m.value,
      label: (
        <Flex align="center" justify="center" gap={6} style={{ padding: '2px 0' }}>
          <span style={{ fontSize: 16, color: m.color, display: 'flex' }}>{m.icon}</span>
          <span style={{ color: active ? m.color : undefined, fontWeight: active ? 600 : 400 }}>
            {m.label}
          </span>
        </Flex>
      ),
    };
  });

/** กรอบของ Segmented เปลี่ยนเป็นสีของตัวเลือกที่เลือกอยู่ */
const segStyle = (items: SegItem[], selected?: string) => {
  const hit = items.find(m => m.value === selected);
  return hit ? { borderColor: hit.color } : undefined;
};

/** เกณฑ์ BMI สำหรับผู้ใหญ่ตามค่าที่ใช้ในเอเชีย */
const bmiLabel = (bmi: number) => {
  if (bmi < 18.5) return { text: 'น้ำหนักน้อย', color: 'blue' };
  if (bmi < 23) return { text: 'ปกติ', color: 'green' };
  if (bmi < 25) return { text: 'ท้วม', color: 'gold' };
  if (bmi < 30) return { text: 'อ้วน', color: 'orange' };
  return { text: 'อ้วนมาก', color: 'red' };
};

/** ช่วงค่าปกติของสัญญาณชีพผู้ใหญ่ ใช้เตือนให้ทวนค่าก่อนบันทึก ไม่ได้บล็อกการบันทึก */
const checkVitals = (v: {
  vital_t?: number | null;
  vital_p?: number | null;
  vital_r?: number | null;
  vital_o2sat?: number | null;
  vital_bp?: string | null;
}): string[] => {
  const w: string[] = [];
  if (v.vital_t != null) {
    if (v.vital_t >= 37.5) w.push(`ไข้สูง ${v.vital_t}°C`);
    else if (v.vital_t < 35.5) w.push(`อุณหภูมิต่ำ ${v.vital_t}°C`);
  }
  if (v.vital_p != null && (v.vital_p > 100 || v.vital_p < 60)) {
    w.push(`ชีพจร${v.vital_p > 100 ? 'เร็ว' : 'ช้า'} ${v.vital_p}`);
  }
  if (v.vital_r != null && (v.vital_r > 24 || v.vital_r < 12)) {
    w.push(`หายใจ${v.vital_r > 24 ? 'เร็ว' : 'ช้า'} ${v.vital_r}`);
  }
  if (v.vital_o2sat != null && v.vital_o2sat < 95) w.push(`O2Sat ต่ำ ${v.vital_o2sat}%`);
  if (v.vital_bp) {
    const m = String(v.vital_bp).match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
    if (m) {
      const sys = Number(m[1]);
      const dia = Number(m[2]);
      if (sys >= 140 || dia >= 90) w.push(`ความดันสูง ${sys}/${dia}`);
      else if (sys < 90 || dia < 60) w.push(`ความดันต่ำ ${sys}/${dia}`);
    }
  }
  return w;
};

/**
 * หมวดของแบบบันทึก — ลิ้นชักรับผู้ป่วยใช้ทำเมนูหมวดและนับว่ากรอกไปกี่ช่อง
 * fields = ช่องหลักของหมวด (ไม่นับช่องรายละเอียดที่โผล่เมื่อตอบ "มี") ลำดับตรงกับที่แสดงบนจอ
 */
export const ADMIT_SECTIONS: { key: string; title: string; short: string; fields: string[]; maternity?: boolean }[] = [
  { key: 'admit', title: 'ข้อมูลการรับเข้า', short: 'รับเข้า', fields: ['admit_from', 'admit_method', 'readmit_28_days', 'admit_reason', 'chief_complaint', 'present_illness', 'initial_symptoms', 'allergies', 'current_medications'] },
  { key: 'initial', title: 'ประเมินแรกรับ / สัญญาณชีพ', short: 'V/S', fields: ['vital_t', 'vital_p', 'vital_r', 'vital_bp', 'vital_o2sat', 'consciousness', 'nutrition_screening', 'pain_score'] },
  { key: 'history', title: 'ประวัติการเจ็บป่วยในอดีต', short: 'ประวัติ', fields: ['allergy_status', 'surgery_status', 'substance_status', 'chronic_status', 'treatment_status'] },
  { key: 'social', title: 'ข้อมูลทั่วไป / สังคม', short: 'สังคม', fields: ['social_role', 'family_housing', 'caregiver_status', 'disability_status', 'environment_status', 'economic_status', 'spiritual_belief', 'contact_phone'] },
  { key: 'physical', title: 'สภาพร่างกายแรกรับ', short: 'ร่างกาย', fields: ['general_appearance', 'mobility', 'breathing', 'circulation', 'edema', 'skin_condition'] },
  { key: 'communication', title: 'สื่อสาร / สภาพจิตใจ', short: 'สื่อสาร', fields: ['hearing', 'hearing_aid', 'vision', 'eyeglasses', 'speech', 'adl_level', 'emotional_state'] },
  { key: 'maternity', title: 'แรกรับผู้คลอด', short: 'ผู้คลอด', maternity: true, fields: ['gravida', 'parity', 'lmp', 'anc_place', 'fundal_height', 'fetal_presentation', 'uc_interval', 'cervical_dilation', 'membrane_status', 'fetal_heart_sound'] },
  { key: 'risk', title: 'ความเสี่ยง / อุปกรณ์ติดตัว', short: 'ความเสี่ยง', fields: ['fall_risk_screen', 'pressure_sore_screen', 'devices', 'valuables', 'smoking', 'alcohol', 'orientation_given'] },
  { key: 'caregiver', title: 'ผู้ดูแล / ญาติ', short: 'ผู้ดูแล', fields: ['caregiver_name', 'caregiver_relation', 'caregiver_phone'] },
  { key: 'plan', title: 'วินิจฉัย / แผนการพยาบาล', short: 'แผน', fields: ['diagnosis_summary', 'treatment_summary', 'nursing_diagnosis', 'nursing_plan'] },
  { key: 'audit', title: 'มาตรฐานการบันทึก / แผนจำหน่าย', short: 'Audit', fields: ['patient_identified', 'informed_consent', 'isolation_precaution', 'discharge_plan_topics', 'expected_los'] },
];
export const sectionDomId = (key: string) => `admit-sec-${key}`;

/**
 * Segmented ที่ยังไม่ได้ตอบต้องไม่มีตัวเลือกไหนถูกเลือก
 * Form.Item ส่ง value=undefined มา antd จะถือว่าไม่ได้คุมค่าแล้วไฮไลต์ตัวเลือกแรกให้เอง
 * (เช่น "ไม่มี") ทั้งที่ค่าที่บันทึกยังว่าง — พยาบาลเข้าใจผิดว่าตอบแล้ว · ส่ง null แทนให้ว่างจริง
 */
function Seg(props: SegmentedProps<string>) {
  return <Segmented {...props} value={props.value ?? (null as unknown as string)} />;
}

/** กล่องย่อยในหมวดแรกรับผู้คลอด — หัวเลขลำดับ ไอคอน และชื่อบรรทัดเดียว */
function MatPanel({ n, icon, title, hint, children }: { n: number; icon: React.ReactNode; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-rose-200 bg-rose-50/40 px-3 pb-3 pt-2.5" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-rose-200 pb-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white" aria-hidden>{n}</span>
        <span className="flex items-center gap-1.5 text-sm font-bold text-rose-700"><span className="text-base" aria-hidden>{icon}</span>{title}</span>
        {hint && <span className="text-xs text-gray-500">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

/** ป้ายช่องที่เกณฑ์บังคับระบุ พร้อมปุ่มลัด "ไม่มี" */
function NoneLabel({ text, onNone }: { text: string; onNone: () => void }) {
  return (
    <Space size={6}>
      {text}
      <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }} onClick={onNone}>ไม่มี</Button>
    </Space>
  );
}

const PREVIOUS_DELIVERY_OPTIONS = [
  { value: 'ไม่เคยคลอด', label: 'ไม่เคยคลอด' },
  { value: 'คลอดปกติ', label: 'คลอดปกติ (Normal labour)' },
  { value: 'ใช้คีม/เครื่องดูดสุญญากาศ', label: 'ใช้คีม / เครื่องดูดสุญญากาศ' },
  { value: 'ผ่าตัดคลอด', label: 'ผ่าตัดคลอด (C/S)' },
  { value: 'แท้ง', label: 'แท้ง' },
  { value: 'ทารกเสียชีวิตในครรภ์', label: 'ทารกเสียชีวิตในครรภ์' },
];
const MATERNAL_RISK_OPTIONS = [
  { value: 'อายุน้อยกว่า 17 ปี', label: 'อายุน้อยกว่า 17 ปี' },
  { value: 'อายุตั้งแต่ 35 ปี', label: 'อายุตั้งแต่ 35 ปี' },
  { value: 'ครรภ์แรก', label: 'ครรภ์แรก (Primigravida)' },
  { value: 'ครรภ์หลังตั้งแต่ 5', label: 'ครรภ์หลังตั้งแต่ 5 (Grand multipara)' },
  { value: 'ครรภ์แฝด', label: 'ครรภ์แฝด' },
  { value: 'เคยผ่าตัดคลอด', label: 'เคยผ่าตัดคลอด (Previous C/S)' },
  { value: 'ความดันโลหิตสูง/ครรภ์เป็นพิษ', label: 'ความดันโลหิตสูง / ครรภ์เป็นพิษ' },
  { value: 'เบาหวานขณะตั้งครรภ์', label: 'เบาหวานขณะตั้งครรภ์ (GDM)' },
  { value: 'ภาวะซีด', label: 'ภาวะซีด (Anemia)' },
  { value: 'รกเกาะต่ำ', label: 'รกเกาะต่ำ (Placenta previa)' },
  { value: 'ทารกท่าผิดปกติ', label: 'ทารกท่าผิดปกติ' },
  { value: 'น้ำเดินก่อนเจ็บครรภ์', label: 'น้ำเดินก่อนเจ็บครรภ์ (PROM)' },
  { value: 'เจ็บครรภ์ก่อนกำหนด', label: 'เจ็บครรภ์ก่อนกำหนด (Preterm)' },
  { value: 'ครรภ์เกินกำหนด', label: 'ครรภ์เกินกำหนด (Post-term)' },
  { value: 'ติดเชื้อ HIV/ซิฟิลิส/ไวรัสตับอักเสบบี', label: 'ติดเชื้อ HIV / ซิฟิลิส / ไวรัสตับอักเสบบี' },
];

/** ภาวะแทรกซ้อนระยะรอคลอด — "ไม่มี" เลือกคู่กับข้ออื่นไม่ได้ */
const LABOUR_COMPLICATION_OPTIONS = [
  { value: 'ไม่มี', label: 'ไม่มี' },
  { value: 'เจ็บครรภ์คลอดก่อนกำหนด', label: 'เจ็บครรภ์คลอดก่อนกำหนด (Preterm labour)' },
  { value: 'ถุงน้ำคร่ำแตกก่อนเจ็บครรภ์', label: 'ถุงน้ำคร่ำแตกก่อนเจ็บครรภ์ (PROM)' },
  { value: 'น้ำคร่ำมีขี้เทา', label: 'น้ำคร่ำมีขี้เทา (Meconium)' },
  { value: 'เสียงหัวใจทารกผิดปกติ', label: 'เสียงหัวใจทารกผิดปกติ (Fetal distress)' },
  { value: 'การคลอดไม่ก้าวหน้า', label: 'การคลอดไม่ก้าวหน้า (Prolonged labour)' },
  { value: 'ผิดสัดส่วนศีรษะกับเชิงกราน', label: 'ผิดสัดส่วนศีรษะกับเชิงกราน (CPD)' },
  { value: 'ความดันโลหิตสูง/ครรภ์เป็นพิษ', label: 'ความดันโลหิตสูง / ครรภ์เป็นพิษ' },
  { value: 'ชัก', label: 'ชัก (Eclampsia)' },
  { value: 'เลือดออกทางช่องคลอด', label: 'เลือดออกทางช่องคลอด / รกลอกตัวก่อนกำหนด' },
  { value: 'สายสะดือย้อย', label: 'สายสะดือย้อย (Prolapsed cord)' },
  { value: 'มดลูกแตก/เสี่ยงมดลูกแตก', label: 'มดลูกแตก / เสี่ยงมดลูกแตก' },
  { value: 'ติดเชื้อ/มีไข้ระหว่างคลอด', label: 'ติดเชื้อ / มีไข้ระหว่างคลอด (Chorioamnionitis)' },
];

/**
 * เลือกได้หลายข้อแบบชิป (แทน Select แบบ tags) — กดชิปเพื่อเลือก/เอาออก
 * ค่าที่พิมพ์เพิ่มเองยังเก็บในอาร์เรย์เดียวกันเหมือนเดิม และแสดงเป็นชิปท้ายรายการ
 */
function ChipMulti({ value, onChange, options, tone = 'rose', exclusive }: {
  value?: string[] | null; onChange?: (v: string[]) => void; options: { value: string; label: string }[]; tone?: 'rose' | 'orange';
  /** ตัวเลือกที่เลือกได้ลำพัง เช่น "ไม่มี" — เลือกแล้วล้างข้ออื่น เลือกข้ออื่นแล้วเอาตัวนี้ออก */
  exclusive?: string;
}) {
  const [draft, setDraft] = useState('');
  const list = Array.isArray(value) ? value : [];
  const custom = list.filter(v => !options.some(o => o.value === v));
  const on = tone === 'orange' ? 'border-orange-500 bg-orange-500 text-white' : 'border-rose-600 bg-rose-600 text-white';
  const toggle = (v: string) => {
    if (list.includes(v)) return onChange?.(list.filter(x => x !== v));
    if (exclusive && v === exclusive) return onChange?.([v]);
    onChange?.([...list.filter(x => x !== exclusive), v]);
  };
  const add = () => {
    const t = draft.trim();
    if (t && !list.includes(t)) onChange?.([...list.filter(x => x !== exclusive), t]);
    setDraft('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {[...options, ...custom.map(c => ({ value: c, label: c }))].map(o => {
        const sel = list.includes(o.value);
        return (
          <button key={o.value} type="button" aria-pressed={sel} onClick={() => toggle(o.value)}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs transition-colors ${sel ? `${on} font-semibold` : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'}`}>
            {sel && <PiCheckBold aria-hidden />}{o.label}
          </button>
        );
      })}
      <Input size="small" value={draft} onChange={e => setDraft(e.target.value)} onPressEnter={e => { e.preventDefault(); add(); }} onBlur={add}
        placeholder="+ พิมพ์เพิ่ม" className="w-36! rounded-full!" aria-label="เพิ่มรายการเอง" />
    </div>
  );
}

/** ChipMulti สำหรับช่องที่เก็บเป็นข้อความ — ต่อรายการด้วย ", " (ข้อความเดิมที่พิมพ์ไว้แสดงเป็นชิปได้) */
function ChipText({ value, onChange, ...rest }: Omit<React.ComponentProps<typeof ChipMulti>, 'value' | 'onChange'> & {
  value?: string | null; onChange?: (v: string) => void;
}) {
  const list = (value ?? '').split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
  return <ChipMulti {...rest} value={list} onChange={v => onChange?.(v.join(', '))} />;
}

/** การ์ดหัวข้อของแต่ละส่วนในแบบบันทึก */
function SectionCard({
  id,
  icon,
  title,
  accentColor,
  extra,
  children,
}: {
  id?: string;
  icon: React.ReactNode;
  title: string;
  accentColor: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card
      id={id}
      /* ลิ้นชักรับผู้ป่วยกระโดดมาที่หมวดนี้ — เว้นที่ให้แถบหมวดบนมือถือ */
      className="scroll-mt-16 lg:scroll-mt-4"
      size="small"
      variant="outlined"
      styles={{
        header: {
          // ไล่เฉดจากเข้มไปอ่อน ให้แถบหัวข้อเด่นพอที่จะแยกแต่ละส่วนออกจากกันด้วยสายตา
          background: `linear-gradient(90deg, ${accentColor}33, ${accentColor}14)`,
          borderBottom: `1px solid ${accentColor}59`,
        },
      }}
      style={{ borderLeft: `4px solid ${accentColor}` }}
      title={
        <Space size={8}>
          <Avatar size={26} shape="square" style={{ background: accentColor }} icon={icon} />
          <Text strong style={{ color: accentColor }}>
            {title}
          </Text>
        </Space>
      }
      extra={extra}
    >
      {children}
    </Card>
  );
}

/** สถานะของแบบบันทึก ให้ลิ้นชักที่ฝังไว้แสดงว่ามีบันทึกเดิมหรือยัง */
export interface AdmitRecordState {
  loading: boolean;
  exists: boolean;
  updatedAt: string | null;
}

export type AdmitSaveFn = (opts?: { admissionListId?: number | null }) => Promise<boolean>;

export interface AdmitRecordFormProps {
  an: string;
  /**
   * ฝังในลิ้นชักลงทะเบียน/แก้ไขการรับเข้า (AdmissionDrawer)
   * ไม่แสดงหัวข้อผู้ป่วยและแถบบันทึกของตัวเอง เพราะลิ้นชักมีให้แล้ว และลิ้นชักเป็นคนสั่งบันทึกผ่าน saveRef
   */
  embedded?: boolean;
  form?: FormInstance;
  /**
   * ลิ้นชักเรียก saveRef.current() เพื่อตรวจและบันทึก ได้ true เมื่อบันทึกสำเร็จ
   * ส่ง admissionListId มาได้ — เพิ่งลงทะเบียนในคลิกเดียวกัน ค่าใน props ยังไม่ทันเปลี่ยน
   */
  saveRef?: React.RefObject<AdmitSaveFn | null>;
  /** หอและแถวทะเบียนที่ลิ้นชักรู้แน่กว่า HIS (เพิ่งลงทะเบียน/ย้ายหอ) */
  wardCode?: string;
  wardName?: string;
  admissionListId?: number | null;
  /** เติมให้เฉพาะช่องที่ยังว่างตอนเปิดฟอร์ม เช่น รับย้าย → รับจาก Ward อื่น */
  defaults?: Record<string, unknown>;
  /**
   * น้ำหนัก/ส่วนสูงจากขั้นลงทะเบียน — ส่งมาแล้วแบบบันทึกจะไม่มีช่องกรอกของตัวเอง
   * ให้มีที่กรอกที่เดียว ค่าไม่ขัดกันระหว่างทะเบียน (งานโภชนาการใช้) กับแบบบันทึก
   */
  body?: { weight_kg?: number | null; height_cm?: number | null } | null;
  onState?: (s: AdmitRecordState) => void;
  /** พยาบาลแก้ช่องใดช่องหนึ่ง (ไม่นับค่าที่ระบบเติมให้) — ลิ้นชักใช้ตัดสินว่าต้องบันทึกแบบบันทึกนี้ไหม */
  onDirty?: () => void;
}

export function AdmitRecordForm({
  an,
  embedded = false,
  form: externalForm,
  saveRef,
  wardCode,
  wardName,
  admissionListId,
  defaults,
  body,
  onState,
  onDirty,
}: AdmitRecordFormProps) {
  const { modal } = App.useApp();
  const [ownForm] = Form.useForm();
  const form = externalForm ?? ownForm;
  /* ค่าเริ่มต้นใช้ตอนโหลดเสร็จครั้งเดียว — เก็บใน ref ไม่ให้การเปลี่ยนค่าในลิ้นชักไปเขียนทับที่พยาบาลกรอกแล้ว */
  const defaultsRef = useRef(defaults);
  useEffect(() => {
    defaultsRef.current = defaults;
  }, [defaults]);
  const lockedBody = embedded && body != null;
  /* ในลิ้นชักเรียงหมวดเป็นคอลัมน์เดียว ให้ลำดับตรงกับเมนูหมวดด้านซ้าย */
  const halfCol = embedded ? { span: 24 } : { xs: 24, xl: 12 };
  /*
    ในลิ้นชักการ์ดแต่ละหมวดกว้างเต็มแถว (~900px ขึ้นไป) ช่องที่เคยเรียงทีละบรรทัดจึงจับคู่วางข้างกันได้
    หน้าเต็ม (/nursing-records) การ์ดกว้างแค่ครึ่งจอ คงเรียงทีละบรรทัดเหมือนเดิม
    pair = ครึ่งแถว · trio = หนึ่งในสาม
  */
  const pair = embedded ? { xs: 24, md: 12 } : { span: 24 };
  const trio = embedded ? { xs: 24, md: 8 } : { span: 24 };
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [existingRecord, setExistingRecord] = useState<AdmitRecordData | null>(null);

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
        try {
          const recordRes = await axios.get(`/api/v1/nursing-records/admit/${an}`, { headers });
          if (recordRes.data?.success && recordRes.data.data) {
            const raw = recordRes.data.data;
            const record = Array.isArray(raw) ? raw[0] : raw;
            if (!record) throw new Error('no record');
            setExistingRecord(record);
          }
        } catch {
          // ไม่มีข้อมูลเดิม — ใช้ค่า default
        }
      } catch (error) {
        console.error('Error fetching patient data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, form]);

  useEffect(() => {
    onState?.({ loading, exists: !!existingRecord, updatedAt: existingRecord?.updated_at ?? null });
  }, [loading, existingRecord, onState]);

  useEffect(() => {
    if (loading) return;
    /* เติมเฉพาะช่องที่ยังว่าง ไม่ทับสิ่งที่บันทึกไว้แล้ว */
    const fillBlank = (base: Record<string, unknown>) => {
      const out = { ...base };
      for (const [k, v] of Object.entries(defaultsRef.current ?? {})) {
        if (out[k] === undefined || out[k] === null || out[k] === '') out[k] = v;
      }
      return out;
    };
    if (existingRecord) {
      // คอลัมน์เก็บเป็นข้อความคั่นจุลภาค แต่ช่อง mode="tags" ต้องการ array
      const toTags = (v?: string | null) =>
        v ? v.split(',').map(s => s.trim()).filter(Boolean) : undefined;
      // DatePicker ต้องการ dayjs — ค่าว่างต้องเป็น undefined ไม่ใช่ dayjs(null) ที่จะกลายเป็นวันนี้
      const toDate = (v?: string | null) => (v ? dayjs(v) : undefined);

      form.setFieldsValue(fillBlank({
        ...existingRecord,
        nurse_name: existingRecord.nurse_name || (getUserProfile()?.fullname || getUserProfile()?.name) || '',
        pain_score:
          existingRecord.pain_score !== null && existingRecord.pain_score !== undefined
            ? Number(existingRecord.pain_score)
            : undefined,
        record_datetime: existingRecord.record_datetime ? dayjs(existingRecord.record_datetime) : dayjs(),
        devices: toTags(existingRecord.devices),
        skin_condition: toTags(existingRecord.skin_condition),
        orientation_given: toTags(existingRecord.orientation_given),
        isolation_precaution: toTags(existingRecord.isolation_precaution),
        discharge_plan_topics: toTags(existingRecord.discharge_plan_topics),
        risk_factors: toTags(existingRecord.risk_factors),
        chronic_diseases: toTags(existingRecord.chronic_diseases),
        lmp: toDate(existingRecord.lmp),
        edc: toDate(existingRecord.edc),
        labour_assess_datetime: toDate(existingRecord.labour_assess_datetime),
        membrane_rupture_datetime: toDate(existingRecord.membrane_rupture_datetime),
      }));
    } else {
      form.setFieldsValue(fillBlank({ record_datetime: dayjs(), nurse_name: (getUserProfile()?.fullname || getUserProfile()?.name) || '' }));
    }
  }, [loading, existingRecord, form]);

  const calculateBMI = () => {
    const weight = parseFloat(form.getFieldValue('weight'));
    const height = parseFloat(form.getFieldValue('height'));
    if (weight > 0 && height > 0) {
      const heightM = height / 100;
      form.setFieldsValue({ bmi: (weight / (heightM * heightM)).toFixed(1) });
    } else {
      form.setFieldsValue({ bmi: undefined });
    }
  };

  /**
   * คำนวณ EDC และอายุครรภ์จาก LMP ตามกฎ Naegele (LMP + 280 วัน)
   * อายุครรภ์นับถึงวันที่รับไว้ ไม่ใช่วันนี้ เพื่อให้ตรงกับที่บันทึกในเวชระเบียน
   */
  const calculateGA = () => {
    const lmp = form.getFieldValue('lmp') as dayjs.Dayjs | undefined;
    if (!lmp?.isValid?.()) {
      form.setFieldsValue({ edc: undefined, ga_weeks: undefined, ga_days: undefined });
      return;
    }
    const ref = (form.getFieldValue('record_datetime') as dayjs.Dayjs | undefined) ?? dayjs();
    const days = ref.startOf('day').diff(lmp.startOf('day'), 'day');
    form.setFieldsValue({
      edc: lmp.add(280, 'day'),
      ga_weeks: days >= 0 ? Math.floor(days / 7) : undefined,
      ga_days: days >= 0 ? days % 7 : undefined,
    });
  };

  // ติดตามค่าที่ใช้แสดงผลทันทีระหว่างพิมพ์
  const watched = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const vitalWarnings = checkVitals({
    vital_t: watched?.vital_t as number,
    vital_p: watched?.vital_p as number,
    vital_r: watched?.vital_r as number,
    vital_o2sat: watched?.vital_o2sat as number,
    vital_bp: watched?.vital_bp as string,
  });
  const bmiValue = Number(watched?.bmi);
  const bmiInfo = bmiValue > 0 ? bmiLabel(bmiValue) : null;

  const painScore = watched?.pain_score as number | undefined;
  const painInfo = painScore != null ? painLabel(painScore) : { text: '', color: 'default', hex: '#d9d9d9' };

  // ── แรกรับผู้คลอด ──
  const isMaternity = !!watched?.is_maternity;
  const membraneRuptured = watched?.membrane_status === 'srom' || watched?.membrane_status === 'arom';
  const dilation = watched?.cervical_dilation as number | undefined;
  const station = watched?.fetal_station as number | undefined;
  const fhs = watched?.fetal_heart_sound as number | undefined;
  const fhsInfo = fhs != null && fhs > 0 ? fhsLabel(fhs) : null;

  /** ปุ่มลัดสำหรับช่องที่พยาบาลกรอกค่าเดิมซ้ำๆ */
  const setField = (field: string, value: string) => form.setFieldValue(field, value);

  const save = async (values: Record<string, unknown>, listIdNow?: number | null): Promise<boolean> => {
    setSaving(true);
    try {
      const headers = getHeaders();
      const num = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));
      const joinTags = (v: unknown) =>
        Array.isArray(v) ? v.join(', ') || null : (v as string) || null;
      const date = (v: unknown) => (v ? dayjs(v as string).format('YYYY-MM-DD') : null);
      const datetime = (v: unknown) => (v ? dayjs(v as string).format('YYYY-MM-DD HH:mm:ss') : null);

      const payload: Record<string, unknown> = {
        ...values,
        an,
        admission_list_id: listIdNow ?? admissionListId ?? patient?.admission_list_id ?? null,
        ward_code: wardCode || patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: wardName || patient?.ward_name || patient?.wardName || getUserProfile()?.ward_name || '',
        id: getUserProfile()?.id || null,
        staff_id: String(getUserProfile()?.id || ''),
        record_datetime: values.record_datetime
          ? dayjs(values.record_datetime as string).format('YYYY-MM-DD HH:mm:ss')
          : dayjs().format('YYYY-MM-DD HH:mm:ss'),
        vital_t: num(values.vital_t),
        vital_p: num(values.vital_p),
        vital_r: num(values.vital_r),
        vital_o2sat: num(String(values.vital_o2sat ?? '').replace('%', '')),
        weight: num(values.weight),
        height: num(values.height),
        bmi: num(values.bmi),
        pain_score: num(values.pain_score),
        // ช่อง mode="tags" คืนค่าเป็น array — เก็บเป็นข้อความคั่นจุลภาคให้ตรงกับชนิดคอลัมน์
        devices: joinTags(values.devices),
        skin_condition: joinTags(values.skin_condition),
        orientation_given: joinTags(values.orientation_given),
        isolation_precaution: joinTags(values.isolation_precaution),
        discharge_plan_topics: joinTags(values.discharge_plan_topics),
        expected_los: num(values.expected_los),
        // ช่องขยายจะซ่อนเมื่อเปลี่ยนตัวเลือก แต่ antd ยังเก็บค่าไว้ จึงล้างให้ตรงกับที่เลือกจริง
        breathing_other: values.breathing === 'other' ? values.breathing_other ?? null : null,
        speech_other: values.speech === 'other' ? values.speech_other ?? null : null,
        edema_site: values.edema === 'present' ? values.edema_site ?? null : null,

        // ── ใบบันทึกการรวบรวมข้อมูลแรกรับ ──
        // ช่องรายละเอียดมีความหมายเฉพาะเมื่อตอบว่า "มี" — ตอบไม่มีแล้วต้องล้างของเดิมทิ้ง
        // ไม่งั้นจะเหลือข้อความค้างที่ขัดกับคำตอบ และคนอ่านทีหลังจะไม่รู้ว่าอันไหนจริง
        refer_from: values.admit_from === 'REFER' ? values.refer_from ?? null : null,
        surgery_detail: values.surgery_status === 'present' ? values.surgery_detail ?? null : null,
        substance_detail: values.substance_status === 'present' ? values.substance_detail ?? null : null,
        chronic_diseases: values.chronic_status === 'present' ? joinTags(values.chronic_diseases) : null,
        chronic_other: values.chronic_status === 'present' ? values.chronic_other ?? null : null,
        treatment_detail: values.treatment_status === 'present' ? values.treatment_detail ?? null : null,
        disability_detail: values.disability_status === 'present' ? values.disability_detail ?? null : null,
        environment_detail: values.environment_status === 'present' ? values.environment_detail ?? null : null,
        economic_detail: values.economic_status === 'present' ? values.economic_detail ?? null : null,
        social_other: values.social_role === 'other' ? values.social_other ?? null : null,
        // จำนวนผู้ที่ต้องรับผิดชอบถามเฉพาะกรณีเป็นหัวหน้าครอบครัว
        dependents_count: values.social_role === 'head' ? num(values.dependents_count) : null,

        // ── แรกรับผู้คลอด ──
        is_maternity: !!values.is_maternity,
        risk_factors: joinTags(values.risk_factors),
        lmp: date(values.lmp),
        edc: date(values.edc),
        labour_assess_datetime: datetime(values.labour_assess_datetime),
        // เวลาน้ำเดินมีความหมายเฉพาะเมื่อถุงน้ำคร่ำแตกแล้ว
        membrane_rupture_datetime:
          values.membrane_status === 'intact' ? null : datetime(values.membrane_rupture_datetime),
        amniotic_fluid: values.membrane_status === 'intact' ? null : values.amniotic_fluid ?? null,
        gravida: num(values.gravida),
        parity: num(values.parity),
        abortion: num(values.abortion),
        living_children: num(values.living_children),
        ga_weeks: num(values.ga_weeks),
        ga_days: num(values.ga_days),
        anc_visits: num(values.anc_visits),
        fundal_height: num(values.fundal_height),
        uc_duration: num(values.uc_duration),
        cervical_dilation: num(values.cervical_dilation),
        cervical_effacement: num(values.cervical_effacement),
        fetal_heart_sound: num(values.fetal_heart_sound),
        fetal_station: num(values.fetal_station),
      };

      /* น้ำหนัก/ส่วนสูงกรอกที่ขั้นลงทะเบียน — ใช้ค่านั้น (ว่างก็คงค่าเดิมของแบบบันทึกไว้) */
      if (lockedBody) {
        const w = body?.weight_kg ?? null;
        const h = body?.height_cm ?? null;
        if (w !== null) payload.weight = w;
        if (h !== null) payload.height = h;
        const pw = num(payload.weight), ph = num(payload.height);
        payload.bmi = pw && ph ? Math.round((pw / (ph / 100) ** 2) * 10) / 10 : payload.bmi;
      }

      Object.keys(payload).forEach(key => {
        if (payload[key] === undefined) payload[key] = null;
      });

      const response = await axios.post('/api/v1/nursing-records/admit', payload, { headers });
      if (response.data?.data) setExistingRecord(response.data.data);

      if (!embedded) {
        modal.success({
          title: 'บันทึกสำเร็จ',
          content: response.data?.message ?? 'บันทึกข้อมูลการรับผู้ป่วยเรียบร้อยแล้ว',
          okText: 'ตกลง',
          centered: true,
        });
      }
      return true;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      const detail = axios.isAxiosError(error)
        ? (error.response?.data as { message?: string })?.message
        : undefined;
      modal.error({
        title: `บันทึกไม่สำเร็จ${status ? ` (${status})` : ''}`,
        content: detail ?? 'เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง',
        okText: 'ตกลง',
        centered: true,
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onFinish = (values: Record<string, unknown>) => {
    void save(values);
  };

  /* ลิ้นชักสั่งบันทึก: ตรวจช่องก่อน แล้วบันทึก — คืน false ถ้ากรอกไม่ผ่านหรือบันทึกไม่สำเร็จ */
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = async opts => {
      let values: Record<string, unknown>;
      try {
        values = await form.validateFields();
      } catch {
        return false;
      }
      return save(values, opts?.admissionListId);
    };
    return () => {
      saveRef.current = null;
    };
  });

  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-';

  const headerItems: DescriptionsProps['items'] = [
    { key: 'hn', label: 'HN', children: patient?.hn || '-' },
    { key: 'an', label: 'AN', children: an },
    { key: 'bed', label: 'เตียง', children: patient?.bed || patient?.bedno || '-' },
    { key: 'ward', label: 'หอผู้ป่วย', children: patient?.ward_name || patient?.wardName || patient?.ward || '-' },
    { key: 'doctor', label: 'แพทย์', children: patient?.doctor_name || patient?.doctorName || patient?.incharge_doctor || '-' },
    { key: 'admit', label: 'วันที่รับไว้', children: formattedAdmitDate },
  ];

  return (
    <Form
      form={form}
      /* มือถือ: ตัวเลือกแบบปุ่มเรียง (Segmented) ตัดเป็นแถวละ 2 ปุ่ม ไม่อัด 4 ปุ่มจนชื่อถูกตัด ("Wheelchai") */
      className={`admit-form max-sm:[&_.ant-segmented-group]:flex-wrap! max-sm:[&_.ant-segmented-item]:min-w-[calc(50%-2px)]!${
        /* ในลิ้นชักการ์ดแคบกว่าหน้าเต็ม — ให้ปุ่มขึ้นแถวใหม่แทนการตัดชื่อ */
        embedded ? ' [&_.ant-segmented-group]:flex-wrap! sm:[&_.ant-segmented-item]:min-w-max!' : ''
      }`}
      layout="vertical"
      onFinish={onFinish}
      onValuesChange={onDirty ? () => onDirty() : undefined}
      requiredMark={false}
    >
      {/*
        antd ไม่มี token สำหรับความหนาของ label จึงกำหนดด้วย CSS
        และจำกัดขอบเขตไว้ที่ฟอร์มนี้ ไม่ให้กระทบฟอร์มอื่นทั้งระบบ
      */}
      <style>{`
        .admit-form .ant-form-item-label > label { font-weight: 600; }
        /* ระยะห่างค่าเริ่มต้นของ antd (24px ใต้ทุกช่อง) ทำให้แบบบันทึกยาวเกินจำเป็น */
        .admit-form .ant-form-item { margin-bottom: 12px; }
        .admit-form .ant-form-item-vertical .ant-form-item-label { padding-bottom: 4px; }
      `}</style>

      {/* ── หัวเรื่อง + ข้อมูลผู้ป่วย (ในลิ้นชักมีแถบผู้ป่วยอยู่แล้ว) ── */}
      {!embedded && (
      <Card
        size="small"
        variant="borderless"
        style={{ background: `linear-gradient(90deg, ${BRAND}, #00897b)`, marginBottom: 16 }}
        styles={{ body: { padding: '12px 16px' } }}
      >
        <Flex align="center" justify="space-between" gap={16} wrap>
          <Space size={12} align="center">
            <Avatar size={40} shape="square" style={{ background: 'rgba(255,255,255,.2)' }} icon={<PiClipboardTextBold />} />
            <div>
              <Title level={5} style={{ color: '#fff', margin: 0 }}>
                แบบบันทึกการรับผู้ป่วย
              </Title>
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: 600 }}>{patientName}</Text>
            </div>
          </Space>
        </Flex>

        <Divider style={{ margin: '10px 0', borderColor: 'rgba(255,255,255,.25)' }} />

        <Descriptions
          size="small"
          column={{ xs: 1, sm: 2, md: 3, lg: 6 }}
          items={headerItems}
          styles={{
            label: { color: 'rgba(255,255,255,.65)', fontSize: 12 },
            content: { color: '#fff', fontSize: 12, fontWeight: 500 },
          }}
        />
      </Card>
      )}

      {loading ? (
        <Card>
          <Skeleton active paragraph={{ rows: 8 }} />
        </Card>
      ) : (
        <Row gutter={[12, 12]}>
          {/* ── แถวบน: ข้อมูลการรับเข้า คู่กับสัญญาณชีพ ── */}
          <Col {...halfCol}>
            <Flex vertical gap={12}>
              <SectionCard icon={<PiClipboardTextBold />} id={sectionDomId('admit')} title="ข้อมูลการรับเข้า" accentColor={BRAND}>
                <Row gutter={12}>
                  <Col {...(embedded ? { xs: 24, sm: 8, xl: 6 } : { xs: 24, sm: 8 })}>
                    <Form.Item label="รับจาก" name="admit_from">
                      <Select placeholder="เลือก" allowClear>
                        <Option value="ER">ER</Option>
                        <Option value="OPD">OPD</Option>
                        <Option value="OR">OR</Option>
                        <Option value="ICU">ICU</Option>
                        <Option value="WARD">Ward อื่น</Option>
                        <Option value="REFER">Refer</Option>
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col {...(embedded ? { xs: 24, sm: 16, xl: 12 } : { xs: 24, sm: 16 })}>
                    <Form.Item label="วิธีการมา" name="admit_method">
                      <Seg
                        block
                        options={segOptions(ADMIT_METHODS, watched?.admit_method as string)}
                        style={segStyle(ADMIT_METHODS, watched?.admit_method as string)}
                      />
                    </Form.Item>
                  </Col>
                  {/* ในลิ้นชักวางท้ายแถวเดียวกับวิธีการมา ชื่อช่องจึงต้องสั้น — ความหมายเต็มอยู่ใน tooltip */}
                  <Col {...(embedded ? { xs: 24, xl: 6 } : { span: 24 })}>
                    <Form.Item
                      label="กลับมาภายใน 28 วัน (โรคเดิม)"
                      name="readmit_28_days"
                      tooltip="รับเข้าภายหลังจำหน่ายไม่เกิน 28 วันด้วยโรคเดิม — ใช้เฝ้าระวังการกลับมานอนซ้ำ"
                    >
                      <Seg
                        block
                        options={segOptions(YESNO_STATES, watched?.readmit_28_days as string)}
                        style={segStyle(YESNO_STATES, watched?.readmit_28_days as string)}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                {/* ช่องต้นทางเปิดเฉพาะเมื่อเลือก Refer จะได้ไม่ต้องอ่านช่องที่ไม่เกี่ยว */}
                {watched?.admit_from === 'REFER' && (
                  <Form.Item label="Refer จาก (สถานพยาบาลต้นทาง)" name="refer_from">
                    <Input placeholder="ระบุชื่อโรงพยาบาล/สถานพยาบาล" />
                  </Form.Item>
                )}
                <Row gutter={12}>
                  <Col {...pair}>
                    <Form.Item label="สาเหตุการรับเข้า" name="admit_reason">
                      <Input placeholder="ระบุสาเหตุ" />
                    </Form.Item>
                  </Col>
                  <Col {...pair}>
                    <Form.Item label="Chief Complaint" name="chief_complaint">
                      <TextArea rows={1} placeholder="อาการสำคัญ" autoSize={{ minRows: 1, maxRows: 4 }} />
                    </Form.Item>
                  </Col>
                  <Col {...pair}>
                    <Form.Item label="Present Illness" name="present_illness">
                      <TextArea rows={2} placeholder="ประวัติเจ็บป่วยปัจจุบัน" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                  <Col {...pair}>
                    <Form.Item
                      label="อาการแรกรับ"
                      name="initial_symptoms"
                      tooltip="อาการที่พบเมื่อผู้ป่วยมาถึงหอผู้ป่วย คนละช่องกับอาการสำคัญที่พามาโรงพยาบาล"
                    >
                      <TextArea rows={2} placeholder="อาการที่ประเมินได้เมื่อแรกรับ" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                </Row>
                <Row gutter={12}>
                  <Col {...trio}>
                    <Form.Item label="Past Illness" name="past_illness">
                      <TextArea rows={1} placeholder="โรคประจำตัว / ประวัติผ่าตัด" autoSize={{ minRows: 1, maxRows: 4 }} />
                    </Form.Item>
                  </Col>
                  <Col {...(embedded ? { xs: 24, md: 8 } : { span: 12 })}>
                    <Form.Item
                      label={
                        <Space size={6}>
                          แพ้ยา / อาหาร
                          <Button
                            type="link"
                            size="small"
                            style={{ padding: 0, height: 'auto', fontSize: 11 }}
                            onClick={() => setField('allergies', 'ปฏิเสธการแพ้ยาและอาหาร')}
                          >
                            ปฏิเสธการแพ้
                          </Button>
                        </Space>
                      }
                      name="allergies"
                    >
                      <Input placeholder="ระบุยา/อาหารที่แพ้" />
                    </Form.Item>
                  </Col>
                  <Col {...(embedded ? { xs: 24, md: 8 } : { span: 12 })}>
                    <Form.Item
                      label={
                        <Space size={6}>
                          ยาที่ใช้ปัจจุบัน
                          <Button
                            type="link"
                            size="small"
                            style={{ padding: 0, height: 'auto', fontSize: 11 }}
                            onClick={() => setField('current_medications', 'ไม่มี')}
                          >
                            ไม่มี
                          </Button>
                        </Space>
                      }
                      name="current_medications"
                    >
                      <Input placeholder="ระบุยาที่ใช้อยู่" />
                    </Form.Item>
                  </Col>
                </Row>
              </SectionCard>
            </Flex>
          </Col>
          <Col {...halfCol}>
            <Flex vertical gap={12}>
              <SectionCard
                icon={<PiHeartbeatBold />}
                id={sectionDomId('initial')} title="การประเมินแรกรับ (Initial Assessment)"
                accentColor="#ef4444"
              >
                <Card
                  size="small"
                  type="inner"
                  title={
                    <Text strong style={{ color: '#cf1322', fontSize: 12, letterSpacing: 1 }}>
                      VITAL SIGNS
                    </Text>
                  }
                  style={{ marginBottom: 12 }}
                  styles={{
                    header: {
                      background: 'linear-gradient(90deg, #ffccc7, #fff1f0)',
                      borderBottom: '1px solid #ffa39e',
                      minHeight: 34,
                    },
                  }}
                >
                  <Row gutter={[8, 8]}>
                    <Col xs={8} sm={5}>
                      <Form.Item label="T (°C)" name="vital_t" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="36.5" min={30} max={45} step={0.1} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col xs={8} sm={5}>
                      <Form.Item label="P (bpm)" name="vital_p" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="80" min={0} max={300} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col xs={8} sm={4}>
                      <Form.Item label="R (/min)" name="vital_r" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="20" min={0} max={99} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col xs={8} sm={5}>
                      <Form.Item label="BP (mmHg)" name="vital_bp" style={{ marginBottom: 0 }}>
                        <Input placeholder="120/80" inputMode="numeric" />
                      </Form.Item>
                    </Col>
                    <Col xs={8} sm={5}>
                      <Form.Item label="O2Sat (%)" name="vital_o2sat" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="98" min={0} max={100} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                  </Row>

                  {/* เตือนค่าที่อยู่นอกช่วงปกติ ให้ทวนก่อนบันทึก */}
                  {vitalWarnings.length > 0 && (
                    <Alert
                      type="warning"
                      showIcon
                      style={{ marginTop: 12 }}
                      title={
                        <Space size={[4, 4]} wrap>
                          {vitalWarnings.map(w => (
                            <Tag key={w} color="orange" style={{ margin: 0 }}>
                              {w}
                            </Tag>
                          ))}
                        </Space>
                      }
                    />
                  )}
                </Card>

                {/*
                  หน้าเต็มวางทีละแถว เพราะการ์ดกว้างครึ่งจอ "ขาดสารอาหาร" จะตกหล่นถ้าอยู่ครึ่งแถว
                  ในลิ้นชักการ์ดกว้างเต็มแถว ครึ่งแถวยังกว้างพอ จึงวางคู่กัน
                */}
                <Row gutter={12}>
                  <Col {...pair}>
                    <Form.Item label="ความรู้สึกตัว" name="consciousness">
                      <Seg
                        block
                        options={segOptions(CONSCIOUSNESS_LEVELS, watched?.consciousness as string)}
                        style={segStyle(CONSCIOUSNESS_LEVELS, watched?.consciousness as string)}
                      />
                    </Form.Item>
                  </Col>
                  <Col {...pair}>
                    <Form.Item label="Nutrition" name="nutrition_screening">
                      <Seg
                        block
                        options={segOptions(NUTRITION_LEVELS, watched?.nutrition_screening as string)}
                        style={segStyle(NUTRITION_LEVELS, watched?.nutrition_screening as string)}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={12} align="middle">
                <Col {...pair}>
                {/* Pain score ลากเลือกได้ต่อเนื่อง สีแถบไล่ตามระดับความปวด */}
                <Form.Item
                  label={
                    <Space size={6}>
                      Pain Score (0-10)
                      <Tag color={painInfo.color} style={{ margin: 0 }}>
                        {painScore != null ? `${painScore} · ${painInfo.text}` : 'ยังไม่ประเมิน'}
                      </Tag>
                    </Space>
                  }
                  name="pain_score"
                  style={{ marginBottom: 16, paddingInline: 4 }}
                >
                  <Slider
                    min={0}
                    max={10}
                    step={1}
                    marks={PAIN_MARKS}
                    tooltip={{ formatter: v => `${v} · ${painLabel(Number(v)).text}` }}
                    styles={{ track: { backgroundColor: painInfo.hex }, handle: { borderColor: painInfo.hex } }}
                  />
                </Form.Item>
                </Col>
                <Col {...pair}>

                <Card
                  size="small"
                  type="inner"
                  title={
                    <Text strong style={{ color: '#0958d9', fontSize: 12, letterSpacing: 1 }}>
                      BODY MEASUREMENT
                    </Text>
                  }
                  styles={{
                    header: {
                      background: 'linear-gradient(90deg, #bae0ff, #e6f4ff)',
                      borderBottom: '1px solid #91caff',
                      minHeight: 34,
                    },
                  }}
                >
                  {lockedBody ? (
                    /* กรอกที่ขั้นลงทะเบียนที่เดียว — แสดงให้เห็นค่าที่จะบันทึกลงแบบบันทึกนี้ */
                    <Flex align="center" gap={16} wrap>
                      {(() => {
                        const w = body?.weight_kg ?? (watched?.weight != null ? Number(watched.weight) : null);
                        const h = body?.height_cm ?? (watched?.height != null ? Number(watched.height) : null);
                        const b = w && h ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null;
                        const info = b ? bmiLabel(b) : null;
                        return (
                          <>
                            <Text>น้ำหนัก <Text strong>{w ?? '–'}</Text> กก.</Text>
                            <Text>ส่วนสูง <Text strong>{h ?? '–'}</Text> ซม.</Text>
                            <Text>
                              BMI <Text strong style={{ color: BRAND }}>{b ?? '–'}</Text>
                              {info && <Tag color={info.color} style={{ margin: '0 0 0 6px' }}>{info.text}</Tag>}
                            </Text>
                          </>
                        );
                      })()}
                      <Text type="secondary" style={{ fontSize: 12 }}>แก้ได้ที่ขั้น &quot;ลงทะเบียนรับเข้า&quot;</Text>
                    </Flex>
                  ) : (
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label="น้ำหนัก (kg)" name="weight" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="60" min={0} max={400} step={0.1} onChange={calculateBMI} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="ส่วนสูง (cm)" name="height" style={{ marginBottom: 0 }}>
                        <InputNumber placeholder="165" min={0} max={250} step={0.5} onChange={calculateBMI} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        label={
                          <Space size={6}>
                            BMI
                            {bmiInfo && (
                              <Tag color={bmiInfo.color} style={{ margin: 0 }}>
                                {bmiInfo.text}
                              </Tag>
                            )}
                          </Space>
                        }
                        name="bmi"
                        style={{ marginBottom: 0 }}
                      >
                        <Input readOnly placeholder="คำนวณอัตโนมัติ" style={{ fontWeight: 700, color: BRAND }} />
                      </Form.Item>
                    </Col>
                  </Row>
                  )}
                </Card>
                </Col>
                </Row>
              </SectionCard>
            </Flex>
          </Col>

          {/* ── ประวัติการเจ็บป่วยในอดีต ตามใบบันทึกการรวบรวมข้อมูลแรกรับ ──
              ทุกข้อเป็นคู่ "ไม่มี/มี" ช่องระบุจึงโผล่เฉพาะเมื่อตอบว่ามี */}
          <Col span={24}>
            <SectionCard icon={<PiClipboardTextBold />} id={sectionDomId('history')} title="ประวัติการเจ็บป่วยในอดีต" accentColor="#b45309">
              <Row gutter={12}>
                <Col {...(embedded ? { xs: 24, md: 8 } : { xs: 24, xl: 8 })}>
                  <Form.Item label="ประวัติการแพ้ยา / อาหาร" name="allergy_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.allergy_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.allergy_status as string)}
                    />
                  </Form.Item>
                  {watched?.allergy_status === 'present' && (
                    <p className="text-xs text-gray-400 -mt-2 mb-3">
                      ระบุยา/อาหารที่แพ้ในช่อง &quot;แพ้ยา / อาหาร&quot; ของการ์ดข้อมูลการรับเข้า
                    </p>
                  )}
                </Col>
                <Col {...(embedded ? { xs: 24, md: 8 } : { xs: 24, xl: 8 })}>
                  <Form.Item label="ประวัติการผ่าตัด" name="surgery_status">
                    <Seg
                      block
                      options={segOptions(EVER_STATES, watched?.surgery_status as string)}
                      style={segStyle(EVER_STATES, watched?.surgery_status as string)}
                    />
                  </Form.Item>
                  {watched?.surgery_status === 'present' && (
                    <Form.Item label="ระบุการผ่าตัด" name="surgery_detail">
                      <Input placeholder="ชนิดการผ่าตัด / ปีที่ผ่าตัด" />
                    </Form.Item>
                  )}
                </Col>
                <Col {...(embedded ? { xs: 24, md: 8 } : { xs: 24, xl: 8 })}>
                  <Form.Item label="ประวัติการติดยา / สารเสพติด" name="substance_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.substance_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.substance_status as string)}
                    />
                  </Form.Item>
                  {watched?.substance_status === 'present' && (
                    <Form.Item label="ระบุสารเสพติด" name="substance_detail">
                      <Input placeholder="ชนิด / ระยะเวลาที่ใช้" />
                    </Form.Item>
                  )}
                </Col>
                <Col {...(embedded ? { xs: 24, md: 12 } : { xs: 24, xl: 12 })}>
                  <Form.Item label="โรคประจำตัว" name="chronic_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.chronic_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.chronic_status as string)}
                    />
                  </Form.Item>
                  {watched?.chronic_status === 'present' && (
                    <Row gutter={12}>
                      <Col xs={24} sm={14}>
                        <Form.Item label="เลือกโรคประจำตัว" name="chronic_diseases">
                          <Select
                            mode="multiple"
                            allowClear
                            placeholder="เลือกได้มากกว่าหนึ่งข้อ"
                            options={[
                              { value: 'DM', label: 'DM (เบาหวาน)' },
                              { value: 'HT', label: 'HT (ความดันโลหิตสูง)' },
                              { value: 'COPD', label: 'COPD' },
                              { value: 'CVA', label: 'CVA (หลอดเลือดสมอง)' },
                              { value: 'Heart', label: 'Heart (โรคหัวใจ)' },
                            ]}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={10}>
                        <Form.Item label="อื่นๆ (ระบุ)" name="chronic_other">
                          <Input placeholder="โรคที่ไม่อยู่ในรายการ" />
                        </Form.Item>
                      </Col>
                    </Row>
                  )}
                </Col>
                <Col {...(embedded ? { xs: 24, md: 12 } : { xs: 24, xl: 12 })}>
                  <Form.Item label="ประวัติการรักษา" name="treatment_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.treatment_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.treatment_status as string)}
                    />
                  </Form.Item>
                  {watched?.treatment_status === 'present' && (
                    <Form.Item label="ระบุการรักษาที่ได้รับ" name="treatment_detail">
                      <Input placeholder="สถานที่รักษา / การรักษาที่ได้รับมาก่อน" />
                    </Form.Item>
                  )}
                </Col>
              </Row>
            </SectionCard>
          </Col>

          {/* ── ข้อมูลทั่วไป / สถานภาพทางสังคม ตามใบบันทึกการรวบรวมข้อมูลแรกรับ ── */}
          <Col span={24}>
            <SectionCard icon={<PiUsersFourBold />} id={sectionDomId('social')} title="ข้อมูลทั่วไป / สถานภาพทางสังคม" accentColor="#0e7490">
              {/* สถานภาพสมรส ศาสนา อาชีพ สิทธิการรักษา ไม่ได้อยู่ที่นี่
                  เพราะทะเบียนผู้ป่วยใน HIS เก็บไว้อยู่แล้ว การให้พิมพ์ซ้ำเสี่ยงได้ค่าที่ขัดกันเอง */}
              <Row gutter={12}>
                <Col xs={24} xl={12}>
                  <Form.Item label="สถานภาพทางสังคม" name="social_role">
                    <Seg
                      block
                      options={segOptions(SOCIAL_ROLES, watched?.social_role as string)}
                      style={segStyle(SOCIAL_ROLES, watched?.social_role as string)}
                    />
                  </Form.Item>
                  {/* จำนวนคนที่ต้องรับผิดชอบถามเฉพาะหัวหน้าครอบครัว ตามที่ฟอร์มกระดาษวางช่องไว้ */}
                  {watched?.social_role === 'head' && (
                    <Form.Item label="จำนวนสมาชิกที่ต้องรับผิดชอบ (คน)" name="dependents_count">
                      <InputNumber min={0} max={50} style={{ width: '100%' }} placeholder="จำนวนคน" />
                    </Form.Item>
                  )}
                  {watched?.social_role === 'other' && (
                    <Form.Item label="ระบุ (นักเรียน / สงฆ์ / อื่นๆ)" name="social_other">
                      <Input placeholder="ระบุสถานภาพ" />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} sm={12} xl={6}>
                  <Form.Item label="ลักษณะครอบครัว — ที่อยู่อาศัย" name="family_housing">
                    <Seg
                      block
                      options={segOptions(HOUSING_STATES, watched?.family_housing as string)}
                      style={segStyle(HOUSING_STATES, watched?.family_housing as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                  <Form.Item label="ลักษณะครอบครัว — ผู้ดูแล" name="caregiver_status">
                    <Seg
                      block
                      options={segOptions(CAREGIVER_STATES, watched?.caregiver_status as string)}
                      style={segStyle(CAREGIVER_STATES, watched?.caregiver_status as string)}
                    />
                  </Form.Item>
                </Col>

                <Col xs={24} xl={8}>
                  <Form.Item label="ความพิการที่พบ" name="disability_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.disability_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.disability_status as string)}
                    />
                  </Form.Item>
                  {watched?.disability_status === 'present' && (
                    <Form.Item label="ระบุความพิการ" name="disability_detail">
                      <Input placeholder="ลักษณะความพิการ" />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} xl={8}>
                  <Form.Item
                    label="สภาพแวดล้อมที่มีผลต่อการเจ็บป่วยครั้งนี้"
                    name="environment_status"
                  >
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.environment_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.environment_status as string)}
                    />
                  </Form.Item>
                  {watched?.environment_status === 'present' && (
                    <Form.Item label="ระบุสภาพแวดล้อม" name="environment_detail">
                      <Input placeholder="เช่น ที่ทำงาน ฝุ่น สารเคมี" />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} xl={8}>
                  <Form.Item label="ปัญหาทางด้านเศรษฐกิจ" name="economic_status">
                    <Seg
                      block
                      options={segOptions(PRESENCE_STATES, watched?.economic_status as string)}
                      style={segStyle(PRESENCE_STATES, watched?.economic_status as string)}
                    />
                  </Form.Item>
                  {watched?.economic_status === 'present' && (
                    <Form.Item label="ระบุปัญหา" name="economic_detail">
                      <Input placeholder="ลักษณะปัญหาทางเศรษฐกิจ" />
                    </Form.Item>
                  )}
                </Col>

                <Col xs={24} xl={8}>
                  <Form.Item
                    label="จิตวิญญาณ / ความเชื่อ / สิ่งยึดเหนี่ยวจิตใจ"
                    name="spiritual_belief"
                  >
                    <Input placeholder="สิ่งยึดเหนี่ยวจิตใจของผู้ป่วยและครอบครัว" />
                  </Form.Item>
                </Col>
                <Col xs={24} xl={10}>
                  <Form.Item label="ที่อยู่ที่สามารถติดต่อได้" name="contact_address">
                    <Input placeholder="ที่อยู่สำหรับติดต่อกลับ" />
                  </Form.Item>
                </Col>
                <Col xs={24} xl={6}>
                  <Form.Item label="โทรศัพท์" name="contact_phone">
                    <Input placeholder="เบอร์ติดต่อ" />
                  </Form.Item>
                </Col>
              </Row>
            </SectionCard>
          </Col>

          {/* ── เต็มความกว้าง: ช่องตัวเลือกเยอะ ต้องการพื้นที่แนวนอน ── */}
          <Col span={24}>
            {/* หัวข้อตามแบบฟอร์ม "สภาพร่างกายผู้ป่วยแรกรับ" — เต็มความกว้างเพราะแต่ละช่องมีตัวเลือกหลายข้อ */}
            <SectionCard icon={<PiUserBold />} id={sectionDomId('physical')} title="สภาพร่างกายแรกรับ" accentColor="#7c3aed">
              <Row gutter={12}>
                <Col xs={24} sm={12} xl={5}>
                  <Form.Item label="ลักษณะทั่วไป" name="general_appearance">
                    <Select placeholder="เลือก" allowClear>
                      <Option value="good">ดี</Option>
                      <Option value="fair">พอใช้</Option>
                      <Option value="poor">ไม่ดี</Option>
                      <Option value="critical">วิกฤต</Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} xl={5}>
                  <Form.Item label="การเคลื่อนไหว" name="mobility">
                    <Select placeholder="เลือก" allowClear>
                      <Option value="independent">ทำเอง</Option>
                      <Option value="assist">มีผู้ช่วย</Option>
                      <Option value="bedridden">ติดเตียง</Option>
                      <Option value="wheelchair">รถเข็น</Option>
                    </Select>
                  </Form.Item>
                </Col>
                <Col xs={24} xl={14}>
                  <Form.Item label="การหายใจ" name="breathing">
                    <Seg
                      block
                      options={segOptions(BREATHING_LEVELS, watched?.breathing as string)}
                      style={segStyle(BREATHING_LEVELS, watched?.breathing as string)}
                    />
                  </Form.Item>
                </Col>
              </Row>

              {/* ช่องระบุจะโผล่เฉพาะตอนเลือก "อื่นๆ" เพื่อไม่ให้ฟอร์มรกโดยไม่จำเป็น */}
              {watched?.breathing === 'other' && (
                <Row gutter={12}>
                  <Col xs={24} xl={{ span: 14, offset: 10 }}>
                    <Form.Item label="ระบุลักษณะการหายใจ" name="breathing_other">
                      <Input placeholder="ระบุ" />
                    </Form.Item>
                  </Col>
                </Row>
              )}

              <Row gutter={12}>
                <Col xs={24} xl={16}>
                  <Form.Item label="การไหลเวียนโลหิต / สีผิว" name="circulation">
                    <Seg
                      block
                      options={segOptions(CIRCULATION_LEVELS, watched?.circulation as string)}
                      style={segStyle(CIRCULATION_LEVELS, watched?.circulation as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={watched?.edema === 'present' ? 8 : 24} xl={8}>
                  <Form.Item label="อาการบวม" name="edema">
                    <Seg
                      block
                      options={segOptions(EDEMA_STATES, watched?.edema as string)}
                      style={segStyle(EDEMA_STATES, watched?.edema as string)}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={12}>
                {watched?.edema === 'present' && (
                  <Col xs={24} xl={8}>
                    <Form.Item label="บวมบริเวณ" name="edema_site" style={{ marginBottom: 0 }}>
                      <Input placeholder="เช่น ขาทั้งสองข้าง, หน้าท้อง" />
                    </Form.Item>
                  </Col>
                )}
                <Col xs={24} xl={watched?.edema === 'present' ? 16 : 24}>
                  <Form.Item label="ผิวหนัง" name="skin_condition" style={{ marginBottom: 0 }}>
                    <Select mode="tags" placeholder="เลือกได้มากกว่า 1 ข้อ หรือพิมพ์เพิ่ม" allowClear>
                      <Option value="ปกติ">ปกติ</Option>
                      <Option value="หนังแตก">หนังแตก</Option>
                      <Option value="เขียวช้ำ">เขียวช้ำ</Option>
                      <Option value="ผื่นแดง">ผื่นแดง</Option>
                      <Option value="ผื่นคัน">ผื่นคัน</Option>
                      <Option value="เหลือง">เหลือง</Option>
                      <Option value="มีแผล">มีแผล</Option>
                      <Option value="บวม">บวม</Option>
                    </Select>
                  </Form.Item>
                </Col>
              </Row>
            </SectionCard>
          </Col>
          <Col span={24}>
            <SectionCard
              icon={<PiChatCircleTextBold />}
              id={sectionDomId('communication')} title="การติดต่อสื่อสาร / สภาพจิตใจแรกรับ"
              accentColor="#db2777"
            >
              {/* หู · ตา อยู่แถวเดียวกันได้เมื่อการ์ดเต็มความกว้าง */}
              <Row gutter={12}>
                <Col xs={24} sm={14} xl={7}>
                  <Form.Item label="หู — การได้ยิน" name="hearing">
                    <Seg
                      block
                      options={segOptions(HEARING_LEVELS, watched?.hearing as string)}
                      style={segStyle(HEARING_LEVELS, watched?.hearing as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={10} xl={5}>
                  <Form.Item label="อุปกรณ์ช่วยฟัง" name="hearing_aid">
                    <Seg
                      block
                      options={segOptions(HEARING_AID_STATES, watched?.hearing_aid as string)}
                      style={segStyle(HEARING_AID_STATES, watched?.hearing_aid as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={14} xl={7}>
                  <Form.Item label="ตา — การมองเห็น" name="vision">
                    <Seg
                      block
                      options={segOptions(VISION_LEVELS, watched?.vision as string)}
                      style={segStyle(VISION_LEVELS, watched?.vision as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={10} xl={5}>
                  <Form.Item label="แว่นตา" name="eyeglasses">
                    <Seg
                      block
                      options={segOptions(EYEGLASSES_STATES, watched?.eyeglasses as string)}
                      style={segStyle(EYEGLASSES_STATES, watched?.eyeglasses as string)}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={12}>
                <Col xs={24} xl={watched?.speech === 'other' ? 8 : 12}>
                  <Form.Item label="การพูด" name="speech">
                    <Seg
                      block
                      options={segOptions(SPEECH_LEVELS, watched?.speech as string)}
                      style={segStyle(SPEECH_LEVELS, watched?.speech as string)}
                    />
                  </Form.Item>
                </Col>
                {watched?.speech === 'other' && (
                  <Col xs={24} xl={4}>
                    <Form.Item label="ระบุลักษณะการพูด" name="speech_other">
                      <Input placeholder="ระบุ" />
                    </Form.Item>
                  </Col>
                )}
                <Col xs={24} xl={12}>
                  <Form.Item label="ความสามารถในการทำกิจวัตรประจำวัน (ADL)" name="adl_level">
                    <Seg
                      block
                      options={segOptions(ADL_LEVELS, watched?.adl_level as string)}
                      style={segStyle(ADL_LEVELS, watched?.adl_level as string)}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Divider style={{ margin: '4px 0 12px' }} titlePlacement="start" plain>
                <Text strong style={{ fontSize: 12, color: '#db2777' }}>
                  <PiBrainBold style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  สภาพจิตใจแรกรับ
                </Text>
              </Divider>

              <Row gutter={12}>
                <Col xs={24} xl={16}>
                  <Form.Item label="อารมณ์ที่แสดงออก" name="emotional_state" style={{ marginBottom: 0 }}>
                    <Seg
                      block
                      options={segOptions(EMOTIONAL_STATES, watched?.emotional_state as string)}
                      style={segStyle(EMOTIONAL_STATES, watched?.emotional_state as string)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} xl={8}>
                  <Form.Item
                    label="พฤติกรรมที่แสดงออก / สิ่งที่วิตกกังวล"
                    name="emotional_note"
                    style={{ marginBottom: 0 }}
                  >
                    <TextArea
                      placeholder="บรรยายการแสดงออกทางพฤติกรรม อารมณ์ และสิ่งที่ผู้ป่วยวิตกกังวล"
                      autoSize={{ minRows: 1, maxRows: 5 }}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </SectionCard>
          </Col>

          {/*
            เกณฑ์ตรวจประเมินคุณภาพการบันทึกทางการพยาบาลห้องคลอด
            การ์ดนี้ครอบคลุมเฉพาะข้อ 1 (ประวัติ/ANC/ความเสี่ยง/ตรวจร่างกาย)
            และข้อ 2 เฉพาะการประเมินครั้งแรกตอนรับเข้า
            ส่วนข้อ 3–8 เป็นบันทึกระหว่างและหลังคลอด อยู่คนละใบ
          */}
          <Col span={24}>
            <SectionCard
              icon={<PiBabyBold />}
              id={sectionDomId('maternity')} title="บันทึกข้อมูลแรกรับผู้คลอด"
              accentColor="#e11d48"
              extra={
                <Form.Item name="is_maternity" valuePropName="checked" noStyle>
                  <Switch checkedChildren="ผู้คลอด" unCheckedChildren="ไม่ใช่ผู้คลอด" />
                </Form.Item>
              }
            >
              {!isMaternity ? (
                <Text type="secondary" style={{ fontSize: 12 }}>
                  <PiGenderFemaleBold style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  เปิดสวิตช์มุมขวาบนเมื่อผู้ป่วยรายนี้เป็นผู้คลอด
                  เพื่อบันทึกประวัติทางสูติกรรมและการประเมินระยะรอคลอด
                </Text>
              ) : (
                <div className="flex flex-col gap-3">
                  {/* ── 1. ประวัติทางสูติกรรม ── */}
                  <MatPanel n={1} icon={<PiGenderFemaleBold />} title="ประวัติทางสูติกรรม" hint="G ตั้งครรภ์ · P คลอด · A แท้ง · L บุตรมีชีวิต">
                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <div className="lg:col-span-4">
                        <div className="mb-2 text-sm">G P A L</div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {([['gravida', 'G'], ['parity', 'P'], ['abortion', 'A'], ['living_children', 'L']] as const).map(([name, l]) => (
                            <Form.Item key={name} name={name} className="mb-3!">
                              <InputNumber min={0} max={20} prefix={<span className="font-bold text-rose-600">{l}</span>} className="w-full!" aria-label={l} />
                            </Form.Item>
                          ))}
                        </div>
                      </div>
                      <Form.Item label="LMP (ประจำเดือนครั้งสุดท้าย)" name="lmp" className="lg:col-span-3">
                        <DatePicker format="DD/MM/YYYY" className="w-full" placeholder="เลือกวันที่" onChange={calculateGA} />
                      </Form.Item>
                      <Form.Item label="EDC (กำหนดคลอด)" name="edc" className="lg:col-span-3">
                        <DatePicker format="DD/MM/YYYY" className="w-full" placeholder="เลือกวันที่" />
                      </Form.Item>
                      <div className="lg:col-span-2">
                        <div className="mb-2 text-sm">GA</div>
                        <Space.Compact className="w-full">
                          <Form.Item name="ga_weeks" noStyle>
                            <InputNumber min={0} max={45} className="w-full!" suffix="wk" aria-label="GA สัปดาห์" />
                          </Form.Item>
                          <Form.Item name="ga_days" noStyle>
                            <InputNumber min={0} max={6} className="w-full!" suffix="d" aria-label="GA วัน" />
                          </Form.Item>
                        </Space.Compact>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item label="ฝากครรภ์ที่ (ANC)" name="anc_place" className="lg:col-span-8">
                        <Input placeholder="ระบุสถานพยาบาล หรือ 'ไม่ได้ฝากครรภ์'" />
                      </Form.Item>
                      <Form.Item label="จำนวนครั้งที่ฝากครรภ์" name="anc_visits" className="lg:col-span-4">
                        <InputNumber min={0} max={40} className="w-full!" suffix="ครั้ง" />
                      </Form.Item>
                    </div>

                    <Form.Item label="ประวัติการคลอดครั้งก่อน" name="previous_delivery">
                      <ChipMulti options={PREVIOUS_DELIVERY_OPTIONS} />
                    </Form.Item>
                    <Form.Item label="ความเสี่ยงที่ต้องเฝ้าระวัง (Risk monitoring)" name="risk_factors">
                      <ChipMulti options={MATERNAL_RISK_OPTIONS} tone="orange" />
                    </Form.Item>
                    <Form.Item
                      label={<NoneLabel text="ภาวะแทรกซ้อนขณะตั้งครรภ์ (Complication)" onNone={() => setField('pregnancy_complication', 'ไม่มี')} />}
                      name="pregnancy_complication"
                      className="mb-0!"
                    >
                      <Input placeholder="ระบุ หรือกด 'ไม่มี' — เกณฑ์กำหนดให้ต้องระบุเสมอ" />
                    </Form.Item>
                  </MatPanel>

                  {/* ── 2. ตรวจร่างกาย ── */}
                  <MatPanel n={2} icon={<PiStethoscopeBold />} title="การตรวจร่างกายโดยแพทย์หรือพยาบาล">
                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item label="ยอดมดลูก" name="fundal_height" className="lg:col-span-3">
                        <InputNumber min={0} max={60} step={0.5} className="w-full!" suffix="ซม." />
                      </Form.Item>
                      <Form.Item label="ท่าของทารก (Presentation)" name="fetal_presentation" className="lg:col-span-9">
                        <Seg
                          block
                          options={segOptions(PRESENTATION_LEVELS, watched?.fetal_presentation as string)}
                          style={segStyle(PRESENTATION_LEVELS, watched?.fetal_presentation as string)}
                        />
                      </Form.Item>
                    </div>
                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item label="ผลการตรวจร่างกาย" name="physical_exam_note" className="lg:col-span-8 lg:mb-0!">
                        <TextArea placeholder="บันทึกผลการตรวจร่างกายแรกรับ" autoSize={{ minRows: 1, maxRows: 5 }} />
                      </Form.Item>
                      <Form.Item
                        label={
                          <Space size={6}>
                            ผู้ตรวจร่างกาย
                            <Button type="link" size="small" style={{ padding: 0, height: 'auto', fontSize: 11 }}
                              onClick={() => setField('physical_exam_by', (getUserProfile()?.fullname || getUserProfile()?.name) || '')}>
                              ใช้ชื่อฉัน
                            </Button>
                          </Space>
                        }
                        name="physical_exam_by"
                        className="mb-0! lg:col-span-4"
                      >
                        <Input placeholder="ชื่อ-สกุล แพทย์ / พยาบาลผู้ตรวจ" />
                      </Form.Item>
                    </div>
                  </MatPanel>

                  {/* ── 3. ระยะรอคลอด ณ แรกรับ ── */}
                  <MatPanel n={3} icon={<PiWaveTriangleBold />} title="การประเมินระยะรอคลอด ณ แรกรับ" hint="Progress of labour">
                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item label="วันเวลาที่ประเมิน" name="labour_assess_datetime" className="lg:col-span-4">
                        <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" placeholder="เลือกวันเวลา" />
                      </Form.Item>
                      <Form.Item label="หดรัดตัวทุก" name="uc_interval" className="lg:col-span-4">
                        <Input placeholder="3-4" suffix="นาที" />
                      </Form.Item>
                      <Form.Item label="นาน" name="uc_duration" className="lg:col-span-4">
                        <InputNumber min={0} max={180} className="w-full!" suffix="วินาที" />
                      </Form.Item>
                    </div>
                    <Form.Item label="ความแรงการหดรัดตัว" name="uc_intensity">
                      <Seg block options={segOptions(UC_INTENSITY_LEVELS, watched?.uc_intensity as string)}
                        style={segStyle(UC_INTENSITY_LEVELS, watched?.uc_intensity as string)} />
                    </Form.Item>

                    <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
                      <Form.Item
                        label={<Space size={6}>ปากมดลูกเปิด (Dilatation)<Tag color="magenta" style={{ margin: 0 }}>{dilation != null ? `${dilation} ซม.` : 'ยังไม่ประเมิน'}</Tag></Space>}
                        name="cervical_dilation"
                        style={{ paddingInline: 4 }}
                      >
                        <Slider min={0} max={10} step={1} marks={DILATION_MARKS} />
                      </Form.Item>
                      <Form.Item
                        label={<Space size={6}>ระดับส่วนนำ (Station)<Tag color="magenta" style={{ margin: 0 }}>{station != null ? (station > 0 ? `+${station}` : String(station)) : 'ยังไม่ประเมิน'}</Tag></Space>}
                        name="fetal_station"
                        style={{ paddingInline: 4 }}
                      >
                        <Slider min={-5} max={5} step={1} marks={STATION_MARKS} />
                      </Form.Item>
                    </div>

                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item label="ความบาง (Effacement)" name="cervical_effacement" className="lg:col-span-3">
                        <InputNumber min={0} max={100} step={10} className="w-full!" suffix="%" />
                      </Form.Item>
                      <Form.Item label="ถุงน้ำคร่ำ (Membrane)" name="membrane_status" className="lg:col-span-9">
                        <Seg block options={segOptions(MEMBRANE_STATES, watched?.membrane_status as string)}
                          style={segStyle(MEMBRANE_STATES, watched?.membrane_status as string)} />
                      </Form.Item>
                    </div>

                    {/* สีน้ำคร่ำและเวลาน้ำเดินมีความหมายเฉพาะเมื่อถุงน้ำคร่ำแตกแล้ว */}
                    {membraneRuptured && (
                      <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                        <Form.Item label="เวลาน้ำเดิน" name="membrane_rupture_datetime" className="lg:col-span-4">
                          <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" placeholder="เลือกวันเวลา" />
                        </Form.Item>
                        <Form.Item label="ลักษณะน้ำคร่ำ" name="amniotic_fluid" className="lg:col-span-8">
                          <Seg block options={segOptions(AMNIOTIC_STATES, watched?.amniotic_fluid as string)}
                            style={segStyle(AMNIOTIC_STATES, watched?.amniotic_fluid as string)} />
                        </Form.Item>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-x-3 lg:grid-cols-12">
                      <Form.Item
                        label={<Space size={6}>FHS{fhsInfo && <Tag color={fhsInfo.color} style={{ margin: 0 }}>{fhsInfo.text}</Tag>}</Space>}
                        name="fetal_heart_sound"
                        className="lg:col-span-4"
                      >
                        <InputNumber placeholder="140" min={0} max={250} className="w-full!" suffix="ครั้ง/นาที" />
                      </Form.Item>
                      <Form.Item label="จังหวะการเต้น" name="fhs_regularity" className="lg:col-span-8">
                        <Seg block options={segOptions(FHS_REGULARITY, watched?.fhs_regularity as string)}
                          style={segStyle(FHS_REGULARITY, watched?.fhs_regularity as string)} />
                      </Form.Item>
                    </div>

                    <Form.Item
                      label="ภาวะแทรกซ้อนระยะรอคลอด"
                      name="labour_complication"
                      className="mb-0!"
                      extra={<span className="text-xs">เกณฑ์กำหนดให้ต้องระบุเสมอ — ไม่พบให้เลือก &quot;ไม่มี&quot;</span>}
                    >
                      <ChipText options={LABOUR_COMPLICATION_OPTIONS} tone="orange" exclusive="ไม่มี" />
                    </Form.Item>
                  </MatPanel>
                </div>
              )}
            </SectionCard>
          </Col>

          {/* ── แถวล่าง ── */}
          <Col {...halfCol}>
            <Flex vertical gap={12}>
              <SectionCard icon={<PiShieldWarningBold />} id={sectionDomId('risk')} title="ประเมินความเสี่ยง / อุปกรณ์ติดตัว" accentColor="#0891b2">
                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item label="ความเสี่ยงพลัดตกหกล้ม" name="fall_risk_screen">
                      <Seg
                        block
                        options={segOptions(RISK_LEVELS, watched?.fall_risk_screen as string)}
                        style={segStyle(RISK_LEVELS, watched?.fall_risk_screen as string)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="ความเสี่ยงแผลกดทับ" name="pressure_sore_screen">
                      <Seg
                        block
                        options={segOptions(RISK_LEVELS, watched?.pressure_sore_screen as string)}
                        style={segStyle(RISK_LEVELS, watched?.pressure_sore_screen as string)}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Row gutter={12}>
                <Col {...pair}>
                <Form.Item label="อุปกรณ์ที่ติดตัวมา" name="devices">
                  <Select mode="tags" placeholder="เลือกหรือพิมพ์เพิ่ม" allowClear>
                    <Option value="IV line">IV line</Option>
                    <Option value="NG tube">NG tube</Option>
                    <Option value="Foley catheter">Foley catheter</Option>
                    <Option value="O2 cannula">O2 cannula</Option>
                    <Option value="ET tube">ET tube</Option>
                    <Option value="Drain">Drain</Option>
                    <Option value="Wound dressing">Wound dressing</Option>
                  </Select>
                </Form.Item>
                </Col>
                <Col {...pair}>
                <Form.Item label="ของมีค่าที่นำมา / ฝากไว้" name="valuables">
                  <Input placeholder="ระบุ หรือ 'ไม่มี'" />
                </Form.Item>
                </Col>
                {/* หน้าเต็มแยกคนละบรรทัด เพราะ 4 ตัวเลือกของ "ดื่มสุรา" ยาวจนตกหล่นในการ์ดครึ่งจอ · ในลิ้นชักกว้างพอวางคู่ */}
                <Col {...pair}>
                <Form.Item label="สูบบุหรี่" name="smoking">
                  <Seg
                    block
                    options={segOptions(SMOKING_LEVELS, watched?.smoking as string)}
                    style={segStyle(SMOKING_LEVELS, watched?.smoking as string)}
                  />
                </Form.Item>
                </Col>
                <Col {...pair}>
                <Form.Item label="ดื่มสุรา" name="alcohol">
                  <Seg
                    block
                    options={segOptions(ALCOHOL_LEVELS, watched?.alcohol as string)}
                    style={segStyle(ALCOHOL_LEVELS, watched?.alcohol as string)}
                  />
                </Form.Item>
                </Col>
                </Row>
                <Form.Item label="การปฐมนิเทศแรกรับ" name="orientation_given">
                  <Select mode="tags" placeholder="เลือกหัวข้อที่แนะนำแล้ว" allowClear>
                    <Option value="แนะนำหอผู้ป่วย">แนะนำหอผู้ป่วย</Option>
                    <Option value="แนะนำทีมผู้ดูแล">แนะนำทีมผู้ดูแล</Option>
                    <Option value="สิทธิผู้ป่วย">สิทธิผู้ป่วย</Option>
                    <Option value="การใช้กริ่งเรียก">การใช้กริ่งเรียก</Option>
                    <Option value="ระเบียบการเยี่ยม">ระเบียบการเยี่ยม</Option>
                    <Option value="การป้องกันพลัดตกหกล้ม">การป้องกันพลัดตกหกล้ม</Option>
                  </Select>
                </Form.Item>
              </SectionCard>

              <SectionCard icon={<PiUsersFourBold />} id={sectionDomId('caregiver')} title="ผู้ดูแล / ญาติ" accentColor="#f59e0b">
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item label="ชื่อผู้ดูแล" name="caregiver_name">
                      <Input placeholder="ระบุชื่อ" />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item label="ความสัมพันธ์" name="caregiver_relation">
                      <Select placeholder="เลือก" allowClear>
                        <Option value="spouse">คู่สมรส</Option>
                        <Option value="parent">บิดา/มารดา</Option>
                        <Option value="child">บุตร</Option>
                        <Option value="sibling">พี่น้อง</Option>
                        <Option value="relative">ญาติ</Option>
                        <Option value="other">อื่นๆ</Option>
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item label="เบอร์โทร" name="caregiver_phone">
                      <Input placeholder="0xx-xxx-xxxx" inputMode="tel" />
                    </Form.Item>
                  </Col>
                </Row>
              </SectionCard>
            </Flex>
          </Col>
          <Col {...halfCol}>
            <Flex vertical gap={12}>
              <SectionCard
                icon={<PiNotePencilBold />}
                id={sectionDomId('plan')} title="การวินิจฉัยและแผนการรักษา/พยาบาล"
                accentColor="#6366f1"
              >
                <Row gutter={12}>
                  <Col span={12}>
                    <Form.Item label="สรุปการวินิจฉัยโรค" name="diagnosis_summary">
                      <TextArea placeholder="ระบุสรุปการวินิจฉัยโรคจากแพทย์" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item label="สรุปแผนการรักษา" name="treatment_summary">
                      <TextArea placeholder="ระบุสรุปแผนการรักษาของแพทย์" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                </Row>
                <Row gutter={12}>
                  <Col span={12}>
                    <Form.Item label="ข้อวินิจฉัยทางการพยาบาล" name="nursing_diagnosis">
                      <TextArea placeholder="ระบุข้อวินิจฉัย" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item label="แผนการพยาบาล" name="nursing_plan">
                      <TextArea placeholder="ระบุแผนการพยาบาล" autoSize={{ minRows: 2, maxRows: 6 }} />
                    </Form.Item>
                  </Col>
                </Row>

                <Divider style={{ margin: '4px 0 12px' }} />

                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item label="พยาบาลผู้บันทึก" name="nurse_name" style={{ marginBottom: 0 }}>
                      <Input placeholder="ระบุชื่อ" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="วันที่/เวลา" name="record_datetime" style={{ marginBottom: 0 }}>
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>
              </SectionCard>

              {/* หัวข้อบังคับตามเกณฑ์ตรวจประเมินคุณภาพการบันทึกทางการพยาบาล */}
              <SectionCard icon={<PiSealCheckBold />} id={sectionDomId('audit')} title="มาตรฐานการบันทึก (Audit)" accentColor="#0d9488">
                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item label="การระบุตัวผู้ป่วย / ป้ายข้อมือ" name="patient_identified">
                      <Seg
                        block
                        options={segOptions(DONE_STATES, watched?.patient_identified as string)}
                        style={segStyle(DONE_STATES, watched?.patient_identified as string)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="แจ้งข้อมูล / ขอความยินยอม" name="informed_consent">
                      <Seg
                        block
                        options={segOptions(DONE_STATES, watched?.informed_consent as string)}
                        style={segStyle(DONE_STATES, watched?.informed_consent as string)}
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item
                  label="การป้องกันการแพร่กระจายเชื้อ (Isolation precaution)"
                  name="isolation_precaution"
                >
                  <Select mode="tags" placeholder="เลือกหรือพิมพ์เพิ่ม" allowClear>
                    <Option value="Standard">Standard precaution</Option>
                    <Option value="Contact">Contact</Option>
                    <Option value="Droplet">Droplet</Option>
                    <Option value="Airborne">Airborne</Option>
                    <Option value="Protective">Protective (ภูมิคุ้มกันต่ำ)</Option>
                  </Select>
                </Form.Item>

                <Divider style={{ margin: '4px 0 12px' }} titlePlacement="start" plain>
                  <Text strong style={{ fontSize: 12, color: '#0d9488' }}>
                    <PiSealCheckBold style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    การวางแผนจำหน่ายตั้งแต่แรกรับ (D-METHOD)
                  </Text>
                </Divider>

                <Form.Item label="หัวข้อที่วางแผนไว้" name="discharge_plan_topics">
                  <Select mode="multiple" placeholder="เลือกหัวข้อตาม D-METHOD" allowClear>
                    <Option value="D-Diagnosis">D — ความรู้เรื่องโรค</Option>
                    <Option value="M-Medicine">M — การใช้ยา</Option>
                    <Option value="E-Environment">E — สิ่งแวดล้อม/แหล่งช่วยเหลือ</Option>
                    <Option value="T-Treatment">T — การรักษาต่อเนื่อง</Option>
                    <Option value="H-Health">H — การส่งเสริมสุขภาพ</Option>
                    <Option value="O-Outpatient">O — การมาตรวจตามนัด</Option>
                    <Option value="D-Diet">D — อาหาร</Option>
                  </Select>
                </Form.Item>

                <Row gutter={12}>
                  <Col xs={24} sm={8}>
                    <Form.Item label="คาดการณ์วันนอน (วัน)" name="expected_los">
                      <InputNumber placeholder="3" min={0} max={365} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={16}>
                    <Form.Item label="ผู้ทบทวน (หัวหน้าเวร)" name="reviewed_by">
                      <Input placeholder="ระบุชื่อผู้ทบทวนบันทึก" />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item label="บันทึกแผนจำหน่าย" name="discharge_plan_note" style={{ marginBottom: 0 }}>
                  <TextArea placeholder="ระบุรายละเอียดแผนการจำหน่ายและการเตรียมผู้ดูแล" autoSize={{ minRows: 2, maxRows: 6 }} />
                </Form.Item>
              </SectionCard>
            </Flex>
          </Col>
        </Row>
      )}

      {/* ── แถบบันทึกติดขอบล่าง กดได้จากทุกจุดโดยไม่ต้องเลื่อนลงสุด ── */}
      {!loading && !embedded && (
        <Affix offsetBottom={0}>
          <Card size="small" style={{ marginTop: 16, borderRadius: 0 }} styles={{ body: { padding: '10px 16px' } }}>
            <Flex align="center" justify="space-between" gap={12} wrap>
              <Space size={8} wrap>
                {existingRecord ? (
                  <Tag color="blue" style={{ margin: 0 }}>
                    แก้ไขบันทึกเดิม
                    {existingRecord.updated_at
                      ? ` · แก้ไขล่าสุด ${dayjs(existingRecord.updated_at).format('DD/MM/YYYY HH:mm')}`
                      : ''}
                  </Tag>
                ) : (
                  <Tag color="green" style={{ margin: 0 }}>
                    บันทึกใหม่
                  </Tag>
                )}
                {vitalWarnings.length > 0 && (
                  <Text type="warning" style={{ fontSize: 12 }}>
                    มีค่าสัญญาณชีพผิดปกติ {vitalWarnings.length} รายการ
                  </Text>
                )}
              </Space>

              <Space>
                <Button onClick={() => form.resetFields()}>ล้างฟอร์ม</Button>
                <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving}>
                  บันทึกข้อมูล
                </Button>
              </Space>
            </Flex>
          </Card>
        </Affix>
      )}
    </Form>
  );
}

/* หน้าเต็มหน้า (default export) ยุบแล้ว — ฟอร์มนี้ใช้ในลิ้นชักรับ/แก้ไขผู้ป่วย (AdmissionDrawer) เท่านั้น */
