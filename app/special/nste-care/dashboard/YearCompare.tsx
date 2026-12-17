'use client';

import React, { useEffect, useMemo, useState } from 'react';
import * as echarts from 'echarts';
import { Alert, Segmented, Table, Empty, Spin } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import { Section, STATUS, baseText, grid, axisLine } from '../../../lib/dashboardKit';
import { EChart, type Palette } from './charts';
import { dur } from './analytics';
import { PiArrowUpBold, PiArrowDownBold, PiMinusBold } from 'react-icons/pi';

/**
 * เทียบหลายปีงบประมาณ (ต.ค.–ก.ย.) จาก /api/v1/nste/analytics/years
 * ข้อมูลในระบบ NSTE-CARE อย่างเดียว (ไม่รวม Troponin/ยาจาก HIS) จึงโหลดหลายปีได้เร็ว
 * เส้นปีล่าสุด = สีหลัก · ปีก่อน = สีรอง · ปีที่เก่ากว่า = เทาบาง (เน้นปีที่ใช้ตัดสินใจ ไม่ใช้สีต่างกันทุกปี)
 */

type Agg = Record<string, number | null>;
interface FyData { fy: number; total: Agg; months: (Agg & { ym: string })[] }

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const FMONTHS = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
/** 'YYYY-MM' → ลำดับเดือนในปีงบ (ต.ค. = 0) */
const fIdx = (ym: string) => (Number(ym.slice(5, 7)) + 2) % 12;

interface Metric {
    key: string; label: string; kind: 'pct' | 'count' | 'min';
    n: string; d?: string; target?: number;
    /** ทิศทางที่ดีขึ้น · undefined = ไม่ตัดสินดี/แย่ */
    better?: 'up' | 'down';
    /** ปีที่ช่องนี้เป็น 0 = ยังไม่มีข้อมูลชนิดนี้ (เช่น ก่อนเริ่มใช้แบบให้คำปรึกษา) แสดง – แทน 0% */
    needs?: string;
}
const METRICS: Metric[] = [
    { key: 'cases', label: 'จำนวนเคส', kind: 'count', n: 'cases' },
    { key: 'er', label: 'มาทาง ER', kind: 'pct', n: 'er', d: 'cases' },
    { key: 'high', label: 'ความเสี่ยงสูง/สูงมาก', kind: 'pct', n: 'high', d: 'cases' },
    { key: 'no_risk', label: 'ยังไม่ประเมินความเสี่ยง (F5)', kind: 'pct', n: 'no_risk', d: 'cases', better: 'down' },
    { key: 'ecg', label: 'มาถึง → ECG ≤ 10 นาที', kind: 'pct', n: 'ecg_ok', d: 'ecg_n', target: 0.9, better: 'up' },
    { key: 'ecg_med', label: 'มาถึง → ECG (มัธยฐาน)', kind: 'min', n: 'ecg_med', better: 'down' },
    { key: 'ack', label: 'Case Manager รับเคส ≤ 30 นาที', kind: 'pct', n: 'ack_ok', d: 'ack_n', target: 0.9, better: 'up' },
    { key: 'ack_med', label: 'Case Manager รับเคส (มัธยฐาน)', kind: 'min', n: 'ack_med', better: 'down' },
    { key: 'dx', label: 'มาถึง → วินิจฉัย ≤ 6 ชม.', kind: 'pct', n: 'dx_ok', d: 'dx_n', target: 0.9, better: 'up' },
    { key: 'reply', label: 'ตอบ Consult ≤ 60 นาที', kind: 'pct', n: 'reply_ok', d: 'reply_n', target: 0.9, better: 'up' },
    { key: 'cag', label: 'ทำ CAG ทันเป้าตามความเสี่ยง', kind: 'pct', n: 'cag_ok', d: 'cag_n', target: 0.9, better: 'up' },
    { key: 'high_cag', label: 'ทำ CAG ในความเสี่ยงสูง/สูงมาก', kind: 'pct', n: 'high_cag', d: 'high', target: 0.9, better: 'up' },
    { key: 'high_consult', label: 'มีแบบให้คำปรึกษา (ความเสี่ยงสูง/สูงมาก)', kind: 'pct', n: 'high_consult', d: 'high', target: 1, better: 'up', needs: 'consult' },
    { key: 'consent', label: 'ผู้ป่วยยินยอมทำหัตถการ', kind: 'pct', n: 'consent', d: 'consult' },
    { key: 'pending', label: 'ยังรอตัดสินใจ', kind: 'pct', n: 'pending', d: 'consult', better: 'down' },
    { key: 'revasc', label: 'ทำ PCI / POBA (เคส)', kind: 'count', n: 'revasc' },
    { key: 'cabg', label: 'วางแผน CABG (เคส)', kind: 'count', n: 'cabg' },
    { key: 'fu', label: 'มาตามนัดหลังจำหน่าย', kind: 'pct', n: 'fu_ok', d: 'fu_n', target: 0.8, better: 'up' },
];
/** กราฟรายเดือน */
const TREND = ['cases', 'ecg', 'ack', 'high_cag'];

const valueOf = (m: Metric, a: Agg | undefined): number | null => {
    if (!a) return null;
    if (m.needs && !(a[m.needs] ?? 0)) return null;
    const n = a[m.n] ?? null;
    if (m.kind !== 'pct') return n;
    const d = m.d ? a[m.d] ?? 0 : 0;
    return d > 0 && n !== null ? n / d : null;
};
const fmt = (m: Metric, v: number | null) => v === null ? '–' : m.kind === 'pct' ? `${Math.round(v * 100)}%` : m.kind === 'min' ? dur(v) : v.toLocaleString('th-TH');
const targetStatus = (m: Metric, v: number | null) => (m.target === undefined || v === null ? null : v >= m.target ? STATUS.good : v >= m.target - 0.1 ? STATUS.warning : STATUS.critical);

export default function YearCompare({ P, dark, narrow }: { P: Palette; dark: boolean; narrow: boolean }) {
    const [years, setYears] = useState(5);
    const [state, setState] = useState<{ years: number; data: FyData[]; error: string | null; consultReady: boolean } | null>(null);
    const loading = state?.years !== years;

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/nste/analytics/years', { params: { years: String(years) }, headers: authHeaders() })
            .then(res => { if (alive) setState({ years, data: res.data?.data?.years ?? [], error: null, consultReady: res.data?.data?.consult_ready !== false }); })
            .catch(e => { if (alive) setState({ years, data: [], error: (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'โหลดข้อมูลไม่สำเร็จ', consultReady: true }); });
        return () => { alive = false; };
    }, [years]);

    const fys = useMemo(() => state?.data ?? [], [state]);
    const last = fys[fys.length - 1], prev = fys[fys.length - 2];
    /**
     * ปีล่าสุดยังไม่ครบปี จึงเทียบ "ช่วงเดียวกัน" ของปีก่อน: รวมเฉพาะเดือนของปีงบที่ถึงแล้ว (ต.ค. → เดือนล่าสุดที่มีข้อมูล)
     * มัธยฐานรวมจากรายเดือนไม่ได้ ใช้ค่าทั้งปีงบแทน (ระบุไว้ในคำอธิบาย)
     */
    const ytd = useMemo(() => {
        if (!last || !prev) return null;
        const upTo = last.months.reduce((mx, m) => Math.max(mx, fIdx(m.ym)), -1);
        const sum = (y: FyData) => {
            const t: Agg = {};
            for (const mo of y.months) {
                if (fIdx(mo.ym) > upTo) continue;
                for (const [k, v] of Object.entries(mo)) if (k !== 'ym' && !k.endsWith('_med') && typeof v === 'number') t[k] = (t[k] ?? 0) + v;
            }
            return t;
        };
        return { cur: { ...sum(last), ecg_med: last.total.ecg_med, ack_med: last.total.ack_med }, prev: { ...sum(prev), ecg_med: prev.total.ecg_med, ack_med: prev.total.ack_med }, upTo };
    }, [last, prev]);
    const hasData = fys.some(y => (y.total.cases ?? 0) > 0);

    /** สีของแต่ละปี: ปีล่าสุด s1 · ปีก่อน s2 · เก่ากว่า เทา */
    const colorOf = (i: number) => (i === fys.length - 1 ? P.s1 : i === fys.length - 2 ? P.s2 : dark ? '#5c5c5c' : '#b8b8b8');

    const trendOptions = useMemo(() => TREND.map(k => {
        const m = METRICS.find(x => x.key === k)!;
        const series = fys.map((y, i) => {
            const pts: (number | null)[] = Array(12).fill(null);
            for (const mo of y.months) { const v = valueOf(m, mo); pts[fIdx(mo.ym)] = v === null ? null : m.kind === 'pct' ? Math.round(v * 1000) / 10 : v; }
            const recent = i >= fys.length - 2;
            return {
                name: `ปีงบ ${y.fy}`, type: 'line' as const, data: pts, connectNulls: false, symbol: 'circle',
                symbolSize: recent ? 8 : 5, z: recent ? 3 : 1,
                lineStyle: { width: recent ? 2 : 1.25, color: colorOf(i) }, itemStyle: { color: colorOf(i), borderColor: P.surface, borderWidth: 2 },
                emphasis: { focus: 'series' as const },
            };
        });
        const option: echarts.EChartsOption = {
            animation: false, textStyle: baseText(dark),
            legend: { top: 0, left: 0, itemWidth: 14, itemHeight: 8, textStyle: { color: P.ink2, fontSize: 11 }, data: fys.map(y => `ปีงบ ${y.fy}`).reverse() },
            grid: { left: 8, right: 12, top: 34 + (narrow && fys.length > 3 ? 18 : 0), bottom: 8, containLabel: true },
            tooltip: {
                trigger: 'axis', confine: true,
                valueFormatter: v => (v === null || v === undefined || v === '-' ? '–' : m.kind === 'pct' ? `${v}%` : String(v)),
            },
            xAxis: { type: 'category', data: FMONTHS, boundaryGap: false, axisLabel: { color: P.ink2, interval: narrow ? 2 : 0 }, axisLine: axisLine(dark), axisTick: { show: false } },
            yAxis: {
                type: 'value', min: 0, ...(m.kind === 'pct' ? { max: 100, axisLabel: { formatter: '{value}%', color: P.ink2 } } : { minInterval: 1, axisLabel: { color: P.ink2 } }),
                splitLine: grid(dark),
            },
            series: [
                ...series,
                ...(m.target !== undefined ? [{
                    type: 'line' as const, data: [], silent: true,
                    markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed' as const, color: P.ink2, width: 1 },
                        label: { formatter: `เป้า ${Math.round(m.target * 100)}%`, color: P.ink2, position: 'insideEndTop' as const }, data: [{ yAxis: m.target * 100 }] },
                }] : []),
            ],
        };
        return { m, option };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [fys, dark, narrow, P]);

    const columns: ColumnsType<Metric> = [
        { title: 'ตัวชี้วัด', key: 'l', fixed: 'left', render: (_, m) => <span className="font-medium whitespace-nowrap">{m.label}</span> },
        ...fys.map((y, i) => ({
            title: <span className="whitespace-nowrap">ปีงบ {y.fy}{i === fys.length - 1 ? <span className="text-[11px] text-gray-500 font-normal"> (ถึงปัจจุบัน)</span> : null}</span>,
            key: String(y.fy), align: 'right' as const,
            render: (_: unknown, m: Metric) => {
                const v = valueOf(m, y.total);
                const s = targetStatus(m, v);
                const Icon = s?.icon;
                return (
                    <div className="leading-tight whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                            {Icon && <Icon className="w-3.5 h-3.5" style={{ color: s.color }} aria-label={s.label} />}{fmt(m, v)}
                        </span>
                        {v !== null && m.kind === 'pct' && m.d && (y.total[m.d] ?? 0) > 0 && <div className="text-[11px] text-gray-500 tabular-nums">{y.total[m.n] ?? 0}/{y.total[m.d]}</div>}
                    </div>
                );
            },
        })),
        {
            title: <span className="whitespace-nowrap">เทียบช่วงเดียวกันปีก่อน{ytd && ytd.upTo >= 0 ? <span className="block text-[11px] text-gray-500 font-normal">ต.ค. – {FMONTHS[ytd.upTo]}</span> : null}</span>,
            key: 'delta', align: 'right',
            render: (_, m) => {
                const a = valueOf(m, ytd?.cur), b = valueOf(m, ytd?.prev);
                if (a === null || b === null) return <span className="text-gray-400">–</span>;
                const diff = a - b;
                const text = m.kind === 'pct' ? `${diff > 0 ? '+' : ''}${Math.round(diff * 100)} จุด` : m.kind === 'min' ? `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${dur(Math.abs(diff))}` : `${diff > 0 ? '+' : ''}${diff.toLocaleString('th-TH')}`;
                const flat = Math.abs(diff) < (m.kind === 'pct' ? 0.005 : 0.5);
                const good = !m.better || flat ? null : (diff > 0) === (m.better === 'up');
                const Icon = flat ? PiMinusBold : diff > 0 ? PiArrowUpBold : PiArrowDownBold;
                return (
                    <span className="inline-flex items-center gap-1 tabular-nums whitespace-nowrap font-semibold"
                        style={{ color: good === null ? undefined : good ? STATUS.good.color : STATUS.critical.color }}>
                        <Icon className="w-3.5 h-3.5" />{flat ? 'เท่าเดิม' : text}{good !== null && <span className="sr-only">{good ? 'ดีขึ้น' : 'แย่ลง'}</span>}
                    </span>
                );
            },
        },
    ];

    return (
        <div className="space-y-4">
            <Section title="เทียบหลายปีงบประมาณ (ต.ค. – ก.ย.)"
                hint="ข้อมูลจากแบบบันทึกใน NSTE-CARE (ไม่รวม Troponin/ยาจาก HIS — ดูได้ในมุมมองช่วงวันที่) · ไม่นับเคสที่ยกเลิก · ปีล่าสุดนับถึงวันนี้ จึงยังไม่ครบปี · คอลัมน์ขวาสุดเทียบปีล่าสุดกับช่วงเดือนเดียวกันของปีก่อน (มัธยฐานใช้ค่าทั้งปี) · สีเขียว = ดีขึ้น แดง = แย่ลง · – = ยังไม่มีข้อมูลชนิดนั้นในปีนั้น"
                extra={<Segmented size="small" value={years} onChange={v => setYears(Number(v))}
                    options={[{ value: 3, label: '3 ปี' }, { value: 5, label: '5 ปี' }, { value: 10, label: '10 ปี' }]} />}>
                {state?.error ? <Alert type="error" showIcon title="โหลดข้อมูลไม่สำเร็จ" description={state.error} />
                    : !state ? <div className="py-10 text-center"><Spin /></div>
                        : (
                            <div className={`transition-opacity ${loading ? 'opacity-50' : ''}`} aria-busy={loading}>
                                {!state.consultReady && <Alert className="mb-3" type="warning" showIcon title="ยังไม่ได้ติดตั้งตารางแบบให้คำปรึกษา ตัวชี้วัดกลุ่มให้คำปรึกษา/หัตถการจึงเป็น 0" />}
                                {!hasData && <Alert className="mb-3" type="info" showIcon title="ยังไม่มีเคสในช่วงปีที่เลือก" />}
                                <Table<Metric> size="small" rowKey="key" pagination={false} columns={columns} dataSource={METRICS} scroll={{ x: 'max-content' }} />
                            </div>
                        )}
            </Section>
            <Section title="แนวโน้มรายเดือน เทียบแต่ละปีงบ" hint="แกนนอน = เดือนของปีงบ (ต.ค. → ก.ย.) · เส้นละ 1 ปี · ปีล่าสุดสีน้ำเงิน ปีก่อนสีส้ม ปีเก่ากว่าสีเทา · เส้นประ = เป้า · ชี้เพื่อดูค่าทุกปีในเดือนนั้น">
                {!hasData ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีข้อมูล" /> : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {trendOptions.map(({ m, option }) => (
                            <div key={m.key}>
                                <div className="text-sm font-semibold mb-1">{m.label}</div>
                                <EChart option={option} height={240} label={`แนวโน้มรายเดือน ${m.label} เทียบแต่ละปีงบ`} />
                            </div>
                        ))}
                    </div>
                )}
            </Section>
        </div>
    );
}
