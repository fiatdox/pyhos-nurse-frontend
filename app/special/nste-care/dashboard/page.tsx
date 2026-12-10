'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as echarts from 'echarts';
import { Card, Button, Table, Tag, Alert, DatePicker, Select, Segmented, Empty, Switch, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Navbar from '../../../components/Navbar';
import { useThemeMode } from '../../../lib/theme';
import { registerNurseDark, chartThemeName } from '../../../lib/echartsTheme';
import { Kpi, Section, STATUS, baseText, grid, axisLine, type Status } from '../../../lib/dashboardKit';
import { STEP_CODES, STEPS, STATUS as STEP_STATUS, STATUS_DOT, DELAY_CODES, labelOf, type StepCode, type StepStatus } from '../steps';
import {
    INTERVALS, IV, ivStat, targetOf, shiftOf, SHIFT_LABEL, dur, quantile, RISK_LABEL,
    type Row, type IvKey, type IvStat, type Shift,
} from './analytics';
import { PiChartBarBold, PiArrowLeftBold, PiArrowRightBold, PiCheckCircleBold, PiWarningOctagonBold } from 'react-icons/pi';

const CaseWorkspace = dynamic(() => import('../CaseWorkspace'), { ssr: false });

dayjs.extend(buddhistEra);
dayjs.locale('th');
const { Text } = Typography;
const { RangePicker } = DatePicker;

/**
 * NSTE-CARE Dashboard — ช่วงไหนของการดูแลใช้เวลานาน และติดเพราะอะไร
 *
 * ลำดับการอ่าน: ตัวเลขหลัก → ช่วงที่เกินเป้ามากที่สุด (คอขวด) → การกระจายของเวลา → ขั้น F ที่ใช้เวลานาน
 * → สาเหตุความล่าช้า → ในเวลา/นอกเวลา → แนวโน้มรายเดือน → การดูแลตามแนวทาง · กดกราฟเพื่อดูรายชื่อเคส
 * ข้อมูลหนึ่งแถวต่อเคสจาก /api/v1/nste/analytics แล้วกรอง/สรุปที่หน้าจอ ตัวกรองแถวเดียวคุมทุกกราฟ
 */

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const statusOf = (e: unknown) => (axios.isAxiosError(e) ? e.response?.status ?? null : null);
const thDT = (s: string | null) => (s ? dayjs(s).format('DD/MM/BB HH:mm') : '-');
const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

/* สีชุดข้อมูล (ตรวจด้วย validate_palette แล้ว: 3 ช่องแรกผ่านทุกคู่ทั้งโหมดสว่าง/มืด) · ตัวอักษรใช้สีตัวอักษร ไม่ใช้สีชุดข้อมูล */
const palette = (dark: boolean) => ({
    s1: dark ? '#338ced' : '#257de0', s2: dark ? '#e76624' : '#f47230', s3: dark ? '#00a888' : '#00b894',
    ink: dark ? '#efefef' : '#191919', ink2: dark ? '#9c9c9c' : '#666666', surface: dark ? '#1f1f1f' : '#ffffff',
    wash: dark ? 'rgba(51,140,237,0.22)' : 'rgba(37,125,224,0.16)', track: dark ? '#22344d' : '#e3eefb',
    heat: dark ? ['#163a66', '#84b9f3'] : ['#cce3fd', '#0e3d7e'],
});

/** ร้อยละที่ทันเป้า → ป้ายสถานะ (≥ 90% ดี · ≥ 75% ควรดู · ต่ำกว่านั้น ต้องแก้) */
const meetStatus = (within: number | null): Status | null =>
    within === null ? null : within >= 0.9 ? STATUS.good : within >= 0.75 ? STATUS.warning : STATUS.critical;

const STATUS_ORDER: StepStatus[] = ['done', 'in_progress', 'pending', 'cancelled'];
const SHIFTS: Shift[] = ['in', 'off', 'weekend'];
/** ตัวชี้วัดที่ดูแนวโน้มรายเดือน */
const TREND: IvKey[] = ['door_ecg', 'open_ack', 'door_trop_result', 'door_aspirin'];

type Drill = { kind: 'iv'; key: IvKey } | { kind: 'step'; code: StepCode } | { kind: 'delay'; code: string; step?: StepCode }
    | { kind: 'flow'; title: string; ids: number[] };

/** เหตุการณ์นับจากผู้ป่วยมาถึง (นาที) — ใช้วาดเส้นเวลา · iv = ช่วงที่เปิดดูรายชื่อเคสเมื่อกด */
const MILESTONES: { label: string; iv: IvKey; at: (r: Row) => number | null }[] = [
    { label: 'ทำ ECG', iv: 'door_ecg', at: r => r.iv.door_ecg },
    { label: 'เปิดเคส (แจ้ง Case Manager)', iv: 'door_open', at: r => r.iv.door_open },
    { label: 'Case Manager รับเคส', iv: 'open_ack', at: r => (r.iv.door_open !== null && r.iv.open_ack !== null ? r.iv.door_open + r.iv.open_ack : null) },
    { label: 'สั่ง Troponin', iv: 'door_trop_order', at: r => r.iv.door_trop_order },
    { label: 'ได้ผล Troponin ครั้งแรก', iv: 'door_trop_result', at: r => r.iv.door_trop_result },
    { label: 'สั่ง Aspirin', iv: 'door_aspirin', at: r => r.iv.door_aspirin },
    { label: 'สั่ง Anticoagulant', iv: 'door_anticoag', at: r => r.iv.door_anticoag },
    { label: 'สั่ง P2Y12 inhibitor', iv: 'door_p2y12', at: r => r.iv.door_p2y12 },
    { label: 'วินิจฉัย (F5)', iv: 'door_dx', at: r => r.iv.door_dx },
    { label: 'ทำ CAG', iv: 'dx_cag', at: r => (r.iv.door_dx !== null && r.iv.dx_cag !== null ? r.iv.door_dx + r.iv.dx_cag : null) },
    { label: 'จำหน่าย', iv: 'door_discharge', at: r => r.iv.door_discharge },
];

/** เส้นทางผู้ป่วย 4 คอลัมน์: จุดรับ → ความเสี่ยง (F5) → CAG → การจำหน่าย · ชื่อโหนดต้องไม่ซ้ำข้ามคอลัมน์ */
const FLOW_COLS = ['จุดรับ', 'ความเสี่ยง (F5)', 'CAG', 'การจำหน่าย'];
/** ที่ว่างด้านขวาของ Sankey สำหรับชื่อโหนดคอลัมน์สุดท้าย (px) */
const FLOW_RIGHT = 220;
const CAG_ON_TIME = 'ทำ CAG ทันเป้า', CAG_LATE = 'ทำ CAG เกินเป้า';
/** ลำดับโหนดในคอลัมน์ (ตามความหมาย ไม่ใช่ตามจำนวน) — ชื่อที่ไม่อยู่ในรายการต่อท้ายตามจำนวน */
const FLOW_ORDER = [
    'มาที่ ER', 'มาที่ OPD',
    'ความเสี่ยงสูงมาก', 'ความเสี่ยงสูง', 'ความเสี่ยงต่ำ', 'ยังไม่ประเมินความเสี่ยง',
    CAG_ON_TIME, CAG_LATE, 'ทำ CAG (ไม่มีเวลาเทียบเป้า)', 'Selective / ไม่ทำ CAG (ตาม F5)', 'ยังไม่ทำ CAG (เคสยังเปิด)', 'ไม่ได้ทำ CAG',
];
const flowRank = (name: string) => { const i = FLOW_ORDER.indexOf(name); return i < 0 ? 999 : i; };
/** เวลาของแต่ละช่วงในเส้นทาง (นาที): [มาถึง → วินิจฉัย/ประเมินความเสี่ยง, วินิจฉัย → CAG, หลัง CAG (หรือหลังวินิจฉัย) → จำหน่าย] */
const flowLegs = (r: Row): (number | null)[] => {
    const dx = r.iv.door_dx, cag = r.care.cag_done ? r.iv.dx_cag : null, dis = r.iv.door_discharge;
    const after = dis !== null && dx !== null ? dis - dx - (cag ?? 0) : null;
    return [dx, cag, after !== null && after >= 0 ? after : null];
};
/** คำนำหน้าเวลาใต้ชื่อโหนดแต่ละคอลัมน์ */
const NODE_TIME = ['ถึงจำหน่าย', 'วินิจฉัย', 'ถึง CAG', 'อยู่รวม'];
const LEG_LABEL = ['มาถึง → วินิจฉัย/ประเมินความเสี่ยง', 'วินิจฉัย → ทำ CAG', 'ถึงจำหน่าย'];
const medianOf = (v: (number | null)[]) => quantile(v.filter((x): x is number => x !== null).sort((a, b) => a - b), 0.5);
const flowPath = (r: Row): string[] => {
    const risk = r.risk_level ? `ความเสี่ยง${RISK_LABEL[r.risk_level] ?? r.risk_level}` : 'ยังไม่ประเมินความเสี่ยง';
    let cag: string;
    if (r.care.cag_done) {
        const t = targetOf(IV.dx_cag, r), v = r.iv.dx_cag;
        cag = t === null || v === null ? 'ทำ CAG (ไม่มีเวลาเทียบเป้า)' : v > t ? CAG_LATE : CAG_ON_TIME;
    } else if (r.cag_target === 'none' || r.cag_target === 'selective') cag = 'Selective / ไม่ทำ CAG (ตาม F5)';
    else cag = r.status === 'open' ? 'ยังไม่ทำ CAG (เคสยังเปิด)' : 'ไม่ได้ทำ CAG';
    const disp = r.disposition ? labelOf('disposition', r.disposition) : r.status === 'open' ? 'ยังไม่จำหน่าย' : 'ไม่ระบุการจำหน่าย';
    return [`มาที่ ${r.entry_point}`, risk, cag, disp];
};

/* ---------- echarts ที่กดได้ ---------- */

/** จอแคบ (มือถือ) — ป้ายแกนยาวตัดขึ้นบรรทัดใหม่ และลดจำนวนขีดบนแกน */
const subscribeNarrow = (cb: () => void) => { const m = window.matchMedia('(max-width: 640px)'); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia('(max-width: 640px)').matches, () => false);

function useEChart(option: echarts.EChartsOption | null, onClick?: (p: echarts.ECElementEvent) => void) {
    const ref = useRef<HTMLDivElement>(null);
    const clickRef = useRef(onClick);
    const { resolved } = useThemeMode();
    useEffect(() => { clickRef.current = onClick; });
    useEffect(() => {
        if (!ref.current || !option) return;
        registerNurseDark(echarts);
        const chart = echarts.init(ref.current, chartThemeName(resolved === 'dark'));
        chart.setOption(option);
        chart.on('click', p => clickRef.current?.(p));
        const ro = new ResizeObserver(() => chart.resize());
        ro.observe(ref.current);
        return () => { ro.disconnect(); chart.dispose(); };
    }, [option, resolved]);
    return ref;
}

function EChart({ option, height, label, onClick }: { option: echarts.EChartsOption | null; height: number; label: string; onClick?: (p: echarts.ECElementEvent) => void }) {
    const ref = useEChart(option, onClick);
    return <div ref={ref} role="img" aria-label={label} className={`w-full ${onClick ? 'cursor-pointer' : ''}`} style={{ height }} />;
}

const ChartTableToggle = ({ value, onChange }: { value: 'chart' | 'table'; onChange: (v: 'chart' | 'table') => void }) => (
    <Segmented size="small" value={value} onChange={v => onChange(v as 'chart' | 'table')} options={[{ value: 'chart', label: 'กราฟ' }, { value: 'table', label: 'ตาราง' }]} />
);

/* ---------- หน้า ---------- */

export default function NsteDashboardPage() {
    const { resolved } = useThemeMode();
    const dark = resolved === 'dark';
    const P = palette(dark);
    const narrow = useNarrow();
    /** ความกว้างป้ายแกนหมวด (ชื่อช่วงเวลา/ขั้น) */
    const LW = narrow ? 120 : 230;
    /** ความสูงต่อแถวของกราฟแท่งแนวนอน (จอแคบป้ายตัดหลายบรรทัด ต้องสูงขึ้น) */
    const RH = narrow ? 52 : 34;

    const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().subtract(90, 'day'), dayjs()]);
    const key = `${range[0].format('YYYY-MM-DD')}|${range[1].format('YYYY-MM-DD')}`;
    const [data, setData] = useState<{ key: string; rows: Row[]; error: string | null; status: number | null }>({ key: '', rows: [], error: null, status: null });
    const loading = data.key !== key;

    const [entry, setEntry] = useState('all');
    const [risk, setRisk] = useState('all');
    const [shift, setShift] = useState<'all' | Shift>('all');
    const [withCancelled, setWithCancelled] = useState(false);
    const [drill, setDrill] = useState<Drill | null>(null);
    const [workspace, setWorkspace] = useState<number | null>(null);
    const [shiftView, setShiftView] = useState<'chart' | 'table'>('chart');
    const [delayView, setDelayView] = useState<'chart' | 'table'>('chart');
    const [flowView, setFlowView] = useState<'chart' | 'table'>('chart');
    const drillRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/nste/analytics', { params: { from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD') }, headers: authHeaders() })
            .then(res => { if (alive) setData({ key, rows: res.data?.data?.rows ?? [], error: null, status: null }); })
            .catch(e => { if (alive) setData({ key, rows: [], error: errMsg(e), status: statusOf(e) }); });
        return () => { alive = false; };
    }, [key, range]);

    const rows = useMemo(() => data.rows.filter(r =>
        (withCancelled || r.status !== 'cancelled')
        && (entry === 'all' || r.entry_point === entry)
        && (risk === 'all' || (risk === 'none' ? !r.risk_level : r.risk_level === risk))
        && (shift === 'all' || shiftOf(r.arrive_at) === shift)), [data.rows, withCancelled, entry, risk, shift]);

    const stats = useMemo(() => Object.fromEntries(INTERVALS.map(d => [d.key, ivStat(d, rows)])) as Record<IvKey, IvStat>, [rows]);

    const openDrill = (d: Drill) => {
        setDrill(d);
        requestAnimationFrame(() => drillRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };

    /* ---------- ตัวเลขหลัก ---------- */
    const within = (k: IvKey) => { const s = stats[k]; return s.withTarget ? 1 - s.over / s.withTarget : null; };
    const tropRows = rows.filter(r => r.iv.door_trop_order !== null || r.care.trop_serial);
    const serialPct = tropRows.length ? tropRows.filter(r => r.care.trop_serial).length / tropRows.length : null;

    /* ---------- 1) คอขวด: ร้อยละที่เกินเป้า ---------- */
    const overList = useMemo(() => INTERVALS.map(d => stats[d.key]).filter(s => s.def.target !== null && s.withTarget > 0)
        .sort((a, b) => (b.overPct ?? 0) - (a.overPct ?? 0)), [stats]);
    const overOption = useMemo<echarts.EChartsOption | null>(() => !overList.length ? null : ({
        animation: false, textStyle: baseText(dark),
        grid: { left: 8, right: 56, top: 8, bottom: 24, containLabel: true },
        xAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%', color: P.ink2 }, splitLine: grid(dark), axisLine: axisLine(dark) },
        yAxis: { type: 'category', inverse: true, data: overList.map(s => s.def.label), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
        tooltip: {
            trigger: 'item', confine: true,
            formatter: (p: unknown) => {
                const s = overList[(p as { dataIndex: number }).dataIndex];
                return `<b>${pct(s.overPct)}</b> เกินเป้า<br/>${s.def.label}<br/>${s.over} จาก ${s.withTarget} เคส · เป้า ${s.def.targetText}<br/>มัธยฐาน ${dur(s.median)} · P90 ${dur(s.p90)}`;
            },
        },
        series: [{
            type: 'bar', barMaxWidth: 20, data: overList.map(s => Math.round((s.overPct ?? 0) * 1000) / 10),
            itemStyle: { color: P.s1, borderRadius: [0, 4, 4, 0] },
            label: { show: true, position: 'right', color: P.ink, formatter: '{c}%' },
        }],
    }), [overList, dark, LW, P.ink, P.ink2, P.s1]);

    /* ---------- 2) การกระจายของเวลา (กล่อง P25–P75 · หนวด P10–P90 · ◆ เป้า) ---------- */
    const boxOption = (phase: 'acute' | 'care'): echarts.EChartsOption | null => {
        const unit = phase === 'acute' ? 1 : 60;
        const list = INTERVALS.filter(d => d.phase === phase).map(d => stats[d.key]).filter(s => s.n > 0);
        if (!list.length) return null;
        return {
            animation: false, textStyle: baseText(dark),
            grid: { left: 8, right: 24, top: 8, bottom: 36, containLabel: true },
            /* ระยะรักษาต่อมีตั้งแต่ไม่กี่ชั่วโมงถึงหลายวัน ใช้สเกล log ให้เห็นทุกกล่อง (กล่อง/หนวดไม่ต้องเริ่มจากศูนย์) */
            xAxis: phase === 'acute' ? {
                type: 'value', name: 'นาที', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: P.ink2 },
                axisLabel: { color: P.ink2 }, splitNumber: narrow ? 3 : 5, splitLine: grid(dark), axisLine: axisLine(dark),
            } : {
                type: 'log', logBase: 10, min: 0.1, name: 'ชั่วโมง (สเกล log)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: P.ink2 },
                axisLabel: { color: P.ink2, formatter: (v: number) => (v >= 24 ? `${Math.round(v / 24)} วัน` : `${v} ชม.`) },
                splitLine: grid(dark), axisLine: axisLine(dark),
            },
            yAxis: { type: 'category', inverse: true, data: list.map(s => `${s.def.label}  (n=${s.n})`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
            tooltip: {
                trigger: 'item', confine: true,
                formatter: (p: unknown) => {
                    const s = list[(p as { dataIndex: number }).dataIndex];
                    return `<b>มัธยฐาน ${dur(s.median)}</b><br/>${s.def.label} · ${s.n} เคส<br/>ครึ่งกลาง (P25–P75) ${dur(s.p25)} – ${dur(s.p75)}<br/>P10–P90 ${dur(s.p10)} – ${dur(s.p90)}`
                        + (s.def.targetText ? `<br/>เป้า ${s.def.targetText} · เกิน ${s.over}/${s.withTarget} (${pct(s.overPct)})` : '');
                },
            },
            series: [
                {
                    type: 'boxplot', boxWidth: [8, 18],
                    data: list.map(s => [s.p10, s.p25, s.median, s.p75, s.p90].map(v => Math.max(v === null ? 0 : Math.round((v / unit) * 10) / 10, phase === 'care' ? 0.1 : 0))),
                    itemStyle: { color: P.wash, borderColor: P.s1, borderWidth: 1.5 },
                    emphasis: { itemStyle: { borderWidth: 2.5 } },
                },
                {
                    type: 'scatter', symbol: 'diamond', symbolSize: 11, silent: true, z: 5,
                    data: list.map((s, i) => (typeof s.def.target === 'number' ? [Math.round((s.def.target / unit) * 10) / 10, i] : null)).filter(Boolean) as number[][],
                    itemStyle: { color: P.ink, borderColor: P.surface, borderWidth: 2 },
                },
            ],
        };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const acuteOption = useMemo(() => boxOption('acute'), [stats, dark, LW, narrow]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const careOption = useMemo(() => boxOption('care'), [stats, dark, LW, narrow]);
    const boxClick = (phase: 'acute' | 'care', p: echarts.ECElementEvent) => {
        const list = INTERVALS.filter(d => d.phase === phase && stats[d.key].n > 0);
        const d = list[p.dataIndex];
        if (d) openDrill({ kind: 'iv', key: d.key });
    };

    /* ---------- 3) เวลาที่ใช้ในแต่ละขั้น F (เริ่ม → เสร็จ) ---------- */
    const stepDur = useMemo(() => STEP_CODES.filter(c => c !== 'F1' && c !== 'F12').map(c => {
        const v = rows.map(r => r.steps[c]?.dur).filter((x): x is number => x !== null && x !== undefined).sort((a, b) => a - b);
        return { code: c, n: v.length, median: quantile(v, 0.5), p25: quantile(v, 0.25), p75: quantile(v, 0.75), p90: quantile(v, 0.9) };
    }).filter(s => s.n > 0).sort((a, b) => (b.median ?? 0) - (a.median ?? 0)), [rows]);
    const stepDurOption = useMemo<echarts.EChartsOption | null>(() => !stepDur.length ? null : ({
        animation: false, textStyle: baseText(dark),
        grid: { left: 8, right: 96, top: 8, bottom: 36, containLabel: true },
        xAxis: {
            type: 'value', name: 'ชั่วโมง', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: P.ink2 },
            axisLabel: { color: P.ink2 }, splitNumber: narrow ? 3 : 5, splitLine: grid(dark), axisLine: axisLine(dark),
        },
        yAxis: { type: 'category', inverse: true, data: stepDur.map(s => `${s.code} ${STEPS[s.code].title}`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
        tooltip: {
            trigger: 'item', confine: true,
            formatter: (p: unknown) => {
                const s = stepDur[(p as { dataIndex: number }).dataIndex];
                return `<b>มัธยฐาน ${dur(s.median)}</b><br/>${s.code} ${STEPS[s.code].title} · ${s.n} เคส<br/>P25–P75 ${dur(s.p25)} – ${dur(s.p75)} · P90 ${dur(s.p90)}`;
            },
        },
        series: [{
            type: 'bar', barMaxWidth: 20, data: stepDur.map(s => Math.round(((s.median ?? 0) / 60) * 10) / 10),
            itemStyle: { color: P.s1, borderRadius: [0, 4, 4, 0] },
            label: { show: true, position: 'right', color: P.ink, formatter: (p: unknown) => dur(stepDur[(p as { dataIndex: number }).dataIndex].median) },
        }],
    }), [stepDur, dark, LW, narrow, P.ink, P.ink2, P.s1]);

    /* ---------- 4) สถานะของแต่ละขั้น ---------- */
    const stepStatusOption = useMemo<echarts.EChartsOption | null>(() => !rows.length ? null : ({
        animation: false, textStyle: baseText(dark),
        legend: { top: 0, left: 0, icon: 'rect', itemWidth: 12, itemHeight: 12, textStyle: { color: P.ink2 } },
        grid: { left: 8, right: 16, top: 32, bottom: 24, containLabel: true },
        xAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%', color: P.ink2 }, splitLine: grid(dark), axisLine: axisLine(dark) },
        yAxis: { type: 'category', inverse: true, data: STEP_CODES.map(c => `${c} ${STEPS[c].title}`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
        tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true,
            formatter: (ps: unknown) => {
                const arr = ps as { dataIndex: number; seriesIndex: number; marker: string }[];
                const c = STEP_CODES[arr[0].dataIndex];
                const counts = STATUS_ORDER.map(s => rows.filter(r => (r.steps[c]?.status ?? 'pending') === s).length);
                return `<b>${c} ${STEPS[c].title}</b><br/>` + arr.map(p => `${p.marker}${STEP_STATUS[STATUS_ORDER[p.seriesIndex]].label} <b>${counts[p.seriesIndex]}</b> เคส`).join('<br/>');
            },
        },
        series: STATUS_ORDER.map(s => ({
            type: 'bar' as const, stack: 'all', name: STEP_STATUS[s].label, barMaxWidth: 18,
            itemStyle: { color: STATUS_DOT[s], borderColor: P.surface, borderWidth: 1 },
            data: STEP_CODES.map(c => Math.round((rows.filter(r => (r.steps[c]?.status ?? 'pending') === s).length / rows.length) * 1000) / 10),
        })),
    }), [rows, dark, LW, P.ink, P.ink2, P.surface]);

    /* ---------- 5) สาเหตุความล่าช้า ---------- */
    const delays = useMemo(() => {
        const byCode = new Map<string, number>();
        const cell = new Map<string, number>();
        for (const r of rows) for (const c of STEP_CODES) {
            const d = r.steps[c]?.delay;
            if (!d) continue;
            byCode.set(d, (byCode.get(d) ?? 0) + 1);
            cell.set(`${c}|${d}`, (cell.get(`${c}|${d}`) ?? 0) + 1);
        }
        const codes = [...byCode.entries()].sort((a, b) => b[1] - a[1]);
        const total = codes.reduce((n, [, v]) => n + v, 0);
        const steps = STEP_CODES.filter(c => codes.some(([d]) => cell.has(`${c}|${d}`)));
        return { codes, total, steps, cell };
    }, [rows]);
    const paretoOption = useMemo<echarts.EChartsOption | null>(() => !delays.codes.length ? null : ({
        animation: false, textStyle: baseText(dark),
        grid: { left: 8, right: 48, top: 8, bottom: 24, containLabel: true },
        xAxis: { type: 'value', minInterval: 1, axisLabel: { color: P.ink2 }, splitLine: grid(dark), axisLine: axisLine(dark) },
        yAxis: { type: 'category', inverse: true, data: delays.codes.map(([c]) => `${c} ${DELAY_CODES[c] ?? ''}`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
        tooltip: {
            trigger: 'item', confine: true,
            formatter: (p: unknown) => {
                const i = (p as { dataIndex: number }).dataIndex;
                const [c, n] = delays.codes[i];
                const cum = delays.codes.slice(0, i + 1).reduce((s, [, v]) => s + v, 0);
                return `<b>${n} ครั้ง</b> (${pct(n / delays.total)})<br/>${c} ${DELAY_CODES[c] ?? ''}<br/>สะสมถึงรหัสนี้ ${pct(cum / delays.total)} ของความล่าช้าทั้งหมด`;
            },
        },
        series: [{
            type: 'bar', barMaxWidth: 20, data: delays.codes.map(([, n]) => n),
            itemStyle: { color: P.s1, borderRadius: [0, 4, 4, 0] },
            label: { show: true, position: 'right', color: P.ink },
        }],
    }), [delays, dark, LW, P.ink, P.ink2, P.s1]);
    const heatOption = useMemo<echarts.EChartsOption | null>(() => {
        if (!delays.codes.length) return null;
        const ys = delays.codes.map(([c]) => c);
        const max = Math.max(...delays.cell.values());
        const pts = delays.steps.flatMap((s, x) => ys.map((d, y) => {
            const v = delays.cell.get(`${s}|${d}`) ?? 0;
            /* ตัวเลขในช่อง: ขาวบนช่องเข้ม ดำบนช่องอ่อน (โหมดมืดสเกลกลับด้าน ค่ามาก = สีอ่อน) */
            const strong = v > max / 2;
            return v ? { value: [x, y, v], label: { color: strong !== dark ? '#ffffff' : '#0b0b0b' } } : null;
        })).filter(Boolean);
        return {
            animation: false, textStyle: baseText(dark),
            grid: { left: 8, right: 16, top: 8, bottom: 56, containLabel: true },
            xAxis: { type: 'category', data: delays.steps, axisLabel: { color: P.ink }, splitArea: { show: false }, axisTick: { show: false }, axisLine: axisLine(dark) },
            yAxis: { type: 'category', inverse: true, data: ys.map(c => `${c} ${DELAY_CODES[c] ?? ''}`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
            visualMap: {
                min: 1, max: Math.max(max, 2), calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 140,
                inRange: { color: P.heat }, text: ['มาก', 'น้อย'], textStyle: { color: P.ink2 },
            },
            tooltip: {
                trigger: 'item', confine: true,
                formatter: (p: unknown) => {
                    const [x, y, v] = (p as { value: number[] }).value;
                    const s = delays.steps[x] as StepCode, c = ys[y];
                    return `<b>${v} ครั้ง</b><br/>${s} ${STEPS[s].title}<br/>${c} ${DELAY_CODES[c] ?? ''}`;
                },
            },
            series: [{ type: 'heatmap', data: pts as echarts.HeatmapSeriesOption['data'], label: { show: true }, itemStyle: { borderColor: P.surface, borderWidth: 2, borderRadius: 4 } }],
        };
    }, [delays, dark, LW, P.ink, P.ink2, P.surface, P.heat]);

    /* ---------- 6) ในเวลา / นอกเวลา / เสาร์-อาทิตย์ ---------- */
    const shiftColor = [P.s1, P.s2, P.s3];
    const shiftData = useMemo(() => {
        const keys = INTERVALS.filter(d => d.phase === 'acute').map(d => d.key);
        const by = Object.fromEntries(SHIFTS.map(s => [s, rows.filter(r => shiftOf(r.arrive_at) === s)])) as Record<Shift, Row[]>;
        const table = keys.map(k => ({ key: k, cells: SHIFTS.map(s => ivStat(IV[k], by[s])) })).filter(x => x.cells.some(c => c.n > 0));
        return { table, counts: SHIFTS.map(s => by[s].length) };
    }, [rows]);
    const shiftOption = useMemo<echarts.EChartsOption | null>(() => !shiftData.table.length ? null : ({
        animation: false, textStyle: baseText(dark),
        legend: { top: 0, left: 0, icon: 'rect', itemWidth: 12, itemHeight: 12, textStyle: { color: P.ink2 } },
        grid: { left: 8, right: 24, top: 32, bottom: 36, containLabel: true },
        xAxis: {
            type: 'value', name: 'นาที (มัธยฐาน)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: P.ink2 },
            axisLabel: { color: P.ink2 }, splitNumber: narrow ? 3 : 5, splitLine: grid(dark), axisLine: axisLine(dark),
        },
        yAxis: { type: 'category', inverse: true, data: shiftData.table.map(t => IV[t.key].label), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
        tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true,
            formatter: (ps: unknown) => {
                const arr = ps as { dataIndex: number; seriesIndex: number; marker: string }[];
                const t = shiftData.table[arr[0].dataIndex];
                return `<b>${IV[t.key].label}</b><br/>` + arr.map(p => {
                    const c = t.cells[p.seriesIndex];
                    return `${p.marker}<b>${dur(c.median)}</b> ${SHIFT_LABEL[SHIFTS[p.seriesIndex]]} · n=${c.n}`;
                }).join('<br/>');
            },
        },
        series: SHIFTS.map((s, i) => ({
            type: 'bar' as const, name: `${SHIFT_LABEL[s]} (${shiftData.counts[i]} เคส)`, barMaxWidth: 12, barGap: '20%',
            itemStyle: { color: shiftColor[i], borderRadius: [0, 4, 4, 0] },
            data: shiftData.table.map(t => (t.cells[i].median === null ? null : Math.round(t.cells[i].median!))),
        })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [shiftData, dark, LW, narrow, P.ink, P.ink2, P.s1, P.s2, P.s3]);

    /* ---------- 7) แนวโน้มรายเดือน (กราฟเล็กแยกตัวชี้วัด แกนของใครของมัน) ---------- */
    const months = useMemo(() => {
        const out: string[] = [];
        for (let m = range[0].startOf('month'); !m.isAfter(range[1], 'month'); m = m.add(1, 'month')) out.push(m.format('YYYY-MM'));
        return out;
    }, [range]);
    const trendOption = (k: IvKey): echarts.EChartsOption | null => {
        const per = months.map(m => ivStat(IV[k], rows.filter(r => r.visit_date.startsWith(m))));
        if (!per.some(s => s.n > 0)) return null;
        const t = IV[k].target;
        return {
            animation: false, textStyle: baseText(dark),
            grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
            xAxis: { type: 'category', data: months.map(m => dayjs(`${m}-01`).format('MMM BB')), axisLabel: { color: P.ink2, fontSize: 11 }, axisTick: { show: false }, axisLine: axisLine(dark) },
            yAxis: { type: 'value', name: 'นาที', nameTextStyle: { color: P.ink2 }, axisLabel: { color: P.ink2 }, splitLine: grid(dark) },
            tooltip: {
                trigger: 'axis', confine: true,
                formatter: (ps: unknown) => {
                    const i = (ps as { dataIndex: number }[])[0].dataIndex;
                    const s = per[i];
                    return `<b>${dur(s.median)}</b> มัธยฐาน<br/>${dayjs(`${months[i]}-01`).format('MMMM BBBB')} · ${s.n} เคส` + (s.withTarget ? `<br/>เกินเป้า ${s.over}/${s.withTarget} (${pct(s.overPct)})` : '');
                },
            },
            series: [{
                type: 'line', connectNulls: false, symbol: 'circle', symbolSize: 8,
                lineStyle: { width: 2, color: P.s1 }, itemStyle: { color: P.s1, borderColor: P.surface, borderWidth: 2 },
                data: per.map(s => (s.median === null ? null : Math.round(s.median))),
                markLine: typeof t === 'number' ? {
                    silent: true, symbol: 'none', lineStyle: { color: P.ink2, type: 'dashed', width: 1 },
                    label: { formatter: `เป้า ${t} นาที`, color: P.ink2, position: 'insideEndTop' }, data: [{ yAxis: t }],
                } : undefined,
            }],
        };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const trendOptions = useMemo(() => TREND.map(k => ({ k, option: trendOption(k) })), [rows, months, dark, narrow]);

    /* ---------- 9) เส้นเวลานับจากมาถึง (แถบ = P25–P75 · จุด = มัธยฐาน · เรียงตามลำดับที่เกิด) ---------- */
    const timeline = useMemo(() => MILESTONES.map(m => {
        const v = rows.map(m.at).filter((x): x is number => x !== null && x >= 0).sort((a, b) => a - b);
        return { ...m, n: v.length, p25: quantile(v, 0.25), median: quantile(v, 0.5), p75: quantile(v, 0.75) };
    }).filter(m => m.n > 0).sort((a, b) => (a.median ?? 0) - (b.median ?? 0)), [rows]);
    const timelineOption = useMemo<echarts.EChartsOption | null>(() => {
        if (!timeline.length) return null;
        /* แกน log หน่วยชั่วโมง: ไม่กี่นาทีถึงหลายวันอยู่บนแกนเดียวกันได้ (ต่ำสุด 0.01 ชม. ≈ 1 นาที) */
        const h = (m: number | null) => Math.max((m ?? 0) / 60, 0.01);
        return {
            animation: false, textStyle: baseText(dark),
            grid: { left: 8, right: 24, top: 8, bottom: 36, containLabel: true },
            xAxis: {
                type: 'log', logBase: 10, min: 0.01, name: 'เวลานับจากมาถึง (สเกล log)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: P.ink2 },
                axisLabel: { color: P.ink2, formatter: (v: number) => (v < 1 ? `${Math.max(1, Math.round(v * 60))} นาที` : v >= 24 ? `${Math.round(v / 24)} วัน` : `${v} ชม.`) },
                splitLine: grid(dark), axisLine: axisLine(dark),
            },
            yAxis: { type: 'category', inverse: true, data: timeline.map(m => `${m.label}  (n=${m.n})`), axisLabel: { color: P.ink, fontSize: 12, width: LW, overflow: 'break' }, axisTick: { show: false }, axisLine: axisLine(dark) },
            tooltip: {
                trigger: 'item', confine: true,
                formatter: (p: unknown) => {
                    const m = timeline[(p as { dataIndex: number }).dataIndex];
                    return `<b>${m.label}</b><br/>มัธยฐาน <b>${dur(m.median)}</b> หลังมาถึง · ${m.n} เคส<br/>ครึ่งกลาง (P25–P75) ${dur(m.p25)} – ${dur(m.p75)}`;
                },
            },
            series: [{
                type: 'custom',
                encode: { x: [0, 1, 2], y: 3 },
                data: timeline.map((m, i) => [h(m.p25), h(m.p75), h(m.median), i]),
                renderItem: (_p, api) => {
                    const i = api.value(3) as number;
                    const a = api.coord([api.value(0), i]), b = api.coord([api.value(1), i]), c = api.coord([api.value(2), i]);
                    const bh = narrow ? 12 : 14;
                    return {
                        type: 'group', children: [
                            { type: 'rect', shape: { x: a[0], y: a[1] - bh / 2, width: Math.max(b[0] - a[0], 3), height: bh, r: 4 }, style: { fill: P.wash, stroke: P.s1, lineWidth: 1.5 } },
                            { type: 'circle', shape: { cx: c[0], cy: c[1], r: 5 }, style: { fill: P.s1, stroke: P.surface, lineWidth: 2 } },
                        ],
                    };
                },
            }],
        };
    }, [timeline, dark, LW, narrow, P.ink, P.ink2, P.s1, P.wash, P.surface]);

    /* ---------- 10) เส้นทางผู้ป่วย (Sankey) ---------- */
    const flow = useMemo(() => {
        const nodes = new Map<string, { depth: number; ids: number[]; time?: number | null }>();
        const links = new Map<string, { source: string; target: string; ids: number[]; legs: (number | null)[] }>();
        /* เส้นทางเต็ม (ทุกคอลัมน์) — ใช้ในตาราง "เส้นทางนี้ใช้เวลาเท่าไร" */
        const paths = new Map<string, { path: string[]; rows: Row[] }>();
        for (const r of rows) {
            const path = flowPath(r);
            const legs = flowLegs(r);
            const pk = path.join('→');
            const pp = paths.get(pk) ?? { path, rows: [] };
            pp.rows.push(r); paths.set(pk, pp);
            path.forEach((name, depth) => {
                const n = nodes.get(name) ?? { depth, ids: [] };
                n.ids.push(r.case_id); nodes.set(name, n);
                if (depth) {
                    const k = `${path[depth - 1]}→${name}`;
                    const l = links.get(k) ?? { source: path[depth - 1], target: name, ids: [], legs: [] };
                    l.ids.push(r.case_id); l.legs.push(legs[depth - 1]); links.set(k, l);
                }
            });
        }
        /* ลำดับคงที่ตามความหมาย (layoutIterations: 0 ไม่ให้ layout สลับเอง) */
        const nodeList = [...nodes.entries()].map(([name, v]) => ({ name, ...v }))
            .sort((a, b) => a.depth - b.depth || flowRank(a.name) - flowRank(b.name) || b.ids.length - a.ids.length);
        /* เวลาที่แสดงใต้ชื่อโหนด: จุดรับ = มาถึง → จำหน่ายรวม · ความเสี่ยง = มาถึง → วินิจฉัย · CAG = วินิจฉัย → CAG · จำหน่าย = มาถึง → จำหน่าย */
        const byId = new Map(rows.map(r => [r.case_id, r]));
        const nodeTime = (depth: number, ids: number[]) => {
            const rs = ids.map(i => byId.get(i)!);
            return medianOf(rs.map(r => (depth === 1 ? r.iv.door_dx : depth === 2 ? (r.care.cag_done ? r.iv.dx_cag : null) : r.iv.door_discharge)));
        };
        for (const n of nodes.values()) (n as { time?: number | null }).time = nodeTime(n.depth, n.ids);
        const linkList = [...links.values()].sort((a, b) => (nodes.get(a.source)!.depth - nodes.get(b.source)!.depth) || b.ids.length - a.ids.length);
        const pathList = [...paths.values()].map(p => ({
            key: p.path.join('→'), path: p.path, ids: p.rows.map(r => r.case_id),
            dx: medianOf(p.rows.map(r => r.iv.door_dx)), cag: medianOf(p.rows.map(r => (r.care.cag_done ? r.iv.dx_cag : null))),
            dis: medianOf(p.rows.map(r => r.iv.door_discharge)),
            dxN: p.rows.filter(r => r.iv.door_dx !== null).length, disN: p.rows.filter(r => r.iv.door_discharge !== null).length,
        })).sort((a, b) => b.ids.length - a.ids.length);
        return { nodes, nodeList, linkList: linkList.map(l => ({ ...l, median: medianOf(l.legs), timed: l.legs.filter(x => x !== null).length })), pathList };
    }, [rows]);
    const flowOption = useMemo<echarts.EChartsOption | null>(() => {
        if (!flow.nodeList.length) return null;
        const total = rows.length;
        const nodeColor = (name: string, depth: number) =>
            name === CAG_ON_TIME ? STATUS.good.color : name === CAG_LATE ? STATUS.critical.color
                : depth === 0 ? (name.endsWith('ER') ? P.s1 : P.s2) : P.ink2;
        return {
            animation: false, textStyle: baseText(dark),
            tooltip: {
                trigger: 'item', confine: true,
                formatter: (p: unknown) => {
                    const q = p as { dataType: string; name: string; data: { source?: string; target?: string; value?: number } };
                    if (q.dataType === 'edge') {
                        const src = flow.nodes.get(q.data.source!)!.ids.length, v = q.data.value ?? 0;
                        const l = flow.linkList.find(x => x.source === q.data.source && x.target === q.data.target);
                        const depth = flow.nodes.get(q.data.source!)!.depth;
                        return `${q.data.source} → ${q.data.target}<br/><b>${v} เคส</b> (${pct(v / src)} ของ ${q.data.source})`
                            + `<br/>${LEG_LABEL[depth]}: มัธยฐาน <b>${dur(l?.median)}</b> (มีเวลา ${l?.timed ?? 0} เคส)`;
                    }
                    const n = flow.nodes.get(q.name)!;
                    const tl = ['มาถึง → จำหน่าย', 'มาถึง → วินิจฉัย', 'วินิจฉัย → ทำ CAG', 'มาถึง → จำหน่าย'][n.depth];
                    return `<b>${q.name}</b><br/>${n.ids.length} เคส (${pct(n.ids.length / total)} ของทั้งหมด)<br/>${tl}: มัธยฐาน <b>${dur(n.time)}</b><br/><span style="opacity:.7">${FLOW_COLS[n.depth]}</span>`;
                },
            },
            series: [{
                type: 'sankey', left: 8, right: FLOW_RIGHT, top: 8, bottom: 8,
                nodeWidth: 12, nodeGap: 18, layoutIterations: 0, draggable: false,
                emphasis: { focus: 'adjacency' },
                /* ขอบตัวอักษรสีพื้นหลัง ให้อ่านได้แม้ทับเส้น */
                label: {
                    color: P.ink, fontSize: 12, lineHeight: 15, textBorderColor: P.surface, textBorderWidth: 3,
                    formatter: (p: unknown) => {
                        const q = p as { name: string; value: number };
                        const n = flow.nodes.get(q.name);
                        const t = n?.time != null ? `\n{t|${NODE_TIME[n.depth]} ${dur(n.time)}}` : '';
                        return `{b|${q.name}}  ${q.value}${t}`;
                    },
                    rich: { b: { fontWeight: 600, color: P.ink }, t: { fontSize: 11, color: P.ink2 } },
                    ...(narrow ? { width: 104, overflow: 'break' as const } : {}),
                },
                lineStyle: { color: 'source', opacity: dark ? 0.35 : 0.28, curveness: 0.5 },
                itemStyle: { borderColor: P.surface, borderWidth: 1 },
                data: flow.nodeList.map(n => ({ name: n.name, depth: n.depth, itemStyle: { color: nodeColor(n.name, n.depth) } })),
                links: flow.linkList.map(l => ({ source: l.source, target: l.target, value: l.ids.length })),
            }],
        };
    }, [flow, rows.length, dark, narrow, P.ink, P.ink2, P.s1, P.s2, P.surface]);
    const flowClick = (p: echarts.ECElementEvent) => {
        if (p.dataType === 'edge') {
            const d = p.data as { source: string; target: string };
            const l = flow.linkList.find(x => x.source === d.source && x.target === d.target);
            if (l) openDrill({ kind: 'flow', title: `${l.source} → ${l.target}`, ids: l.ids });
        } else if (p.dataType === 'node') {
            const n = flow.nodes.get(p.name);
            if (n) openDrill({ kind: 'flow', title: p.name, ids: n.ids });
        }
    };
    /* ---------- 8) การดูแลตามแนวทาง ---------- */
    const cardiac = rows.filter(r => r.final_dx !== 'non_cardiac');
    const highRisk = rows.filter(r => r.risk_level === 'high' || r.risk_level === 'very_high');
    const fu = rows.filter(r => r.care.follow_attended === 'yes' || r.care.follow_attended === 'no');
    const care = [
        { label: 'ตรวจ Troponin ซ้ำ (≥ 2 ครั้ง)', n: tropRows.filter(r => r.care.trop_serial).length, d: tropRows.length, base: 'เคสที่ตรวจ Troponin' },
        { label: 'ได้ Aspirin', n: cardiac.filter(r => r.care.aspirin).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ P2Y12 inhibitor', n: cardiac.filter(r => r.care.p2y12).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ Anticoagulant', n: cardiac.filter(r => r.care.anticoag).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ Statin', n: cardiac.filter(r => r.care.statin).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ Beta-blocker', n: cardiac.filter(r => r.care.beta_blocker).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ ACEI / ARB', n: cardiac.filter(r => r.care.acei_arb).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ตรวจ Echo', n: cardiac.filter(r => r.care.echo_done).length, d: cardiac.length, base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ' },
        { label: 'ได้ทำ CAG (ความเสี่ยงสูง/สูงมาก)', n: highRisk.filter(r => r.care.cag_done).length, d: highRisk.length, base: 'เคสความเสี่ยงสูง/สูงมาก (F5)' },
        { label: 'มาตามนัดหลังจำหน่าย', n: fu.filter(r => r.care.follow_attended === 'yes').length, d: fu.length, base: 'เคสที่ถึงกำหนดนัดแล้ว (F12)' },
    ];

    /* ---------- รายชื่อเคสของกราฟที่กด ---------- */
    const drillTitle = !drill ? '' : drill.kind === 'iv' ? `เคสของช่วง: ${IV[drill.key].label}`
        : drill.kind === 'step' ? `เคสของขั้น ${drill.code} ${STEPS[drill.code].title}`
            : drill.kind === 'flow' ? `เส้นทาง: ${drill.title}`
                : `เคสที่ติดรหัส ${drill.code} ${DELAY_CODES[drill.code] ?? ''}${drill.step ? ` ที่ขั้น ${drill.step}` : ''}`;
    const drillRows = useMemo(() => {
        if (!drill) return [];
        if (drill.kind === 'iv') return rows.filter(r => r.iv[drill.key] !== null).sort((a, b) => (b.iv[drill.key] ?? 0) - (a.iv[drill.key] ?? 0));
        if (drill.kind === 'step') return rows.filter(r => r.steps[drill.code]?.dur !== null || r.steps[drill.code]?.delay).sort((a, b) => (b.steps[drill.code]?.dur ?? -1) - (a.steps[drill.code]?.dur ?? -1));
        if (drill.kind === 'flow') { const ids = new Set(drill.ids); return rows.filter(r => ids.has(r.case_id)).sort((a, b) => (b.arrive_at ?? '').localeCompare(a.arrive_at ?? '')); }
        return rows.filter(r => STEP_CODES.some(c => (!drill.step || c === drill.step) && r.steps[c]?.delay === drill.code));
    }, [drill, rows]);
    const drillColumns: ColumnsType<Row> = [
        { title: 'เคส', key: 'id', width: 70, render: (_, r) => <span className="tabular-nums">#{r.case_id}</span> },
        { title: 'มาถึง', key: 'a', width: 120, render: (_, r) => <span className="tabular-nums whitespace-nowrap">{thDT(r.arrive_at)}</span> },
        { title: 'HN', key: 'hn', width: 110, render: (_, r) => <span className="tabular-nums">{r.hn}</span> },
        { title: 'จุดรับ', key: 'e', width: 70, render: (_, r) => <Tag color={r.entry_point === 'ER' ? 'red' : 'blue'} className="m-0!">{r.entry_point}</Tag> },
        { title: 'ความเสี่ยง', key: 'r', width: 90, render: (_, r) => (r.risk_level ? RISK_LABEL[r.risk_level] ?? r.risk_level : <span className="text-gray-400">-</span>) },
        ...(drill?.kind === 'iv' ? [{
            title: 'เวลา', key: 'v', width: 120,
            render: (_: unknown, r: Row) => <b className="tabular-nums">{dur(r.iv[drill.key])}</b>,
        }, {
            title: 'เทียบเป้า', key: 't', width: 140,
            render: (_: unknown, r: Row) => {
                const t = targetOf(IV[drill.key], r), v = r.iv[drill.key];
                if (t === null || v === null) return <span className="text-gray-400">ไม่มีเป้า</span>;
                return v > t
                    ? <span className="inline-flex items-center gap-1 font-semibold" style={{ color: STATUS.critical.color }}><PiWarningOctagonBold />เกิน {dur(v - t)}</span>
                    : <span className="inline-flex items-center gap-1" style={{ color: STATUS.good.color }}><PiCheckCircleBold />ทันเป้า</span>;
            },
        }, {
            title: `รหัสล่าช้า (${IV[drill.key].step})`, key: 'd',
            render: (_: unknown, r: Row) => { const d = r.steps[IV[drill.key].step]?.delay; return d ? <span>{d} {DELAY_CODES[d]}</span> : <span className="text-gray-400">-</span>; },
        }] : drill?.kind === 'step' ? [{
            title: 'เวลาในขั้น', key: 'v', width: 120, render: (_: unknown, r: Row) => <b className="tabular-nums">{dur(r.steps[drill.code]?.dur)}</b>,
        }, {
            title: 'สถานะ', key: 's', width: 90, render: (_: unknown, r: Row) => STEP_STATUS[r.steps[drill.code]?.status ?? 'pending'].label,
        }, {
            title: 'รหัสล่าช้า', key: 'd', render: (_: unknown, r: Row) => { const d = r.steps[drill.code]?.delay; return d ? <span>{d} {DELAY_CODES[d]}</span> : <span className="text-gray-400">-</span>; },
        }] : drill?.kind === 'flow' ? [{
            title: 'เส้นทาง (ความเสี่ยง → CAG → จำหน่าย)', key: 'f', render: (_: unknown, r: Row) => flowPath(r).slice(1).join(' → '),
        }, {
            title: 'วินิจฉัย → CAG', key: 'c', width: 120, render: (_: unknown, r: Row) => <span className="tabular-nums">{dur(r.iv.dx_cag)}</span>,
        }] : [{
            title: 'ขั้นที่ติด', key: 'st', render: (_: unknown, r: Row) => STEP_CODES.filter(c => r.steps[c]?.delay === (drill as { code: string }).code).join(', '),
        }]),
        { title: '', key: 'go', width: 80, align: 'center' as const, render: (_, r) => <Button size="small" icon={<PiArrowRightBold />} onClick={() => setWorkspace(r.case_id)}>เปิด</Button> },
    ];

    const denied = data.status === 403;
    const notReady = data.status === 503;
    const tooFew = !loading && rows.length > 0 && rows.length < 10;

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 md:p-6 space-y-4">
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-xl shadow-md" style={{ background: '#b45309' }}><PiChartBarBold className="w-6 h-6 text-white" /></div>
                            <div>
                                <h1 className="text-lg font-bold m-0">NSTE-CARE Dashboard · เวลาในกระบวนการดูแล</h1>
                                <Text type="secondary" className="text-sm">ช่วงไหนใช้เวลานาน ติดเพราะอะไร และดูแลครบตามแนวทางหรือไม่ · กดกราฟเพื่อดูรายชื่อเคส</Text>
                            </div>
                        </div>
                        <Link href="/special/nste-care"><Button icon={<PiArrowLeftBold />}>ทะเบียนเคส</Button></Link>
                    </div>

                    {/* ตัวกรองแถวเดียว คุมทุกกราฟด้านล่าง */}
                    <div className="flex flex-wrap items-end gap-3 mt-4">
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1">วันที่มา</label>
                            <RangePicker value={range} format="DD/MM/BBBB" allowClear={false}
                                onChange={d => d?.[0] && d?.[1] && setRange([d[0], d[1]])}
                                disabledDate={d => d.isAfter(dayjs(), 'day')}
                                presets={[
                                    { label: '30 วันล่าสุด', value: [dayjs().subtract(30, 'day'), dayjs()] },
                                    { label: '90 วันล่าสุด', value: [dayjs().subtract(90, 'day'), dayjs()] },
                                    { label: 'ปีงบประมาณนี้', value: [dayjs().month() >= 9 ? dayjs().month(9).startOf('month') : dayjs().subtract(1, 'year').month(9).startOf('month'), dayjs()] },
                                    { label: '12 เดือนล่าสุด', value: [dayjs().subtract(12, 'month').add(1, 'day'), dayjs()] },
                                ]} />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1">จุดรับ</label>
                            <Select value={entry} onChange={setEntry} className="w-28" options={[{ value: 'all', label: 'ทั้งหมด' }, { value: 'ER', label: 'ER' }, { value: 'OPD', label: 'OPD' }]} />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1">ความเสี่ยง (F5)</label>
                            <Select value={risk} onChange={setRisk} className="w-36" options={[
                                { value: 'all', label: 'ทั้งหมด' }, { value: 'very_high', label: 'สูงมาก' }, { value: 'high', label: 'สูง' },
                                { value: 'low', label: 'ต่ำ' }, { value: 'none', label: 'ยังไม่ประเมิน' },
                            ]} />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1">ช่วงเวลาที่มาถึง</label>
                            <Select value={shift} onChange={setShift} className="w-44" options={[
                                { value: 'all', label: 'ทั้งหมด' },
                                ...(['in', 'off', 'weekend'] as Shift[]).map(s => ({ value: s, label: SHIFT_LABEL[s] })),
                            ]} />
                        </div>
                        <label className="flex items-center gap-2 text-sm pb-1.5 cursor-pointer">
                            <Switch size="small" checked={withCancelled} onChange={setWithCancelled} /> รวมเคสที่ยกเลิก
                        </label>
                    </div>
                </Card>

                {denied ? (
                    <Alert type="warning" showIcon title="ไม่มีสิทธิ์ดู Dashboard NSTE-CARE" description="ใช้ได้เฉพาะกลุ่มงานพยาบาล Case Manager และผู้ดูแลระบบ" />
                ) : notReady ? (
                    <Alert type="warning" showIcon title="ยังไม่ได้ติดตั้งตาราง NSTE-CARE" description={data.error} />
                ) : data.error && !loading ? (
                    <Alert type="error" showIcon title="โหลดข้อมูลไม่สำเร็จ" description={data.error} />
                ) : !loading && !rows.length ? (
                    <Card className="rounded-2xl"><Empty description="ไม่มีเคสในช่วงหรือเงื่อนไขที่เลือก" /></Card>
                ) : (
                    /* โหลดใหม่: คงกราฟเดิมไว้แบบจาง ไม่กระพริบ */
                    <div className={`space-y-4 transition-opacity ${loading ? 'opacity-50 pointer-events-none' : ''}`} aria-busy={loading}>
                        <Alert type="info" showIcon
                            title={`เป้าหมายแต่ละช่วงเป็นค่าเริ่มต้น (Door-to-ECG ≤ 10 นาทีเป็นมาตรฐาน) — ทีมหัวใจควรยืนยันก่อนใช้ประเมินผล${tooFew ? ` · ขณะนี้มี ${rows.length} เคส ค่ามัธยฐาน/เปอร์เซ็นไทล์ยังแกว่งได้มาก` : ''}`} />

                        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                            <Kpi label="เคสในช่วงนี้" value={rows.length.toLocaleString('th-TH')}
                                sub={`ปิดแล้ว ${rows.filter(r => r.status === 'closed').length} · ติดตามอยู่ ${rows.filter(r => r.status === 'open').length}`} />
                            <Kpi label="มาถึง → ECG (มัธยฐาน)" value={dur(stats.door_ecg.median)} status={meetStatus(within('door_ecg'))}
                                sub={`ภายใน 10 นาที ${pct(within('door_ecg'))} · n=${stats.door_ecg.n}`} hint="นับเฉพาะเคสที่กรอกเวลาทำ ECG ใน F2" />
                            <Kpi label="Case Manager รับเคส (มัธยฐาน)" value={dur(stats.open_ack.median)} status={meetStatus(within('open_ack'))}
                                sub={`ภายใน 30 นาที ${pct(within('open_ack'))} · n=${stats.open_ack.n}`} />
                            <Kpi label="มาถึง → ได้ผล Troponin" value={dur(stats.door_trop_result.median)} status={meetStatus(within('door_trop_result'))}
                                sub={`ภายใน 90 นาที ${pct(within('door_trop_result'))} · n=${stats.door_trop_result.n}`} />
                            <Kpi label="ตรวจ Troponin ซ้ำ" value={pct(serialPct)} status={meetStatus(serialPct)}
                                sub={`${tropRows.filter(r => r.care.trop_serial).length} จาก ${tropRows.length} เคส`} />
                            <Kpi label="CAG ทันตามความเสี่ยง" value={pct(within('dx_cag'))} status={meetStatus(within('dx_cag'))}
                                sub={`${stats.dx_cag.withTarget - stats.dx_cag.over} จาก ${stats.dx_cag.withTarget} เคส`} hint="เป้า 2 / 24 / 72 ชม. ตามระดับที่เลือกใน F5 · นับเฉพาะเคสที่มีเวลาวินิจฉัยและเวลาทำ CAG" />
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <Section title="ช่วงไหนเกินเป้ามากที่สุด" hint="ร้อยละของเคสที่ใช้เวลาเกินเป้า เรียงจากมากไปน้อย · กดแท่งเพื่อดูรายชื่อเคส">
                                {overOption
                                    ? <EChart option={overOption} height={48 + overList.length * RH} label="ร้อยละเคสที่เกินเป้าแยกตามช่วงเวลา"
                                        onClick={p => { const s = overList[p.dataIndex]; if (s) openDrill({ kind: 'iv', key: s.def.key }); }} />
                                    : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีช่วงเวลาที่วัดเทียบเป้าได้" />}
                            </Section>
                            <Section title="เวลาที่ใช้ในแต่ละขั้น F2–F11" hint="มัธยฐานของเวลาเริ่ม → เสร็จ (เฉพาะขั้นที่เสร็จแล้ว) · ไม่รวม F1 (อัตโนมัติ) และ F12 (ขึ้นกับวันนัด) · กดแท่งเพื่อดูเคส">
                                {stepDurOption
                                    ? <EChart option={stepDurOption} height={56 + stepDur.length * (narrow ? 64 : 34)} label="มัธยฐานเวลาที่ใช้ในแต่ละขั้น"
                                        onClick={p => { const s = stepDur[p.dataIndex]; if (s) openDrill({ kind: 'step', code: s.code }); }} />
                                    : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีขั้นที่บันทึกเวลาเริ่มและเสร็จ" />}
                            </Section>
                        </div>

                        {/* Sankey เต็มความกว้าง ให้เส้นทางและชื่อกล่องมีที่พอ */}
                        <Section title="เส้นทางผู้ป่วย: จุดรับ → ความเสี่ยง → CAG → จำหน่าย" hint="ความกว้างของเส้น = จำนวนเคส · ใต้ชื่อกล่อง = เวลามัธยฐาน (จุดรับ/จำหน่าย: มาถึง → จำหน่าย · ความเสี่ยง: มาถึง → วินิจฉัย · CAG: วินิจฉัย → CAG) · ชี้ที่เส้นเพื่อดูเวลาของเส้นทางนั้น · CAG แยกทันเป้า (เขียว) / เกินเป้า (แดง) · กดเส้นหรือกล่องเพื่อดูเคส · มุมมองตาราง = เวลารวมของแต่ละเส้นทาง"
                            extra={narrow ? undefined : <ChartTableToggle value={flowView} onChange={setFlowView} />}>
                            {/* จอแคบ 4 คอลัมน์อ่านไม่ออก แสดงเป็นตารางเส้นทางแทน */}
                            {!flowOption ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                                : flowView === 'chart' && !narrow
                                    ? <div>
                                    {/* หัวคอลัมน์ วางตรงตำแหน่งโหนด: ซ้าย 8px · ขวา FLOW_RIGHT px · กว้างโหนด 12px */}
                                    <div className="relative h-5 text-xs font-semibold text-gray-500">
                                        {FLOW_COLS.map((t, i) => (
                                            <span key={t} className="absolute top-0 whitespace-nowrap"
                                                style={{ left: `calc(8px + ${i} * (100% - ${FLOW_RIGHT + 8 + 12}px) / ${FLOW_COLS.length - 1})` }}>{t}</span>
                                        ))}
                                    </div>
                                    <EChart option={flowOption} height={Math.max(480, Math.min(720, 120 + flow.nodeList.filter(n => n.depth === 2).length * 70))} label="เส้นทางผู้ป่วยจากจุดรับถึงการจำหน่าย" onClick={flowClick} />
                                </div>
                                    : <Table size="small" pagination={flow.pathList.length > 10 ? { pageSize: 10, size: 'small' } : false} rowKey="key" scroll={{ x: 'max-content' }} dataSource={flow.pathList}
                                        onRow={p => ({ onClick: () => openDrill({ kind: 'flow', title: p.path.join(' → '), ids: p.ids }) })} rowClassName="cursor-pointer"
                                        columns={[
                                            { title: 'เส้นทาง (จุดรับ → ความเสี่ยง → CAG → จำหน่าย)', key: 'p', render: (_, p) => <span className="text-xs">{p.path.join(' → ')}</span> },
                                            { title: 'เคส', key: 'n', align: 'right', render: (_, p) => <b className="tabular-nums">{p.ids.length}</b> },
                                            { title: 'มาถึง → วินิจฉัย', key: 'dx', align: 'right', render: (_, p) => <span className="tabular-nums whitespace-nowrap">{dur(p.dx)}</span> },
                                            { title: 'วินิจฉัย → CAG', key: 'cag', align: 'right', render: (_, p) => <span className="tabular-nums whitespace-nowrap">{dur(p.cag)}</span> },
                                            { title: 'มาถึง → จำหน่าย', key: 'dis', align: 'right', render: (_, p) => <b className="tabular-nums whitespace-nowrap">{dur(p.dis)}</b> },
                                        ]} />}
                        </Section>
                        <Section title="เส้นเวลานับจากผู้ป่วยมาถึง" hint="แต่ละเหตุการณ์เกิดหลังมาถึงนานเท่าไร เรียงตามลำดับที่เกิด · จุด = มัธยฐาน · แถบ = ครึ่งกลางของเคส (P25–P75) · ช่องว่างระหว่างจุด = เวลารอระหว่างขั้น · แกนสเกล log · กดเพื่อดูเคส">
                            {timelineOption
                                ? <EChart option={timelineOption} height={60 + timeline.length * (narrow ? 52 : 34)} label="เส้นเวลาของเหตุการณ์นับจากผู้ป่วยมาถึง"
                                    onClick={p => { const m = timeline[p.dataIndex]; if (m) openDrill({ kind: 'iv', key: m.iv }); }} />
                                : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                        </Section>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <Section title="การกระจายของเวลา · ระยะฉุกเฉิน (นาที)" hint="กล่อง = ครึ่งกลางของเคส (P25–P75) · เส้นในกล่อง = มัธยฐาน · หนวด = P10–P90 · ◆ = เป้า · กดเพื่อดูเคส">
                                {acuteOption
                                    ? <EChart option={acuteOption} height={60 + INTERVALS.filter(d => d.phase === 'acute' && stats[d.key].n > 0).length * (narrow ? 60 : 38)} label="การกระจายเวลาระยะฉุกเฉิน" onClick={p => boxClick('acute', p)} />
                                    : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                            </Section>
                            <Section title="การกระจายของเวลา · ระยะรักษาต่อ (ชั่วโมง)" hint="กล่อง = ครึ่งกลางของเคส (P25–P75) · เส้นในกล่อง = มัธยฐาน · หนวด = P10–P90 · ◆ = เป้า (CAG ใช้เป้าตามความเสี่ยงรายเคส) · แกนเป็นสเกล log (แต่ละช่องคือเวลาเพิ่มขึ้น 10 เท่า)">
                                {careOption
                                    ? <EChart option={careOption} height={60 + INTERVALS.filter(d => d.phase === 'care' && stats[d.key].n > 0).length * (narrow ? 60 : 38)} label="การกระจายเวลาระยะรักษาต่อ" onClick={p => boxClick('care', p)} />
                                    : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีข้อมูลระยะรักษาต่อ" />}
                            </Section>
                        </div>

                        <Section title="ตารางสรุปทุกช่วงเวลา" hint="ตัวเลขเดียวกับกราฟด้านบน · กดแถวเพื่อดูรายชื่อเคส">
                            <Table<IvStat> size="small" rowKey={s => s.def.key} pagination={false} scroll={{ x: 'max-content' }}
                                dataSource={INTERVALS.map(d => stats[d.key])}
                                rowClassName={s => (s.n ? 'cursor-pointer' : 'opacity-60')}
                                onRow={s => ({ onClick: () => s.n && openDrill({ kind: 'iv', key: s.def.key }) })}
                                columns={[
                                    { title: 'ช่วงเวลา', key: 'l', render: (_, s) => <div className="leading-tight"><div className="font-semibold">{s.def.label}</div><div className="text-[11px] text-gray-500">{s.def.short} · {s.def.source}</div></div> },
                                    { title: 'n', key: 'n', align: 'right', render: (_, s) => <span className="tabular-nums">{s.n}</span> },
                                    { title: 'มัธยฐาน', key: 'm', align: 'right', render: (_, s) => <b className="tabular-nums whitespace-nowrap">{dur(s.median)}</b> },
                                    { title: 'P25–P75', key: 'q', align: 'right', render: (_, s) => <span className="tabular-nums whitespace-nowrap">{s.n ? `${dur(s.p25)} – ${dur(s.p75)}` : '–'}</span> },
                                    { title: 'P90', key: 'p', align: 'right', render: (_, s) => <span className="tabular-nums whitespace-nowrap">{dur(s.p90)}</span> },
                                    { title: 'เป้า', key: 't', render: (_, s) => s.def.targetText ?? <span className="text-gray-400">ยังไม่กำหนด</span> },
                                    {
                                        title: 'เกินเป้า', key: 'o', align: 'right',
                                        render: (_, s) => s.withTarget
                                            ? <span className="tabular-nums whitespace-nowrap"><b>{pct(s.overPct)}</b> <span className="text-gray-500">({s.over}/{s.withTarget})</span></span>
                                            : <span className="text-gray-400">–</span>,
                                    },
                                ]} />
                        </Section>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <Section title="สาเหตุความล่าช้า (D01–D99)" hint="จำนวนครั้งที่เลือกรหัสล่าช้าในทุกขั้น เรียงจากมากไปน้อย · กดเพื่อดูเคส"
                                extra={<ChartTableToggle value={delayView} onChange={setDelayView} />}>
                                {!paretoOption ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีการบันทึกรหัสล่าช้า" />
                                    : delayView === 'chart'
                                        ? <EChart option={paretoOption} height={48 + delays.codes.length * RH} label="จำนวนครั้งของแต่ละสาเหตุความล่าช้า"
                                            onClick={p => { const c = delays.codes[p.dataIndex]; if (c) openDrill({ kind: 'delay', code: c[0] }); }} />
                                        : <Table size="small" pagination={false} rowKey="code"
                                            dataSource={delays.codes.map(([code, n], i) => ({ code, n, cum: delays.codes.slice(0, i + 1).reduce((s, [, v]) => s + v, 0) }))}
                                            columns={[
                                                { title: 'รหัส', key: 'c', render: (_, r) => <span><b>{r.code}</b> {DELAY_CODES[r.code]}</span> },
                                                { title: 'ครั้ง', key: 'n', align: 'right', render: (_, r) => <span className="tabular-nums">{r.n}</span> },
                                                { title: 'ร้อยละ', key: 'p', align: 'right', render: (_, r) => <span className="tabular-nums">{pct(r.n / delays.total)}</span> },
                                                { title: 'สะสม', key: 's', align: 'right', render: (_, r) => <span className="tabular-nums">{pct(r.cum / delays.total)}</span> },
                                            ]} />}
                            </Section>
                            <Section title="สาเหตุความล่าช้า × ขั้นที่เกิด" hint="ตัวเลขในช่อง = จำนวนครั้ง · สีเข้ม = เกิดบ่อย · กดช่องเพื่อดูเคส">
                                {heatOption
                                    ? <EChart option={heatOption} height={96 + delays.codes.length * (narrow ? 56 : 40)} label="จำนวนครั้งของสาเหตุความล่าช้าแยกตามขั้น"
                                        onClick={p => { const [x, y] = (p.value as number[]) ?? []; const s = delays.steps[x]; const c = delays.codes[y]?.[0]; if (s && c) openDrill({ kind: 'delay', code: c, step: s }); }} />
                                    : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีการบันทึกรหัสล่าช้า" />}
                            </Section>
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <Section title="ในเวลา / นอกเวลา / เสาร์–อาทิตย์" hint="มัธยฐานของแต่ละช่วงในระยะฉุกเฉิน แยกตามเวลาที่ผู้ป่วยมาถึง (ในเวลา = จ.–ศ. 08:00–16:00 · ยังไม่แยกวันหยุดนักขัตฤกษ์)"
                                extra={<ChartTableToggle value={shiftView} onChange={setShiftView} />}>
                                {!shiftOption ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                                    : shiftView === 'chart'
                                        ? <EChart option={shiftOption} height={72 + shiftData.table.length * (narrow ? 60 : 48)} label="มัธยฐานเวลาแยกตามช่วงเวลาที่มาถึง" />
                                        : <Table size="small" pagination={false} rowKey="key" scroll={{ x: 'max-content' }} dataSource={shiftData.table}
                                            columns={[
                                                { title: 'ช่วงเวลา', key: 'l', render: (_, t) => IV[t.key].label },
                                                ...SHIFTS.map((s, i) => ({
                                                    title: SHIFT_LABEL[s], key: s, align: 'right' as const,
                                                    render: (_: unknown, t: typeof shiftData.table[number]) => <span className="tabular-nums whitespace-nowrap">{dur(t.cells[i].median)} <span className="text-gray-400">(n={t.cells[i].n})</span></span>,
                                                })),
                                            ]} />}
                            </Section>
                            <Section title="สถานะของแต่ละขั้น F1–F12" hint="ร้อยละของเคสในแต่ละสถานะ · ขั้นที่ค้าง 'รอ' มาก คือจุดที่งานไม่เดิน · กดแท่งเพื่อดูเคส">
                                {stepStatusOption && <EChart option={stepStatusOption} height={72 + 12 * (narrow ? 44 : 30)} label="สถานะของแต่ละขั้น"
                                    onClick={p => { const c = STEP_CODES[p.dataIndex]; if (c) openDrill({ kind: 'step', code: c }); }} />}
                            </Section>
                        </div>

                        <Section title="แนวโน้มรายเดือน (มัธยฐาน)" hint="แยกกราฟต่อตัวชี้วัด แกนของใครของมัน · เส้นประ = เป้า">
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                                {trendOptions.map(({ k, option }) => (
                                    <div key={k}>
                                        <div className="text-sm font-semibold mb-1">{IV[k].label}</div>
                                        {option ? <EChart option={option} height={190} label={`แนวโน้มรายเดือน ${IV[k].label}`} />
                                            : <div className="h-47.5 flex items-center justify-center text-xs text-gray-400">ยังไม่มีข้อมูล</div>}
                                    </div>
                                ))}
                            </div>
                        </Section>

                        <Section title="การดูแลตามแนวทาง" hint="ร้อยละของเคสที่ได้รับ (ยาและ Troponin จาก HIS · Echo, CAG, การมาตามนัด จากแบบบันทึก) · ตัวหารเขียนไว้ใต้แต่ละแถว">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-3">
                                {care.map(c => {
                                    const r = c.d ? c.n / c.d : null;
                                    return (
                                        <div key={c.label}>
                                            <div className="flex items-baseline justify-between gap-2 text-sm">
                                                <span className="font-medium">{c.label}</span>
                                                <span className="tabular-nums"><b>{pct(r)}</b> <span className="text-gray-500 text-xs">({c.n}/{c.d})</span></span>
                                            </div>
                                            <div className="h-2 rounded-full mt-1 overflow-hidden" style={{ background: P.track }}
                                                role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r === null ? 0 : Math.round(r * 100)} aria-label={c.label}>
                                                <div className="h-full rounded-full" style={{ width: `${r === null ? 0 : r * 100}%`, background: P.s1 }} />
                                            </div>
                                            <div className="text-[11px] text-gray-500 mt-0.5">ตัวหาร: {c.base}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        </Section>

                        <div ref={drillRef} className="scroll-mt-4">
                            {drill && (
                                <Section title={drillTitle} hint={`${drillRows.length} เคส · เรียงจากใช้เวลานานที่สุด · กด "เปิด" เพื่อดูและบันทึกเคส`}
                                    extra={<Button size="small" onClick={() => setDrill(null)}>ปิดรายชื่อ</Button>}>
                                    <Table<Row> size="small" rowKey="case_id" columns={drillColumns} dataSource={drillRows} scroll={{ x: 'max-content' }}
                                        pagination={drillRows.length > 20 ? { pageSize: 20, size: 'small' } : false}
                                        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีเคส" /> }} />
                                </Section>
                            )}
                        </div>
                    </div>
                )}
            </div>
            {workspace !== null && <CaseWorkspace open caseId={workspace} onClose={() => setWorkspace(null)} />}
        </div>
    );
}
