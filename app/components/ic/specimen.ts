/*
  สิ่งส่งตรวจ (Specimen) ของผลเพาะเชื้อ ใช้ร่วมกันหลายหน้า (/ic/ipd, ผัง 3D เชื้อดื้อยา)
  สีต้องตรงกันทุกหน้า ไม่งั้นคนอ่านจะจำสีผิดระหว่างหน้า
*/

/** สิ่งส่งตรวจแบบย่อ: ตัดเลขขวดเลือด (I, II, III) และวงเล็บท้าย ให้รวมเป็นแหล่งเดียวกัน (ตรงกับ backend mdrRecent.sourceOf) */
export const NO_SPECIMEN = 'ไม่ระบุ';
export const sourceOf = (specimen: string) =>
  specimen.replace(/\s*\(.*\)\s*$/, '').replace(/\s+(I{1,3}|IV)$/i, '').trim() || NO_SPECIMEN;

/**
 * สีของสิ่งส่งตรวจ — จำง่ายตามชนิด ไม่ใช่สีสุ่ม: เลือด = แดง, ปัสสาวะ = เหลือง, เสมหะ/ทางเดินหายใจ = ฟ้า,
 * หนอง/แผล = เขียว, อุจจาระ = น้ำตาล, น้ำในช่องร่างกาย/CSF = ม่วง, สายสวน/ปลายสาย = คราม
 * คลาส -100/-800 ทุกสีมีค่าโหมดมืดใน globals.css แล้ว
 * ชื่อสิ่งส่งตรวจยังเขียนเป็นตัวอักษรเสมอ สีเป็นแค่ตัวช่วยกวาดตา
 */
const SPECIMEN_TONES: { match: RegExp; tone: string; dot: string }[] = [
  { match: /blood|h\/c|hemo/i, tone: 'bg-red-100 text-red-800 border-red-200', dot: 'bg-red-500' },
  { match: /urine|u\/c/i, tone: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  { match: /sputum|trach|bronch|\bbal\b|\bett\b|naso|throat|respir/i, tone: 'bg-sky-100 text-sky-800 border-sky-200', dot: 'bg-sky-500' },
  { match: /pus|wound|swab|tissue|abscess|ulcer|sore/i, tone: 'bg-lime-100 text-lime-800 border-lime-200', dot: 'bg-lime-600' },
  { match: /stool|feces|rectal/i, tone: 'bg-stone-100 text-stone-800 border-stone-300', dot: 'bg-stone-500' },
  { match: /csf|fluid|pleural|ascit|pdf|dialysate|bile|joint|synovial/i, tone: 'bg-violet-100 text-violet-800 border-violet-200', dot: 'bg-violet-500' },
  { match: /tip|catheter|line/i, tone: 'bg-indigo-100 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500' },
];
const OTHER_TONE = { tone: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' };
export const specimenTone = (specimen: string) => SPECIMEN_TONES.find(t => t.match.test(specimen)) ?? OTHER_TONE;
