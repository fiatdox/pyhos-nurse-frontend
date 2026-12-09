/**
 * แบบบันทึก OPD งานโภชนาการ — หัวคอลัมน์ตามแบบฟอร์มที่งานโภชนาการให้มา
 * คีย์ต้องตรงกับ UD_KEYS / LAB_CODES ใน backend src/controllers/nutritionOpdController.ts
 */

export const UD_LIST: { key: string; label: string; hint: string }[] = [
    { key: 'ht', label: 'HT', hint: 'ความดันโลหิตสูง (I10–I15)' },
    { key: 'dlp', label: 'DLP', hint: 'ไขมันในเลือดผิดปกติ (E78)' },
    { key: 'dmt1', label: 'DMT1', hint: 'เบาหวานชนิดที่ 1 (E10)' },
    { key: 'dmt2', label: 'DMT2', hint: 'เบาหวานชนิดที่ 2 (E11, E14)' },
    { key: 'ckd', label: 'CKD', hint: 'ไตวายเรื้อรัง (N18)' },
    { key: 'heart', label: 'หัวใจ', hint: 'โรคหัวใจ (I05–I09, I20–I25, I34–I38, I42, I48, I50)' },
    { key: 'gout', label: 'Gout', hint: 'เกาต์ (M10)' },
    { key: 'other', label: 'โรคอื่นๆ', hint: 'เช่น ตับ มะเร็ง สมองเสื่อม' },
];

/** ค่าแลปตามลำดับหัวตาราง (BP กับ Pulse อยู่หน้าสุด แยกเก็บเป็นตัวเลข) */
export const LAB_LIST: { key: string; label: string; unit: string }[] = [
    { key: 'hba1c', label: 'HbA1C', unit: '%' },
    { key: 'fbs', label: 'FBS', unit: 'mg/dL' },
    { key: 'tg', label: 'TG', unit: 'mg/dL' },
    { key: 'ldl', label: 'LDL', unit: 'mg/dL' },
    { key: 'chol', label: 'Chol', unit: 'mg/dL' },
    { key: 'hdl', label: 'HDL', unit: 'mg/dL' },
    { key: 'egfr', label: 'eGFR', unit: 'mL/min/1.73m²' },
    { key: 'bun', label: 'BUN', unit: 'mg/dL' },
    { key: 'cr', label: 'Cr', unit: 'mg/dL' },
    { key: 'uric', label: 'Uric', unit: 'mg/dL' },
    { key: 'ast', label: 'AST', unit: 'U/L' },
    { key: 'alt', label: 'ALT', unit: 'U/L' },
];

export interface LabValue { value: string; date: string | null; item?: string | null; unit?: string | null }

export interface OpdRecord {
    id: number;
    visit_date: string;
    vn: string;
    hn: string;
    patient_name: string | null;
    sex: string | null;
    age_y: number | null;
    weight_kg: number | null;
    height_cm: number | null;
    bmi: number | null;
    underlying: string[];
    underlying_other: string | null;
    dx: string | null;
    clinic: string | null;
    bp_s: number | null;
    bp_d: number | null;
    pulse: number | null;
    labs: Record<string, LabValue>;
    counseling: string | null;
    staff_name: string | null;
    updated_at: string | null;
}

/** "2026-12-08" → "08/12/69" */
export const beDate = (d: string | null | undefined) =>
    d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${String(Number(d.slice(0, 4)) + 543).slice(-2)}` : '';

export const bmiOf = (w: number | null | undefined, h: number | null | undefined) =>
    w && h ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null;
