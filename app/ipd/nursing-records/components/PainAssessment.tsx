'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Card, Form, Select, DatePicker, Button, Tag, Popconfirm, Segmented, Alert, Collapse } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import Input from 'antd/es/input';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import Navbar from '../../../components/Navbar';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { VscSave, VscTrash, VscCheck } from 'react-icons/vsc';
import { PiHeartbeatBold, PiPillBold, PiPencilSimpleBold, PiPlusBold, PiChatCircleTextBold, PiEyeBold, PiClockBold, PiWrenchBold, PiGaugeBold, PiMapPinBold, PiFirstAidKitBold } from 'react-icons/pi';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import SectionHead from '@/app/components/SectionHead';

dayjs.extend(buddhistEra);

const { Option } = Select;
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
  ward?: string;
  wardName?: string;
}

interface PainRecord {
  id: number;
  an: string;
  record_datetime: string;
  shift?: string;
  assessment_tool: string;
  pain_score: number;
  pain_level: string;
  location?: string;
  character?: string;
  onset?: string;
  duration?: string;
  aggravating?: string;
  alleviating?: string;
  intervention?: string;
  reassess_score?: number;
  reassess_time?: string;
  nurse_name?: string;
  tool_items?: CpotItems | null;
}

interface CpotItems { facial?: number; body?: number; muscle?: number; airway_mode?: 'ventilator' | 'vocal'; airway?: number }

/**
 * CPOT ฉบับภาษาไทย (งานการพยาบาล ศิริราช 2564) — ผู้ป่วยที่บอกคะแนนความปวดเองไม่ได้
 * ประเมินจากพฤติกรรม 4 ด้าน ด้านละ 0-2 รวม 0-8 · 0-2 mild · 3-5 moderate · >5 severe
 * ข้อความแต่ละระดับใช้ตามเอกสาร ไม่แต่งเพิ่ม
 */
const CPOT_ITEMS: { key: 'facial' | 'body' | 'muscle'; title: string; hint?: string; levels: string[] }[] = [
  {
    key: 'facial', title: '1. การแสดงออกทางสีหน้า (Facial expression)', levels: [
      'สีหน้าเรียบเฉย ไม่มีความตึงเครียดที่สังเกตได้บนใบหน้าผู้ป่วย (Relaxed, neutral)',
      'หน้านิ่ว คิ้วขมวด แสดงความเครียด (Tense)',
      'หน้าตาบูดเบี้ยว ปิดตาแน่น (Grimacing)',
    ],
  },
  {
    key: 'body', title: '2. การเคลื่อนไหวร่างกาย (Body movements)', levels: [
      'ผู้ป่วยไม่เคลื่อนไหว หรืออยู่ในท่าทางปกติ (Absence of movements)',
      'ผู้ป่วยจะเคลื่อนไหวช้าและระมัดระวัง พยายามที่จะเอื้อมมือไปสัมผัสตำแหน่งที่รู้สึกเจ็บปวด (Protection)',
      'ผู้ป่วยจะกระสับกระส่าย นอนพักไม่ได้ (Restlessness)',
    ],
  },
  {
    key: 'muscle', title: '3. ความตึงตัวของกล้ามเนื้อ (Muscle tension)', hint: 'ประเมินจากการงอและเหยียดแขนผู้ป่วย', levels: [
      'ไม่มีการต่อต้านในระหว่างการช่วยผู้ป่วยเคลื่อนไหว หรือพลิกตัว (Relaxed)',
      'มีการต่อต้านในระหว่างการเคลื่อนไหว หรือเปลี่ยนท่า (Tense, rigid)',
      'การต่อต้านของผู้ป่วยมีกำลังมากขึ้น ต้านแรงผู้ประเมินมาก (Very tense or rigid)',
    ],
  },
];
const CPOT_AIRWAY = {
  ventilator: {
    title: '4. การยอมตามเครื่องช่วยหายใจ (Compliance with the ventilator)', levels: [
      'ไม่มีสัญญาณเตือนของเครื่องดังขึ้น (Tolerating ventilator)',
      'ผู้ป่วยอาจมีอาการไอหรือสัญญาณเตือนของเครื่องดังขึ้น แต่หยุดเองโดยไม่ต้องเข้าไปแก้ไข (Coughing but tolerating)',
      'ผู้ป่วยจะต่อสู้ในการใช้เครื่องช่วยหายใจ สัญญาณเตือนของเครื่องดังขึ้นไม่หยุด ต้องเข้าไปแก้ไขเพื่อให้ผู้ป่วยสงบ (Fighting ventilator)',
    ],
  },
  vocal: {
    title: '4. การออกเสียง (Vocalization) : ผู้ป่วยที่ไม่ได้ใส่ท่อช่วยหายใจ', levels: [
      'พูดด้วยน้ำเสียงปกติ หรือไม่มีเสียง (Talking in normal tone or no sound)',
      'มีการถอนหายใจ หรือร้องครางเบาๆ (Sighing, moaning)',
      'มีการร้องไห้ หรือร้องโวยวาย (Crying out, sobbing)',
    ],
  },
} as const;
const cpotLevel = (total: number) => (total <= 2 ? 'mild' : total <= 5 ? 'moderate' : 'severe');
const CPOT_SHORT: Record<string, string> = { mild: 'ปวดเล็กน้อย', moderate: 'ปวดปานกลาง', severe: 'ปวดมาก' };
const cpotLevelLabel: Record<string, string> = {
  mild: 'ปวดเล็กน้อย (CPOT 0-2 · mild)',
  moderate: 'ปวดปานกลาง (CPOT 3-5 · moderate) ต้องได้รับการจัดการ',
  severe: 'ปวดมาก (CPOT > 5 · severe) ต้องได้รับการจัดการ',
};
/** คะแนนเต็มและเกณฑ์ระดับขึ้นกับเครื่องมือ — CPOT เต็ม 8 ใช้เกณฑ์ของ CPOT */
const maxOf = (tool?: string) => (tool === 'CPOT' ? 8 : 10);

const painScaleColors: Record<string, { color: string; bg: string; border: string; text: string }> = {
  no_pain: { color: 'green', bg: '#86efac', border: '#16a34a', text: 'text-green-700' },
  mild: { color: 'gold', bg: '#fde68a', border: '#ca8a04', text: 'text-yellow-700' },
  moderate: { color: 'orange', bg: '#fdba74', border: '#ea580c', text: 'text-orange-700' },
  severe: { color: 'red', bg: '#fca5a5', border: '#dc2626', text: 'text-red-700' },
  worst: { color: 'volcano', bg: '#f87171', border: '#991b1b', text: 'text-red-900' },
};

const getPainLevel = (score: number): string => {
  if (score === 0) return 'no_pain';
  if (score <= 3) return 'mild';
  if (score <= 6) return 'moderate';
  if (score <= 9) return 'severe';
  return 'worst';
};
const levelOfRecord = (r: { assessment_tool?: string; pain_score: number }) =>
  r.assessment_tool === 'CPOT' ? cpotLevel(r.pain_score) : getPainLevel(r.pain_score);

const painLevelLabel: Record<string, string> = {
  no_pain: 'ไม่ปวด (0)',
  mild: 'ปวดเล็กน้อย (1-3)',
  moderate: 'ปวดปานกลาง (4-6)',
  severe: 'ปวดมาก (7-9)',
  worst: 'ปวดมากที่สุด (10)',
};

const painCharacters = [
  'ปวดแหลม (Sharp)', 'ปวดตุบๆ (Throbbing)', 'ปวดแสบร้อน (Burning)',
  'ปวดบีบรัด (Cramping)', 'ปวดตื้อ (Dull/Aching)', 'ปวดเสียดแทง (Stabbing)',
  'ปวดจี๊ดๆ (Shooting)', 'ปวดหนักๆ (Pressure)', 'อื่นๆ',
];

const painLocations = [
  'ศีรษะ', 'หน้าอก', 'ท้อง', 'หลัง', 'แขนซ้าย', 'แขนขวา',
  'ขาซ้าย', 'ขาขวา', 'ข้อเข่า', 'สะโพก', 'แผลผ่าตัด', 'อื่นๆ',
];

/** ข้อความช่วยกรอกการจัดการความปวด — กดแล้วเติมลงช่อง กดซ้ำเอาออก (แก้/พิมพ์เพิ่มในช่องได้ตามปกติ) */
const INTERVENTION_GROUPS: { title: string; items: string[] }[] = [
  { title: 'ใช้ยา', items: ['ให้ยาแก้ปวดตามแผนการรักษา', 'ให้ยาแก้ปวดชนิดรับประทาน', 'ให้ยาแก้ปวดทางหลอดเลือดดำ', 'รายงานแพทย์'] },
  {
    title: 'ไม่ใช้ยา', items: [
      'จัดท่าให้สุขสบาย', 'ประคบเย็น', 'ประคบอุ่น', 'ยกส่วนที่ปวดให้สูง', 'ใช้หมอนประคองแผลขณะไอ/เคลื่อนไหว',
      'สอนหายใจลึกๆ ผ่อนคลาย', 'เบี่ยงเบนความสนใจ', 'จัดสิ่งแวดล้อมให้เงียบสงบ ได้พักผ่อน',
    ],
  },
];
const IV_SEP = ', ';
const ivParts = (v?: string) => (v ?? '').split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
/** เวลาประเมินซ้ำที่ใช้บ่อย: ยาฉีด 15–30 นาที · ยากิน 30–60 นาที */
const REASSESS_TIMES = ['15 นาที', '30 นาที', '1 ชม.'];

/** ชิปกดเลือกขนาดเล็ก */
function QuickChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors ${on
        ? 'border-blue-600 bg-blue-600 font-semibold text-white'
        : 'border-blue-200 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50'}`}>
      {on ? <VscCheck aria-hidden /> : <PiPlusBold className="text-blue-400" aria-hidden />}{children}
    </button>
  );
}

/* เครื่องมือประเมินแยกสองกลุ่ม: ผู้ป่วยบอกคะแนนเองได้ / บอกเองไม่ได้ (สังเกตพฤติกรรม) */
const SELF_TOOLS = [
  { value: 'NRS', label: 'NRS 0-10', hint: 'Numeric Rating Scale — ให้ผู้ป่วยบอกตัวเลข 0-10' },
  { value: 'Wong-Baker', label: 'Face scale', hint: 'Wong-Baker FACES — ให้ผู้ป่วยชี้ภาพใบหน้า (เด็ก ผู้สูงอายุ สื่อสารตัวเลขยาก)' },
  { value: 'VAS', label: 'VAS', hint: 'Visual Analog Scale — ให้ผู้ป่วยชี้บนเส้น 0-10' },
];
const OBS_TOOLS = [
  { value: 'CPOT', label: 'CPOT 0-8', hint: 'Critical-Care Pain Observation Tool — ผู้ป่วยวิกฤต/ใส่ท่อช่วยหายใจ ประเมินจากพฤติกรรม 4 ด้าน' },
  { value: 'BPS', label: 'BPS', hint: 'Behavioral Pain Scale — ผู้ป่วยใส่เครื่องช่วยหายใจ' },
  { value: 'FLACC', label: 'FLACC', hint: 'FLACC — เด็กเล็กที่ยังบอกความปวดไม่ได้' },
];

/** สีของกล่องแต่ละหัวข้อ — ชุดเดียวกับแบบประเมินแผลกดทับ (กล่องพื้นจาง + หัว SectionHead) */
const SECTION_TONE = {
  slate: { sec: 'border-slate-200 bg-slate-50/60', head: 'border-slate-200 bg-slate-100 text-slate-700' },
  rose: { sec: 'border-rose-200 bg-rose-50/40', head: 'border-rose-200 bg-rose-100 text-rose-800' },
  violet: { sec: 'border-violet-200 bg-violet-50/40', head: 'border-violet-200 bg-violet-100 text-violet-800' },
  blue: { sec: 'border-blue-200 bg-blue-50/40', head: 'border-blue-200 bg-blue-100 text-blue-800' },
} as const;

/** กล่องหัวข้อของฟอร์ม */
function PainSection({ title, tone, icon, children, extra, className = '' }: {
  title: React.ReactNode; tone: keyof typeof SECTION_TONE; icon: React.ReactNode; children: React.ReactNode; extra?: React.ReactNode; className?: string;
}) {
  const t = SECTION_TONE[tone];
  return (
    <section className={`rounded-xl border p-3 ${t.sec} ${className}`} aria-label={typeof title === 'string' ? title : undefined}>
      <SectionHead className={t.head} icon={icon} title={title} right={extra} />
      {children}
    </section>
  );
}

/**
 * คะแนน 0–10 เป็นปุ่มใหญ่ 11 ช่อง พื้นสีจางตามระดับ (เขียว→แดง) ช่องที่เลือกเป็นสีเต็ม
 * ใช้เป็นลูกของ Form.Item (value/onChange) · onPick แจ้งคะแนนให้หัวกล่องแสดงระดับทันที
 */
function PainScorePicker({ value, onChange, onPick }: { value?: number; onChange?: (v: number) => void; onPick?: (v: number) => void }) {
  return (
    <div role="radiogroup" aria-label="คะแนนความปวด 0-10" className="grid grid-cols-11 gap-1">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => {
        const c = painScaleColors[getPainLevel(n)];
        const on = value === n;
        return (
          <button key={n} type="button" role="radio" aria-checked={on} aria-label={`${n} คะแนน`}
            onClick={() => { onChange?.(n); onPick?.(n); }}
            className={`flex h-11 cursor-pointer items-center justify-center rounded-lg border text-base font-bold tabular-nums transition-all ${on ? 'scale-105 text-white shadow-md' : 'hover:brightness-95'}`}
            style={on ? { background: c.border, borderColor: c.border } : { background: `${c.bg}55`, borderColor: `${c.bg}`, color: c.border }}>
            {n}
          </button>
        );
      })}
    </div>
  );
}

/** เลือกกลุ่มเครื่องมือด้วยปุ่มใหญ่ — เลือกกลุ่มแล้วตั้งเครื่องมือแรกของกลุ่มให้ (ถ้าเครื่องมือเดิมไม่อยู่ในกลุ่มนั้น) */
function ToolGroupPicker({ value, onChange }: { value?: string; onChange: (tool: string) => void }) {
  const obs = OBS_TOOLS.some(t => t.value === value);
  const opts = [
    { key: 'self', sel: !obs, title: 'บอกคะแนนเองได้', sub: 'Self report', icon: <PiChatCircleTextBold />, first: 'NRS', on: 'bg-rose-600 border-rose-600 text-white shadow-md', hover: 'hover:border-rose-400' },
    { key: 'obs', sel: obs, title: 'บอกเองไม่ได้', sub: 'สังเกตพฤติกรรม', icon: <PiEyeBold />, first: 'CPOT', on: 'bg-violet-600 border-violet-600 text-white shadow-md', hover: 'hover:border-violet-400' },
  ];
  return (
    <div role="radiogroup" aria-label="กลุ่มเครื่องมือประเมิน" className="grid grid-cols-2 gap-2">
      {opts.map(o => (
        <button key={o.key} type="button" role="radio" aria-checked={o.sel} onClick={() => !o.sel && onChange(o.first)}
          className={`relative flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left transition-colors cursor-pointer ${o.sel ? o.on : `bg-white border-gray-200 text-gray-500 ${o.hover}`}`}>
          <span className={`text-2xl shrink-0 ${o.sel ? '' : 'opacity-60'}`}>{o.icon}</span>
          <span className="leading-tight min-w-0">
            <span className="block font-bold text-sm">{o.title}</span>
            <span className={`block text-[11px] ${o.sel ? 'text-white/85' : 'text-gray-400'}`}>{o.sub}</span>
          </span>
          {o.sel && <VscCheck className="absolute top-1.5 right-1.5 text-base" />}
        </button>
      ))}
    </div>
  );
}

/** ตัวเลือกคะแนน CPOT ด้านละ 0-2 เป็นแถบกดได้ทั้งแถว (เดิมเป็น radio เล็ก กดยากบนแท็บเล็ต) */
function CpotChoice({ levels, value, onChange }: { levels: readonly string[]; value?: number; onChange?: (v: number) => void }) {
  return (
    <div role="radiogroup" className="flex flex-col gap-1">
      {levels.map((t, i) => {
        const sel = value === i;
        return (
          <button key={i} type="button" role="radio" aria-checked={sel} onClick={() => onChange?.(i)}
            className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 text-left text-[13px] leading-snug transition-colors cursor-pointer ${
              sel ? 'bg-rose-50 border-rose-500 text-rose-900 ring-1 ring-rose-500' : 'bg-white border-gray-200 text-gray-700 hover:border-rose-300'}`}>
            <span className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center font-bold text-sm ${sel ? 'bg-rose-600 text-white' : 'bg-gray-100 text-gray-500'}`}>{i}</span>
            <span className="pt-0.5">{t}</span>
          </button>
        );
      })}
    </div>
  );
}


/** ค่าที่ Form ส่งกลับมาตอน submit */
interface PainFormValues {
  record_datetime?: dayjs.Dayjs;
  shift?: string;
  assessment_tool?: string;
  pain_score?: number;
  location?: string;
  character?: string;
  onset?: string;
  duration?: string;
  aggravating?: string;
  alleviating?: string;
  intervention?: string;
  reassess_score?: number;
  reassess_time?: string;
  nurse_name?: string;
  cpot?: CpotItems;
}

const shiftOfTime = (d: Dayjs) => (d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย');
const defaultNurse = () => (getUserProfile()?.fullname || getUserProfile()?.name) || '';
/** ช่องเวลาของฟอร์มปรอท (ช่องละ 4 ชม.) — ใช้หารายการที่อยู่ช่องเดียวกับที่คลิก */
const sameSlot = (a: Dayjs, b: Dayjs) => a.isSame(b, 'day') && Math.floor(a.hour() / 4) === Math.floor(b.hour() / 4);
/**
 * ค่าของทั้งฟอร์มจากรายการเดิม (แก้ไข) หรือค่าตั้งต้น (ลงใหม่) — ระบุครบทุกช่องเสมอ
 * ไม่งั้นค่าจากรายการที่เปิดแก้ก่อนหน้าจะค้างในช่องที่ไม่ได้ระบุ
 */
const toFormValues = (rec: PainRecord | null, at: Dayjs, withShift: boolean, tool = 'NRS'): PainFormValues => ({
  record_datetime: rec ? dayjs(rec.record_datetime) : at,
  /* ตั้งเวรตามเวลาเสมอ — ตัวเลือกเวรเป็นปุ่มกด ถ้าว่างไว้ antd จะแสดงปุ่มแรก (ดึก) เหมือนถูกเลือก ทำให้เข้าใจผิด */
  shift: rec ? (rec.shift ?? shiftOfTime(dayjs(rec.record_datetime))) : shiftOfTime(at),
  assessment_tool: rec?.assessment_tool ?? tool,
  pain_score: rec && rec.assessment_tool !== 'CPOT' ? rec.pain_score : 0,
  cpot: {
    airway_mode: rec?.tool_items?.airway_mode ?? 'ventilator',
    facial: rec?.tool_items?.facial, body: rec?.tool_items?.body, muscle: rec?.tool_items?.muscle, airway: rec?.tool_items?.airway,
  },
  location: rec?.location ?? undefined,
  character: rec?.character ?? undefined,
  onset: rec?.onset ?? undefined,
  duration: rec?.duration ?? undefined,
  aggravating: rec?.aggravating ?? undefined,
  alleviating: rec?.alleviating ?? undefined,
  intervention: rec?.intervention ?? undefined,
  reassess_score: rec?.reassess_score ?? undefined,
  reassess_time: rec?.reassess_time ?? undefined,
  nurse_name: rec?.nurse_name || defaultNurse(),
});

/* ───────────────────── แผงขวา: ภาพรวมเพื่อใช้ตัดสินใจ ───────────────────── */

/** ระดับที่ต้องจัดการและประเมินซ้ำ: self report ≥4 · CPOT ≥3 */
const needsAction = (r: PainRecord) => (r.assessment_tool === 'CPOT' ? r.pain_score >= 3 : r.pain_score >= 4);
/** ประเมินซ้ำหลังจัดการภายใน 60 นาที (ยาฉีด 15-30 นาที ยากิน 30-60 นาที) */
const REASSESS_MIN = 60;
/** ประเมินความปวดตามรอบปกติทุก 4 ชั่วโมง (ตรงกับช่องของฟอร์มปรอท) */
const ROUTINE_H = 4;
/** "30 นาที" / "1 ชม." → นาที (อ่านไม่ออก = null) */
const minutesOf = (s?: string | null) => {
  if (!s) return null;
  const n = Number((s.match(/\d+(\.\d+)?/) ?? [])[0]);
  if (!Number.isFinite(n)) return null;
  return /ชม|ชั่วโมง|hr|hour/i.test(s) ? n * 60 : n;
};
const ago = (m: number) => (m < 60 ? `${Math.round(m)} นาที` : m < 60 * 24 ? `${Math.floor(m / 60)} ชม.${Math.round(m % 60) ? ` ${Math.round(m % 60)} นาที` : ''}` : `${Math.floor(m / 1440)} วัน`);
const LEVEL_SHORT: Record<string, string> = { no_pain: 'ไม่ปวด', mild: 'เล็กน้อย', moderate: 'ปานกลาง', severe: 'มาก', worst: 'มากที่สุด' };

function ScoreChip({ r, score, big }: { r: PainRecord; score?: number; big?: boolean }) {
  const s = score ?? r.pain_score;
  const lv = r.assessment_tool === 'CPOT' ? (s <= 2 ? (s === 0 ? 'no_pain' : 'mild') : s <= 5 ? 'moderate' : 'severe') : getPainLevel(s);
  const c = painScaleColors[lv];
  return (
    <span className={`inline-flex items-baseline gap-0.5 rounded-md px-1.5 font-bold ${big ? 'text-2xl py-0.5' : 'text-sm'}`}
      style={{ background: `${c.bg}66`, color: c.border }}>
      {s}<span className={`font-normal ${big ? 'text-xs' : 'text-[10px]'} opacity-70`}>/{maxOf(r.assessment_tool)}</span>
    </span>
  );
}

function PainOverview({ records, editingId, onEdit, onDelete, onReassess }: {
  records: PainRecord[]; editingId?: number;
  onEdit: (r: PainRecord) => void; onDelete: (id: number) => void; onReassess: (r: PainRecord) => void;
}) {
  const [now, setNow] = useState(() => dayjs());
  useEffect(() => { const t = setInterval(() => setNow(dayjs()), 60_000); return () => clearInterval(t); }, []);
  const [range, setRange] = useState<24 | 72 | 0>(72);

  const asc = useMemo(() => [...records].sort((a, b) => dayjs(a.record_datetime).valueOf() - dayjs(b.record_datetime).valueOf()), [records]);
  const latest = asc[asc.length - 1];

  if (!latest) {
    return (
      <div className="py-16 text-center text-sm text-gray-500">
        ยังไม่มีการประเมินความปวดของผู้ป่วยรายนี้
        <div className="text-xs text-gray-400 mt-1">ประเมินครั้งแรกแล้ว ที่นี่จะบอกว่าต้องประเมินซ้ำเมื่อไร และแนวโน้มความปวดเป็นอย่างไร</div>
      </div>
    );
  }

  /* ── สถานะตอนนี้ ── */
  const lastAt = dayjs(latest.record_datetime);
  const sinceMin = now.diff(lastAt, 'minute');
  // รายการล่าสุดที่ปวดระดับต้องจัดการแต่ยังไม่มีคะแนนประเมินซ้ำ
  const pending = [...asc].reverse().find(r => needsAction(r) && (r.reassess_score === null || r.reassess_score === undefined));
  const pendingDue = pending ? dayjs(pending.record_datetime).add(REASSESS_MIN, 'minute') : null;
  const pendingLate = pendingDue ? now.diff(pendingDue, 'minute') : 0;
  const nextDue = lastAt.add(ROUTINE_H, 'hour');
  const nextLate = now.diff(nextDue, 'minute');
  const day = asc.filter(r => now.diff(dayjs(r.record_datetime), 'hour', true) <= 24);
  const dayMax = day.length ? day.reduce((m, r) => (r.pain_score / maxOf(r.assessment_tool) > m.pain_score / maxOf(m.assessment_tool) ? r : m)) : null;
  const dayAction = day.filter(needsAction).length;
  const dayRelieved = day.filter(r => needsAction(r) && r.reassess_score !== null && r.reassess_score !== undefined && !needsAction({ ...r, pain_score: r.reassess_score }));

  /* ── กราฟ ── */
  const from = range ? now.subtract(range, 'hour') : dayjs(asc[0].record_datetime).subtract(1, 'hour');
  const inRange = asc.filter(r => !dayjs(r.record_datetime).isBefore(from));
  /* กว้าง 960 — แผงขวากว้างบนจอใหญ่ กราฟไม่ขยายจนตัวอักษรโต */
  const W = 960, H = 220, L = 30, R = 10, T = 10, B = 26;
  const span = Math.max(now.diff(from, 'minute'), 60);
  const xOf = (d: Dayjs) => L + (d.diff(from, 'minute') / span) * (W - L - R);
  // คะแนนทุกเครื่องมือแปลงเป็นสัดส่วน 0-10 เพื่อวางบนแกนเดียว (CPOT 8 = 10) แต่ป้ายแสดงคะแนนจริง
  const yOf = (score: number, tool: string) => T + (1 - score / maxOf(tool)) * (H - T - B);
  const bands = [
    { from: 0, to: 0.5, c: '#dcfce7' }, { from: 0.5, to: 3.5, c: '#fef9c3' }, { from: 3.5, to: 6.5, c: '#ffedd5' }, { from: 6.5, to: 10, c: '#fee2e2' },
  ];
  const yTen = (v: number) => T + (1 - v / 10) * (H - T - B);
  const ticks: Dayjs[] = [];
  const stepH = range === 24 ? 4 : range === 72 ? 12 : Math.max(12, Math.ceil(span / 60 / 8 / 12) * 12);
  for (let t = from.startOf('hour').add(stepH - (from.hour() % stepH), 'hour'); t.isBefore(now); t = t.add(stepH, 'hour')) ticks.push(t);

  /* ── รายการ (ใหม่สุดก่อน) จัดกลุ่มตามวัน ── */
  const desc = [...asc].reverse();
  const byDay = new Map<string, PainRecord[]>();
  for (const r of desc) { const k = dayjs(r.record_datetime).format('YYYY-MM-DD'); byDay.set(k, [...(byDay.get(k) ?? []), r]); }

  return (
    <div className="p-3 space-y-3">
      {/* ───── 1. สิ่งที่ต้องทำตอนนี้ ───── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          <div className="text-[11px] font-semibold text-gray-500">ล่าสุด · {ago(sinceMin)}ที่แล้ว</div>
          <div className="flex items-center gap-2 mt-1">
            <ScoreChip r={latest} big />
            <div className="leading-tight text-xs">
              <div className="font-semibold text-gray-700">{LEVEL_SHORT[levelOfRecord(latest)]}</div>
              <div className="text-gray-400">{latest.assessment_tool} · {lastAt.format('DD/MM HH:mm')}</div>
            </div>
          </div>
          {latest.location && <div className="text-[11px] text-gray-500 mt-1 truncate">{latest.location}{latest.character ? ` · ${latest.character}` : ''}</div>}
        </div>

        <div className={`rounded-xl border p-3 ${pending ? (pendingLate > 0 ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50') : 'border-emerald-200 bg-emerald-50'}`}>
          <div className={`text-[11px] font-semibold ${pending ? (pendingLate > 0 ? 'text-red-700' : 'text-amber-700') : 'text-emerald-700'}`}>ประเมินซ้ำหลังจัดการ</div>
          {pending ? (
            <>
              <div className={`text-sm font-bold mt-1 ${pendingLate > 0 ? 'text-red-700' : 'text-amber-800'}`}>
                {pendingLate > 0 ? `เลยกำหนด ${ago(pendingLate)}` : `ภายใน ${pendingDue!.format('HH:mm')} น. (อีก ${ago(-pendingLate)})`}
              </div>
              <div className="text-[11px] text-gray-600">
                จากรายการ {dayjs(pending.record_datetime).format('DD/MM HH:mm')} คะแนน {pending.pain_score}/{maxOf(pending.assessment_tool)}
                {pending.intervention ? ` · ${pending.intervention}` : ' · ยังไม่ระบุการจัดการ'}
              </div>
              <Button size="small" type="primary" danger={pendingLate > 0} className="mt-1.5" onClick={() => onReassess(pending)}>ลงคะแนนประเมินซ้ำ</Button>
            </>
          ) : (
            <div className="text-sm font-bold text-emerald-700 mt-1">ไม่มีรายการค้าง</div>
          )}
        </div>

        <div className={`rounded-xl border p-3 ${nextLate > 0 ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-white'}`}>
          <div className={`text-[11px] font-semibold ${nextLate > 0 ? 'text-red-700' : 'text-gray-500'}`}>ประเมินรอบถัดไป (ทุก {ROUTINE_H} ชม.)</div>
          <div className={`text-sm font-bold mt-1 ${nextLate > 0 ? 'text-red-700' : 'text-gray-800'}`}>
            {nextLate > 0 ? `เลยกำหนด ${ago(nextLate)}` : `${nextDue.format('HH:mm')} น. (อีก ${ago(-nextLate)})`}
          </div>
          <div className="text-[11px] text-gray-500 mt-1">
            24 ชม.: ประเมิน {day.length} ครั้ง · สูงสุด {dayMax ? `${dayMax.pain_score}/${maxOf(dayMax.assessment_tool)}` : '-'}
            {dayAction > 0 && <> · ต้องจัดการ {dayAction} ครั้ง ทุเลา {dayRelieved.length}</>}
          </div>
        </div>
      </div>

      {/* ───── 2. กราฟ: คะแนน + ผลหลังจัดการ ───── */}
      <div className="rounded-xl border border-gray-200 bg-white p-3">
        <div className="flex items-center justify-between mb-1">
          <div className="text-xs font-bold text-gray-600">คะแนนความปวดและผลหลังจัดการ</div>
          <Segmented size="small" value={range} onChange={v => setRange(v as 24 | 72 | 0)}
            options={[{ value: 24, label: '24 ชม.' }, { value: 72, label: '3 วัน' }, { value: 0, label: 'ทั้งหมด' }]} />
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="กราฟคะแนนความปวด">
          {bands.map(b => <rect key={b.from} x={L} width={W - L - R} y={yTen(b.to)} height={yTen(b.from) - yTen(b.to)} fill={b.c} opacity={0.7} />)}
          {[0, 4, 7, 10].map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={yTen(v)} y2={yTen(v)} stroke="#e5e7eb" strokeWidth={0.6} />
              <text x={L - 5} y={yTen(v) + 3} fontSize={9} textAnchor="end" fill="#6b7280">{v}</text>
            </g>
          ))}
          {ticks.map(t => (
            <g key={t.valueOf()}>
              <line x1={xOf(t)} x2={xOf(t)} y1={T} y2={H - B} stroke="#e5e7eb" strokeWidth={0.6} />
              <text x={xOf(t)} y={H - B + 12} fontSize={9} textAnchor="middle" fill="#6b7280">{t.format(t.hour() === 0 || stepH >= 24 ? 'DD/MM' : 'HH:mm')}</text>
              {t.hour() === 0 && stepH < 24 && <text x={xOf(t)} y={H - B + 22} fontSize={8} textAnchor="middle" fill="#9ca3af">00:00</text>}
            </g>
          ))}
          {/* เส้นเชื่อมคะแนนตามเวลา */}
          <polyline fill="none" stroke="#9ca3af" strokeWidth={1.2}
            points={inRange.map(r => `${xOf(dayjs(r.record_datetime))},${yOf(r.pain_score, r.assessment_tool)}`).join(' ')} />
          {inRange.map(r => {
            const at = dayjs(r.record_datetime);
            const x = xOf(at), y = yOf(r.pain_score, r.assessment_tool);
            const c = painScaleColors[levelOfRecord(r)];
            const hasRe = r.reassess_score !== null && r.reassess_score !== undefined;
            const reX = hasRe ? xOf(at.add(minutesOf(r.reassess_time) ?? REASSESS_MIN, 'minute')) : 0;
            const reY = hasRe ? yOf(r.reassess_score!, r.assessment_tool) : 0;
            return (
              <g key={r.id} className="cursor-pointer" onClick={() => onEdit(r)}>
                <title>{`${at.format('DD/MM HH:mm')} · ${r.assessment_tool} ${r.pain_score}/${maxOf(r.assessment_tool)}${r.location ? ` · ${r.location}` : ''}${r.intervention ? `\nจัดการ: ${r.intervention}` : ''}${hasRe ? `\nประเมินซ้ำ ${r.reassess_score}${r.reassess_time ? ` (${r.reassess_time})` : ''}` : needsAction(r) ? '\nยังไม่ได้ประเมินซ้ำ' : ''}\nคลิกเพื่อเปิดดู/แก้`}</title>
                {hasRe && (
                  <>
                    <line x1={x} y1={y} x2={reX} y2={reY} stroke="#2563eb" strokeWidth={1.4} strokeDasharray="3 2" />
                    <circle cx={reX} cy={reY} r={3.5} fill="#fff" stroke="#2563eb" strokeWidth={1.6} />
                  </>
                )}
                {r.intervention && <rect x={x - 5} y={y - 14} width={10} height={5} rx={2.5} fill="#2563eb" />}
                {r.assessment_tool === 'CPOT'
                  ? <path d={`M${x},${y - 5.5} L${x + 5},${y + 3.5} L${x - 5},${y + 3.5} Z`} fill={c.border} stroke="#fff" strokeWidth={1} />
                  : <circle cx={x} cy={y} r={4.5} fill={c.border} stroke="#fff" strokeWidth={1.2} />}
                {needsAction(r) && !hasRe && <circle cx={x} cy={y} r={8} fill="none" stroke="#dc2626" strokeWidth={1.2} strokeDasharray="2 2" />}
                <circle cx={x} cy={y} r={10} fill="transparent" />
              </g>
            );
          })}
        </svg>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500 mt-1">
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-orange-600 align-middle" /> คะแนนที่ประเมิน</span>
          <span>▲ CPOT (เทียบสัดส่วน 0-8)</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-blue-600 align-middle" /> คะแนนหลังจัดการ (เส้นประ)</span>
          <span><span className="inline-block w-3 h-1.5 rounded-full bg-blue-600 align-middle" /> มีการจัดการ</span>
          <span><span className="inline-block w-3 h-3 rounded-full border border-dashed border-red-600 align-middle" /> ยังไม่ได้ประเมินซ้ำ</span>
          <span>คลิกจุด = เปิดรายการ</span>
        </div>
      </div>

      {/* ───── 3. บันทึก (ใหม่สุดก่อน) ───── */}
      <div className="rounded-xl border border-gray-200 bg-white">
        <div className="px-3 py-2 text-xs font-bold text-gray-600 border-b border-gray-100">บันทึกการประเมิน ({records.length})</div>
        <div className="max-h-[calc(100vh-420px)] min-h-40 overflow-y-auto">
          {[...byDay.entries()].map(([d, rows]) => (
            <div key={d}>
              <div className="sticky top-0 z-1 bg-gray-50 px-3 py-1 text-[11px] font-semibold text-gray-500 border-y border-gray-100">
                {dayjs(d).format('DD/MM/')}{dayjs(d).year() + 543}{dayjs(d).isSame(now, 'day') ? ' · วันนี้' : ''}
              </div>
              {rows.map(r => {
                const hasRe = r.reassess_score !== null && r.reassess_score !== undefined;
                const delta = hasRe ? r.reassess_score! - r.pain_score : 0;
                return (
                  <div key={r.id} className={`group flex items-start gap-2 px-3 py-2 border-b border-gray-50 hover:bg-rose-50/40 ${editingId === r.id ? 'bg-blue-50' : ''}`}>
                    <div className="w-11 shrink-0 text-xs font-semibold text-gray-700 pt-0.5">
                      {dayjs(r.record_datetime).format('HH:mm')}
                      {r.shift && <div className="text-[10px] font-normal text-gray-400">{r.shift}</div>}
                    </div>
                    <div className="shrink-0 pt-0.5"><ScoreChip r={r} /></div>
                    <div className="flex-1 min-w-0 text-xs leading-snug">
                      <div className="text-gray-700">
                        <span className="text-gray-400">{r.assessment_tool}</span>
                        {r.location ? ` · ${r.location}` : ''}{r.character ? ` · ${r.character}` : ''}
                      </div>
                      {r.intervention && <div className="text-blue-700 truncate"><PiPillBold className="inline -mt-0.5 mr-0.5" />{r.intervention}</div>}
                      {hasRe ? (
                        <div className={delta < 0 ? 'text-emerald-700' : delta > 0 ? 'text-red-600' : 'text-gray-600'}>
                          ประเมินซ้ำ{r.reassess_time ? ` (${r.reassess_time})` : ''}: {r.pain_score} → <b>{r.reassess_score}</b>
                          {delta < 0 ? ` ลดลง ${-delta}` : delta > 0 ? ` เพิ่มขึ้น ${delta}` : ' เท่าเดิม'}
                        </div>
                      ) : needsAction(r) ? (
                        <button type="button" className="text-red-600 font-semibold underline cursor-pointer" onClick={() => onReassess(r)}>ยังไม่ได้ประเมินซ้ำ — ลงคะแนน</button>
                      ) : null}
                      <div className="text-[10px] text-gray-400">{r.nurse_name || '-'}</div>
                    </div>
                    <div className="shrink-0 flex gap-0.5 opacity-60 group-hover:opacity-100">
                      <Button size="small" type="text" icon={<PiPencilSimpleBold />} onClick={() => onEdit(r)} aria-label="แก้ไข" />
                      <Popconfirm title="ลบรายการนี้?" description="ใช้เมื่อบันทึกผิดเท่านั้น" okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }} onConfirm={() => onDelete(r.id)}>
                        <Button size="small" type="text" danger icon={<VscTrash />} aria-label="ลบ" />
                      </Popconfirm>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** ผลที่เพิ่งบันทึก ส่งกลับให้หน้าที่เปิดลิ้นชัก (เช่น ฟอร์มสัญญาณชีพเอาคะแนนไปเติม) */
export interface PainSaved { pain_score: number; assessment_tool: string; record_datetime: string }

/**
 * embedded = เปิดอยู่ในลิ้นชักของหน้าอื่น (เช่น ฟอร์มปรอท) ไม่มี Navbar/หัวหน้า และจัดสองคอลัมน์ตามความกว้างลิ้นชัก ไม่ใช่ความกว้างจอ
 * onSaved = แจ้งหน้าที่เปิดลิ้นชักให้โหลดใหม่หลังบันทึก/ลบ (กราฟความปวดในใบปรอทขึ้นทันที)
 * initialAt = เวลาเริ่มต้นของฟอร์ม (คลิกช่องเวลาในใบปรอท) ไม่ส่ง = เวลาปัจจุบัน · เวรคิดจากเวลานี้ให้ด้วย
 *   ถ้าช่องนั้นมีการประเมินอยู่แล้ว เปิดรายการล่าสุดของช่องมาให้แก้ทันที (ลงใหม่ได้จากปุ่ม "ลงรายการใหม่")
 */
export default function PainAssessment({ an, embedded = false, onSaved, initialAt }: { an: string; embedded?: boolean; onSaved?: (saved?: PainSaved) => void; initialAt?: Dayjs }) {
  const startAt = initialAt ?? dayjs();
  const [form] = Form.useForm();
  /** รายการที่กำลังแก้ (null = ลงรายการใหม่) */
  const [editing, setEditing] = useState<PainRecord | null>(null);
  const formTop = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<PainRecord[]>([]);
  const [liveScore, setLiveScore] = useState(0);
  const tool = Form.useWatch('assessment_tool', form) as string | undefined;
  const cpotVals = Form.useWatch('cpot', form) as CpotItems | undefined;
  const isCpot = tool === 'CPOT';
  const wOnset = Form.useWatch('onset', form) as string | undefined;
  const wDuration = Form.useWatch('duration', form) as string | undefined;
  const wAggr = Form.useWatch('aggravating', form) as string | undefined;
  const wAllev = Form.useWatch('alleviating', form) as string | undefined;
  const wIntervention = Form.useWatch('intervention', form) as string | undefined;
  const wReassessTime = Form.useWatch('reassess_time', form) as string | undefined;
  const ivPicked = ivParts(wIntervention);
  /** กดชิปการจัดการ: ยังไม่มีในช่อง → เติมท้าย · มีแล้ว → เอาออก */
  const toggleIntervention = (item: string) => {
    const parts = ivParts(form.getFieldValue('intervention'));
    const next = parts.includes(item) ? parts.filter(x => x !== item) : [...parts, item];
    form.setFieldValue('intervention', next.join(IV_SEP) || undefined);
    void form.validateFields(['intervention']).catch(() => undefined);
  };
  const airwayMode = cpotVals?.airway_mode ?? 'ventilator';
  const cpotFilled = (['facial', 'body', 'muscle', 'airway'] as const).filter(k => typeof cpotVals?.[k] === 'number').length;
  const cpotTotal = (cpotVals?.facial ?? 0) + (cpotVals?.body ?? 0) + (cpotVals?.muscle ?? 0) + (cpotVals?.airway ?? 0);
  const cpotLv = cpotLevel(cpotTotal);
  const needsManagement = isCpot && cpotFilled === 4 && cpotTotal >= 3;

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async () => {
    try {
      const headers = getHeaders();
      const res = await axios.get(`/api/v1/nursing-records/pain/${an}`, { headers });
      const rows: PainRecord[] = res.data?.success ? (res.data.data || []) : [];
      setRecords(rows);
      return rows;
    } catch (error) {
      // ไม่ใส่ข้อมูลตัวอย่างแทน เพราะบันทึกทางการพยาบาลต้องแยกออกว่าอันไหนของจริง
      console.error('Error fetching pain records:', error);
      setRecords([]);
      return [];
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
        const rows = await fetchRecords();
        // เปิดจากช่องเวลาในใบปรอท: ช่องนั้นมีการประเมินแล้ว → เปิดรายการล่าสุดของช่องมาให้ดู/แก้
        // (ตั้งก่อน setLoading(false) ใน tick เดียวกัน ฟอร์มจึงขึ้นมาพร้อมค่าของรายการนั้นเลย)
        if (initialAt) {
          const hit = rows.filter(r => sameSlot(dayjs(r.record_datetime), initialAt))
            .sort((a, b) => dayjs(b.record_datetime).valueOf() - dayjs(a.record_datetime).valueOf())[0];
          if (hit) {
            setEditing(hit);
            setLiveScore(hit.assessment_tool === 'CPOT' ? 0 : hit.pain_score);
          }
        }
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [an, getHeaders, fetchRecords, initialAt]);

  /** เปิดรายการเดิมมาแก้ (จากช่องในใบปรอท การ์ดแนวโน้ม หรือตาราง) */
  const startEdit = (rec: PainRecord) => {
    setEditing(rec);
    form.resetFields();
    form.setFieldsValue(toFormValues(rec, startAt, true));
    setLiveScore(rec.assessment_tool === 'CPOT' ? 0 : rec.pain_score);
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** กลับเป็นลงรายการใหม่ (คงเครื่องมือเดิมไว้ เวลาเป็นช่องที่คลิกหรือเวลาปัจจุบัน) */
  const startNew = (tool?: string) => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue(toFormValues(null, initialAt ?? dayjs(), !!initialAt, tool));
    setLiveScore(0);
  };
  /** ลงคะแนนประเมินซ้ำ: เปิดรายการเดิม เติมเวลาที่ผ่านไป แล้วเลื่อนไปที่ช่องคะแนนหลังจัดการ */
  const startReassess = (rec: PainRecord) => {
    startEdit(rec);
    if (!rec.reassess_time) {
      const m = dayjs().diff(dayjs(rec.record_datetime), 'minute');
      form.setFieldValue('reassess_time', m < 60 ? `${m} นาที` : `${Math.floor(m / 60)} ชม. ${m % 60} นาที`);
    }
    setTimeout(() => {
      const el = document.getElementById('reassess_score');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
    }, 350);
  };
  const slotRecords = initialAt
    ? records.filter(r => sameSlot(dayjs(r.record_datetime), initialAt)).sort((a, b) => dayjs(a.record_datetime).valueOf() - dayjs(b.record_datetime).valueOf())
    : [];

  const onFinish = async (raw: unknown) => {
    setSaving(true);
    const values = raw as PainFormValues;
    const cpot = values.assessment_tool === 'CPOT' ? values.cpot : undefined;
    const score = cpot ? (cpot.facial ?? 0) + (cpot.body ?? 0) + (cpot.muscle ?? 0) + (cpot.airway ?? 0) : (values.pain_score ?? 0);
    const painLevel = cpot ? cpotLevel(score) : getPainLevel(score);

    try {
      const headers = getHeaders();
      const payload = {
        an, admission_list_id: patient?.admission_list_id,
        ward_code: patient?.ward || getUserProfile()?.ward_code || '',
        ward_name: patient?.wardName || getUserProfile()?.ward_name || '',
        staff_id: String(getUserProfile()?.staff_id || ''),
        record_datetime: values.record_datetime ? dayjs(values.record_datetime).format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss'),
        shift: values.shift || null,
        assessment_tool: values.assessment_tool || 'NRS',
        pain_score: score,
        pain_level: painLevel,
        tool_items: cpot ?? null,
        location: values.location || null,
        character: values.character || null,
        onset: values.onset || null,
        duration: values.duration || null,
        aggravating: values.aggravating || null,
        alleviating: values.alleviating || null,
        intervention: values.intervention || null,
        reassess_score: values.reassess_score ?? null,
        reassess_time: values.reassess_time || null,
        // คอลัมน์นี้เป็น NOT NULL — ถ้าผู้ใช้ลบชื่อออก ให้ย้อนกลับไปใช้ชื่อผู้ที่ล็อกอินอยู่
        nurse_name: values.nurse_name || (getUserProfile()?.fullname || getUserProfile()?.name) || '',
      };
      if (editing) await axios.put(`/api/v1/nursing-records/pain/${editing.id}`, payload, { headers });
      else await axios.post('/api/v1/nursing-records/pain', payload, { headers });
      Swal.fire({ icon: 'success', title: 'สำเร็จ', text: editing ? 'แก้ไขการประเมินสำเร็จ' : 'บันทึกการประเมินสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      startNew(values.assessment_tool || 'NRS');
      await fetchRecords();
      onSaved?.({ pain_score: Number(payload.pain_score), assessment_tool: String(payload.assessment_tool), record_datetime: String(payload.record_datetime) });
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      // แสดงเหตุผลจริงจาก server เพื่อให้แก้ที่ต้นเหตุได้ ไม่ใช่บอกแค่ว่าผิดพลาด
      const detail = axios.isAxiosError(error)
        ? (error.response?.data as { message?: string })?.message
        : undefined;
      Swal.fire({ icon: 'error', title: `ผิดพลาด (${status ?? 'Network Error'})`, text: detail ?? 'เกิดข้อผิดพลาด', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const headers = getHeaders();
      await axios.delete(`/api/v1/nursing-records/pain/${id}`, { headers });
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      if (editing?.id === id) startNew();
      await fetchRecords();
      onSaved?.();
    } catch {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  const livePainLevel = getPainLevel(liveScore);
  const livePainCfg = painScaleColors[livePainLevel];

  const sortedRecords = [...records].sort((a, b) => dayjs(b.record_datetime).unix() - dayjs(a.record_datetime).unix());
  const latestRecord = sortedRecords[0];


  const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
  const admitDate = patient?.admitDateTimeIso || patient?.reg_datetime;
  const formattedAdmitDate = admitDate ? dayjs(admitDate).format('DD/MM/BBBB HH:mm') : '-';

  return (
    <div className={embedded ? 'font-sans @container' : 'bg-slate-50 min-h-screen font-sans'}>
      <style>{`
        .pain-form .ant-form-item { margin-bottom: 10px; }
        .pain-form .ant-form-item-label { padding-bottom: 2px; }
        .pain-form .ant-form-item-label > label { font-weight: 600; font-size: 13px; }
        .pain-form .pain-detail .ant-collapse-header { padding: 4px 12px !important; align-items: center !important; }
      `}</style>
      {!embedded && <Navbar />}
      <div className={embedded ? '' : 'p-3 sm:p-4'}>
        {/* Header (ในลิ้นชักใช้หัวของลิ้นชักแทน) */}
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiHeartbeatBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบประเมินความปวด (Pain Assessment)</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="text-white/90 text-sm font-semibold">{patientName}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bed || patient?.bedno || '-'}</span>
                <span className="text-white/70 text-xs">Admit: {formattedAdmitDate}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {latestRecord && (
              <div className={`rounded-lg px-4 py-1.5 text-center ${['severe', 'worst'].includes(levelOfRecord(latestRecord)) ? 'bg-red-500/30' : levelOfRecord(latestRecord) === 'moderate' ? 'bg-orange-400/30' : 'bg-green-500/30'}`}>
                <div className="text-white/70 text-xs">ล่าสุด</div>
                <div className="text-white font-bold text-lg">{latestRecord.pain_score}/{maxOf(latestRecord.assessment_tool)}{latestRecord.assessment_tool === 'CPOT' ? ' CPOT' : ''}</div>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <div className={embedded ? 'grid grid-cols-1 @3xl:grid-cols-5 gap-4' : 'grid grid-cols-1 lg:grid-cols-5 gap-4'}>
            {/* ฟอร์ม - ซ้าย 2 ส่วน · จัดแบบเดียวกับหน้าบันทึกสัญญาณชีพ: การ์ดแยกหัวข้อ ปุ่มใหญ่ รายละเอียดที่ไม่บังคับพับไว้ */}
            <div className={`@container ${embedded ? '@3xl:col-span-2' : 'lg:col-span-2'}`}>
              <div ref={formTop} />
              {/* รายการในช่องเวลาที่คลิกมาจากใบปรอท — กดเพื่อเปิดดู/แก้ */}
              {slotRecords.length > 0 && (
                <div className="mb-3 rounded-lg border border-gray-200 bg-white p-2">
                  <div className="text-xs font-semibold text-gray-600 mb-1">
                    ช่อง {String(Math.floor(initialAt!.hour() / 4) * 4).padStart(2, '0')}:00–{String(Math.floor(initialAt!.hour() / 4) * 4 + 3).padStart(2, '0')}:59 น. มี {slotRecords.length} รายการ (กดเพื่อดู/แก้)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {slotRecords.map(r => (
                      <Button key={r.id} size="small" type={editing?.id === r.id ? 'primary' : 'default'} onClick={() => startEdit(r)}>
                        {dayjs(r.record_datetime).format('HH:mm')} · {r.assessment_tool === 'CPOT' ? `CPOT ${r.pain_score}/8` : `${r.pain_score}/10`}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {editing && (
                <Alert type="info" showIcon className="mb-3!"
                  title={<span className="text-sm">กำลังแก้รายการ <b>{dayjs(editing.record_datetime).format('DD/MM HH:mm')} น.</b> · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ประเมินครั้งใหม่ (เช่น ประเมินซ้ำรอบถัดไป) ให้กด ลงรายการใหม่</span>}
                  action={<Button size="small" icon={<PiPlusBold />} onClick={() => startNew(form.getFieldValue('assessment_tool'))}>ลงรายการใหม่</Button>} />
              )}
              <Form form={form} layout="vertical" onFinish={onFinish} size="large"
                initialValues={toFormValues(editing, startAt, !!initialAt)}
                className="pain-form grid grid-cols-1 gap-3 @2xl:grid-cols-2"
              >
                {/* ---------- เวลา ---------- */}
                <PainSection title="เวลาที่ประเมิน" tone="slate" icon={<PiClockBold />}
                  extra={<span className="text-xs font-semibold text-slate-500">{editing ? 'แก้ไขรายการเดิม' : 'รายการใหม่'}</span>}>
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <Form.Item name="record_datetime" rules={[{ required: true, message: 'ระบุเวลาที่ประเมิน' }]} className="mb-2!">
                      <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" className="w-full" allowClear={false}
                        onChange={d => d && form.setFieldValue('shift', d.hour() < 8 ? 'ดึก' : d.hour() < 16 ? 'เช้า' : 'บ่าย')} />
                    </Form.Item>
                    <Form.Item name="shift" className="mb-2!">
                      <Segmented options={[{ value: 'ดึก', label: 'ดึก' }, { value: 'เช้า', label: 'เช้า' }, { value: 'บ่าย', label: 'บ่าย' }]} />
                    </Form.Item>
                  </div>
                  <Form.Item name="nurse_name" className="mb-0!">
                    <Input size="middle" prefix={<span className="text-xs text-slate-500 font-semibold">ผู้ประเมิน</span>} placeholder="ระบุชื่อ" />
                  </Form.Item>
                </PainSection>

                {/* ---------- เครื่องมือ: เลือกกลุ่มก่อน (ปุ่มใหญ่) แล้วเลือกเครื่องมือในกลุ่ม ---------- */}
                <PainSection title="เครื่องมือประเมิน" tone="rose" icon={<PiWrenchBold />}>
                  <ToolGroupPicker value={tool} onChange={t => { form.setFieldValue('assessment_tool', t); }} />
                  <Form.Item name="assessment_tool" rules={[{ required: true }]} className="mt-2 mb-0!">
                    <Segmented block size="middle"
                      options={(SELF_TOOLS.some(t => t.value === tool) || !tool ? SELF_TOOLS : OBS_TOOLS).map(t => ({ value: t.value, label: t.label }))} />
                  </Form.Item>
                  <div className="text-[11px] text-gray-500 mt-1">
                    {(SELF_TOOLS.find(t => t.value === tool) ?? OBS_TOOLS.find(t => t.value === tool))?.hint}
                  </div>
                </PainSection>

                {/* ---------- คะแนน ---------- */}
                <PainSection title={isCpot ? 'คะแนน CPOT' : 'ระดับความปวด (0-10)'} tone="rose" icon={<PiGaugeBold />} className="@2xl:col-span-2"
                  extra={isCpot
                    ? <span className={`text-sm font-bold ${cpotFilled === 4 ? painScaleColors[cpotLv].text : 'text-gray-400'}`}>{cpotFilled === 4 ? `${cpotTotal}/8 · ${CPOT_SHORT[cpotLv]}` : `ให้คะแนนแล้ว ${cpotFilled}/4 ด้าน`}</span>
                    : <span className={`text-sm font-bold ${livePainCfg.text}`}>{liveScore}/10 · {painLevelLabel[livePainLevel]}</span>}>
                  {/* CPOT: ฟิลด์อยู่ในฟอร์มตลอด (hidden) ค่าไม่หายเมื่อสลับเครื่องมือไปมา */}
                  <div hidden={!isCpot} className="grid grid-cols-1 gap-x-3 @2xl:grid-cols-2 [&_.ant-form-item-label_label]:h-auto! [&_.ant-form-item-label_label]:whitespace-normal! [&_.ant-form-item-label_label]:leading-snug!">
                    {CPOT_ITEMS.map(it => (
                      <Form.Item key={it.key} name={['cpot', it.key]} label={it.title} extra={it.hint}
                        rules={isCpot ? [{ required: true, message: 'กรุณาให้คะแนนด้านนี้' }] : []}>
                        <CpotChoice levels={it.levels} />
                      </Form.Item>
                    ))}
                    <Form.Item name={['cpot', 'airway_mode']} label="ผู้ป่วยใส่ท่อช่วยหายใจหรือไม่ (เลือกหัวข้อของด้านที่ 4)">
                      <Segmented block size="middle" options={[{ value: 'ventilator', label: 'ใส่ท่อช่วยหายใจ' }, { value: 'vocal', label: 'ไม่ได้ใส่ท่อ' }]} />
                    </Form.Item>
                    <Form.Item name={['cpot', 'airway']} label={CPOT_AIRWAY[airwayMode].title} className="mb-0!"
                      rules={isCpot ? [{ required: true, message: 'กรุณาให้คะแนนด้านนี้' }] : []}>
                      <CpotChoice levels={CPOT_AIRWAY[airwayMode].levels} />
                    </Form.Item>
                    {cpotFilled === 4 && (
                      <div className={`mt-2 rounded-lg @2xl:col-span-2 px-3 py-2 text-center font-bold text-sm border ${painScaleColors[cpotLv].text}`}
                        style={{ background: `${painScaleColors[cpotLv].bg}55`, borderColor: painScaleColors[cpotLv].border }}>
                        CPOT {cpotTotal}/8 · {cpotLevelLabel[cpotLv]}
                      </div>
                    )}
                  </div>
                  <div hidden={isCpot}>
                    <Form.Item name="pain_score" className="mb-0!">
                      <PainScorePicker onPick={setLiveScore} />
                    </Form.Item>
                    <div className="mt-1.5 flex justify-between px-1 text-xs text-gray-500">
                      <span>0 ไม่ปวด</span><span>1-3 เล็กน้อย</span><span>4-6 ปานกลาง</span><span>7-10 มาก</span>
                    </div>
                  </div>
                </PainSection>

                {/* ---------- รายละเอียดความปวด: ไม่บังคับ พับไว้ แสดงบรรทัดสรุป ---------- */}
                <PainSection title="ลักษณะความปวด" tone="violet" icon={<PiMapPinBold />}>
                  <div className="grid grid-cols-2 gap-x-2">
                    <Form.Item label="ตำแหน่ง" name="location">
                      <Select placeholder="เลือกตำแหน่ง" allowClear showSearch>
                        {painLocations.map(loc => <Option key={loc} value={loc}>{loc}</Option>)}
                      </Select>
                    </Form.Item>
                    <Form.Item label="ลักษณะ" name="character">
                      <Select placeholder="เลือกลักษณะ" allowClear showSearch>
                        {painCharacters.map(ch => <Option key={ch} value={ch}>{ch}</Option>)}
                      </Select>
                    </Form.Item>
                  </div>
                  <Collapse size="small" ghost className="pain-detail -mx-3!" items={[{
                    key: 'd', forceRender: true,
                    label: (
                      <span className="text-xs text-gray-500">
                        <b className="text-gray-700">รายละเอียดเพิ่มเติม</b>
                        {' '}· เริ่มปวด {wOnset || '-'} · ระยะเวลา {wDuration || '-'} · ปวดมากขึ้นเมื่อ {wAggr || '-'} · ทุเลาเมื่อ {wAllev || '-'}
                      </span>
                    ),
                    children: (
                      <div className="grid grid-cols-2 gap-x-2">
                        <Form.Item label="เวลาเริ่มปวด" name="onset"><Input placeholder="เช่น หลังผ่าตัด" /></Form.Item>
                        <Form.Item label="ระยะเวลา" name="duration"><Input placeholder="เช่น ตลอดเวลา" /></Form.Item>
                        <Form.Item label="ทำให้ปวดมากขึ้น" name="aggravating"><Input placeholder="เช่น เคลื่อนไหว ไอ" /></Form.Item>
                        <Form.Item label="ทำให้ปวดน้อยลง" name="alleviating"><Input placeholder="เช่น พัก นอนนิ่ง" /></Form.Item>
                      </div>
                    ),
                  }]} />
                </PainSection>

                {/* ---------- การจัดการ ---------- */}
                <PainSection title="การจัดการความปวดและประเมินซ้ำ" tone="blue" icon={<PiFirstAidKitBold />}>
                  {needsManagement && (
                    <Alert type="warning" showIcon className="mb-2!" title="ความปวดระดับ moderate / severe ต้องได้รับการจัดการ แล้วประเมินซ้ำ" />
                  )}
                  <Form.Item label="การจัดการ/การพยาบาล" name="intervention"
                    rules={needsManagement ? [{ required: true, message: 'CPOT ตั้งแต่ 3 ต้องระบุการจัดการความปวด' }] : []}>
                    <TextArea autoSize={{ minRows: 2, maxRows: 5 }} placeholder="กดเลือกจากรายการด้านล่าง หรือพิมพ์เอง เช่น ชื่อยาและขนาดยา" />
                  </Form.Item>
                  <div className="-mt-1 mb-3 space-y-1.5" aria-label="ข้อความช่วยกรอกการจัดการความปวด">
                    {INTERVENTION_GROUPS.map(g => (
                      <div key={g.title} className="flex flex-wrap items-center gap-1">
                        <span className="w-14 shrink-0 text-xs font-semibold text-blue-800">{g.title}</span>
                        {g.items.map(it => <QuickChip key={it} on={ivPicked.includes(it)} onClick={() => toggleIntervention(it)}>{it}</QuickChip>)}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-2">
                    <Form.Item label="คะแนนหลัง Reassess" name="reassess_score" className="mb-0!">
                      <Select placeholder="คะแนน" allowClear>
                        {Array.from({ length: maxOf(tool) + 1 }, (_, s) => <Option key={s} value={s}>{s}</Option>)}
                      </Select>
                    </Form.Item>
                    <div>
                      <Form.Item label="Reassess เวลา" name="reassess_time" className="mb-1!">
                        <Input placeholder="เช่น 30 นาที" />
                      </Form.Item>
                      <div className="flex flex-wrap gap-1" aria-label="เวลาประเมินซ้ำที่ใช้บ่อย">
                        {REASSESS_TIMES.map(t => (
                          <QuickChip key={t} on={wReassessTime === t} onClick={() => form.setFieldValue('reassess_time', wReassessTime === t ? undefined : t)}>{t}</QuickChip>
                        ))}
                      </div>
                    </div>
                  </div>
                </PainSection>

                {/* ปุ่มบันทึกติดล่างจอ ไม่ต้องเลื่อนหาท้ายฟอร์มยาว */}
                <div className="sticky bottom-0 z-10 -mx-1 px-1 pt-2 pb-2 @2xl:col-span-2 bg-linear-to-t from-slate-50 via-slate-50 to-transparent">
                  <Button type="primary" htmlType="submit" icon={<VscSave />} loading={saving}
                    className="bg-rose-500 hover:bg-rose-600! w-full shadow-md" size="large">
                    {editing ? 'บันทึกการแก้ไข' : 'บันทึกการประเมินความปวด'}
                  </Button>
                </div>
              </Form>
            </div>

            {/* แผงขวา: สิ่งที่ต้องทำตอนนี้ · กราฟคะแนน+ผลหลังจัดการ · บันทึกเรียงตามวัน */}
            <Card size="small" className={`shadow-sm rounded-xl border border-gray-100 [&_.ant-card-body]:p-0 ${embedded ? '@3xl:col-span-3' : 'lg:col-span-3'}`}>
              <PainOverview records={records} editingId={editing?.id} onEdit={startEdit} onDelete={id => void handleDelete(id)} onReassess={startReassess} />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
