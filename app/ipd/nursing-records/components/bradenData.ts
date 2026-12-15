/**
 * ข้อมูล Braden Scale ที่หน้าบันทึกและใบพิมพ์ (PDF) ใช้ร่วมกัน
 * คำอธิบายตัวเลือก ระดับ Alert เกณฑ์ประเมินซ้ำ ปัจจัยเสี่ยง และแผนการพยาบาล ตามแบบฟอร์ม PI ของโรงพยาบาล
 */

export const BRADEN_KEYS = ['sensory_perception', 'moisture', 'activity', 'mobility', 'nutrition', 'friction_shear'] as const;
export type BradenKey = typeof BRADEN_KEYS[number];
/** title = ชื่อระดับภาษาอังกฤษตาม Braden · desc = คำอธิบายภาษาไทย */
export type BradenOption = { value: number; title: string; desc: string };

/** label = หัวข้อ · en = ชื่ออังกฤษ · short = ชื่อย่อในประวัติ/กราฟ */
export const bradenItems: Record<BradenKey, { label: string; en: string; short: string; hint: string; options: BradenOption[] }> = {
  sensory_perception: {
    label: 'การรับความรู้สึก', en: 'Sensory Perception', short: 'รับรู้', hint: 'ตอบสนองต่อความไม่สบายจากแรงกด',
    options: [
      { value: 1, title: 'Completely Limited', desc: 'ไม่ตอบสนองต่อการกระตุ้นด้วยความเจ็บปวด' },
      { value: 2, title: 'Very Limited', desc: 'ตอบสนองแต่เพียงความรู้สึกเจ็บปวดเท่านั้น' },
      { value: 3, title: 'Slightly Limited', desc: 'ตอบสนองต่อการสื่อสารเป็นคำพูด แต่ทำได้ไม่ทุกครั้ง' },
      { value: 4, title: 'No Impairment', desc: 'สามารถตอบสนองสิ่งที่ต้องการได้ ประสาทการรับรู้ปกติ' },
    ],
  },
  moisture: {
    label: 'ความเปียกชื้นของผิวหนัง', en: 'Moisture', short: 'ความชื้น', hint: 'ความถี่ที่ผิวหนังเปียกชื้น',
    options: [
      { value: 1, title: 'Constantly Moist', desc: 'ผิวหนังเปียกชื้นตลอดเวลา จากเหงื่อและปัสสาวะ' },
      { value: 2, title: 'Very Moist', desc: 'ผิวหนังค่อนข้างเปียกชื้น แต่ไม่ใช่ตลอดเวลา เปลี่ยนผ้าปูที่นอนอย่างน้อย 1 ครั้ง/เวร' },
      { value: 3, title: 'Occasionally Moist', desc: 'ผิวหนังเปียกชื้นเป็นครั้งคราว เปลี่ยนผ้าปูที่นอนอย่างน้อยวันละ 1 ครั้ง' },
      { value: 4, title: 'Rarely Moist', desc: 'ผิวหนังแห้งปกติ เปลี่ยนผ้าปูที่นอนตามปกติ' },
    ],
  },
  activity: {
    label: 'กิจกรรม', en: 'Activity', short: 'กิจกรรม', hint: 'การลุกจากเตียงและการเดิน',
    options: [
      { value: 1, title: 'Bedfast', desc: 'อยู่บนเตียงตลอดเวลา' },
      { value: 2, title: 'Chairfast', desc: 'ถูกจำกัดอยู่บนเก้าอี้ / ลงน้ำหนักบนเท้าทั้ง 2 ข้างไม่ได้' },
      { value: 3, title: 'Walks Occasionally', desc: 'เดินระยะสั้นๆ อาจมีผู้ช่วยพยุง เวลาส่วนใหญ่อยู่บนที่นอน' },
      { value: 4, title: 'Walks Frequently', desc: 'เดินได้เอง ลุกเดินอย่างน้อย 2 ครั้ง/วัน' },
    ],
  },
  mobility: {
    label: 'การเคลื่อนไหว', en: 'Mobility', short: 'เคลื่อนไหว', hint: 'การเปลี่ยนท่าหรือขยับตัว',
    options: [
      { value: 1, title: 'Completely Immobile', desc: 'เคลื่อนไหวไม่ได้เลย' },
      { value: 2, title: 'Very Limited', desc: 'มีข้อจำกัดมาก เปลี่ยนท่าได้เองบางครั้งและทำได้เพียงเล็กน้อย' },
      { value: 3, title: 'Slightly Limited', desc: 'มีข้อจำกัดเล็กน้อย เปลี่ยนท่าได้บ่อย' },
      { value: 4, title: 'No Limitation', desc: 'ไม่มีข้อจำกัด เคลื่อนไหวแขนขาได้อย่างอิสระ' },
    ],
  },
  nutrition: {
    label: 'โภชนาการ', en: 'Nutrition', short: 'โภชนาการ', hint: 'รูปแบบการรับประทานอาหาร',
    options: [
      { value: 1, title: 'Very Poor', desc: 'NPO / รับประทานอาหารได้ 1/3 ถาด' },
      { value: 2, title: 'Probably Inadequate', desc: 'Feed รับได้บ้าง / รับประทานอาหารได้ 1/2 ถาด' },
      { value: 3, title: 'Adequate', desc: 'Feed รับได้หมด / รับประทานอาหารได้มากกว่า 1/2 ถาด' },
      { value: 4, title: 'Excellent', desc: 'รับประทานอาหารได้หมดถาดทุกมื้อ' },
    ],
  },
  friction_shear: {
    label: 'แรงเสียดสีและแรงเฉือน', en: 'Friction & Shear', short: 'เสียดทาน', hint: 'การเลื่อนตัวและแรงเสียดสีกับพื้นผิว',
    options: [
      { value: 1, title: 'Problem', desc: 'ต้องใช้ผู้ช่วยปานกลางถึงมากในการเคลื่อนย้าย มีกล้ามเนื้อหดเกร็ง' },
      { value: 2, title: 'Potential Problem', desc: 'ทรงตัวบนเตียงหรือเก้าอี้ได้ดี แต่มีการไหลเลื่อนเป็นครั้งคราว' },
      { value: 3, title: 'No Apparent Problem', desc: 'ทรงตัวอยู่ในตำแหน่งที่เหมาะสมทั้งบนเตียงและเก้าอี้ได้ตลอดเวลา' },
    ],
  },
};
export const MIN_SCORE = 6;
export const MAX_SCORE = 23;

export type Risk = 'very_high' | 'high' | 'moderate' | 'mild' | 'no_risk';
export const getRiskLevel = (score: number): Risk => {
  if (score <= 9) return 'very_high';
  if (score <= 12) return 'high';
  if (score <= 14) return 'moderate';
  if (score <= 18) return 'mild';
  return 'no_risk';
};
/** ชื่อระดับความเสี่ยงจากคะแนน */
export const RISK_LABEL: Record<Risk, string> = {
  very_high: 'เสี่ยงสูงมาก', high: 'เสี่ยงสูง', moderate: 'เสี่ยงปานกลาง', mild: 'มีความเสี่ยง', no_risk: 'ไม่มีความเสี่ยง',
};
export const RISK_RANGE: Record<Risk, string> = { very_high: '≤9', high: '10–12', moderate: '13–14', mild: '15–18', no_risk: '19–23' };

/** Stage แผลกดทับ — ค่าที่เก็บ (ตรงกับ server) */
export const PI_STAGES: { value: string; label: string; desc: string }[] = [
  { value: '1', label: 'Stage 1', desc: 'ผิวยังไม่ฉีกขาด รอยแดงกดแล้วไม่จาง' },
  { value: '2', label: 'Stage 2', desc: 'สูญเสียผิวบางส่วน แผลตื้นชมพู/แดง หรือตุ่มน้ำใส' },
  { value: '3', label: 'Stage 3', desc: 'สูญเสียผิวทั้งหมด ลึกถึงชั้นไขมัน' },
  { value: '4', label: 'Stage 4', desc: 'ลึกจนเห็นกล้ามเนื้อ เส้นเอ็น หรือกระดูก' },
  { value: 'U', label: 'Unstageable', desc: 'เนื้อตาย/สะเก็ดคลุม ประเมินความลึกไม่ได้' },
  { value: 'D', label: 'DTPI', desc: 'Deep Tissue Pressure Injury รอยม่วงคล้ำ/ตุ่มน้ำเลือด' },
];
export const piStageLabel = (v: string | null | undefined) => PI_STAGES.find(s => s.value === v)?.label ?? '';

export const PATIENT_TYPES = ['OBS', 'GYNE', 'MED', 'ONCO', 'GEN SURG', 'URO', 'ORTHO', 'PLASTIC', 'NEURO', 'EYE', 'ENT', 'PED', 'OTHER'] as const;
export const patientTypeLabel = (v: string | null | undefined) => (v === 'PED' ? 'PED (เด็ก)' : v === 'OTHER' ? 'อื่นๆ' : v ?? '');

/* ── ระดับ Alert: คะแนนร่วมกับแผลที่พบ (server คิดซ้ำและเก็บไว้) ── */
export type AlertLevel = 'RED' | 'ORANGE' | 'YELLOW' | 'BLUE' | 'GREEN';
export const bradenAlert = (total: number, stage: string | null | undefined): AlertLevel => {
  if (total <= 9 || (stage && stage !== '1')) return 'RED';
  if (total <= 12 || stage === '1') return 'ORANGE';
  if (total <= 14) return 'YELLOW';
  if (total <= 18) return 'BLUE';
  return 'GREEN';
};
export const ALERTS: Record<AlertLevel, { name: string; meaning: string; criteria: string; reassess: string; days: number | null; hex: string; soft: string }> = {
  RED: { name: 'แดง', meaning: 'เร่งด่วนสูงสุด', criteria: 'Braden ≤ 9 หรือพบแผล Stage 2–4 / Unstageable / DTPI', reassess: 'ทุก 1 วัน', days: 1, hex: '#dc2626', soft: '#fde2e2' },
  ORANGE: { name: 'ส้ม', meaning: 'เฝ้าระวังใกล้ชิด', criteria: 'Braden 10–12 หรือแผล Stage 1', reassess: 'ทุก 3 วัน', days: 3, hex: '#ea580c', soft: '#ffead9' },
  YELLOW: { name: 'เหลือง', meaning: 'เฝ้าระวัง', criteria: 'Braden 13–14', reassess: 'ทุก 5 วัน', days: 5, hex: '#ca8a04', soft: '#fff4c7' },
  BLUE: { name: 'ฟ้า', meaning: 'ติดตามต่อเนื่อง', criteria: 'Braden 15–18', reassess: 'ทุก 7 วัน', days: 7, hex: '#2563eb', soft: '#dfeaff' },
  GREEN: { name: 'เขียว', meaning: 'ตามมาตรฐาน', criteria: 'Braden ≥ 19', reassess: 'ไม่ต้องติดตามประจำ', days: null, hex: '#16a34a', soft: '#dcf5e3' },
};
export const ALERT_ORDER: AlertLevel[] = ['RED', 'ORANGE', 'YELLOW', 'BLUE', 'GREEN'];
export const reassessText = (a: AlertLevel) => ALERTS[a].days
  ? `${ALERTS[a].reassess} และเมื่อสภาพผิวหนัง/อาการเปลี่ยนแปลง`
  : 'Braden 19–23 ไม่ต้องติดตามประจำ ประเมินซ้ำเมื่อสภาพผู้ป่วย/ผิวหนังเปลี่ยนแปลง';

/* ── ปัจจัยเสี่ยงที่พบ: ด้านที่ได้ต่ำกว่าคะแนนเต็ม ── */
export const RISK_FACTORS: { key: BradenKey; label: string }[] = [
  { key: 'sensory_perception', label: 'การรับความรู้สึกลดลง / ตอบสนองต่อแรงกดได้จำกัด' },
  { key: 'moisture', label: 'ผิวหนังเปียกชื้น / เสี่ยงจากความชื้น' },
  { key: 'activity', label: 'กิจกรรมจำกัด / ลุกจากเตียงได้น้อย' },
  { key: 'mobility', label: 'เคลื่อนไหวหรือเปลี่ยนท่าได้จำกัด' },
  { key: 'nutrition', label: 'โภชนาการอาจไม่เพียงพอ' },
  { key: 'friction_shear', label: 'เสี่ยงแรงเสียดทานและแรงเฉือน' },
];
export const isRiskFactor = (key: BradenKey, score: number | null | undefined) =>
  !!score && score < bradenItems[key].options.length;

/* ── แผนการพยาบาลเฝ้าระวังและป้องกันแผลกดทับ ── */
const PREVENTION = [
  'เฝ้าระวัง: ตรวจผิวหนังทุกจุดกดทับ (ก้นกบ สะโพก ส้นเท้า ตาตุ่ม ศีรษะ) อย่างน้อยทุกเวร และเมื่ออาการเปลี่ยนแปลง',
  'สังเกตผิวแดงที่กดแล้วไม่จางหาย ผิวร้อน บวม หรือเจ็บ รายงานหัวหน้าเวร/แพทย์ทันทีเมื่อพบ',
  'ประเมินความเสี่ยงซ้ำด้วย Braden Scale ตามเกณฑ์ระดับ Alert',
  'จัดท่า/เปลี่ยนท่าลดแรงกด และส่งเสริมให้ผู้ป่วยเปลี่ยนท่าเองเมื่อทำได้',
  'ใช้อุปกรณ์ลดแรงกด/รองส้นเท้าตามข้อบ่งชี้และสภาพผู้ป่วย',
  'ดูแลผิวหนังให้สะอาด แห้ง และจัดการความชื้น/การขับถ่ายทันที',
  'ประเมินโภชนาการและการได้รับน้ำ/อาหาร ส่งต่อโภชนากรเมื่อมีข้อบ่งชี้',
  'ลดแรงเสียดทานและแรงเฉือน ตรวจผิวหนังใต้สาย/อุปกรณ์ทางการแพทย์',
  'ให้ความรู้ผู้ป่วย/ญาติเรื่องการเปลี่ยนท่า การดูแลผิวหนัง และการสังเกตอาการผิดปกติ',
];
const SURFACE = 'พิจารณาพื้นผิวรองรับ/ที่นอนลดแรงกดตามระดับความเสี่ยงและสภาพผู้ป่วย';
const WOUND = [
  'ประเมินและบันทึก Stage ตำแหน่ง ขนาด ลักษณะเนื้อเยื่อ สิ่งคัดหลั่ง กลิ่น และผิวหนังรอบแผล',
  'ลดแรงกดบริเวณแผลและจัดท่า/Off-loading ตามตำแหน่งแผลและสภาพผู้ป่วย',
  'ทำความสะอาดแผลและเลือกวิธี/วัสดุปิดแผลตามแผนการรักษาและแนวทางหน่วยงาน',
  'เฝ้าระวังอาการติดเชื้อและรายงานเมื่อพบการเปลี่ยนแปลงผิดปกติ',
  'ประเมินและจัดการความปวดก่อน/ระหว่าง/หลังทำแผลตามแผนการรักษา',
  'ประสานทีม Wound Care / แพทย์ / โภชนากร / COC ตามความจำเป็น',
];
/** รายการแผนการพยาบาลตามคะแนนและแผล — คะแนน ≤12 เพิ่มเรื่องที่นอน · พบแผลเพิ่มการดูแลแผล */
export const carePlanItems = (total: number, piFound: boolean) => {
  const acts = [...PREVENTION];
  if (total <= 12) acts.splice(4, 0, SURFACE);
  return piFound ? [...acts, ...WOUND] : acts;
};
/** บรรทัดในช่องแผนการพยาบาล → ข้อความล้วน (ตัด • - * หน้าบรรทัด) */
export const ivLine = (l: string) => l.replace(/^\s*[•\-*✓]\s*/, '').trim();

/* ── วันที่แบบไทย (ปี พ.ศ. เดือนย่อภาษาไทย) ── */
const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** "2026-12-15 10:00:00" → "15 ธ.ค. 2569" (+ " 10:00 น." เมื่อ time) */
export const thDate = (v: string | Date | null | undefined, time = false) => {
  if (!v) return '-';
  const d = typeof v === 'string' ? new Date(v.replace(' ', 'T')) : v;
  if (Number.isNaN(d.getTime())) return String(v);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getDate()} ${TH_MONTH[d.getMonth()]} ${d.getFullYear() + 543}${time ? ` ${hm} น.` : ''}`;
};
/** แบบสั้นในตาราง: "15/12/69 10:00" */
export const thShort = (v: string | null | undefined, time = true) => {
  if (!v) return '-';
  const d = new Date(v.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear() + 543).slice(-2)}${time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`;
};
