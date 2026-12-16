'use client';

import React from 'react';
import { PiCheckBold, PiPlusBold } from 'react-icons/pi';

/**
 * ชิ้นส่วนฟอร์มแบบประเมินบนฟอร์มปรอท (แบบเดียวกับ Fall risk / Braden): ปุ่มตัวเลือกใหญ่ กดง่าย แทน Select/Radio เล็ก
 * ทุกตัวใช้เป็นลูกของ Form.Item ได้ (รับ value/onChange)
 * สีเขียนเป็น class เต็มในไฟล์ที่เรียกใช้ (Tailwind หา class จากข้อความ ประกอบชื่อสีทีหลังไม่ได้) · ไม่ใส่ dark: (globals.css สลับสีให้แล้ว)
 */

export interface Choice<V extends string | number> {
  value: V;
  label: React.ReactNode;
  /** คำอธิบายบรรทัดล่าง */
  sub?: React.ReactNode;
  /** ป้ายด้านหน้า เช่น คะแนน */
  badge?: React.ReactNode;
  /** class ของป้ายตอนยังไม่เลือก (เช่นสีตามความรุนแรง) */
  badgeTone?: string;
  /** class ของปุ่มตอนเลือก — ไม่ระบุใช้สีหลักของชุด (onTone) */
  onTone?: string;
}

const GRID: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6', 11: 'grid-cols-6 @md:grid-cols-11', /* 24 = 2 คอลัมน์ในกล่องแคบ · 4 คอลัมน์เมื่อกว้างพอ */ 24: 'grid-cols-2 @md:grid-cols-4', /* 12 = 1 คอลัมน์ในกล่องแคบ (แบ่ง 3 คอลัมน์) · 2 คอลัมน์เมื่อกว้างพอ */ 12: 'grid-cols-1 @[18rem]:grid-cols-2' };

/** เลือกได้ข้อเดียว: ปุ่มใหญ่เรียงเป็นตาราง · กดข้อที่เลือกซ้ำ = ล้าง (ถ้า allowClear) */
export function ChoiceButtons<V extends string | number>({ value, onChange, options, cols = 2, onTone = 'border-indigo-600 bg-indigo-600 text-white', allowClear = false, id, size = 'md' }: {
  value?: V | null; onChange?: (v: V | null) => void; options: Choice<V>[]; cols?: number; onTone?: string; allowClear?: boolean; id?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div id={id} role="radiogroup" className={`grid gap-1.5 ${GRID[cols] ?? 'grid-cols-2'}`}>
      {options.map(o => {
        const on = value === o.value;
        return (
          <button key={String(o.value)} type="button" role="radio" aria-checked={on}
            onClick={() => onChange?.(on && allowClear ? null : o.value)}
            className={`flex items-center gap-2 rounded-lg border text-left transition-colors cursor-pointer ${size === 'sm' ? 'min-h-9 px-2 py-1' : 'min-h-11 px-2.5 py-1.5'} ${on
              ? `${o.onTone ?? onTone} shadow-sm`
              : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'}`}>
            {o.badge != null && (
              <span className={`flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1 text-sm font-bold tabular-nums ${on ? 'bg-white/25 text-white' : (o.badgeTone ?? 'bg-gray-100 text-gray-600')}`}>
                {o.badge}
              </span>
            )}
            <span className="min-w-0 flex-1 leading-tight">
              <span className={`block font-semibold ${size === 'sm' ? 'text-xs' : 'text-sm'}`}>{o.label}</span>
              {o.sub && <span className={`block text-xs ${on ? 'opacity-85' : 'text-gray-500'}`}>{o.sub}</span>}
            </span>
            {on && <PiCheckBold className="shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** ชิปเลือกได้หลายข้อ (หรือข้อเดียวเมื่อ single) — สำหรับรายการยาว เช่น ตำแหน่ง ชนิดวัสดุ */
export function ChipSelect({ value, onChange, options, single = false, onTone = 'border-teal-600 bg-teal-600 text-white', id }: {
  value?: string | string[] | null; onChange?: (v: string | string[] | null) => void; options: (string | { value: string; label: React.ReactNode; onTone?: string })[];
  single?: boolean; onTone?: string; id?: string;
}) {
  const picked = new Set(Array.isArray(value) ? value : value ? [value] : []);
  const toggle = (v: string) => {
    if (single) return onChange?.(picked.has(v) ? null : v);
    const next = picked.has(v) ? [...picked].filter(x => x !== v) : [...picked, v];
    onChange?.(next);
  };
  return (
    <div id={id} role={single ? 'radiogroup' : 'group'} className="flex flex-wrap gap-1.5">
      {options.map(o => {
        const v = typeof o === 'string' ? o : o.value;
        const label = typeof o === 'string' ? o : o.label;
        const tone = typeof o === 'string' ? undefined : o.onTone;
        const on = picked.has(v);
        return (
          <button key={v} type="button" role={single ? 'radio' : undefined} aria-checked={single ? on : undefined} aria-pressed={single ? undefined : on}
            onClick={() => toggle(v)}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-left text-xs font-medium transition-colors ${on
              ? `${tone ?? onTone} shadow-sm`
              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
            {on ? <PiCheckBold aria-hidden /> : single ? null : <PiPlusBold className="text-gray-400" aria-hidden />}
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** ข้อความหรือรายการ (ฟิลด์แบบ tl ของ backend) → ข้อความเดียว */
export const asText = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
