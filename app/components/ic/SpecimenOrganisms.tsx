'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { Alert, Empty, Segmented, Select, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { BlockSkeleton } from '@/app/components/Skeletons';
import { getAuthHeaders } from '../../lib/auth';
import { useThemeMode } from '../../lib/theme';
import { nf, fmtPct, share } from '../../lib/dashboardKit';
import { beDay, periodKey, periodParams, type IcPeriod } from '../../lib/icPeriod';
import { specimenTone } from './specimen';
import { GROUP_COLOR, GROUP_HINT, GROUP_LABEL, type GroupKey } from './IcAnalytics';

/* ───────────────────────── รูปข้อมูลจาก GET /api/v1/ic/specimen-organisms ───────────────────────── */

/** กลุ่มดื้อยา → จำนวน (รายหน่วยงานส่งมาเฉพาะกลุ่มที่ไม่เป็นศูนย์) */
type Counts = Partial<Record<GroupKey, number>>;
/** groups ไม่มี = ไม่แยกกลุ่ม (ระดับสิ่งส่งตรวจ) */
interface Tally { total: number; resistant: number; groups?: Counts }
interface Unit extends Tally { unit: string }
interface Org extends Tally { organism: string; units: Unit[] }
interface Spec { specimen: string; total: number; resistant: number; critical: number; variants: string[]; organism_count: number; organisms: Org[] }
interface Data {
    custom: boolean; fiscal_year: number; start_date: string; end_date: string; until_date: string;
    groups: GroupKey[]; critical_groups: GroupKey[];
    total: number; resistant: number; specimens: Spec[];
}

/** เชื้อที่ไม่มีกลุ่มดื้อยา — สีกลางอ่อน เป็นบริบท ไม่แย่งสายตาจากกลุ่มดื้อยา */
const SUSCEPTIBLE = { light: '#dcdbd5', dark: '#3d3d3a' };
const TOP_SPECIMENS = 8;
const TOP_ORGANISMS = 12;
const TOP_UNITS = 15;
const HEAT_UNITS = 12;
const HEAT_ORGS = 8;
/** ตัวเลือก "ทุกสิ่งส่งตรวจ" ในรายการซ้าย */
const ALL = '__all__';

type Mode = 'all' | 'res';
const countOf = (t: Tally, mode: Mode) => (mode === 'all' ? t.total : t.resistant);
/** สัดส่วนที่ไม่ปัดค่าน้อยเป็น 0% — 1 ใน 240 แสดง "<1%" ไม่ใช่ "0%" ที่อ่านเหมือนไม่มี */
const pctOf = (n: number, d: number) => (n > 0 && d > 0 && n / d < 0.005 ? '<1%' : fmtPct(share(n, d)));

const addTally = (to: Tally, from: Tally) => {
    to.total += from.total;
    to.resistant += from.resistant;
    const tg = (to.groups ??= {});
    for (const [g, n] of Object.entries(from.groups ?? {}) as [GroupKey, number][]) tg[g] = (tg[g] ?? 0) + n;
};

/** รวมเชื้อจากหลายสิ่งส่งตรวจ (ใช้กับ "ทุกสิ่งส่งตรวจ") — รวมรายหน่วยงานด้วย */
const mergeOrganisms = (specs: Spec[]): Org[] => {
    const m = new Map<string, Org & { unitMap: Map<string, Unit> }>();
    for (const s of specs) for (const o of s.organisms) {
        if (!m.has(o.organism)) m.set(o.organism, { organism: o.organism, total: 0, resistant: 0, groups: {}, units: [], unitMap: new Map() });
        const a = m.get(o.organism)!;
        addTally(a, o);
        for (const u of o.units) {
            if (!a.unitMap.has(u.unit)) a.unitMap.set(u.unit, { unit: u.unit, total: 0, resistant: 0, groups: {} });
            addTally(a.unitMap.get(u.unit)!, u);
        }
    }
    return [...m.values()]
        .map(({ unitMap, ...o }) => ({ ...o, units: [...unitMap.values()].sort((a, b) => b.total - a.total) }))
        .sort((a, b) => b.total - a.total);
};

/**
 * แท่งแนวนอนหนึ่งแท่ง: ส่วนดื้อยาแยกสีตามกลุ่ม (ลำดับคงที่) ตามด้วยส่วนไม่ดื้อยา
 * ความยาวรวมเทียบกับ max ของรายการ · มีช่อง 2px คั่นระหว่างส่วน
 */
function StackBar({ t, max, groups, dark, mode }: { t: Tally; max: number; groups: GroupKey[]; dark: boolean; mode: Mode }) {
    const colors = GROUP_COLOR[dark ? 'dark' : 'light'];
    const width = max > 0 ? (countOf(t, mode) / max) * 100 : 0;
    const segs = [
        ...groups.filter(g => (t.groups?.[g] ?? 0) > 0).map(g => ({ key: g, n: t.groups?.[g] ?? 0, color: colors[g] })),
        ...(mode === 'all' && t.total - t.resistant > 0 ? [{ key: 'S', n: t.total - t.resistant, color: SUSCEPTIBLE[dark ? 'dark' : 'light'] }] : []),
    ];
    return (
        <div className="flex h-3.5 gap-0.5" style={{ width: `${Math.max(width, 0.5)}%` }}>
            {segs.map((s, i) => (
                <span key={s.key} className={`h-full ${i === segs.length - 1 ? 'rounded-r' : ''}`}
                    style={{ flexGrow: s.n, flexBasis: 0, background: s.color, minWidth: 2 }} />
            ))}
        </div>
    );
}

/** กล่องคำอธิบายของแท่ง: จำนวนแต่ละกลุ่มดื้อยา */
const tallyTip = (title: React.ReactNode, t: Tally, groups: GroupKey[], extra?: string) => (
    <div className="text-xs">
        <div className="mb-1 font-semibold">{title}</div>
        <div>ทั้งหมด {t.total} · ดื้อยา {t.resistant} ({fmtPct(share(t.resistant, t.total))}){extra ? ` · ${extra}` : ''}</div>
        {groups.filter(g => (t.groups?.[g] ?? 0) > 0).map(g => <div key={g}>{GROUP_LABEL[g]} ({GROUP_HINT[g]}): {t.groups?.[g]}</div>)}
    </div>
);

/**
 * เชื้อที่พบตามสิ่งส่งตรวจ → เชื้อ → หน่วยงานที่ส่งตรวจ (หอผู้ป่วย/คลินิก)
 *   ซ้าย: สิ่งส่งตรวจ (หรือทุกสิ่งส่งตรวจ) พร้อมสัดส่วนดื้อยา — กดเลือก
 *   ขวา: เชื้อที่พบในสิ่งส่งตรวจที่เลือก แท่งซ้อนตามกลุ่มดื้อยา — กดเลือกเชื้อ
 *   ล่าง: แยกตามหน่วยงาน — เลือกเชื้อแล้ว = แท่งรายหน่วยงาน · ยังไม่เลือก = ตารางความร้อน หน่วยงาน × เชื้อ
 * นับทุกเชื้อที่เพาะขึ้น (ไม่ใช่เฉพาะดื้อยา) เพื่อให้เห็นว่าเชื้อดื้อยาเป็นสัดส่วนเท่าไรของสิ่งที่พบจริง
 */
export default function SpecimenOrganisms({ period }: { period: IcPeriod }) {
    const router = useRouter();
    const { resolved } = useThemeMode();
    const dark = resolved === 'dark';
    const key = periodKey(period);
    const [result, setResult] = useState<{ key: string; data: Data | null; error: string } | null>(null);
    const [picked, setPicked] = useState<string | null>(null);
    const [pickedOrg, setPickedOrg] = useState<string | null>(null);
    const [mode, setMode] = useState<Mode>('all');
    const [view, setView] = useState<'chart' | 'table'>('chart');
    const [showAllSpecs, setShowAllSpecs] = useState(false);
    const [showAllUnits, setShowAllUnits] = useState(false);

    useEffect(() => {
        let stale = false;
        axios.get('/api/v1/ic/specimen-organisms', { headers: getAuthHeaders(), params: periodParams(period) })
            .then(res => { if (!stale) setResult({ key, data: res.data.data as Data, error: '' }); })
            .catch(err => {
                if (stale) return;
                if (axios.isAxiosError(err) && err.response?.status === 401) { router.push('/'); return; }
                const msg = axios.isAxiosError(err) && err.response?.status === 400 ? String(err.response.data?.message ?? '') : '';
                setResult({ key, data: null, error: msg || 'โหลดข้อมูลเชื้อตามสิ่งส่งตรวจไม่สำเร็จ' });
            });
        return () => { stale = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- key แทน period ทั้งก้อน
    }, [key, router]);

    const loading = result?.key !== key;
    const data = result?.data ?? null;
    const colors = GROUP_COLOR[dark ? 'dark' : 'light'];

    /* โหมด "เฉพาะดื้อยา" ซ่อนสิ่งส่งตรวจ/เชื้อที่ไม่มีผลดื้อยา และเรียงตามจำนวนดื้อยา */
    const specs = useMemo(() => {
        const list = data?.specimens ?? [];
        return mode === 'all' ? list : list.filter(s => s.resistant > 0).sort((a, b) => b.resistant - a.resistant);
    }, [data, mode]);
    /* ค่าเริ่มต้น = ทุกสิ่งส่งตรวจ */
    const sel = picked && picked !== ALL ? specs.find(s => s.specimen === picked) ?? null : null;
    const selLabel = sel ? sel.specimen : 'ทุกสิ่งส่งตรวจ';
    const allOrgs = useMemo(() => (sel ? sel.organisms : mergeOrganisms(data?.specimens ?? [])), [sel, data]);
    const orgs = useMemo(
        () => (mode === 'all' ? allOrgs : allOrgs.filter(o => o.resistant > 0).sort((a, b) => b.resistant - a.resistant)),
        [allOrgs, mode],
    );
    const selTally: Tally = sel ?? { total: data?.total ?? 0, resistant: data?.resistant ?? 0, groups: {} };
    const selCritical = sel ? sel.critical : specs.reduce((a, s) => a + s.critical, 0);
    /* เชื้อที่เลือกต้องมีในสิ่งส่งตรวจปัจจุบัน ไม่งั้นถือว่ายังไม่ได้เลือก */
    const org = pickedOrg ? orgs.find(o => o.organism === pickedOrg) ?? null : null;
    /* กลุ่มที่มีจริงในสิ่งส่งตรวจที่เลือก ตามลำดับคงที่ — สีผูกกับกลุ่ม ไม่ใช่ลำดับ */
    const groupsHere = useMemo(() => (data?.groups ?? []).filter(g => orgs.some(o => (o.groups?.[g] ?? 0) > 0)), [data, orgs]);

    /* ตารางความร้อน หน่วยงาน × เชื้อ (ยังไม่เลือกเชื้อ) */
    const heat = useMemo(() => {
        const cols = orgs.slice(0, HEAT_ORGS);
        const units = new Map<string, Tally & { cells: Map<string, number> }>();
        for (const o of orgs) for (const u of o.units) {
            if (mode === 'res' && u.resistant === 0) continue;
            if (!units.has(u.unit)) units.set(u.unit, { total: 0, resistant: 0, groups: {}, cells: new Map() });
            const row = units.get(u.unit)!;
            addTally(row, u);
            row.cells.set(o.organism, countOf(u, mode));
        }
        const rows = [...units.entries()].map(([unit, t]) => ({ unit, ...t })).sort((a, b) => countOf(b, mode) - countOf(a, mode));
        const max = Math.max(1, ...rows.slice(0, HEAT_UNITS).flatMap(r => cols.map(c => r.cells.get(c.organism) ?? 0)));
        return { cols, rows, max };
    }, [orgs, mode]);

    const orgColumns: ColumnsType<Org> = useMemo(() => [
        { title: 'เชื้อ', dataIndex: 'organism', key: 'o', fixed: 'left', width: 240, render: (v: string) => <i>{v}</i> },
        { title: 'ผลเชื้อ', dataIndex: 'total', key: 't', align: 'right', width: 80, sorter: (a, b) => a.total - b.total, defaultSortOrder: 'descend' },
        { title: 'ดื้อยา', key: 'r', align: 'right', width: 100, sorter: (a, b) => a.resistant - b.resistant, render: (_, o) => <>{o.resistant} <span className="text-xs text-slate-400">{fmtPct(share(o.resistant, o.total))}</span></> },
        { title: 'หน่วยงาน', key: 'u', align: 'right', width: 90, render: (_, o) => o.units.length },
        ...groupsHere.map(g => ({
            title: <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colors[g] }} />{GROUP_LABEL[g]}</span>,
            key: g, align: 'right' as const, width: 72, render: (_: unknown, o: Org) => o.groups?.[g] || '',
        })),
    ], [groupsHere, colors]);

    if (loading && !data) return <div className="h-96"><BlockSkeleton /></div>;
    if (result?.error && !data) return <Alert type="error" showIcon title={result.error} />;
    if (!data) return null;
    if (data.total === 0) return <Empty description="ไม่มีผลเพาะเชื้อในช่วงนี้" />;

    const shownSpecs = showAllSpecs ? specs : specs.slice(0, TOP_SPECIMENS);
    const specMax = Math.max(...specs.map(s => countOf(s, mode)), 1);
    const topOrgs = orgs.slice(0, TOP_ORGANISMS);
    const restOrgs = orgs.slice(TOP_ORGANISMS);
    const orgMax = Math.max(...topOrgs.map(o => countOf(o, mode)), 1);
    const toggleOrg = (name: string) => { setPickedOrg(cur => (cur === name ? null : name)); setShowAllUnits(false); };

    const unitRows = org ? (mode === 'all' ? org.units : org.units.filter(u => u.resistant > 0).sort((a, b) => b.resistant - a.resistant)) : [];
    const shownUnits = showAllUnits ? unitRows : unitRows.slice(0, TOP_UNITS);
    const unitMax = Math.max(...shownUnits.map(u => countOf(u, mode)), 1);

    const specButton = (id: string, label: string, t: Tally, sub: string, dot?: string, variants?: string[]) => {
        const on = (picked ?? ALL) === id || (id !== ALL && sel?.specimen === id);
        const isOn = id === ALL ? !sel : on;
        const n = countOf(t, mode);
        return (
            <li key={id}>
                <button type="button" aria-pressed={isOn} onClick={() => { setPicked(id); setShowAllUnits(false); }}
                    className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors ${isOn ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-gray-200 bg-white hover:border-teal-300'}`}>
                    <div className="flex items-center gap-2 text-sm">
                        {dot ? <i className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} aria-hidden /> : <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400" aria-hidden />}
                        <Tooltip title={variants && variants.length > 1 ? `รวม: ${variants.join(', ')}` : undefined}>
                            <span className="font-semibold text-gray-900">{label}</span>
                        </Tooltip>
                        <span className="ml-auto tabular-nums text-gray-700">{nf.format(n)}</span>
                        <span className="w-24 text-right text-xs tabular-nums text-gray-500">{sub}</span>
                    </div>
                    {/* แท่ง: ส่วนเข้ม = ดื้อยา ส่วนอ่อน = ไม่ดื้อ */}
                    {id !== ALL && (
                        <div className="mt-1.5 flex h-2 gap-0.5" style={{ width: `${Math.max((n / specMax) * 100, 1)}%` }} aria-hidden>
                            {t.resistant > 0 && <span className="h-full rounded-l" style={{ flexGrow: t.resistant, flexBasis: 0, background: dark ? '#e66767' : '#d03b3b', minWidth: 2 }} />}
                            {mode === 'all' && t.total - t.resistant > 0 && <span className="h-full rounded-r" style={{ flexGrow: t.total - t.resistant, flexBasis: 0, background: SUSCEPTIBLE[dark ? 'dark' : 'light'], minWidth: 2 }} />}
                        </div>
                    )}
                </button>
            </li>
        );
    };

    return (
        <div className={`flex flex-col gap-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span className="text-gray-600">
                    <b className="text-gray-900 tabular-nums">{nf.format(data.total)}</b> ผลเชื้อ ·
                    ดื้อยา <b className="text-gray-900 tabular-nums">{nf.format(data.resistant)}</b> ({fmtPct(share(data.resistant, data.total))})
                    · {beDay(data.start_date)} – {beDay(data.until_date)}
                </span>
                <span className="ml-auto flex flex-wrap gap-2">
                    <Segmented size="small" value={mode} onChange={v => setMode(v as Mode)}
                        options={[{ value: 'all', label: 'ทุกเชื้อที่พบ' }, { value: 'res', label: 'เฉพาะดื้อยา' }]} />
                    <Segmented size="small" value={view} onChange={v => setView(v as 'chart' | 'table')}
                        options={[{ value: 'chart', label: 'กราฟ' }, { value: 'table', label: 'ตาราง' }]} />
                </span>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
                {/* สิ่งส่งตรวจ */}
                <div className="xl:col-span-2">
                    <h3 className="m-0 mb-2 text-xs font-semibold text-slate-500">1. สิ่งส่งตรวจ</h3>
                    <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="สิ่งส่งตรวจ">
                        {specButton(ALL, 'ทุกสิ่งส่งตรวจ', { total: data.total, resistant: data.resistant, groups: {} },
                            mode === 'all' ? `ดื้อยา ${fmtPct(share(data.resistant, data.total))}` : `${specs.length} ชนิด`)}
                        {shownSpecs.map(s => specButton(s.specimen, s.specimen, s,
                            mode === 'all' ? `ดื้อยา ${fmtPct(share(s.resistant, s.total))}` : `${s.organisms.filter(o => o.resistant > 0).length} ชนิดเชื้อ`,
                            specimenTone(s.specimen).dot, s.variants))}
                    </ul>
                    {specs.length > TOP_SPECIMENS && (
                        <button type="button" onClick={() => setShowAllSpecs(v => !v)} className="mt-1.5 cursor-pointer text-xs text-teal-700 hover:underline">
                            {showAllSpecs ? 'แสดงน้อยลง' : `แสดงอีก ${specs.length - TOP_SPECIMENS} ชนิด (${nf.format(specs.slice(TOP_SPECIMENS).reduce((a, s) => a + countOf(s, mode), 0))} ผลเชื้อ)`}
                        </button>
                    )}
                    <p className="mb-0 mt-2 flex items-center gap-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: dark ? '#e66767' : '#d03b3b' }} />ดื้อยา</span>
                        {mode === 'all' && <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-3 rounded-sm" style={{ background: SUSCEPTIBLE[dark ? 'dark' : 'light'] }} />ไม่ดื้อยา/ไม่จัดกลุ่ม</span>}
                    </p>
                </div>

                {/* เชื้อในสิ่งส่งตรวจที่เลือก */}
                <div className="xl:col-span-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                        <h3 className="m-0 text-xs font-semibold text-slate-500">
                            2. เชื้อที่พบใน <span className="text-sm text-gray-900">{selLabel}</span>
                            <span className="ml-2 font-normal">
                                {nf.format(countOf(selTally, mode))} ผลเชื้อ · {orgs.length} ชนิด
                                {selCritical > 0 && <> · <b className="text-red-600">ต้องแยก {nf.format(selCritical)}</b></>}
                            </span>
                        </h3>
                        <Select
                            size="small" allowClear showSearch placeholder="ค้นหา/เลือกเชื้อ" optionFilterProp="label"
                            value={org?.organism ?? null} onChange={v => { setPickedOrg(v ?? null); setShowAllUnits(false); }}
                            className="ml-auto w-full! sm:w-64!" aria-label="เลือกเชื้อ"
                            options={orgs.map(o => ({ value: o.organism, label: `${o.organism} (${countOf(o, mode)})` }))}
                        />
                    </div>
                    {view === 'table' ? (
                        <Table size="small" rowKey="organism" dataSource={orgs} columns={orgColumns}
                            onRow={o => ({ onClick: () => toggleOrg(o.organism), className: `cursor-pointer ${org?.organism === o.organism ? 'bg-teal-50' : ''}` })}
                            pagination={{ pageSize: 12, size: 'small', hideOnSinglePage: true }} scroll={{ x: 'max-content' }} />
                    ) : (
                        <>
                            <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="เชื้อ (กดเพื่อดูแยกตามหน่วยงาน)">
                                {topOrgs.map(o => {
                                    const on = org?.organism === o.organism;
                                    return (
                                        <li key={o.organism}>
                                            <Tooltip placement="topLeft" title={tallyTip(<i>{o.organism}</i>, o, data.groups, `${o.units.length} หน่วยงาน`)}>
                                                {/* จอแคบ: ชื่อ + ตัวเลขบรรทัดแรก แท่งเต็มกว้างบรรทัดสอง · จอกว้าง: ชื่อ | แท่ง | ตัวเลข */}
                                                <button type="button" aria-pressed={on} onClick={() => toggleOrg(o.organism)}
                                                    className={`grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded border px-1.5 py-1 text-left sm:grid-cols-[minmax(0,16rem)_1fr_auto] ${on ? 'border-teal-600 bg-teal-50' : 'border-transparent hover:bg-gray-50'}`}>
                                                    <i className={`truncate text-xs ${on ? 'font-semibold text-teal-800' : 'text-gray-800'}`}>{o.organism}</i>
                                                    <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                                                        <StackBar t={o} max={orgMax} groups={data.groups} dark={dark} mode={mode} />
                                                    </div>
                                                    <span className="w-20 text-right text-xs tabular-nums text-gray-700 sm:col-start-3">
                                                        {countOf(o, mode)}
                                                        {mode === 'all' && o.resistant > 0 && <span className="text-slate-400"> · {fmtPct(share(o.resistant, o.total))}</span>}
                                                    </span>
                                                </button>
                                            </Tooltip>
                                        </li>
                                    );
                                })}
                            </ul>
                            {restOrgs.length > 0 && (
                                <p className="mb-0 mt-1.5 text-xs text-slate-500">
                                    อีก {restOrgs.length} ชนิด รวม {nf.format(restOrgs.reduce((a, o) => a + countOf(o, mode), 0))} ผลเชื้อ — ค้นหาจากช่องเลือกเชื้อ หรือดูครบในมุมมอง “ตาราง”
                                </p>
                            )}
                            {orgs.length === 0 && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีเชื้อดื้อยาในสิ่งส่งตรวจนี้" />}
                            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                                {groupsHere.map(g => (
                                    <span key={g} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colors[g] }} />{GROUP_LABEL[g]}</span>
                                ))}
                                {mode === 'all' && <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SUSCEPTIBLE[dark ? 'dark' : 'light'] }} />ไม่ดื้อยา/ไม่จัดกลุ่ม</span>}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* 3. แยกตามหน่วยงานที่ส่งตรวจ */}
            <section className="rounded-lg border border-gray-200 bg-white p-3" aria-label="แยกตามหน่วยงานที่ส่งตรวจ">
                {org ? (
                    <>
                        <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <h3 className="m-0 text-xs font-semibold text-slate-500">
                                3. <i className="text-sm text-gray-900">{org.organism}</i> ใน {selLabel} — แยกตามหอผู้ป่วย/หน่วยงานที่ส่งตรวจ
                            </h3>
                            <span className="text-xs text-slate-500">{nf.format(countOf(org, mode))} ผลเชื้อ จาก {unitRows.length} หน่วยงาน</span>
                            <button type="button" onClick={() => setPickedOrg(null)} className="ml-auto cursor-pointer text-xs text-teal-700 hover:underline">← ดูทุกเชื้อ (ตารางหน่วยงาน × เชื้อ)</button>
                        </div>
                        <ul className="m-0 flex list-none flex-col gap-1 p-0">
                            {shownUnits.map(u => (
                                <li key={u.unit}>
                                    <Tooltip placement="topLeft" title={tallyTip(u.unit, u, data.groups, `${pctOf(countOf(u, mode), countOf(org, mode))} ของเชื้อนี้`)}>
                                        <div className="grid cursor-default grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded px-1.5 py-1 hover:bg-gray-50 sm:grid-cols-[minmax(0,16rem)_1fr_auto]">
                                            <span className="truncate text-xs text-gray-800">{u.unit}</span>
                                            <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                                                <StackBar t={u} max={unitMax} groups={data.groups} dark={dark} mode={mode} />
                                            </div>
                                            <span className="w-28 text-right text-xs tabular-nums text-gray-700 sm:col-start-3">
                                                {countOf(u, mode)} <span className="text-slate-400">· {pctOf(countOf(u, mode), countOf(org, mode))}</span>
                                            </span>
                                        </div>
                                    </Tooltip>
                                </li>
                            ))}
                        </ul>
                        {unitRows.length > TOP_UNITS && (
                            <button type="button" onClick={() => setShowAllUnits(v => !v)} className="mt-1.5 cursor-pointer text-xs text-teal-700 hover:underline">
                                {showAllUnits ? 'แสดงน้อยลง' : `แสดงอีก ${unitRows.length - TOP_UNITS} หน่วยงาน`}
                            </button>
                        )}
                        <p className="mb-0 mt-2 text-[11px] text-slate-500">% = สัดส่วนของ {org.organism} ใน {selLabel} ที่มาจากหน่วยงานนั้น · ชี้ที่แท่งเพื่อดูกลุ่มดื้อยา</p>
                    </>
                ) : (
                    <>
                        <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <h3 className="m-0 text-xs font-semibold text-slate-500">3. หอผู้ป่วย/หน่วยงานที่ส่งตรวจ × เชื้อ ใน <span className="text-sm text-gray-900">{selLabel}</span></h3>
                            <span className="text-xs text-slate-500">{HEAT_UNITS} หน่วยงานและ {HEAT_ORGS} เชื้อที่พบมากสุด · กดชื่อเชื้อ (หัวคอลัมน์) เพื่อดูแยกครบทุกหน่วยงาน</span>
                        </div>
                        {heat.rows.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีข้อมูล" /> : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-180 border-separate border-spacing-0.5 text-xs">
                                    <thead>
                                        <tr>
                                            <th className="sticky left-0 z-1 bg-white p-1 text-left font-semibold text-slate-600">หน่วยงาน</th>
                                            <th className="p-1 text-right font-semibold text-slate-600">รวม</th>
                                            {heat.cols.map(c => (
                                                <th key={c.organism} className="max-w-28 p-1 align-bottom font-normal">
                                                    <button type="button" onClick={() => toggleOrg(c.organism)} title={c.organism}
                                                        className="line-clamp-2 cursor-pointer text-left text-[11px] italic leading-tight text-teal-800 hover:underline">{c.organism}</button>
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {heat.rows.slice(0, HEAT_UNITS).map(r => (
                                            <tr key={r.unit}>
                                                <th scope="row" className="sticky left-0 z-1 max-w-56 truncate bg-white p-1 text-left font-normal text-gray-800">{r.unit}</th>
                                                <td className="p-1 text-right tabular-nums text-gray-700">
                                                    {countOf(r, mode)}
                                                    {mode === 'all' && r.resistant > 0 && <span className="text-slate-400"> · {fmtPct(share(r.resistant, r.total))}</span>}
                                                </td>
                                                {heat.cols.map(c => {
                                                    const v = r.cells.get(c.organism) ?? 0;
                                                    const a = v > 0 ? 0.12 + 0.78 * (v / heat.max) : 0;
                                                    return (
                                                        <td key={c.organism} className="rounded p-1 text-center tabular-nums"
                                                            style={{ background: v ? `rgba(13,148,136,${a.toFixed(2)})` : undefined, color: a > 0.55 ? '#ffffff' : undefined }}
                                                            title={`${r.unit} · ${c.organism}: ${v}`}>
                                                            {v || <span className="text-slate-300">·</span>}
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {heat.rows.length > HEAT_UNITS && (
                                    <p className="mb-0 mt-1.5 text-xs text-slate-500">
                                        อีก {heat.rows.length - HEAT_UNITS} หน่วยงาน รวม {nf.format(heat.rows.slice(HEAT_UNITS).reduce((a, r) => a + countOf(r, mode), 0))} ผลเชื้อ
                                    </p>
                                )}
                            </div>
                        )}
                        <p className="mb-0 mt-2 text-[11px] text-slate-500">ช่องเข้ม = พบมาก · ตัวเลข = จำนวนผลเชื้อ{mode === 'res' ? 'ดื้อยา' : ''} · “รวม” = ทุกเชื้อของหน่วยงานนั้นใน {selLabel}</p>
                    </>
                )}
            </section>
        </div>
    );
}
