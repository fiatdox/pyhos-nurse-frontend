import { Tag, Tooltip } from 'antd';
import {
  PiWarningOctagonBold, PiWarningBold, PiBedBold, PiCheckCircleBold, PiMinusCircleBold, PiQuestionBold,
} from 'react-icons/pi';

/* ต้องตรงกับ backend src/utils/nafIcd.ts */
export type Level = 'A' | 'B' | 'C';
export type CodingStatus = 'his_unknown' | 'not_required' | 'coded_match' | 'coded_review' | 'pending_admitted' | 'missing_discharged';

export const LEVEL_TAG: Record<Level, string> = { A: 'green', B: 'orange', C: 'red' };
export const LEVEL_NAME: Record<Level, string> = { A: 'Normal–Mild', B: 'Moderate', C: 'Severe' };

/* สถานะมาพร้อมไอคอนและคำเสมอ ไม่ใช้สีอย่างเดียว */
export const STATUS_META: Record<CodingStatus, { label: string; short: string; color: string; icon: React.ComponentType<{ className?: string }>; hint: string }> = {
  missing_discharged: { label: 'จำหน่ายแล้ว ยังไม่มีรหัส', short: 'รหัสตกหล่น', color: 'red', icon: PiWarningOctagonBold, hint: 'NAF ระดับ B/C จำหน่ายแล้ว แต่ใน HIS ยังไม่มีรหัส E40–E46' },
  coded_review: { label: 'มีรหัส แต่ไม่ตรงระดับ NAF', short: 'ควรทบทวน', color: 'orange', icon: PiWarningBold, hint: 'มีรหัส E40–E46 แต่ความรุนแรงไม่ตรงกับระดับ NAF ที่รุนแรงที่สุด' },
  pending_admitted: { label: 'ยังนอนอยู่ · รอลงรหัส', short: 'ยังนอนอยู่', color: 'blue', icon: PiBedBold, hint: 'NAF ระดับ B/C ยังไม่จำหน่าย ยังไม่มีรหัส' },
  coded_match: { label: 'มีรหัสตรงระดับ', short: 'มีรหัสแล้ว', color: 'green', icon: PiCheckCircleBold, hint: 'มีรหัส E40–E46 ตรงกับระดับ NAF' },
  not_required: { label: 'ระดับ A ไม่ต้องลงรหัส', short: 'ระดับ A', color: 'default', icon: PiMinusCircleBold, hint: 'NAF ระดับ A (Normal–Mild) ไม่ต้องลงรหัส E40–E46' },
  his_unknown: { label: 'ตรวจ HIS ไม่ได้', short: 'ไม่ทราบ', color: 'default', icon: PiQuestionBold, hint: 'อ่านรหัสวินิจฉัยจาก HIS ไม่ได้ในขณะนี้' },
};

export function StatusTag({ s }: { s: CodingStatus }) {
  const m = STATUS_META[s];
  const Icon = m.icon;
  return (
    <Tooltip title={m.hint}>
      <Tag color={m.color} className="m-0 inline-flex! items-center gap-1 whitespace-nowrap"><Icon className="shrink-0" aria-hidden />{m.short}</Tag>
    </Tooltip>
  );
}

/** "2026-12-09 08:27:16" → "09/12/69 08:27" */
export const beDT = (s: string | null | undefined, time = true) =>
  s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${String(Number(s.slice(0, 4)) + 543).slice(-2)}${time && s.length > 10 ? ` ${s.slice(11, 16)}` : ''}` : '–';

export const authHeaders = () => {
  const token = typeof document === 'undefined' ? undefined : document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
