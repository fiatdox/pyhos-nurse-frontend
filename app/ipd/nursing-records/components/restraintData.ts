/**
 * ตัวเลือกของบันทึกการผูกยึด — ใช้ร่วมกันระหว่างหน้าบันทึก (RestraintRecord) และใบพิมพ์ (RestraintPDF)
 * ไม่มี class ของ Tailwind ในไฟล์นี้ (ใบพิมพ์ใช้ไม่ได้)
 */

export const restraintTypes = [
  'สายรัดข้อมือ (Wrist restraint)', 'สายรัดข้อเท้า (Ankle restraint)', 'เสื้อผูกยึด (Vest/Jacket restraint)',
  'ถุงมือป้องกัน (Mitt restraint)', 'ที่กั้นเตียง (Side rails)', 'อื่นๆ',
];
export const restraintSites = ['ข้อมือซ้าย', 'ข้อมือขวา', 'ข้อเท้าซ้าย', 'ข้อเท้าขวา', 'ลำตัว', 'มือซ้าย', 'มือขวา', 'ทั้ง 4 extremities'];
export const indications = [
  'ป้องกันดึงท่อช่วยหายใจ (ETT)', 'ป้องกันดึงสาย IV / สายต่างๆ', 'ป้องกันทำร้ายตนเอง', 'ป้องกันทำร้ายผู้อื่น',
  'สับสน กระสับกระส่าย (Agitation/Delirium)', 'ป้องกันพลัดตกจากเตียง', 'อื่นๆ',
];

export type RestraintStatus = 'active' | 'released' | 'discontinued';
export const STATUS_LABEL: Record<RestraintStatus, { th: string; en: string }> = {
  active: { th: 'กำลังผูกยึด', en: 'Active' },
  released: { th: 'ปลดชั่วคราว', en: 'Released' },
  discontinued: { th: 'หยุดผูกยึด', en: 'Discontinued' },
};

export type MonitorKey = 'circulation_check' | 'skin_check' | 'repositioning' | 'rom_exercise' | 'nutrition_hydration' | 'toileting';
/** การเฝ้าระวัง: คีย์ = ฟิลด์ที่บันทึก · must = จำเป็นทุกเวร (ฟอร์มปรอทเตือน ! ถ้าไม่ได้ตรวจ) */
export const MONITOR: { key: MonitorKey; label: string; must?: boolean }[] = [
  { key: 'circulation_check', label: 'ตรวจการไหลเวียนเลือด', must: true },
  { key: 'skin_check', label: 'ตรวจผิวหนัง', must: true },
  { key: 'repositioning', label: 'จัดท่า' },
  { key: 'rom_exercise', label: 'ROM exercise' },
  { key: 'nutrition_hydration', label: 'อาหาร/น้ำ' },
  { key: 'toileting', label: 'ขับถ่าย' },
];

export const shiftOfHour = (h: number) => (h < 8 ? 'ดึก' : h < 16 ? 'เช้า' : 'บ่าย');
/** ระยะเวลาเป็นข้อความ เช่น 2 วัน 3 ชม. · 45 นาที (นาทีที่ต่างกัน) */
export const spanText = (minutes: number) => {
  const m = Math.max(0, Math.round(minutes));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d && `${d} วัน`, h && `${h} ชม.`, !d && mm && `${mm} นาที`].filter(Boolean).join(' ') || '0 นาที';
};
