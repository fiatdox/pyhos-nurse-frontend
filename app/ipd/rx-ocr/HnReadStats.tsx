'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Card, Segmented, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PiArrowClockwiseBold } from 'react-icons/pi';

const { Text } = Typography;

/**
 * สถิติการอ่าน HN — ตอบว่า "อ่านไม่ติด" เกิดตอน server ทำงานหนัก หรือเกิดเฉพาะบางเครื่อง
 *
 * ข้อมูลมาจาก rx_hn_read_log: ทุกครั้งที่แนบไฟล์ server เก็บภาระ CPU / คิว OCR / เวลา
 * และเครื่อง client ส่งเวลาเตรียมภาพ + รายงานเองเมื่ออ่านพังก่อนถึง server
 * ไม่มีภาพ ไม่มีเลข HN ไม่มีชื่อผู้ป่วย
 */

interface Band { band: string; total: number; ok: number; timed_out: number; ocr_failed: number; avg_ms: number | null; avg_wait_ms: number | null; avg_value: number | null }
interface Summary {
    total: number; ok: number; client_error: number; ocr_failed: number; timed_out: number; not_found: number;
    avg_ms: number | null; p95_ms: number | null; avg_wait_ms: number | null; max_queue: number | null;
    avg_cpu: number | null; max_cpu: number | null; avg_prep_ms: number | null; p95_prep_ms: number | null;
}
interface Bucket { bucket: string; total: number; ok: number; client_error: number; timed_out: number; avg_cpu: number | null; max_cpu: number | null; max_queue: number | null; avg_ms: number | null }
interface Device {
    device: string; total: number; ok: number; client_error: number; timed_out: number;
    avg_prep_ms: number | null; max_prep_ms: number | null; avg_ms: number | null;
    cores: number | null; mem_gb: number | null; ip: string | null; user_agent: string | null;
    username: string | null; ward: number | null; last_at: string;
}
interface Problem {
    at: string; username: string | null; ward: number | null; ip: string | null; device_id: string | null;
    outcome: string; client_stage: string | null; client_error: string | null; engine: string | null; region: string | null;
    queue_depth: number | null; queue_wait_ms: number | null; roi_ms: number | null; full_ms: number | null; total_ms: number | null;
    cpu_before: number | null; cpu_during: number | null; proc_cpu_during: number | null; mem_free_mb: number | null;
    client_prep_ms: number | null; client_cores: number | null; candidates: number | null;
}
interface Live { cpu_model: string; cores: number; mem_total_mb: number; free_mb: number; rss_mb: number; cpu_now: number | null; queue_now: number }
interface Stats {
    ready: boolean; days: number; live: Live; message?: string;
    data?: { summary: Summary; by_cpu: Band[]; by_queue: Band[]; timeline: Bucket[]; devices: Device[]; problems: Problem[] };
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

const OUTCOME: Record<string, { label: string; color: string }> = {
    auto: { label: 'อ่านได้', color: 'green' },
    multi: { label: 'ได้หลายคน', color: 'green' },
    other_ward: { label: 'เป็นผู้ป่วยหออื่น', color: 'gold' },
    no_match: { label: 'อ่านได้แต่ไม่ตรง HN', color: 'gold' },
    no_digits: { label: 'ไม่พบตัวเลข', color: 'gold' },
    ocr_failed: { label: 'OCR พัง', color: 'red' },
    timeout: { label: 'OCR หมดเวลา', color: 'red' },
    unavailable: { label: 'ไม่มีไฟล์โมเดล', color: 'red' },
    his_down: { label: 'HIS ล่ม', color: 'volcano' },
    client_error: { label: 'เครื่อง client พัง', color: 'magenta' },
};

const BAND_LABEL: Record<string, string> = {
    low: 'CPU < 50%', mid: 'CPU 50–79%', high: 'CPU ≥ 80%',
    none: 'รอคิว < 1 วิ', some: 'รอคิว 1–5 วิ', long: 'รอคิว ≥ 5 วิ', unknown: 'ไม่ทราบ',
};
const BAND_ORDER = ['low', 'mid', 'high', 'none', 'some', 'long', 'unknown'];

const pct = (ok: number, total: number) => (total ? Math.round((100 * ok) / total) : null);
const sec = (ms: number | null | undefined) => (ms === null || ms === undefined ? '–' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const thaiTime = (iso: string, withDate = true) => new Date(iso).toLocaleString('th-TH', withDate
    ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
    : { hour: '2-digit', minute: '2-digit' });

/** ย่อ user agent เหลือ "เบราว์เซอร์ รุ่น · ระบบปฏิบัติการ" */
const uaShort = (ua: string | null) => {
    if (!ua) return '';
    const m = /Edg\/(\d+)/.exec(ua) ?? null;
    const browser = m ? `Edge ${m[1]}`
        : /Chrome\/(\d+)/.exec(ua) ? `Chrome ${/Chrome\/(\d+)/.exec(ua)![1]}`
            : /Firefox\/(\d+)/.exec(ua) ? `Firefox ${/Firefox\/(\d+)/.exec(ua)![1]}`
                : /Safari\//.test(ua) ? 'Safari' : 'อื่น ๆ';
    const os = /Windows NT 10/.test(ua) ? 'Windows 10/11'
        : /Windows NT 6\.3/.test(ua) ? 'Windows 8.1'
            : /Windows NT 6\.1/.test(ua) ? 'Windows 7'
                : /Android/.test(ua) ? 'Android'
                    : /iPhone|iPad/.test(ua) ? 'iOS'
                        : /Mac OS X/.test(ua) ? 'macOS'
                            : /Linux/.test(ua) ? 'Linux' : '';
    return [browser, os].filter(Boolean).join(' · ');
};

const RateTag = ({ ok, total }: { ok: number; total: number }) => {
    const p = pct(ok, total);
    if (p === null) return <Text type="secondary">–</Text>;
    return <Tag color={p >= 80 ? 'green' : p >= 50 ? 'gold' : 'red'} className="m-0! tabular-nums">{p}%</Tag>;
};

const cpuColor = (v: number | null) => (v === null ? undefined : v >= 80 ? 'text-red-600 font-semibold' : v >= 50 ? 'text-amber-600' : undefined);

/** สรุปเป็นคำ: server หนักมีผลจริงไหม / มีเครื่องไหนพังเป็นพิเศษ — ข้อมูลน้อยไม่ตัดสิน */
function Verdict({ d }: { d: NonNullable<Stats['data']> }) {
    const MIN = 5;
    const lines: { type: 'success' | 'warning' | 'info'; text: string }[] = [];
    const band = (rows: Band[], k: string) => rows.find(r => r.band === k);
    const compare = (hi: Band | undefined, lo: Band | undefined, hiLabel: string, loLabel: string) => {
        if (!hi || !lo || hi.total < MIN || lo.total < MIN) return false;
        const ph = pct(hi.ok, hi.total)!, pl = pct(lo.ok, lo.total)!;
        lines.push(ph <= pl - 20
            ? { type: 'warning', text: `${hiLabel} อ่านสำเร็จ ${ph}% (${hi.total} ครั้ง) ต่ำกว่า${loLabel} ${pl}% (${lo.total} ครั้ง) ชัดเจน → ภาระ server มีผลจริง` }
            : { type: 'success', text: `${hiLabel} อ่านสำเร็จ ${ph}% ใกล้เคียง${loLabel} ${pl}% → ภาระ server ไม่ใช่ต้นเหตุหลัก` });
        return true;
    };
    const cpuHi = band(d.by_cpu, 'high') ?? band(d.by_cpu, 'mid');
    const a = compare(cpuHi, band(d.by_cpu, 'low'), cpuHi?.band === 'high' ? 'ช่วง CPU ≥ 80%' : 'ช่วง CPU 50–79%', 'ช่วง CPU < 50%');
    const qHi = band(d.by_queue, 'long') ?? band(d.by_queue, 'some');
    const b = compare(qHi, band(d.by_queue, 'none'), qHi?.band === 'long' ? 'ตอนต้องรอคิว OCR ≥ 5 วินาที' : 'ตอนต้องรอคิว OCR 1–5 วินาที', 'ตอนแทบไม่ต้องรอคิว');
    if (!a && !b) lines.push({ type: 'info', text: `ข้อมูลช่วง server หนักยังน้อย (ต้องมีอย่างน้อย ${MIN} ครั้งต่อกลุ่ม) ยังสรุปไม่ได้ว่าภาระ server มีผลหรือไม่` });
    if (d.summary.timed_out > 0) lines.push({ type: 'warning', text: `OCR หมดเวลา (เกิน 20 วินาที) ${d.summary.timed_out} ครั้ง — มักเกิดตอนคิวยาวหรือ CPU เต็ม` });

    const overall = pct(d.summary.ok, d.summary.total) ?? 0;
    const bad = d.devices.filter(x => x.total >= 3 && (x.client_error > 0 || (pct(x.ok, x.total) ?? 100) <= overall - 30));
    if (bad.length) {
        lines.push({
            type: 'warning',
            text: `เครื่องที่อ่านไม่ติดบ่อยกว่าเครื่องอื่น ${bad.length} เครื่อง: ${bad.slice(0, 4).map(x => x.ip ?? x.device.slice(0, 8)).join(', ')}${bad.length > 4 ? ' …' : ''} — ดูตาราง "รายเครื่อง"`,
        });
    }
    if ((d.summary.p95_prep_ms ?? 0) > 8000) {
        lines.push({ type: 'warning', text: `5% ของครั้งที่ช้าที่สุด เครื่อง client ใช้เวลาเตรียมภาพเกิน ${sec(d.summary.p95_prep_ms)} — เครื่องสเปกต่ำทำให้ช้าก่อนส่งถึง server` });
    }
    return (
        <div className="flex flex-col gap-2">
            {lines.map(l => <Alert key={l.text} type={l.type} showIcon title={l.text} />)}
        </div>
    );
}

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: 'red' | 'amber' }) {
    return (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2">
            <div className="text-xs text-gray-500">{label}</div>
            <div className={`text-lg font-semibold tabular-nums ${tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : ''}`}>{value}</div>
            {hint && <div className="text-[11px] text-gray-400">{hint}</div>}
        </div>
    );
}

export default function HnReadStats() {
    const [days, setDays] = useState(7);
    const [tick, setTick] = useState(0);
    const [stats, setStats] = useState<Stats | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/system/hn-read-stats', { headers: authHeaders(), params: { days } })
            .then(res => { if (alive) { setStats(res.data as Stats); setError(''); } })
            .catch(err => {
                if (!alive) return;
                const r = axios.isAxiosError(err) ? err.response : undefined;
                setError((r?.data as { message?: string } | undefined)?.message ?? 'โหลดสถิติไม่สำเร็จ');
            })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [days, tick]);

    const reload = useCallback((d: number) => {
        setLoading(true);
        if (d === days) setTick(t => t + 1);
        else setDays(d);
    }, [days]);

    const live = stats?.live;
    const d = stats?.data;
    const s = d?.summary;

    const bandCols: ColumnsType<Band> = [
        { title: 'ภาระตอนมาถึง', dataIndex: 'band', render: (v: string) => BAND_LABEL[v] ?? v },
        { title: 'ครั้ง', dataIndex: 'total', align: 'right' },
        { title: 'สำเร็จ', key: 'ok', align: 'right', render: (_, r) => <RateTag ok={r.ok} total={r.total} /> },
        { title: 'หมดเวลา', dataIndex: 'timed_out', align: 'right', render: (v: number) => (v ? <Text type="danger">{v}</Text> : 0) },
        { title: 'รอคิวเฉลี่ย', dataIndex: 'avg_wait_ms', align: 'right', render: sec },
        { title: 'เวลาเฉลี่ย', dataIndex: 'avg_ms', align: 'right', render: sec },
    ];
    const sortBands = (rows: Band[]) => [...rows].sort((a, b) => BAND_ORDER.indexOf(a.band) - BAND_ORDER.indexOf(b.band));

    const timelineCols: ColumnsType<Bucket> = [
        { title: days === 1 ? 'ชั่วโมง' : 'วัน', dataIndex: 'bucket', render: (v: string) => (days === 1 ? thaiTime(v, false) : new Date(v).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', weekday: 'short' })) },
        { title: 'ครั้ง', dataIndex: 'total', align: 'right' },
        { title: 'สำเร็จ', key: 'ok', align: 'right', render: (_, r) => <RateTag ok={r.ok} total={r.total} /> },
        { title: 'CPU เฉลี่ย / สูงสุด', key: 'cpu', align: 'right', render: (_, r) => <span><span className={cpuColor(r.avg_cpu)}>{r.avg_cpu ?? '–'}</span> / <span className={cpuColor(r.max_cpu)}>{r.max_cpu ?? '–'}</span>%</span> },
        { title: 'คิวสูงสุด', dataIndex: 'max_queue', align: 'right', render: (v: number | null) => (v === null ? '–' : <span className={v >= 3 ? 'text-red-600 font-semibold' : undefined}>{v}</span>) },
        { title: 'เวลาเฉลี่ย', dataIndex: 'avg_ms', align: 'right', render: sec },
        { title: 'หมดเวลา', dataIndex: 'timed_out', align: 'right', render: (v: number) => (v ? <Text type="danger">{v}</Text> : 0) },
        { title: 'client พัง', dataIndex: 'client_error', align: 'right', render: (v: number) => (v ? <Text type="danger">{v}</Text> : 0) },
    ];

    const deviceCols: ColumnsType<Device> = [
        {
            title: 'เครื่อง', key: 'dev', render: (_, r) => (
                <div className="leading-tight">
                    <div className="font-mono text-xs">{r.ip ?? '–'}</div>
                    <Tooltip title={r.user_agent}><div className="text-[11px] text-gray-500">{uaShort(r.user_agent)}</div></Tooltip>
                    <div className="text-[10px] text-gray-400 font-mono">{r.device.startsWith('ip:') ? 'ไม่มีรหัสเครื่อง' : r.device.slice(0, 8)}</div>
                </div>
            ),
        },
        { title: 'คอร์ / RAM', key: 'hw', render: (_, r) => <span className={r.cores !== null && r.cores <= 2 ? 'text-amber-600' : undefined}>{r.cores ?? '?'} คอร์{r.mem_gb ? ` · ${r.mem_gb} GB` : ''}</span> },
        { title: 'ครั้ง', dataIndex: 'total', align: 'right' },
        { title: 'สำเร็จ', key: 'ok', align: 'right', render: (_, r) => <RateTag ok={r.ok} total={r.total} /> },
        { title: 'client พัง', dataIndex: 'client_error', align: 'right', render: (v: number) => (v ? <Text type="danger">{v}</Text> : 0) },
        {
            title: <Tooltip title="เวลาที่เครื่องนี้ใช้แปลง PDF/ภาพและอ่านบาร์โค้ดก่อนส่งถึง server">เตรียมภาพ เฉลี่ย / สูงสุด</Tooltip>,
            key: 'prep', align: 'right',
            render: (_, r) => <span><span className={(r.avg_prep_ms ?? 0) > 5000 ? 'text-red-600 font-semibold' : undefined}>{sec(r.avg_prep_ms)}</span> / {sec(r.max_prep_ms)}</span>,
        },
        { title: 'ที่ server เฉลี่ย', dataIndex: 'avg_ms', align: 'right', render: sec },
        { title: 'ล่าสุด', key: 'last', render: (_, r) => <div className="leading-tight text-xs"><div>{thaiTime(r.last_at)}</div><div className="text-gray-500">{r.username ?? ''}{r.ward ? ` · หอ ${r.ward}` : ''}</div></div> },
    ];

    const problemCols: ColumnsType<Problem> = [
        { title: 'เวลา', dataIndex: 'at', render: (v: string) => <span className="text-xs">{thaiTime(v)}</span> },
        {
            title: 'ผล', key: 'outcome', render: (_, r) => (
                <div className="leading-tight">
                    <Tag color={OUTCOME[r.outcome]?.color} className="m-0!">{OUTCOME[r.outcome]?.label ?? r.outcome}</Tag>
                    {r.client_stage && <div className="text-[11px] text-gray-500">{r.client_stage === 'prepare' ? 'ตอนเตรียมภาพ' : 'ตอนส่ง'}{r.client_error ? `: ${r.client_error}` : ''}</div>}
                </div>
            ),
        },
        { title: 'เครื่อง', key: 'dev', render: (_, r) => <div className="leading-tight text-xs"><div className="font-mono">{r.ip ?? '–'}</div><div className="text-gray-500">{r.username ?? ''}{r.ward ? ` · หอ ${r.ward}` : ''}</div></div> },
        {
            title: <Tooltip title="CPU ทั้งเครื่อง server ก่อนคำขอมาถึง / ระหว่างอ่าน (ระหว่างอ่านรวม OCR ของคำขอนี้เอง)">CPU ก่อน / ระหว่าง</Tooltip>,
            key: 'cpu', align: 'right',
            render: (_, r) => <span><span className={cpuColor(r.cpu_before)}>{r.cpu_before ?? '–'}</span> / <span className={cpuColor(r.cpu_during)}>{r.cpu_during ?? '–'}</span>%</span>,
        },
        { title: 'คิว / รอ', key: 'q', align: 'right', render: (_, r) => <span>{r.queue_depth ?? '–'} / {sec(r.queue_wait_ms)}</span> },
        { title: 'แถบ HN / ทั้งหน้า', key: 'ocr', align: 'right', render: (_, r) => <span className="text-xs">{sec(r.roi_ms)} / {sec(r.full_ms)}{r.engine ? <div className="text-gray-400">{r.engine}</div> : null}</span> },
        { title: 'รวม server', dataIndex: 'total_ms', align: 'right', render: sec },
        { title: 'เตรียมภาพ', dataIndex: 'client_prep_ms', align: 'right', render: (v: number | null) => <span className={(v ?? 0) > 5000 ? 'text-red-600 font-semibold' : undefined}>{sec(v)}</span> },
    ];

    return (
        <Card
            size="small"
            title="สถิติการอ่าน HN — อ่านไม่ติดเพราะ server หนัก หรือเพราะเครื่อง"
            extra={(
                <div className="flex items-center gap-2">
                    <Segmented size="small" value={days} onChange={v => reload(Number(v))}
                        options={[{ label: '24 ชม.', value: 1 }, { label: '7 วัน', value: 7 }, { label: '30 วัน', value: 30 }]} />
                    <Button size="small" icon={<PiArrowClockwiseBold />} loading={loading} onClick={() => reload(days)} aria-label="โหลดใหม่" />
                </div>
            )}
        >
            {error && <Alert type="error" showIcon title={error} className="mb-3!" />}

            {live && (
                <div className="mb-3 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                    <span>server: <b className="text-gray-700 dark:text-gray-300">{live.cpu_model || '?'}</b> · {live.cores} เธรด · RAM {Math.round(live.mem_total_mb / 1024)} GB</span>
                    <span>ตอนนี้ CPU <b className={cpuColor(live.cpu_now)}>{live.cpu_now ?? '–'}%</b></span>
                    <span>คิว OCR <b>{live.queue_now}</b></span>
                    <span>RAM ว่าง {Math.round(live.free_mb / 1024 * 10) / 10} GB · backend ใช้ {live.rss_mb} MB</span>
                </div>
            )}

            {stats && !stats.ready && (
                <Alert type="warning" showIcon title="ยังไม่ได้เปิดเก็บสถิติ"
                    description="ต้องรัน sql/2026-12-02_rx_hn_read_log.sql ที่ฐาน nurse ก่อน ระบบจึงจะเริ่มเก็บข้อมูลทุกครั้งที่แนบไฟล์" />
            )}

            {d && s && (
                s.total === 0 ? (
                    <Alert type="info" showIcon title="ยังไม่มีการอ่าน HN ในช่วงนี้" description="สถิติจะเริ่มขึ้นเมื่อหอแนบไฟล์ใบสั่งยา" />
                ) : (
                    <div className="flex flex-col gap-4">
                        <Verdict d={d} />

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <Tile label="อ่านทั้งหมด" value={s.total} hint={`สำเร็จ ${s.ok} ครั้ง`} />
                            <Tile label="อัตราสำเร็จ" value={`${pct(s.ok, s.total)}%`} hint="ได้ผู้ป่วยหอนี้" tone={(pct(s.ok, s.total) ?? 0) < 50 ? 'red' : (pct(s.ok, s.total) ?? 0) < 80 ? 'amber' : undefined} />
                            <Tile label="OCR พัง / หมดเวลา" value={`${s.ocr_failed} / ${s.timed_out}`} tone={s.ocr_failed || s.timed_out ? 'red' : undefined} />
                            <Tile label="เครื่อง client พัง" value={s.client_error} hint="พังก่อนถึง server" tone={s.client_error ? 'red' : undefined} />
                            <Tile label="เวลาที่ server" value={sec(s.avg_ms)} hint={`ช้าสุด 5%: ${sec(s.p95_ms)}`} />
                            <Tile label="รอคิว OCR เฉลี่ย" value={sec(s.avg_wait_ms)} hint={`คิวยาวสุด ${s.max_queue ?? 0} งาน`} tone={(s.max_queue ?? 0) >= 3 ? 'amber' : undefined} />
                            <Tile label="CPU server ตอนมาถึง" value={`${s.avg_cpu ?? '–'}%`} hint={`สูงสุด ${s.max_cpu ?? '–'}%`} tone={(s.max_cpu ?? 0) >= 80 ? 'amber' : undefined} />
                            <Tile label="เตรียมภาพที่เครื่อง" value={sec(s.avg_prep_ms)} hint={`ช้าสุด 5%: ${sec(s.p95_prep_ms)}`} tone={(s.p95_prep_ms ?? 0) > 8000 ? 'amber' : undefined} />
                        </div>

                        <div className="grid md:grid-cols-2 gap-3">
                            <div>
                                <div className="text-sm font-semibold mb-1">แยกตาม CPU ของ server</div>
                                <Table size="small" rowKey="band" pagination={false} columns={bandCols} dataSource={sortBands(d.by_cpu)} scroll={{ x: true }} />
                            </div>
                            <div>
                                <div className="text-sm font-semibold mb-1">แยกตามเวลารอคิว OCR</div>
                                <Table size="small" rowKey="band" pagination={false} columns={bandCols.map((c, i) => (i === 0 ? { ...c, title: 'เวลารอคิว' } : c))} dataSource={sortBands(d.by_queue)} scroll={{ x: true }} />
                            </div>
                        </div>

                        <div>
                            <div className="text-sm font-semibold mb-1">{days === 1 ? 'รายชั่วโมง' : 'รายวัน'}</div>
                            <Table size="small" rowKey="bucket" pagination={false} columns={timelineCols} dataSource={d.timeline} scroll={{ x: true, y: 320 }} />
                        </div>

                        <div>
                            <div className="text-sm font-semibold mb-1">รายเครื่อง <Text type="secondary" className="text-xs font-normal">(เรียงจากเครื่องที่อ่านไม่ติดบ่อยสุด)</Text></div>
                            <Table size="small" rowKey="device" pagination={{ pageSize: 10, size: 'small' }} columns={deviceCols} dataSource={d.devices} scroll={{ x: true }} />
                        </div>

                        <div>
                            <div className="text-sm font-semibold mb-1">ครั้งที่อ่านไม่ได้ล่าสุด</div>
                            <Table size="small" rowKey={r => `${r.at}-${r.device_id ?? r.ip}-${r.outcome}`} pagination={{ pageSize: 10, size: 'small' }}
                                columns={problemCols} dataSource={d.problems} scroll={{ x: true }} />
                        </div>
                    </div>
                )
            )}
        </Card>
    );
}
