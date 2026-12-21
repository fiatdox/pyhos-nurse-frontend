'use client';

import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import dayjs from 'dayjs';
import type { EChartsOption } from 'echarts';
import { Alert, Button, Card, Empty, Segmented, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PiClockBold, PiMicrosoftExcelLogoBold } from 'react-icons/pi';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { getAuthHeaders } from '../../lib/auth';
import { Kpi, axisLine, baseText, grid, nf, share } from '../../lib/dashboardKit';
import { PRIORITY, PRIORITY_ORDER, type RxPriority } from '../../lib/rxPriority';
import type { Ward } from '../PharmacyShell';
import { PALETTE } from './shared';
import { DAY_LABEL, type DayType } from './arrivals';
import ChartSection from './ChartSection';
import type { Scope } from './exports';
import { heatCell, heatOption } from './heat';
import {
    TUBE_NOTE, exportRejects, inDay, matrix, matrixCols, matrixSheet, rate, slotRows, slotSheet, tally, typeRows, typeSheet,
    type Dim, type Grain, type MatrixCol, type MatrixRow, type Rejects, type SlotRow, type Tally,
} from './rejects';

type Metric = 'count' | 'rate';
const STACK: RxPriority[] = ['routine', 'discharge', 'stat'];
/** อัตราส่งกลับส่วนใหญ่ไม่ถึง 10% จึงแสดงทศนิยมหนึ่งตำแหน่ง */
const pct1 = (r: number | null) => (r === null ? '–' : `${(r * 100).toFixed(1)}%`);
/** กลุ่มที่มีใบน้อยกว่านี้ เปอร์เซ็นต์แกว่งเกินไป ไม่เอามาตัดสินว่าสูงสุด */
const MIN_ORDERS = 20;
const highest = <T extends Tally>(rows: T[]) => rows.filter(r => r.orders >= MIN_ORDERS && r.rejected > 0)
    .reduce<T | null>((a, r) => (a === null || rate(r)! > rate(a)! ? r : a), null);

/** ใบส่งกลับตามช่วงเวลา: จำนวน (ซ้อนตามประเภท) หรืออัตราต่อใบที่ส่ง */
function slotChart(rows: SlotRow[], metric: Metric, dark: boolean): EChartsOption {
    const pal = dark ? PALETTE.dark : PALETTE.light;
    return {
        textStyle: baseText(dark),
        grid: { left: 44, right: 16, top: 40, bottom: 32 },
        legend: metric === 'count'
            ? { top: 0, right: 0, itemWidth: 12, itemHeight: 12, data: [...STACK].reverse().map(p => PRIORITY[p].label) }
            : undefined,
        tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' },
            formatter: (ps: unknown) => {
                const r = rows[(ps as { dataIndex: number }[])[0]?.dataIndex ?? 0];
                if (!r) return '';
                return `<b>${r.label}</b><br/>ส่งกลับ ${nf.format(r.rejected)} จาก ${nf.format(r.orders)} ใบ (${pct1(rate(r))})<br/>`
                    + PRIORITY_ORDER.map(p => `${PRIORITY[p].label}: ${r.types[p].rejected} จาก ${r.types[p].orders} (${pct1(rate(r.types[p]))})`).join('<br/>')
                    + `<br/>ในจำนวนนี้เป็น NG-Tube ${r.types.tube.rejected} จาก ${r.types.tube.orders}`;
            },
        },
        xAxis: { type: 'category', data: rows.map(r => r.short), axisTick: { show: false }, axisLine: axisLine(dark) },
        yAxis: {
            type: 'value', minInterval: metric === 'count' ? 1 : undefined, splitLine: grid(dark),
            name: metric === 'count' ? 'ใบ' : '% ของใบที่ส่ง', nameTextStyle: { align: metric === 'count' ? 'right' : 'left' },
        },
        series: metric === 'rate' ? [{
            type: 'bar', barMaxWidth: 28, itemStyle: { color: pal.one, borderRadius: [4, 4, 0, 0] },
            data: rows.map(r => (r.orders ? Math.round(rate(r)! * 1000) / 10 : null)),
        }] : STACK.map((p, i) => ({
            name: PRIORITY[p].label, type: 'bar', stack: 'n', barMaxWidth: 28,
            data: rows.map(r => r.types[p].rejected),
            itemStyle: {
                color: pal.prio[p], borderColor: pal.surface, borderWidth: 1,
                borderRadius: i === STACK.length - 1 ? [4, 4, 0, 0] : 0,
            },
            emphasis: { focus: 'series' },
        })),
    };
}

/** อัตราส่งกลับของแต่ละประเภทที่ส่ง */
function typeChart(rows: ReturnType<typeof typeRows>, dark: boolean): EChartsOption {
    const pal = dark ? PALETTE.dark : PALETTE.light;
    return {
        textStyle: baseText(dark),
        grid: { left: 8, right: 130, top: 8, bottom: 8, containLabel: true },
        tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' },
            formatter: (ps: unknown) => {
                const r = rows[(ps as { dataIndex: number }[])[0]?.dataIndex ?? 0];
                return r ? `<b>${r.label}</b><br/>ส่งกลับ ${nf.format(r.rejected)} จาก ${nf.format(r.orders)} ใบ (${pct1(rate(r))})` : '';
            },
        },
        xAxis: { type: 'value', splitLine: grid(dark), axisLabel: { formatter: '{value}%' } },
        yAxis: { type: 'category', inverse: true, axisTick: { show: false }, axisLine: axisLine(dark), data: rows.map(r => r.label) },
        series: [{
            type: 'bar', barMaxWidth: 24,
            data: rows.map(r => Math.round((rate(r) ?? 0) * 1000) / 10),
            itemStyle: { color: pal.one, borderRadius: [0, 4, 4, 0] },
            label: {
                show: true, position: 'right', color: baseText(dark).color,
                formatter: (p: unknown) => {
                    const r = rows[(p as { dataIndex: number }).dataIndex];
                    return `${pct1(rate(r))} (${nf.format(r.rejected)}/${nf.format(r.orders)} ใบ)`;
                },
            },
        }],
    };
}

const heat = (rows: MatrixRow[], cols: MatrixCol[], dark: boolean) => (
    heatOption(rows.map(r => ({ name: r.label, values: r.values })), cols.map(c => c.label), dark)
);

/** ตาราง หอ หรือ เหตุผล × คอลัมน์ที่เลือก */
function MatrixTable({ rows, cols, by }: { rows: MatrixRow[]; cols: MatrixCol[]; by: 'ward' | 'reason' }) {
    const max = Math.max(1, ...rows.flatMap(r => r.values));
    const total = rows.reduce((a, r) => a + r.rejected, 0);
    const ward = by === 'ward';
    const columns: ColumnsType<MatrixRow> = [
        { title: ward ? 'หอผู้ป่วย' : 'กลุ่มเหตุผล', dataIndex: 'label', key: 'l', fixed: 'left', width: ward ? 150 : 180 },
        ...(ward ? [{
            title: 'ใบที่ส่ง', key: 'o', align: 'right' as const, width: 90,
            sorter: (a: MatrixRow, b: MatrixRow) => a.orders - b.orders, render: (_: unknown, r: MatrixRow) => nf.format(r.orders),
        }] : []),
        {
            title: 'ส่งกลับ', key: 'r', align: 'right', width: 110, sorter: (a, b) => a.rejected - b.rejected,
            render: (_, r) => (
                <><b>{nf.format(r.rejected)}</b>{!ward && <span className="text-slate-500 text-xs"> {pct1(share(r.rejected, total))}</span>}</>
            ),
        },
        ...(ward ? [{
            title: '% ส่งกลับ', key: 'p', align: 'right' as const, width: 110,
            sorter: (a: MatrixRow, b: MatrixRow) => (rate(a) ?? -1) - (rate(b) ?? -1), render: (_: unknown, r: MatrixRow) => pct1(rate(r)),
        }] : []),
        ...cols.map((c, i) => ({
            title: c.label, key: c.key, align: 'right' as const, width: ward ? 120 : 100,
            sorter: (a: MatrixRow, b: MatrixRow) => a.values[i] - b.values[i],
            onCell: (r: MatrixRow) => ({ style: { background: heatCell(r.values[i], max) } }),
            render: (_: unknown, r: MatrixRow) => r.values[i] || <span className="text-slate-300">0</span>,
        })),
    ];
    return <Table size="small" rowKey="key" pagination={false} scroll={{ x: 'max-content' }} dataSource={rows} columns={columns} />;
}

const DIM_LABEL: Record<Dim, string> = { shift: 'เวร', type: 'ประเภท', reason: 'เหตุผล' };
const dimOptions = (dims: Dim[]) => dims.map(d => ({ value: d, label: DIM_LABEL[d] }));

/** รายงานใบที่ห้องยาส่งกลับ (ตีกลับ): ช่วงเวลาไหน ประเภทไหน หอไหน เพราะอะไร */
export default function RejectReport({ from, to, wards, priorities, wardList, dark, tick }: {
    from: string; to: string; wards: number[]; priorities: RxPriority[]; wardList: Ward[]; dark: boolean; tick: number;
}) {
    const [data, setData] = useState<Rejects | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [day, setDay] = useState<DayType>('all');
    const [grain, setGrain] = useState<Grain>('hour');
    const [metric, setMetric] = useState<Metric>('count');
    const [wardDim, setWardDim] = useState<Dim>('shift');
    const [reasonDim, setReasonDim] = useState<Dim>('type');

    const wardParam = wards.join(',');
    const prioParam = priorities.join(',');
    useEffect(() => {
        /* เปลี่ยนตัวกรองเร็ว ๆ คำตอบเก่าที่มาช้าต้องไม่ทับคำตอบใหม่ */
        const ctl = new AbortController();
        const load = async () => {
            setLoading(true);
            setError('');
            try {
                const res = await axios.get('/api/v1/rx/dashboard/rejects', {
                    headers: getAuthHeaders(), signal: ctl.signal,
                    params: { from, to, wards: wardParam || undefined, priorities: prioParam || undefined },
                });
                setData(res.data.data as Rejects);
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

    const cells = useMemo(() => data?.cells.filter(inDay(day)) ?? [], [data, day]);
    const total = useMemo(() => tally(cells), [cells]);
    const slots = useMemo(() => (data ? slotRows(data, day, grain) : []), [data, day, grain]);
    const hours = useMemo(() => (data ? slotRows(data, day, 'hour') : []), [data, day]);
    const types = useMemo(() => typeRows(cells), [cells]);
    const wardCols = useMemo(() => (data ? matrixCols(data, wardDim) : []), [data, wardDim]);
    const wardRows = useMemo(() => (data ? matrix(data, cells, 'ward', wardCols) : []), [data, cells, wardCols]);
    const wardHit = useMemo(() => wardRows.filter(r => r.rejected > 0), [wardRows]);
    const reasonCols = useMemo(() => (data ? matrixCols(data, reasonDim) : []), [data, reasonDim]);
    const reasonRows = useMemo(() => (data ? matrix(data, cells, 'reason', reasonCols) : []), [data, cells, reasonCols]);

    const scope: Scope = {
        from: data?.range.from ?? from, to: data?.range.to ?? to,
        wards: wards.length ? wards.map(w => wardList.find(x => x.ward === w)?.ward_name ?? `หอ ${w}`).join(', ') : 'ทุกหอ',
        priorities: priorities.length ? priorities.map(k => PRIORITY[k].label).join(', ') : 'ทุกระดับ',
    };
    const ex = { dark, scope, disabled: loading };
    const note = DAY_LABEL[day];
    const typeNote = `${note} · ${TUBE_NOTE}`;

    const any = !!data && data.cells.some(c => c.category);
    const topHour = highest(hours);
    const topType = highest(types);
    const topWard = highest(wardRows);
    const topReason = reasonRows[0];
    const of = (t: Tally | null) => (t
        ? `${nf.format(t.rejected)} จาก ${nf.format(t.orders)} ใบ · ${pct1(rate(t))}`
        : `ไม่มีกลุ่มที่มีใบถึง ${MIN_ORDERS} ใบ`);
    const minHint = `เทียบเฉพาะกลุ่มที่มีใบตั้งแต่ ${MIN_ORDERS} ใบขึ้นไป`;

    return (
        <div className="flex flex-col gap-4" aria-busy={loading}>
            <div className="flex flex-wrap items-center gap-2">
                <Segmented
                    value={day} onChange={v => setDay(v as DayType)}
                    options={(['all', 'work', 'off'] as DayType[]).map(k => ({ value: k, label: DAY_LABEL[k] }))}
                />
                <span className="text-xs text-slate-500 mr-auto">
                    {data && !data.holidays_ready ? 'วันหยุด = เสาร์ อาทิตย์ (อ่านวันหยุดที่ประกาศไม่ได้)' : 'วันหยุด = เสาร์ อาทิตย์ และวันหยุดที่ประกาศ'}
                </span>
                <Button type="primary" icon={<PiMicrosoftExcelLogoBold />} disabled={!any} loading={loading}
                    onClick={() => { if (data) exportRejects(data, scope); }}>ส่งออก Excel</Button>
            </div>

            {error && <Alert type="error" showIcon title={error} />}
            {loading && !data && <DashboardSkeleton kpis={5} charts={4} />}
            {data && total.rejected === 0 && (
                <Card><Empty description={total.orders
                    ? `ไม่มีใบส่งกลับในช่วงที่เลือก (จากใบที่ส่ง ${nf.format(total.orders)} ใบ)`
                    : 'ไม่มีใบสั่งยาในช่วงที่เลือก'} /></Card>
            )}

            {data && total.rejected > 0 && (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
                        <Kpi label="ใบส่งกลับ" value={nf.format(total.rejected)} sub={`${pct1(rate(total))} จาก ${nf.format(total.orders)} ใบที่ส่ง`} />
                        <Kpi label="ช่วงที่อัตราส่งกลับสูงสุด" value={topHour?.label ?? '–'} sub={of(topHour)} hint={minHint} />
                        <Kpi label="ประเภทที่อัตราส่งกลับสูงสุด" value={topType?.label ?? '–'} sub={of(topType)} hint={minHint} />
                        <Kpi label="หอที่อัตราส่งกลับสูงสุด" value={topWard?.label ?? '–'} sub={of(topWard)} hint={minHint} />
                        <Kpi label="เหตุผลที่พบมากที่สุด" value={topReason?.label ?? '–'}
                            sub={topReason && `${nf.format(topReason.rejected)} ใบ · ${pct1(share(topReason.rejected, total.rejected))} ของที่ส่งกลับ`} />
                    </div>

                    <ChartSection {...ex} note={note}
                        title="ใบส่งกลับตามช่วงเวลา" hint={`${note} · นับจากเวลาที่หอส่งใบ · ชี้ที่แท่งเพื่อดูแยกประเภท`}
                        exportTitle={`${metric === 'count' ? 'จำนวนใบส่งกลับ' : 'อัตราส่งกลับ'}${{ shift: 'รายเวร', hour: 'รายชั่วโมง', date: 'รายวัน' }[grain]}`}
                        chart={k => slotChart(slots, metric, k)} height={300} deps={[slots, metric]} sheet={() => slotSheet(slots)}
                        extra={<>
                            <Segmented size="small" value={grain} onChange={v => setGrain(v as Grain)}
                                options={[{ value: 'shift', label: 'เวร' }, { value: 'hour', label: 'ชั่วโมง' }, { value: 'date', label: 'วัน' }]} />
                            <Segmented size="small" value={metric} onChange={v => setMetric(v as Metric)}
                                options={[{ value: 'count', label: 'จำนวน' }, { value: 'rate', label: 'อัตรา' }]} />
                        </>}
                    />

                    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
                        <div className="xl:col-span-2 min-w-0">
                            <ChartSection {...ex} note={typeNote}
                                title="อัตราส่งกลับตามประเภทที่ส่ง" hint={TUBE_NOTE}
                                chart={k => typeChart(types, k)} height={240} deps={[types]} sheet={() => typeSheet(data, cells)} />
                        </div>
                        <div className="xl:col-span-3 min-w-0">
                            <ChartSection {...ex} note={reasonDim === 'type' ? typeNote : note}
                                title="เหตุผลที่ส่งกลับ" hint="จำนวนใบ · ช่องเข้ม = มาก"
                                exportTitle={`เหตุผลที่ส่งกลับ แยกตาม${DIM_LABEL[reasonDim]}`}
                                chart={k => heat(reasonRows, reasonCols, k)} height={80 + reasonRows.length * 36} deps={[reasonRows]}
                                sheet={() => matrixSheet(reasonRows, reasonCols, 'reason')}
                                extra={<Segmented size="small" value={reasonDim} onChange={v => setReasonDim(v as Dim)} options={dimOptions(['type', 'shift'])} />}
                            >
                                <MatrixTable rows={reasonRows} cols={reasonCols} by="reason" />
                            </ChartSection>
                        </div>
                    </div>

                    <ChartSection {...ex} note={wardDim === 'type' ? typeNote : note}
                        title="ใบส่งกลับรายหอผู้ป่วย" hint="กดหัวคอลัมน์เพื่อเรียง · ช่องเข้ม = ส่งกลับมาก · หอที่มีใบน้อย เปอร์เซ็นต์แกว่งมาก"
                        exportTitle={`จำนวนใบส่งกลับ แยกตามหอและ${DIM_LABEL[wardDim]}`}
                        chart={k => heat(wardHit, wardCols, k)} height={(wardDim === 'reason' ? 140 : 90) + wardHit.length * 30} deps={[wardHit]}
                        sheet={() => matrixSheet(wardRows, wardCols, 'ward')}
                        extra={<Segmented size="small" value={wardDim} onChange={v => setWardDim(v as Dim)} options={dimOptions(['shift', 'type', 'reason'])} />}
                    >
                        <MatrixTable rows={wardRows} cols={wardCols} by="ward" />
                    </ChartSection>

                    <div className="text-xs text-slate-500 flex items-start gap-1.5">
                        <PiClockBold className="shrink-0 mt-0.5" />
                        <span>
                            ช่วงข้อมูล {dayjs(data.range.from).format('D MMM BBBB')} – {dayjs(data.range.to).format('D MMM BBBB')} ·
                            อัตราส่งกลับ = ใบที่ถูกส่งกลับ หารด้วยใบที่ส่งในกลุ่มเดียวกัน · ไม่มีข้อมูลผู้ป่วยในหน้านี้และในไฟล์ที่ส่งออก
                        </span>
                    </div>
                </>
            )}
        </div>
    );
}
