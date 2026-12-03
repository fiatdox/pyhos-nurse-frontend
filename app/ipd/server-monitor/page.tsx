'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import type { ECharts } from 'echarts';
import { Alert, Button, Card, Result, Segmented, Switch, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PiArrowClockwiseBold } from 'react-icons/pi';
import { FormSkeleton } from '@/app/components/Skeletons';
import Navbar from '../../components/Navbar';
import { SERVER_MONITOR_ITEM } from '../../lib/menu';
import { useMenuAccess } from '../../lib/useMenuAccess';
import { useThemeMode } from '../../lib/theme';
import { registerNurseDark, chartThemeName } from '../../lib/echartsTheme';

const { Text, Title } = Typography;

/**
 * Monitor backend — ทรัพยากรที่ backend (nurse-pg) ใช้ตามช่วงเวลา
 *
 * 1 ชม. = จุดทุก 5 วินาทีจากหน่วยความจำของ backend (หายเมื่อ restart)
 * ช่วงอื่น = รวมจากตาราง server_metrics (แถวละ 1 นาที)
 * ช่องว่างในกราฟ = ช่วงที่ไม่มีข้อมูล (backend ปิด / restart / เครื่องค้าง)
 * เซิร์ฟเวอร์ตรวจสิทธิ์แอดมินเอง หน้านี้ซ่อนให้แค่ความสะดวก
 */

type RangeKey = '1h' | '6h' | '24h' | '7d' | '30d';

interface Point {
    t: number; samples: number;
    cpu_avg: number | null; cpu_max: number | null; proc_avg: number | null; proc_max: number | null;
    rss_mb: number | null; heap_mb: number | null; free_mb: number | null; lag_ms: number | null;
    req: number; req_4xx: number; req_5xx: number; req_avg_ms: number | null; req_p95_ms: number | null; req_max_ms: number | null;
    ocr_jobs: number; ocr_busy_pct: number; ocr_queue_max: number;
}
interface Live {
    host: string; cpu_model: string; cores: number; mem_total_mb: number; free_mb: number; rss_mb: number; heap_mb: number;
    cpu_now: number | null; ocr_queue_now: number; uptime_sec: number; runtime: string;
}
interface Metrics { range: RangeKey; bucket_sec: number; from: number; to: number; history_ready: boolean; live: Live; points: Point[] }

const RANGE_OPTIONS: { label: string; value: RangeKey }[] = [
    { label: '1 ชม.', value: '1h' }, { label: '6 ชม.', value: '6h' }, { label: '24 ชม.', value: '24h' },
    { label: '7 วัน', value: '7d' }, { label: '30 วัน', value: '30d' },
];

/* สี 2 ช่องแรกของชุดสีที่ผ่านการตรวจตาบอดสีแล้ว (ฟ้า · ส้ม) แยกโหมดสว่าง/มืด · แดง = สถานะผิดพลาดเท่านั้น */
const SERIES = {
    light: { s1: '#257de0', s2: '#f47230', bad: '#dc2626' },
    dark: { s1: '#338ced', s2: '#e76624', bad: '#f87171' },
};

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/** จำนวนนาทีที่วัดได้จริงในช่อง (รอบละ 5 วินาที) — ใช้แปลงจำนวนคำขอเป็น "ต่อนาที" */
const minutesOf = (p: Point) => (p.samples * 5) / 60;
const perMin = (n: number, p: Point) => (p.samples ? Math.round((n / minutesOf(p)) * 10) / 10 : null);

const fmtTime = (t: number, range: RangeKey) => new Date(t).toLocaleString('th-TH', range === '7d' || range === '30d'
    ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
    : range === '1h' ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
const fmtMs = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`);
const fmtMb = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v >= 1024 ? `${(v / 1024).toFixed(1)} GB` : `${v} MB`);
const fmtUptime = (s: number) => {
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d} วัน ${h} ชม.` : h ? `${h} ชม. ${m} นาที` : `${m} นาที`;
};

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'red' | 'amber' }) {
    return (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 min-w-0">
            <div className="text-xs text-gray-500">{label}</div>
            <div className={`text-lg font-semibold tabular-nums ${tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : ''}`}>{value}</div>
            {hint && <div className="text-[11px] text-gray-500 truncate">{hint}</div>}
        </div>
    );
}

/** กราฟเล็กหลายแผงเรียงกัน แกนเวลาร่วมกัน ชี้แผงหนึ่งเส้นชี้ขึ้นทุกแผง · หนึ่งแผงหนึ่งหน่วย ไม่มีแกนคู่ */
function ResourceChart({ m }: { m: Metrics }) {
    const ref = useRef<HTMLDivElement>(null);
    const inst = useRef<ECharts | null>(null);
    const { resolved } = useThemeMode();
    const isDark = resolved === 'dark';
    const c = isDark ? SERIES.dark : SERIES.light;
    const axisText = isDark ? '#a6a6a6' : '#666666';
    const axisLine = isDark ? '#303030' : '#eeeeee';
    const titleText = isDark ? '#e8e8e8' : '#262626';
    const useMax = m.range === '1h';

    const PANELS = 6, TOP = 34, H = 92, GAP = 58;
    const height = TOP + PANELS * (H + GAP) - GAP + 34;

    useEffect(() => {
        if (!ref.current) return;
        let cancelled = false;
        let onResize: (() => void) | null = null;
        import('echarts').then(echarts => {
            if (cancelled || !ref.current) return;
            registerNurseDark(echarts);
            const themeName = chartThemeName(isDark);
            if (inst.current && ref.current.dataset.chartTheme !== (themeName ?? 'light')) { inst.current.dispose(); inst.current = null; }
            if (!inst.current) {
                inst.current = echarts.init(ref.current, themeName);
                ref.current.dataset.chartTheme = themeName ?? 'light';
            }
            const chart = inst.current;
            const step = m.bucket_sec * 1000;

            /* ใส่ค่าว่างตรงช่วงที่ขาดข้อมูล เส้นจะขาดให้เห็นว่า backend ปิด/ค้างช่วงนั้น ไม่ลากเส้นตรงข้ามไปหลอกตา */
            const series = (f: (p: Point) => number | null) => {
                const out: [number, number | null][] = [];
                m.points.forEach((p, i) => {
                    const prev = m.points[i - 1];
                    if (prev && p.t - prev.t > step * 2.5) out.push([prev.t + step, null]);
                    out.push([p.t, f(p)]);
                });
                return out;
            };
            const line = (gi: number, name: string, data: [number, number | null][], color: string, extra: Record<string, unknown> = {}) => ({
                name, type: 'line', xAxisIndex: gi, yAxisIndex: gi, data, showSymbol: false, connectNulls: false, sampling: 'lttb',
                lineStyle: { width: 2, color }, itemStyle: { color }, emphasis: { disabled: true }, ...extra,
            });
            const bar = (gi: number, name: string, data: [number, number | null][], color: string) => ({
                name, type: 'bar', stack: `s${gi}`, xAxisIndex: gi, yAxisIndex: gi, data, itemStyle: { color }, barMaxWidth: 10, emphasis: { disabled: true },
            });

            const panels: { title: string; unit: string; max?: number; legend?: string[] }[] = [
                { title: 'CPU', unit: '%', max: 100, legend: ['ทั้งเครื่อง (เฉลี่ย)', 'ทั้งเครื่อง (สูงสุด)', 'backend นี้'] },
                { title: 'RAM ที่ backend ใช้', unit: 'MB', legend: ['RSS', 'JS heap'] },
                { title: 'จำนวนคำขอ', unit: 'ครั้ง/นาที', legend: ['สำเร็จ / 4xx', 'ผิดพลาด 5xx'] },
                { title: 'เวลาตอบคำขอ', unit: 'ms', legend: ['เฉลี่ย', useMax ? 'นานสุด' : 'p95 (สูงสุดในช่อง)'] },
                { title: 'ตัวอ่าน OCR ไม่ว่าง', unit: '%', max: 100 },
                { title: 'Event loop ค้าง (นานสุด)', unit: 'ms' },
            ];
            const gridTop = (i: number) => TOP + i * (H + GAP);

            chart.setOption({
                animation: false,
                axisPointer: { link: [{ xAxisIndex: 'all' }] },
                title: panels.map((p, i) => ({
                    /* หน่วยอยู่ในชื่อแผง ไม่วางเหนือแกน y (ชนกับตัวเลขบนสุดของแกน) */
                    text: `${p.title}  {u|${p.unit}}`, left: 8, top: gridTop(i) - 28,
                    textStyle: { fontSize: 13, fontWeight: 600, color: titleText, rich: { u: { fontSize: 11, fontWeight: 400, color: axisText } } },
                })),
                legend: panels.map((p, i) => (p.legend ? {
                    /* แผงเส้นใช้ไอคอนเส้นของ echarts เอง เส้นประ (สูงสุด) จะเห็นเป็นเส้นประในคำอธิบายด้วย ไม่ใช่แยกด้วยสีอย่างเดียว */
                    data: p.legend, right: 8, top: gridTop(i) - 26, itemWidth: 18, itemHeight: 8, ...(i === 2 ? { icon: 'roundRect' } : {}),
                    textStyle: { fontSize: 11, color: axisText }, selectedMode: true,
                } : { show: false })),
                tooltip: {
                    trigger: 'axis', axisPointer: { type: 'line' }, confine: true,
                    formatter: (ps: { seriesName: string; value: [number, number | null]; color: string }[]) => {
                        if (!ps.length) return '';
                        const t = ps[0].value[0];
                        const pt = m.points.find(p => p.t === t);
                        const head = `<b>${fmtTime(t, m.range)}</b>${m.bucket_sec > 5 ? ` <span style="color:#888">(ช่อง ${m.bucket_sec / 60} นาที)</span>` : ''}`;
                        const rows = ps.filter(p => p.value[1] !== null && p.value[1] !== undefined)
                            .map(p => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${p.color};margin-right:4px"></span>${p.seriesName} <b>${p.value[1]}</b>`);
                        const extra = pt ? `<span style="color:#888">4xx ${pt.req_4xx} · งาน OCR ${pt.ocr_jobs} · คิวสูงสุด ${pt.ocr_queue_max} · RAM ว่าง ${fmtMb(pt.free_mb)}</span>` : '';
                        return [head, ...rows, extra].join('<br/>');
                    },
                },
                grid: panels.map((_, i) => ({ left: 56, right: 16, top: gridTop(i), height: H })),
                xAxis: panels.map((_, i) => ({
                    type: 'time', gridIndex: i, min: m.from, max: m.to,
                    axisLabel: { show: true, color: axisText, fontSize: 10, hideOverlap: true, formatter: (v: number) => fmtTime(v, m.range === '1h' ? '6h' : m.range) },
                    axisLine: { lineStyle: { color: axisLine } }, axisTick: { show: false }, splitLine: { show: false },
                })),
                yAxis: panels.map((p, i) => ({
                    type: 'value', gridIndex: i, min: 0, max: p.max, splitNumber: 2,
                    axisLabel: { color: axisText, fontSize: 10 }, splitLine: { lineStyle: { color: axisLine } },
                })),
                series: [
                    line(0, 'ทั้งเครื่อง (เฉลี่ย)', series(p => p.cpu_avg), c.s1),
                    line(0, 'ทั้งเครื่อง (สูงสุด)', series(p => p.cpu_max), c.s1, { lineStyle: { width: 1, color: c.s1, type: 'dashed', opacity: 0.7 } }),
                    line(0, 'backend นี้', series(p => p.proc_avg), c.s2),
                    line(1, 'RSS', series(p => p.rss_mb), c.s1),
                    line(1, 'JS heap', series(p => p.heap_mb), c.s2),
                    bar(2, 'สำเร็จ / 4xx', series(p => perMin(p.req - p.req_5xx, p)), c.s1),
                    bar(2, 'ผิดพลาด 5xx', series(p => (p.req_5xx ? perMin(p.req_5xx, p) : null)), c.bad),
                    line(3, 'เฉลี่ย', series(p => p.req_avg_ms), c.s1),
                    line(3, useMax ? 'นานสุด' : 'p95 (สูงสุดในช่อง)', series(p => (useMax ? p.req_max_ms : p.req_p95_ms)), c.s2),
                    line(4, 'OCR ไม่ว่าง', series(p => p.ocr_busy_pct), c.s1, { areaStyle: { color: c.s1, opacity: 0.15 } }),
                    line(5, 'Event loop ค้าง', series(p => p.lag_ms), c.s1),
                ],
            }, true);
            onResize = () => chart.resize();
            window.addEventListener('resize', onResize);
        });
        return () => { cancelled = true; if (onResize) window.removeEventListener('resize', onResize); };
    }, [m, isDark, c, axisText, axisLine, titleText, useMax]);

    useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);
    return <div ref={ref} className="w-full" style={{ height }} role="img" aria-label="กราฟทรัพยากรที่ backend ใช้ตามเวลา: CPU, RAM, จำนวนคำขอ, เวลาตอบ, OCR และ event loop" />;
}

export default function ServerMonitorPage() {
    const access = useMenuAccess();
    const [range, setRange] = useState<RangeKey>('1h');
    const [tick, setTick] = useState(0);
    const [auto, setAuto] = useState(true);
    const [view, setView] = useState<'chart' | 'table'>('chart');
    const [m, setM] = useState<Metrics | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/system/server-metrics', { headers: authHeaders(), params: { range } })
            .then(res => { if (alive) { setM(res.data as Metrics); setError(''); } })
            .catch(err => {
                if (!alive) return;
                const r = axios.isAxiosError(err) ? err.response : undefined;
                setError((r?.data as { message?: string } | undefined)?.message ?? 'โหลดข้อมูลไม่สำเร็จ');
            })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [range, tick]);

    /* อัปเดตเอง: 1 ชม. ทุก 10 วินาที (ข้อมูลละเอียด 5 วินาที) · ช่วงอื่นทุกนาที (ตารางเพิ่มแถวละนาที) */
    useEffect(() => {
        if (!auto) return;
        const id = setInterval(() => setTick(t => t + 1), range === '1h' ? 10000 : 60000);
        return () => clearInterval(id);
    }, [auto, range]);

    const pickRange = (r: RangeKey) => { setLoading(true); setRange(r); };

    const sum = useMemo(() => {
        if (!m || !m.points.length) return null;
        const ps = m.points;
        const peak = <K extends keyof Point>(k: K) => ps.reduce<Point | null>((best, p) => ((p[k] as number | null) !== null && (!best || (p[k] as number) > (best[k] as number)) ? p : best), null);
        const cpuVals = ps.map(p => p.cpu_avg).filter((v): v is number => v !== null);
        const reqTotal = ps.reduce((a, p) => a + p.req, 0);
        const err5 = ps.reduce((a, p) => a + p.req_5xx, 0);
        const reqPeak = ps.reduce<{ v: number; t: number } | null>((b, p) => { const v = perMin(p.req, p); return v !== null && (!b || v > b.v) ? { v, t: p.t } : b; }, null);
        const covered = ps.reduce((a, p) => a + p.samples * 5000, 0);
        const span = Math.max(1, Math.min(m.to - m.from, m.to - ps[0].t + m.bucket_sec * 1000));
        return {
            cpuAvg: cpuVals.length ? Math.round(cpuVals.reduce((a, b) => a + b, 0) / cpuVals.length) : null,
            cpuPeak: peak('cpu_max'), procPeak: peak('proc_max'), rssPeak: peak('rss_mb'), lagPeak: peak('lag_ms'),
            respPeak: peak(m.range === '1h' ? 'req_max_ms' : 'req_p95_ms'), ocrPeak: peak('ocr_busy_pct'),
            reqTotal, err5, reqPeak, ocrJobs: ps.reduce((a, p) => a + p.ocr_jobs, 0),
            coverage: Math.min(100, Math.round((100 * covered) / span)),
            firstAt: ps[0].t,
        };
    }, [m]);

    if (!access.ready) return (<><Navbar /><div className="p-6 max-w-5xl mx-auto"><FormSkeleton rows={6} /></div></>);
    if (!access.isAdmin) return (<><Navbar /><Result status="403" title="เฉพาะผู้ดูแลระบบ" /></>);

    const live = m?.live;
    const cols: ColumnsType<Point> = [
        { title: 'เวลา', dataIndex: 't', fixed: 'left', render: (v: number) => <span className="text-xs whitespace-nowrap">{m ? fmtTime(v, m.range) : ''}</span> },
        { title: 'CPU เฉลี่ย / สูงสุด', key: 'cpu', align: 'right', render: (_, p) => <span className="tabular-nums">{p.cpu_avg ?? '–'} / {p.cpu_max ?? '–'}%</span> },
        { title: 'backend CPU', key: 'proc', align: 'right', render: (_, p) => <span className="tabular-nums">{p.proc_avg ?? '–'}%</span> },
        { title: 'RSS / heap', key: 'mem', align: 'right', render: (_, p) => <span className="tabular-nums whitespace-nowrap">{fmtMb(p.rss_mb)} / {fmtMb(p.heap_mb)}</span> },
        { title: 'RAM ว่าง', dataIndex: 'free_mb', align: 'right', render: fmtMb },
        { title: 'คำขอ/นาที', key: 'req', align: 'right', render: (_, p) => <span className="tabular-nums">{perMin(p.req, p) ?? '–'}</span> },
        { title: '5xx', dataIndex: 'req_5xx', align: 'right', render: (v: number) => (v ? <Text type="danger">{v}</Text> : 0) },
        { title: 'เวลาตอบ เฉลี่ย / p95', key: 'rt', align: 'right', render: (_, p) => <span className="tabular-nums whitespace-nowrap">{fmtMs(p.req_avg_ms)} / {fmtMs(p.req_p95_ms ?? p.req_max_ms)}</span> },
        { title: 'OCR ไม่ว่าง', dataIndex: 'ocr_busy_pct', align: 'right', render: (v: number) => `${v}%` },
        { title: 'คิว OCR', dataIndex: 'ocr_queue_max', align: 'right' },
        { title: 'loop ค้าง', dataIndex: 'lag_ms', align: 'right', render: fmtMs },
    ];

    return (
        <>
            <Navbar />
            <div className="p-4 flex flex-col gap-4 max-w-6xl mx-auto">
                <Card size="small">
                    <div className="flex flex-wrap items-center gap-3">
                        <Title level={4} className="m-0! flex items-center gap-2">
                            <SERVER_MONITOR_ITEM.icon /> {SERVER_MONITOR_ITEM.label}
                        </Title>
                        {live && (
                            <Text type="secondary" className="text-xs">
                                {live.host} · {live.cpu_model || '?'} · {live.cores} เธรด · RAM {fmtMb(live.mem_total_mb)} · {live.runtime}
                            </Text>
                        )}
                        <div className="ml-auto flex flex-wrap items-center gap-2">
                            <Segmented size="small" value={range} onChange={v => pickRange(v as RangeKey)} options={RANGE_OPTIONS} />
                            <Tooltip title={range === '1h' ? 'อัปเดตทุก 10 วินาที' : 'อัปเดตทุกนาที'}>
                                <span className="flex items-center gap-1 text-xs text-gray-500">
                                    <Switch size="small" checked={auto} onChange={setAuto} aria-label="อัปเดตอัตโนมัติ" /> อัตโนมัติ
                                </span>
                            </Tooltip>
                            <Button size="small" icon={<PiArrowClockwiseBold />} loading={loading} onClick={() => { setLoading(true); setTick(t => t + 1); }} aria-label="โหลดใหม่" />
                        </div>
                    </div>
                </Card>

                {error && <Alert type="error" showIcon title={error} />}

                {m && !m.history_ready && (
                    <Alert type="warning" showIcon
                        title={range === '1h' ? 'ยังดูย้อนหลังเกิน 1 ชั่วโมงไม่ได้' : 'ยังไม่มีข้อมูลย้อนหลัง'}
                        description="ต้องรัน sql/2026-12-02_server_metrics.sql ที่ฐาน nurse ก่อน backend จึงจะบันทึกค่ารายนาทีเก็บไว้ · ตอนนี้ดูได้แค่ 1 ชั่วโมงล่าสุดจากหน่วยความจำ (หายเมื่อ restart)" />
                )}

                {!m ? <Card size="small"><FormSkeleton rows={6} /></Card> : (
                    <>
                        {live && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                                <Tile label="CPU ทั้งเครื่อง ตอนนี้" value={`${live.cpu_now ?? '–'}%`} tone={(live.cpu_now ?? 0) >= 80 ? 'red' : (live.cpu_now ?? 0) >= 50 ? 'amber' : undefined} hint="เฉลี่ย 5 วินาทีล่าสุด" />
                                <Tile label="RAM backend" value={fmtMb(live.rss_mb)} hint={`JS heap ${fmtMb(live.heap_mb)}`} />
                                <Tile label="RAM ว่างของเครื่อง" value={fmtMb(live.free_mb)} hint={`จาก ${fmtMb(live.mem_total_mb)}`} tone={live.free_mb < live.mem_total_mb * 0.1 ? 'red' : undefined} />
                                <Tile label="คิว OCR ตอนนี้" value={live.ocr_queue_now} tone={live.ocr_queue_now >= 3 ? 'amber' : undefined} hint="งานที่รอ + กำลังอ่าน" />
                                <Tile label="backend เปิดมาแล้ว" value={fmtUptime(live.uptime_sec)} hint="นับจาก restart ล่าสุด" />
                                <Tile label="ข้อมูลในช่วงนี้" value={sum ? `${sum.coverage}%` : '–'} tone={sum && sum.coverage < 90 && m.range !== '1h' ? 'amber' : undefined}
                                    hint={sum ? `เริ่ม ${fmtTime(sum.firstAt, m.range)}` : 'ยังไม่มีข้อมูล'} />
                            </div>
                        )}

                        {sum && (
                            <Card size="small" title={`สรุปช่วง ${RANGE_OPTIONS.find(r => r.value === m.range)?.label}`}>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <Tile label="CPU เฉลี่ย / สูงสุด" value={`${sum.cpuAvg ?? '–'} / ${sum.cpuPeak?.cpu_max ?? '–'}%`} tone={(sum.cpuPeak?.cpu_max ?? 0) >= 90 ? 'amber' : undefined}
                                        hint={sum.cpuPeak ? `สูงสุดตอน ${fmtTime(sum.cpuPeak.t, m.range)}` : undefined} />
                                    <Tile label="CPU backend สูงสุด" value={`${sum.procPeak?.proc_max ?? '–'}%`} hint={sum.procPeak ? `ตอน ${fmtTime(sum.procPeak.t, m.range)}` : undefined} />
                                    <Tile label="RAM backend สูงสุด" value={fmtMb(sum.rssPeak?.rss_mb)} hint={sum.rssPeak ? `ตอน ${fmtTime(sum.rssPeak.t, m.range)}` : undefined} />
                                    <Tile label="Event loop ค้างนานสุด" value={fmtMs(sum.lagPeak?.lag_ms)} tone={(sum.lagPeak?.lag_ms ?? 0) >= 1000 ? 'red' : (sum.lagPeak?.lag_ms ?? 0) >= 200 ? 'amber' : undefined}
                                        hint={sum.lagPeak ? `ตอน ${fmtTime(sum.lagPeak.t, m.range)}` : undefined} />
                                    <Tile label="คำขอทั้งหมด" value={sum.reqTotal.toLocaleString('th-TH')} hint={sum.reqPeak ? `มากสุด ${sum.reqPeak.v}/นาที ตอน ${fmtTime(sum.reqPeak.t, m.range)}` : undefined} />
                                    <Tile label="ผิดพลาด 5xx" value={sum.err5} tone={sum.err5 ? 'red' : undefined} hint={sum.reqTotal ? `${((100 * sum.err5) / sum.reqTotal).toFixed(2)}% ของคำขอ` : undefined} />
                                    <Tile label={m.range === '1h' ? 'เวลาตอบนานสุด' : 'เวลาตอบ p95 สูงสุด'} value={fmtMs(m.range === '1h' ? sum.respPeak?.req_max_ms : sum.respPeak?.req_p95_ms)}
                                        hint={sum.respPeak ? `ตอน ${fmtTime(sum.respPeak.t, m.range)}` : undefined} />
                                    <Tile label="งาน OCR" value={sum.ocrJobs} hint={sum.ocrPeak && sum.ocrPeak.ocr_busy_pct ? `ไม่ว่างสูงสุด ${sum.ocrPeak.ocr_busy_pct}% ตอน ${fmtTime(sum.ocrPeak.t, m.range)}` : 'ไม่ว่างสูงสุด 0%'} />
                                </div>
                            </Card>
                        )}

                        <Card size="small"
                            title={<span>ตามช่วงเวลา <Tag className="ml-1!">{m.bucket_sec === 5 ? 'จุดละ 5 วินาที' : `ช่องละ ${m.bucket_sec / 60} นาที`}</Tag></span>}
                            extra={<Segmented size="small" value={view} onChange={v => setView(v as 'chart' | 'table')} options={[{ label: 'กราฟ', value: 'chart' }, { label: 'ตาราง', value: 'table' }]} />}>
                            {!m.points.length ? (
                                <Alert type="info" showIcon title="ยังไม่มีข้อมูลในช่วงนี้"
                                    description={m.range === '1h' ? 'backend เพิ่งเปิด รอสักครู่ จะมีจุดใหม่ทุก 5 วินาที' : 'ข้อมูลรายนาทีจะเริ่มสะสมหลังสร้างตารางและ restart backend'} />
                            ) : view === 'chart' ? (
                                <>
                                    <ResourceChart m={m} />
                                    <Text type="secondary" className="text-xs">
                                        เส้นขาด = ช่วงที่ไม่มีข้อมูล (backend ปิด / restart / เครื่องค้าง) · ชี้กราฟเพื่อดูค่าทุกแผงในเวลาเดียวกัน · กดชื่อในคำอธิบายสีเพื่อซ่อน/แสดงเส้น
                                    </Text>
                                </>
                            ) : (
                                <Table size="small" rowKey="t" columns={cols} dataSource={[...m.points].reverse()} scroll={{ x: true }}
                                    pagination={{ pageSize: 20, size: 'small', showSizeChanger: false }} />
                            )}
                        </Card>
                    </>
                )}
            </div>
        </>
    );
}
