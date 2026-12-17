'use client';

import React from 'react';
import { Spin } from 'antd';

/**
 * หน้ารอของใบสรุปเวชระเบียน — แสดงจนกว่าไฟล์ PDF จะพร้อมเปิดจริง
 * (ดึงข้อมูล → วาดรูปฟอร์มปรอท/แผนผังแผล → สร้าง PDF) ใบยาวใช้เวลาหลายวินาที ไม่ให้เห็นจอว่าง
 * ไฟล์นี้ไม่ import @react-pdf/renderer จะได้ใช้เป็นหน้ารอตอนโหลดโค้ดของหน้าได้ด้วย
 */
export const SUMMARY_STEPS = ['ข้อมูลผู้ป่วย', 'บันทึกทางการพยาบาล', 'แบบประเมิน', 'ฟอร์มปรอท', 'สร้างไฟล์ PDF'] as const;

export default function SummaryLoading({ step = 0, detail, error }: { step?: number; detail?: string; error?: string | null }) {
  return (
    <div role="status" aria-live="polite"
      className="flex h-screen w-full items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          {error ? null : <Spin size="large" />}
          <div className="min-w-0">
            <div className="text-base font-semibold text-slate-800">
              {error ? 'สร้างใบสรุปไม่สำเร็จ' : 'กำลังเตรียมใบสรุปเวชระเบียน'}
            </div>
            <div className="truncate text-sm text-slate-500">
              {error ?? detail ?? `${SUMMARY_STEPS[Math.min(step, SUMMARY_STEPS.length - 1)]}...`}
            </div>
          </div>
        </div>
        <ol className="mt-5 space-y-2">
          {SUMMARY_STEPS.map((s, i) => {
            const done = i < step, now = i === step && !error;
            return (
              <li key={s} className="flex items-center gap-2.5 text-sm">
                <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  done ? 'bg-teal-600 text-white' : now ? 'border-2 border-teal-600 text-teal-700' : 'border border-slate-300 text-slate-400'}`}>
                  {done ? '✓' : i + 1}
                </span>
                <span className={done ? 'text-slate-500' : now ? 'font-medium text-slate-800' : 'text-slate-400'}>{s}</span>
              </li>
            );
          })}
        </ol>
        {!error && <p className="mt-5 text-xs text-slate-400">ผู้ป่วยนอนนานหรือมีบันทึกมาก อาจใช้เวลาสักครู่</p>}
      </div>
    </div>
  );
}
