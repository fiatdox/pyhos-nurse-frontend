/**
 * ตัวเลือกของแบบบันทึกการให้คำปรึกษา-ผลการทำหัตถการ (สำเนาของ src/utils/nsteConsult.ts ฝั่ง backend — แก้ให้ตรงกัน)
 */

export const PROCEDURES: { value: string; label: string; sub?: string }[] = [
    { value: 'cag_pci', label: 'CAG/PCI' },
    { value: 'dse', label: 'DSE' },
    { value: 'tte', label: 'TTE' },
    { value: 'rfa', label: 'RFA' },
    { value: 'cabg', label: 'CABG' },
    { value: 'ppm_aicd_crt', label: 'PPM/AICD/CRT' },
    { value: 'rhc', label: 'Right Heart cath' },
    { value: 'device_closure', label: 'Device closure' },
    { value: 'holter', label: 'Holter', sub: 'ICD-9: 89.50' },
    { value: 'est', label: 'EST', sub: 'ICD-9: 89.41' },
    { value: 'valve_surgery', label: 'ผ่าตัดลิ้นหัวใจ' },
    { value: 'hf_6mwt_qol', label: 'Heart Failure', sub: '6MWT / QOL' },
    { value: 'other', label: 'อื่น ๆ' },
];

export const DECISIONS = [
    { value: 'consent', label: 'ยินยอมทำหัตถการ', onTone: 'border-green-600 bg-green-600 text-white' },
    { value: 'refuse', label: 'ไม่ยินยอม', onTone: 'border-red-600 bg-red-600 text-white' },
    { value: 'pending', label: 'รอตัดสินใจ', onTone: 'border-amber-500 bg-amber-500 text-white' },
] as const;

export const REFER_ROWS = [
    { key: 'standby', label: 'วันที่ส่ง Standby' },
    { key: 'queue', label: 'วันที่ได้คิว' },
    { key: 'refer', label: 'วันที่ Refer' },
    { key: 'dse', label: 'วันที่ส่ง DSE' },
    { key: 'notify', label: 'วันที่แจ้งคิวผู้ป่วย/ญาติ' },
] as const;

export const CAG_OVERVIEW = [
    { value: '1vv', label: '1VV disease', sub: 'เป็นโรค 1 เส้น' },
    { value: '2vv', label: '2VV disease', sub: 'เป็นโรค 2 เส้น' },
    { value: '3vv', label: '3VV disease', sub: 'เป็นโรค 3 เส้น' },
    { value: 'lm', label: 'Left main', sub: 'หลอดเลือดหลักซ้าย' },
];

export const VESSELS = [
    { key: 'lm', label: 'LM', th: 'Left Main (หลอดเลือดหลักซ้าย)' },
    { key: 'lad', label: 'LAD', th: 'Left Ant. Descending (หน้าหัวใจ)' },
    { key: 'lcx', label: 'LCX', th: 'Left Circumflex (โค้งรอบหัวใจ)' },
    { key: 'rca', label: 'RCA', th: 'Right Coronary (ด้านขวาหัวใจ)' },
] as const;
export type VesselKey = typeof VESSELS[number]['key'];

export const VESSEL_RESULTS = [
    { value: 'normal', label: 'Normal', onTone: 'border-green-600 bg-green-600 text-white' },
    { value: 'mild', label: 'Mild disease', onTone: 'border-amber-500 bg-amber-500 text-white' },
    { value: 'stenosis', label: 'ตีบ (Stenosis)', onTone: 'border-red-600 bg-red-600 text-white' },
] as const;

export const SEGMENTS = [
    { value: 'proximal', label: 'Proximal' },
    { value: 'mid', label: 'Mid' },
    { value: 'distal', label: 'Distal' },
] as const;
