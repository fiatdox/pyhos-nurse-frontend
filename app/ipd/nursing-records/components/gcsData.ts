/**
 * เกณฑ์ Glasgow Coma Scale — ใช้ร่วมกันระหว่างหน้าบันทึก (GCSAssessment) และใบพิมพ์ (GCSPDF)
 * ไม่มี class ของ Tailwind ในไฟล์นี้ (ใบพิมพ์ใช้ไม่ได้)
 */

export const GCS_KEYS = ['eye_opening', 'verbal_response', 'motor_response'] as const;
export type GcsKey = typeof GCS_KEYS[number];

export interface GcsOption { value: number; label: string; sub: string }
export const GCS_SCALE: Record<GcsKey, { letter: string; label: string; en: string; max: number; options: GcsOption[] }> = {
  eye_opening: {
    letter: 'E', label: 'การลืมตา', en: 'Eye opening', max: 4,
    options: [
      { value: 4, label: 'ลืมตาเอง', sub: 'Spontaneous' }, { value: 3, label: 'ลืมตาเมื่อเรียก', sub: 'To voice' },
      { value: 2, label: 'ลืมตาเมื่อเจ็บ', sub: 'To pain' }, { value: 1, label: 'ไม่ลืมตา', sub: 'None' },
    ],
  },
  verbal_response: {
    letter: 'V', label: 'การพูด', en: 'Verbal response', max: 5,
    options: [
      { value: 5, label: 'พูดรู้เรื่อง', sub: 'Oriented' }, { value: 4, label: 'พูดสับสน', sub: 'Confused' },
      { value: 3, label: 'พูดไม่เป็นประโยค', sub: 'Inappropriate words' }, { value: 2, label: 'ส่งเสียงไม่เป็นคำ', sub: 'Incomprehensible sounds' },
      { value: 1, label: 'ไม่ส่งเสียง', sub: 'None' },
    ],
  },
  motor_response: {
    letter: 'M', label: 'การเคลื่อนไหว', en: 'Motor response', max: 6,
    options: [
      { value: 6, label: 'ทำตามคำสั่ง', sub: 'Obeys commands' }, { value: 5, label: 'ชี้ตำแหน่งเจ็บ', sub: 'Localizes pain' },
      { value: 4, label: 'ดึงหนี', sub: 'Withdrawal' }, { value: 3, label: 'งอแขนผิดปกติ', sub: 'Abnormal flexion' },
      { value: 2, label: 'เหยียดแขนผิดปกติ', sub: 'Extension' }, { value: 1, label: 'ไม่เคลื่อนไหว', sub: 'None' },
    ],
  },
};

export type GcsLevel = 'coma_deep' | 'severe' | 'moderate' | 'mild';
export const getGCSLevel = (score: number): GcsLevel => {
  if (score <= 3) return 'coma_deep';
  if (score <= 8) return 'severe';
  if (score <= 12) return 'moderate';
  return 'mild';
};
export const GCS_LEVEL_LABEL: Record<GcsLevel, string> = {
  coma_deep: 'Deep Coma (3)', severe: 'Severe (4-8)', moderate: 'Moderate (9-12)', mild: 'Mild (13-15)',
};

export const REACTION_TH: Record<string, string> = { brisk: 'ไว', sluggish: 'ช้า', fixed: 'ไม่หด' };
export const REACTION_EN: Record<string, string> = { brisk: 'Brisk', sluggish: 'Sluggish', fixed: 'Fixed' };
/** "3 mm" + "brisk" → "3 ไว" · ไม่ระบุขนาด = "-" */
export const pupilText = (size?: string | null, reaction?: string | null) =>
  (size ? `${size.replace(' mm', '')}${reaction ? ` ${REACTION_TH[reaction] ?? reaction}` : ''}` : '-');
