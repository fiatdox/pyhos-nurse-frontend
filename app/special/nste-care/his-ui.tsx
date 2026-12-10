'use client';

import React from 'react';
import { Table } from 'antd';
import dayjs from 'dayjs';
import { PiArrowUpBold, PiArrowDownBold } from 'react-icons/pi';

/**
 * ส่วนแสดงข้อมูลจาก HIS ที่ใช้ร่วมกัน: Workspace ของเคส และหน้าดูรายละเอียดก่อนเปิดเคส
 * สีของค่า Troponin ใช้ hex คงที่ (ไม่ใช้ scale ของ Tailwind ที่กลับสีในโหมดมืด) และมีคำกำกับเสมอ ไม่สื่อด้วยสีอย่างเดียว
 */

export type TropFlag = 'normal' | 'high' | 'very_high';
export interface Trop {
    item: string | null; unit: string | null; value: string | null; value_num: number | null;
    order_at: string | null; receive_at: string | null; report_at: string | null; hour: number | null; delta_pct: number | null;
    ref_upper?: number | null; flag?: TropFlag | null;
}

export const TROP_FLAG: Record<TropFlag, { label: string; bg: string; fg: string; border: string }> = {
    normal: { label: 'ปกติ', bg: '#dcfce7', fg: '#14532d', border: '#86efac' },
    high: { label: 'สูงกว่าปกติ', bg: '#ffedd5', fg: '#7c2d12', border: '#fdba74' },
    very_high: { label: 'สูงมาก ≥ 5 เท่า', bg: '#fee2e2', fg: '#7f1d1d', border: '#fca5a5' },
};

export const thDT = (s: string | null | undefined) => (s ? dayjs(s).format(s.length > 10 ? 'DD/MM/BB HH:mm' : 'DD/MM/BBBB') : '-');

/**
 * ลูกศรทิศทาง แยกนอกกรอบค่า · รูปลูกศรบอก "ทิศ" สีบอก "ความรุนแรง" (ส้ม = ผิดปกติ · แดง = ผิดปกติมาก)
 * ไม่ใช้เขียวกับลูกศรลง — ค่าต่ำหลายตัวอันตราย (SpO₂/BP/eGFR ต่ำ) เขียวจะสื่อผิดว่า "ดี"
 * hex คงที่ อ่านได้ทั้งโหมดสว่าง/มืด
 */
export function DirArrow({ dir, level }: { dir: 'up' | 'down'; level: 'warn' | 'crit' }) {
    const Icon = dir === 'up' ? PiArrowUpBold : PiArrowDownBold;
    return <Icon aria-hidden className="w-4 h-4 shrink-0" style={{ color: level === 'crit' ? '#dc2626' : '#ea580c' }} />;
}

/** ค่า Troponin พร้อมสีและคำกำกับตามเกณฑ์ปกติของแล็บ (ตามเพศ) */
export function TropValue({ value, flag, refUpper, compact }: { value: string | null; flag?: TropFlag | null; refUpper?: number | null; compact?: boolean }) {
    if (value === null || value === '') return <span className="text-gray-400">รอผล</span>;
    if (!flag) return <b className="tabular-nums">{value}</b>;
    const f = TROP_FLAG[flag];
    return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5"
                style={{ background: f.bg, color: f.fg, borderColor: f.border }}
                title={refUpper != null ? `เกณฑ์ปกติ < ${refUpper}` : undefined}>
                <b className={`tabular-nums ${flag === 'very_high' ? 'text-[15px]' : ''}`}>{value}</b>
                {!compact && <span className="text-[11px] font-semibold">{f.label}</span>}
            </span>
            {flag !== 'normal' && <DirArrow dir="up" level={flag === 'very_high' ? 'crit' : 'warn'} />}
        </span>
    );
}

export function TropLegend({ refText }: { refText?: string }) {
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
            {(Object.keys(TROP_FLAG) as TropFlag[]).map(k => (
                <span key={k} className="inline-flex items-center gap-1">
                    <span className="inline-block w-3 h-3 rounded-sm border" style={{ background: TROP_FLAG[k].bg, borderColor: TROP_FLAG[k].border }} />
                    {TROP_FLAG[k].label}
                </span>
            ))}
            {refText && <span>· {refText}</span>}
        </div>
    );
}

/* ---------- สัญญาณชีพแรกรับ: สีเมื่อผิดปกติ ---------- */

/**
 * เกณฑ์ผู้ใหญ่ อิงช่วงคะแนนของ NEWS2 (HR, RR, SpO₂, อุณหภูมิ, SBP ต่ำ) + เกณฑ์ความดันสูง (SBP ≥ 140 / DBP ≥ 90) + ระดับ eGFR
 * warn = ผิดปกติ (ส้ม) · crit = ผิดปกติมาก (แดง) · ค่าปกติแสดงตัวอักษรปกติ ไม่ใส่สี (ลดสิ่งรบกวนสายตา)
 */
export type VitalKind = 'sbp' | 'dbp' | 'hr' | 'rr' | 'spo2' | 'temp' | 'egfr';
type VLevel = { level: 'warn' | 'crit'; dir: 'สูง' | 'ต่ำ' } | null;
const range = (v: number, critLow: number | null, warnLow: number | null, warnHigh: number | null, critHigh: number | null): VLevel => {
    if (critLow !== null && v <= critLow) return { level: 'crit', dir: 'ต่ำ' };
    if (critHigh !== null && v >= critHigh) return { level: 'crit', dir: 'สูง' };
    if (warnLow !== null && v <= warnLow) return { level: 'warn', dir: 'ต่ำ' };
    if (warnHigh !== null && v >= warnHigh) return { level: 'warn', dir: 'สูง' };
    return null;
};
export const vitalLevel = (kind: VitalKind, raw: unknown): VLevel => {
    const v = Number(raw);
    if (raw === null || raw === undefined || raw === '' || !Number.isFinite(v) || v <= 0) return null;
    switch (kind) {
        case 'sbp': return range(v, 90, 100, 140, 180);      // ≤90 ช็อก · 91–100 ค่อนข้างต่ำ · 140–179 สูง · ≥180 สูงมาก
        case 'dbp': return range(v, null, null, 90, 110);
        case 'hr': return range(v, 40, 50, 101, 131);        // ปกติ 51–100
        case 'rr': return range(v, 8, 11, 21, 25);           // ปกติ 12–20
        case 'spo2': return range(v, 91, 95, null, null);    // ปกติ ≥ 96
        case 'temp': return range(v, 35.0, 36.0, 38.1, 39.1); // ปกติ 36.1–38.0
        case 'egfr': return range(v, 29.99, 59.99, null, null); // < 30 แดง · 30–59 ส้ม (มีผลกับขนาดยาต้านการแข็งตัวของเลือด)
    }
};
const V_STYLE = {
    warn: { bg: '#ffedd5', fg: '#7c2d12', border: '#fdba74' },
    crit: { bg: '#fee2e2', fg: '#7f1d1d', border: '#fca5a5' },
};
const worse = (a: VLevel, b: VLevel): VLevel => (!a ? b : !b ? a : a.level === 'crit' || b.level !== 'crit' ? a : b);

/** ค่าสัญญาณชีพพร้อมสีและคำกำกับ "สูง/ต่ำ" เมื่อเกินเกณฑ์ · BP ใช้ระดับที่แย่กว่าของ SBP/DBP */
export function VitalValue({ kind, value, text, dbp, compact }: { kind: VitalKind; value: unknown; text?: React.ReactNode; dbp?: unknown; compact?: boolean }) {
    if (value === null || value === undefined || value === '') return <>-</>;
    const lv = kind === 'sbp' ? worse(vitalLevel('sbp', value), vitalLevel('dbp', dbp)) : vitalLevel(kind, value);
    const body = text ?? String(value);
    if (!lv) return <>{body}</>;
    const st = V_STYLE[lv.level];
    return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-px" style={{ background: st.bg, color: st.fg, borderColor: st.border }}>
                <b className="tabular-nums">{body}</b>
                {compact ? <span className="sr-only">{lv.dir}</span> : <span className="text-[11px] font-semibold">{lv.level === 'crit' ? `${lv.dir}มาก` : lv.dir}</span>}
            </span>
            {/* ลูกศรแยกนอกกรอบ แสดงเสมอ (แม้โหมดย่อ) · คำ สูง/ต่ำ ในกรอบสำหรับผู้ที่แยกสีไม่ได้และโปรแกรมอ่านหน้าจอ */}
            <DirArrow dir={lv.dir === 'สูง' ? 'up' : 'down'} level={lv.level} />
        </span>
    );
}

export function VitalLegend() {
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm border" style={{ background: V_STYLE.warn.bg, borderColor: V_STYLE.warn.border }} />ผิดปกติ</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm border" style={{ background: V_STYLE.crit.bg, borderColor: V_STYLE.crit.border }} />ผิดปกติมาก</span>
            <span>· เกณฑ์ผู้ใหญ่ อิง NEWS2 · BP สูง ≥ 140/90 · eGFR &lt; 60</span>
        </div>
    );
}

/** fill = ยืดเต็มความสูงของช่อง (ใช้ในแถวที่ต้องการให้กรอบสูงเท่ากัน) */
export function Section({ title, children, extra, fill }: { title: React.ReactNode; children: React.ReactNode; extra?: React.ReactNode; fill?: boolean }) {
    return (
        <div className={`${fill ? 'h-full ' : ''}rounded-xl border border-gray-200 dark:border-gray-700 p-3 bg-slate-50 dark:bg-[#141414]`}>
            <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-sm font-bold text-gray-700">{title}</div>
                {extra}
            </div>
            {children}
        </div>
    );
}

export const KV = ({ k, v }: { k: string; v: React.ReactNode }) => (
    <div className="flex justify-between gap-3 text-sm py-0.5"><span className="text-gray-500">{k}</span><span className="text-right font-medium tabular-nums">{v ?? '-'}</span></div>
);

/** ตาราง Troponin ทุกครั้ง: ชั่วโมงจากครั้งแรก ค่าพร้อมสี เกณฑ์ และ Δ% */
export function TropTable({ rows }: { rows: Trop[] }) {
    const ref = rows.find(r => r.ref_upper != null)?.ref_upper;
    return (
        <>
            <Table size="small" pagination={false} rowKey={t => `${t.order_at}|${t.report_at}|${t.value}`} dataSource={rows} scroll={{ x: 'max-content' }}
                columns={[
                    { title: 'ชม.', dataIndex: 'hour', render: (x: number | null, _r, i) => (i === 0 ? '0' : x ?? '-') },
                    /* ค่าอยู่ต้นแถว: จอแคบเห็นค่าและสีโดยไม่ต้องเลื่อน */
                    { title: 'ค่า (ng/L)', key: 'v', render: (_, t: Trop) => <TropValue value={t.value} flag={t.flag} refUpper={t.ref_upper} /> },
                    {
                        title: 'Δ%', dataIndex: 'delta_pct', align: 'right',
                        render: (x: number | null) => (x === null ? '-' : <span className={`whitespace-nowrap ${Math.abs(x) >= 20 ? 'font-semibold' : ''}`} style={Math.abs(x) >= 20 ? { color: '#b91c1c' } : undefined}>{x > 0 ? '+' : ''}{x}%</span>),
                    },
                    { title: 'สั่ง', dataIndex: 'order_at', render: thDT },
                    { title: 'ผลออก', dataIndex: 'report_at', render: thDT },
                ]} />
            <div className="mt-2 space-y-1">
                <TropLegend refText={ref != null ? `เกณฑ์ปกติของผู้ป่วยรายนี้ < ${ref} ng/L (ตามเพศ จากแล็บ)` : undefined} />
                <div className="text-[11px] text-gray-400">Δ% เทียบกับครั้งแรก · ตัวแดง = เปลี่ยน ≥ 20%</div>
            </div>
        </>
    );
}
