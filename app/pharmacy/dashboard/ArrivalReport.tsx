'use client';

import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import dayjs from 'dayjs';
import type { EChartsOption } from 'echarts';
import { Alert, Button, Card, Empty, Segmented, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PiClockBold, PiMicrosoftExcelLogoBold } from 'react-icons/pi';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { getAuthHeaders } from '../../lib/auth';
import { StatusBadge, Kpi, Section, axisLine, baseText, grid, nf, fmtPct, share } from '../../lib/dashboardKit';
import { PRIORITY, PRIORITY_ORDER, PriorityDot, type RxPriority } from '../../lib/rxPriority';
import type { Ward } from '../PharmacyShell';
import { PALETTE, fmtDur, slaStatus } from './shared';
import {
    DAY_LABEL, SHIFTS, exportArrivals, fillSlots, hourLabel, hourSheet, slotLabel, wardMatrix, wardSheet,
    type Arrivals, type DayType, type Grain, type Slot, type WardRow,
} from './arrivals';
import ChartSection from './ChartSection';
import type { Scope } from './exports';
import { heatCell, heatOption } from './heat';

type SlotRow = Slot & { slot: number };
type Metric = 'avg' | 'total' | 'share';

const STACK: RxPriority[] = ['routine', 'discharge', 'stat'];
const avg = (n: number, days: number) => (days ? n / days : 0);
const one = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 1 });

/** ใบเข้ารายชั่วโมง ซ้อนตามความด่วน */
function hourChart(rows: SlotRow[], days: number, metric: Metric, dark: boolean): EChartsOption {
    const pal = dark ? PALETTE.dark : PALETTE.light;
    const val = (r: SlotRow, p: RxPriority) => (
        metric === 'total' ? r[p]
            : metric === 'avg' ? Math.round(avg(r[p], days) * 10) / 10
                : Math.round((share(r[p], r.orders) ?? 0) * 1000) / 10
    );
    return {
        textStyle: baseText(dark),
        grid: { left: 44, right: 16, top: 40, bottom: 32 },
        legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 12, data: [...STACK].reverse().map(p => PRIORITY[p].label) },
        tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' },
            formatter: (ps: unknown) => {
                const r = rows[(ps as { dataIndex: number }[])[0]?.dataIndex ?? 0];
                if (!r) return '';
                return `<b>${hourLabel(r.slot)}</b> · ${nf.format(r.orders)} ใบ (${one(avg(r.orders, days))} ใบ/วัน)<br/>`
                    + PRIORITY_ORDER.map(p => `${PRIORITY[p].label}: ${nf.format(r[p])} (${fmtPct(share(r[p], r.orders))})`).join('<br/>')
                    + `<br/>รับทันเวลา ${fmtPct(r.sla.rate)} · รอรับ P50 ${fmtDur(r.t_first.p50)}`;
            },
        },
        xAxis: {
            type: 'category', data: rows.map(r => String(r.slot).padStart(2, '0')),
            axisTick: { show: false }, axisLine: axisLine(dark),
        },
        yAxis: {
            type: 'value', splitLine: grid(dark), max: metric === 'share' ? 100 : undefined,
            name: metric === 'share' ? '% ของใบ' : metric === 'avg' ? 'ใบ/วัน' : 'ใบ', nameTextStyle: { align: 'right' },
        },
        series: STACK.map((p, i) => ({
            name: PRIORITY[p].label, type: 'bar', stack: 'n', barMaxWidth: 28,
            data: rows.map(r => val(r, p)),
            itemStyle: {
                color: pal.prio[p], borderColor: pal.surface, borderWidth: 1,
                borderRadius: i === STACK.length - 1 ? [4, 4, 0, 0] : 0,
            },
            emphasis: { focus: 'series' },
        })),
    };
}

const wardHeat = (rows: WardRow[], grain: Grain, dark: boolean) => heatOption(
    rows.map(r => ({ name: r.ward_name, values: r.slots.map(s => s.orders) })),
    Array.from({ length: grain === 'hour' ? 24 : 3 }, (_, i) => (grain === 'hour' ? String(i).padStart(2, '0') : slotLabel(grain, i))),
    dark,
);

/** หนึ่งเวร: ใบเข้าเท่าไหร่ เป็นใบแบบไหน และห้องยารับทันไหม */
function ShiftCard({ r, total, days, dark }: { r: SlotRow; total: number; days: number; dark: boolean }) {
    const pal = dark ? PALETTE.dark : PALETTE.light;
    const s = SHIFTS[r.slot];
    const line = (label: string, value: React.ReactNode) => (
        <div className="flex justify-between gap-2"><dt className="text-slate-500">{label}</dt><dd className="m-0 tabular-nums text-right">{value}</dd></div>
    );
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-4 h-full">
            <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{s.label} <span className="text-xs font-normal text-slate-500">{s.time}</span></span>
                <span className="text-xs text-slate-500">{fmtPct(share(r.orders, total))} ของใบทั้งหมด</span>
            </div>
            <div className="mt-1 leading-tight">
                <span className="text-2xl font-semibold text-slate-900">{one(avg(r.orders, days))}</span>
                <span className="text-sm text-slate-500"> ใบ/วัน · รวม {nf.format(r.orders)} ใบ</span>
            </div>
            {/* สัดส่วนความด่วน มีชื่อและตัวเลขกำกับใต้แท่ง ไม่ใช้สีอย่างเดียว */}
            <div className="flex gap-0.5 h-2.5 mt-3 rounded overflow-hidden bg-slate-100" aria-hidden>
                {PRIORITY_ORDER.map(p => r[p] > 0 && <div key={p} style={{ width: `${(r[p] / r.orders) * 100}%`, background: pal.prio[p] }} />)}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs mt-1.5">
                {PRIORITY_ORDER.map(p => (
                    <span key={p} className="inline-flex items-center gap-1">
                        <PriorityDot color={pal.prio[p]} />{PRIORITY[p].label} <b className="tabular-nums">{fmtPct(share(r[p], r.orders))}</b>
                    </span>
                ))}
            </div>
            <dl className="m-0 mt-3 pt-3 border-t border-slate-100 text-sm flex flex-col gap-1">
                {line('รับทันเวลา', <span className="inline-flex items-center gap-1.5">{fmtPct(r.sla.rate)} <StatusBadge s={slaStatus(r.sla.rate)} /></span>)}
                {line('รอรับ P50 / P90', `${fmtDur(r.t_first.p50)} / ${fmtDur(r.t_first.p90)}`)}
                {line('ส่ง → ยาพร้อม P50', fmtDur(r.t_lead.p50))}
                {line('มากสุดในหนึ่งวัน', r.peak ? `${nf.format(r.peak.n)} ใบ (${dayjs(r.peak.date).format('D MMM')})` : '–')}
            </dl>
        </div>
    );
}

export default function ArrivalReport({ from, to, wards, priorities, wardList, dark, tick }: {
    from: string; to: string; wards: number[]; priorities: RxPriority[]; wardList: Ward[]; dark: boolean; tick: number;
}) {
    const [data, setData] = useState<Arrivals | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [day, setDay] = useState<DayType>('all');
    const [metric, setMetric] = useState<Metric>('avg');
    const [grain, setGrain] = useState<Grain>('hour');
    const [wardGrain, setWardGrain] = useState<Grain>('shift');

    const wardParam = wards.join(',');
    const prioParam = priorities.join(',');
    useEffect(() => {
        /* เปลี่ยนตัวกรองเร็ว ๆ คำตอบเก่าที่มาช้าต้องไม่ทับคำตอบใหม่ */
        const ctl = new AbortController();
        const load = async () => {
            setLoading(true);
            setError('');
            try {
                const res = await axios.get('/api/v1/rx/dashboard/arrivals', {
                    headers: getAuthHeaders(), signal: ctl.signal,
                    params: { from, to, wards: wardParam || undefined, priorities: prioParam || undefined },
                });
                setData(res.data.data as Arrivals);
            } catch (err) {
                if (axios.isCancel(err)) return;
                setData(null);
                setError(axios.isAxiosError(err) ? err.response?.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ' : 'โหลดข้อมูลไม่สำเร็จ');
            }
            setLoading(false);
        };
        load();
        return () => ctl.abort();
    }, [from, to, wardParam, prioParam, tick]);

    const p = data?.profiles[day];
    const hours = useMemo(() => (p ? fillSlots(p, 'hour') : []), [p]);
    const shifts = useMemo(() => (p ? fillSlots(p, 'shift') : []), [p]);
    const wardRows = useMemo(() => (data ? wardMatrix(data, day, wardGrain) : []), [data, day, wardGrain]);

    const total = p?.total?.orders ?? 0;
    const days = p?.days ?? 0;

    const top = (k: 'orders' | RxPriority) => hours.reduce<SlotRow | null>((a, r) => (r[k] > (a?.[k] ?? 0) ? r : a), null);
    /* ชั่วโมงที่มีไม่ถึง 10 ใบ เปอร์เซ็นต์แกว่งเกินไป ไม่เอามาตัดสินว่าช้าสุด */
    const slowest = hours.filter(r => r.sla.n >= 10 && r.sla.rate !== null)
        .reduce<SlotRow | null>((a, r) => (a === null || r.sla.rate! < a.sla.rate! ? r : a), null);

    const withPct = (n: number, d: number) => <>{nf.format(n)} <span className="text-slate-500 text-xs">{fmtPct(share(n, d))}</span></>;
    const slotColumns: ColumnsType<SlotRow> = [
        { title: 'ช่วงเวลา', key: 's', fixed: 'left', width: grain === 'hour' ? 120 : 180, render: (_, r) => slotLabel(grain, r.slot) },
        { title: 'ใบ', key: 'o', align: 'right', width: 110, sorter: (a, b) => a.orders - b.orders, render: (_, r) => withPct(r.orders, total) },
        { title: 'เฉลี่ย/วัน', key: 'a', align: 'right', width: 90, render: (_, r) => one(avg(r.orders, days)) },
        {
            title: 'มากสุดในหนึ่งวัน', key: 'pk', align: 'right', width: 140,
            render: (_, r) => (r.peak ? <>{nf.format(r.peak.n)} <span className="text-slate-400 text-xs">{dayjs(r.peak.date).format('D MMM')}</span></> : '–'),
        },
        ...PRIORITY_ORDER.map(k => ({
            title: PRIORITY[k].label, key: k, align: 'right' as const, width: 110,
            sorter: (a: SlotRow, b: SlotRow) => a[k] - b[k], render: (_: unknown, r: SlotRow) => withPct(r[k], r.orders),
        })),
        {
            title: <Tooltip title="ไฟล์ที่หอส่งมา: เอกสาร PDF หรือรูปภาพ">PDF / รูปภาพ</Tooltip>, key: 'f', align: 'right', width: 120,
            render: (_, r) => `${nf.format(r.file_pdf)} / ${nf.format(r.file_image)}`,
        },
        { title: <Tooltip title="หอพิมพ์ HN เอง ไม่ได้อ่านจากเอกสาร">พิมพ์ HN เอง</Tooltip>, key: 'hm', align: 'right', width: 120, render: (_, r) => withPct(r.hn_manual, r.orders) },
        { title: 'NG-Tube', dataIndex: 'tube_feed', key: 'ng', align: 'right', width: 80 },
        { title: 'ฉบับแก้', dataIndex: 'resends', key: 'rs', align: 'right', width: 80 },
        { title: 'ส่งกลับ', key: 'rj', align: 'right', width: 100, sorter: (a, b) => a.rejected - b.rejected, render: (_, r) => withPct(r.rejected, r.orders) },
        {
            title: 'รับทันเวลา', key: 'sla', align: 'right', width: 120, sorter: (a, b) => (a.sla.rate ?? -1) - (b.sla.rate ?? -1),
            render: (_, r) => <span className="inline-flex items-center gap-1.5 justify-end">{fmtPct(r.sla.rate)} <StatusBadge s={slaStatus(r.sla.rate)} /></span>,
        },
        {
            title: 'รอรับ P50 / P90', key: 'tf', align: 'right', width: 150, sorter: (a, b) => (a.t_first.p50 ?? 0) - (b.t_first.p50 ?? 0),
            render: (_, r) => <>{fmtDur(r.t_first.p50)} <span className="text-slate-400 text-xs">/ {fmtDur(r.t_first.p90)}</span></>,
        },
        { title: 'ส่ง → ยาพร้อม P50', key: 'tl', align: 'right', width: 140, render: (_, r) => fmtDur(r.t_lead.p50) },
    ];

    const wardMax = Math.max(1, ...wardRows.flatMap(r => r.slots.map(s => s.orders)));
    const wardColumns: ColumnsType<WardRow> = [
        { title: 'หอผู้ป่วย', dataIndex: 'ward_name', key: 'w', fixed: 'left', width: 150 },
        { title: 'รวม', key: 't', align: 'right', width: 80, sorter: (a, b) => a.orders - b.orders, render: (_, r) => <b>{nf.format(r.orders)}</b> },
        ...PRIORITY_ORDER.map(k => ({
            title: PRIORITY[k].label, key: k, align: 'right' as const, width: 110,
            sorter: (a: WardRow, b: WardRow) => a[k] - b[k], render: (_: unknown, r: WardRow) => withPct(r[k], r.orders),
        })),
        ...Array.from({ length: wardGrain === 'hour' ? 24 : 3 }, (_, i) => ({
            title: wardGrain === 'hour' ? String(i).padStart(2, '0') : SHIFTS[i].label,
            key: `s${i}`, align: 'right' as const, width: wardGrain === 'hour' ? 52 : 110,
            sorter: wardGrain === 'shift' ? (a: WardRow, b: WardRow) => a.slots[i].orders - b.slots[i].orders : undefined,
            onCell: (r: WardRow) => ({
                style: { background: heatCell(r.slots[i].orders, wardMax) },
                title: `${r.ward_name} · ${slotLabel(wardGrain, i)}\n${PRIORITY_ORDER.map(k => `${PRIORITY[k].label} ${r.slots[i][k]}`).join(' · ')}`,
            }),
            render: (_: unknown, r: WardRow) => (r.slots[i].orders
                ? wardGrain === 'shift' ? withPct(r.slots[i].orders, r.orders) : r.slots[i].orders
                : <span className="text-slate-300">0</span>),
        })),
    ];

    const scope: Scope = {
        from: data?.range.from ?? from, to: data?.range.to ?? to,
        wards: wards.length ? wards.map(w => wardList.find(x => x.ward === w)?.ward_name ?? `หอ ${w}`).join(', ') : 'ทุกหอ',
        priorities: priorities.length ? priorities.map(k => PRIORITY[k].label).join(', ') : 'ทุกระดับ',
    };
    const ex = { dark, scope, disabled: loading, note: `${DAY_LABEL[day]} (${days} วัน)` };
    const onExport = () => { if (data) exportArrivals(data, scope); };

    const grainOptions = [{ value: 'shift', label: 'รายเวร' }, { value: 'hour', label: 'รายชั่วโมง' }];
    const any = (data?.profiles.all.total?.orders ?? 0) > 0;
    const at = (r: SlotRow | null) => (r ? hourLabel(r.slot) : '–');

    return (
        <div className="flex flex-col gap-4" aria-busy={loading}>
            <div className="flex flex-wrap items-center gap-2">
                <Segmented
                    value={day} onChange={v => setDay(v as DayType)}
                    options={(['all', 'work', 'off'] as DayType[]).map(k => ({
                        value: k, label: data ? `${DAY_LABEL[k]} (${data.profiles[k].days} วัน)` : DAY_LABEL[k],
                    }))}
                />
                <span className="text-xs text-slate-500 mr-auto">
                    {data && !data.holidays_ready ? 'วันหยุด = เสาร์ อาทิตย์ (อ่านวันหยุดที่ประกาศไม่ได้)' : 'วันหยุด = เสาร์ อาทิตย์ และวันหยุดที่ประกาศ'}
                </span>
                <Button type="primary" icon={<PiMicrosoftExcelLogoBold />} onClick={onExport} disabled={!any} loading={loading}>ส่งออก Excel</Button>
            </div>

            {error && <Alert type="error" showIcon title={error} />}
            {loading && !data && <DashboardSkeleton kpis={4} charts={2} />}
            {data && total === 0 && (
                <Card><Empty description={any ? `ไม่มีใบสั่งยาใน${DAY_LABEL[day]}ของช่วงที่เลือก` : 'ไม่มีใบสั่งยาในช่วงที่เลือก'} /></Card>
            )}

            {data && p && total > 0 && (
                <>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
                        <Kpi label="ใบเข้ามากที่สุด" value={at(top('orders'))}
                            sub={top('orders') && `${one(avg(top('orders')!.orders, days))} ใบ/วัน · ${fmtPct(share(top('orders')!.orders, total))} ของทั้งวัน`} />
                        <Kpi label="ด่วนที่สุด (STAT) เข้ามากที่สุด" value={at(top('stat'))}
                            sub={top('stat') && `${nf.format(top('stat')!.stat)} ใบ · ${fmtPct(share(top('stat')!.stat, p.total!.stat))} ของ STAT ทั้งหมด`} />
                        <Kpi label="ยากลับบ้านเข้ามากที่สุด" value={at(top('discharge'))}
                            sub={top('discharge') && `${nf.format(top('discharge')!.discharge)} ใบ · ${fmtPct(share(top('discharge')!.discharge, p.total!.discharge))} ของยากลับบ้านทั้งหมด`} />
                        <Kpi label="ห้องยารับทันเวลาน้อยที่สุด" value={at(slowest)} status={slaStatus(slowest?.sla.rate ?? null)}
                            sub={slowest && `ทันเวลา ${fmtPct(slowest.sla.rate)} จาก ${nf.format(slowest.sla.n)} ใบ`}
                            hint="เทียบเฉพาะชั่วโมงที่มีใบตั้งแต่ 10 ใบขึ้นไป" />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                        {shifts.map(r => <ShiftCard key={r.slot} r={r} total={total} days={days} dark={dark} />)}
                    </div>

                    <ChartSection
                        {...ex} chart={k => hourChart(hours, days, metric, k)} height={300} deps={[hours, days, metric]} sheet={() => hourSheet(hours, days)}
                        title="ใบเข้ารายชั่วโมง"
                        hint={`${DAY_LABEL[day]} · แยกตามความด่วน · ชี้ที่แท่งเพื่อดูจำนวนใบและเวลารอรับ`}
                        extra={<Segmented size="small" value={metric} onChange={v => setMetric(v as Metric)}
                            options={[{ value: 'avg', label: 'ใบ/วัน' }, { value: 'total', label: 'รวม' }, { value: 'share', label: 'สัดส่วน' }]} />}
                    />

                    <Section
                        title="ใบแต่ละช่วงเวลาเป็นแบบไหน"
                        hint="ตัวเลขเล็กในช่อง “ใบ” คือสัดส่วนของทั้งวัน ช่องอื่นคือสัดส่วนของใบในช่วงนั้น"
                        extra={<Segmented size="small" value={grain} onChange={v => setGrain(v as Grain)} options={grainOptions} />}
                    >
                        <Table size="small" rowKey="slot" pagination={false} scroll={{ x: 'max-content' }}
                            dataSource={grain === 'hour' ? hours : shifts} columns={slotColumns} />
                    </Section>

                    <ChartSection
                        {...ex} chart={k => wardHeat(wardRows, wardGrain, k)} height={80 + wardRows.length * 30} deps={[wardRows, wardGrain]} sheet={() => wardSheet(wardRows, wardGrain)}
                        exportTitle={`จำนวนใบ แยกตามหอและ${wardGrain === 'hour' ? 'ชั่วโมง' : 'เวร'}`}
                        title="หอไหนส่งช่วงไหน"
                        hint="ช่องเข้ม = ใบมาก · ชี้ที่ช่องเพื่อดูความด่วน"
                        extra={<Segmented size="small" value={wardGrain} onChange={v => setWardGrain(v as Grain)} options={grainOptions} />}
                    >
                        <Table size="small" rowKey="ward" pagination={false} scroll={{ x: 'max-content' }} dataSource={wardRows} columns={wardColumns} />
                    </ChartSection>

                    <div className="text-xs text-slate-500 flex items-start gap-1.5">
                        <PiClockBold className="shrink-0 mt-0.5" />
                        <span>
                            นับจากเวลาที่หอกดส่งใบ · เฉลี่ยต่อวันคิดจาก {dayjs(data.range.counted_from).format('D MMM BBBB')} – {dayjs(data.range.counted_to).format('D MMM BBBB')} ·
                            P50 = มัธยฐาน (ใบทั่วไป) · P90 = ใบที่ช้า 10% สุดท้าย · ไม่มีข้อมูลผู้ป่วยในหน้านี้และในไฟล์ Excel
                        </span>
                    </div>
                </>
            )}
        </div>
    );
}
