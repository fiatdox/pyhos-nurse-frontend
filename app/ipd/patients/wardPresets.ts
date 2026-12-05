import type { LayoutPreset } from './wardLayout';

/*
  ผังจริงของหอที่ทราบแล้ว (คีย์ = his_code ของตาราง ward) — หอที่ไม่อยู่ในนี้ใช้ผังห้องรวมที่เดาจากเลขเตียง
  ข้อมูลจากหน้างาน: ICU 1 และ ICU 2 เป็นห้องกระจกสี่เหลี่ยมจัตุรัส ห้องละ 4 เตียง เรียงเป็นแถวยาว
  หัวเตียงชิดผนังข้าง 2+2 มีเครื่อง central monitor ที่เคาน์เตอร์หน้าแถวห้อง

  prefix = ชื่อนำหน้าเลขเตียงใน HIS (ICU01, MICU01) · ห้องกระจกใช้เฉพาะเตียง 01..beds
  เตียงอื่นของหอ (00, 09+, เตียง ท) ไม่ทราบตำแหน่งจริง แสดงเป็น "เตียงนอกผัง"
  ถ้าต่อไปมีตัวแก้ผังบันทึกลงฐานข้อมูล ให้ย้ายค่าพวกนี้ไปไว้ในฐานข้อมูลแทน
*/
export interface WardPreset extends LayoutPreset {
  note: string;
}

export const WARD_PRESETS: Record<string, WardPreset> = {
  /** ผู้ป่วยหนัก 1 (ICU 1) — 8 เตียง = 2 ห้อง */
  '16': { kind: 'glass-rooms', bedsPerRoom: 4, beds: 8, prefix: 'ICU', note: 'ห้องกระจก ห้องละ 4 เตียง · central monitor' },
  /** ผู้ป่วยหนัก 2 (ICU 2) — 12 เตียง = 3 ห้อง */
  '01': { kind: 'glass-rooms', bedsPerRoom: 4, beds: 12, prefix: 'MICU', note: 'ห้องกระจก ห้องละ 4 เตียง · central monitor' },
};
