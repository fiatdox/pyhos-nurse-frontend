'use client';

import React, { useMemo, useState } from 'react';
import { Button, Segmented, Table, Tag, Empty } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Section } from '../../../lib/dashboardKit';
import { useNarrow } from './charts';
import { RISK_LABEL, type Row } from './analytics';
import { IMPACT, LIKELIHOOD, LEVEL, levelOf, riskOf, type Level, type RiskCase } from './gaps';
import { PiArrowRightBold, PiWarningOctagonBold, PiWarningBold, PiInfoBold, PiCheckCircleBold, PiXBold } from 'react-icons/pi';

/**
 * Risk matrix สำหรับติดตามเคส: แถว = ความเสี่ยงทางคลินิก (F5) · คอลัมน์ = ช่องว่างการดูแลของเคส
 * สีบอกระดับ แต่ทุกช่องเขียนชื่อระดับกำกับเสมอ (ไม่สื่อด้วยสีอย่างเดียว) · กดช่องเพื่อกรองรายชื่อ
 */

/**
 * สีระดับแบบ risk matrix มาตรฐาน (แดง → ส้ม → เหลือง → เขียว) สีสด พื้นทึบ
 * fg = สีตัวอักษรบนพื้นทึบ (ขาวบนแดง/ส้ม/เขียว · น้ำตาลเข้มบนเหลือง ให้ตัวเลขอ่านชัด)
 * soft = พื้นจางของช่องที่ไม่มีเคส · ink = สีข้อความบนพื้นจาง
 */
const LEVEL_STYLE: Record<Level, { bg: string; deep: string; fg: string; soft: string; ink: string }> = {
    critical: { bg: '#ef4444', deep: '#b91c1c', fg: '#ffffff', soft: 'rgba(239,68,68,0.12)', ink: '#dc2626' },
    high: { bg: '#f97316', deep: '#c2410c', fg: '#ffffff', soft: 'rgba(249,115,22,0.12)', ink: '#ea580c' },
    medium: { bg: '#facc15', deep: '#ca8a04', fg: '#422006', soft: 'rgba(250,204,21,0.16)', ink: '#a16207' },
    low: { bg: '#22c55e', deep: '#15803d', fg: '#ffffff', soft: 'rgba(34,197,94,0.12)', ink: '#16a34a' },
};
const fill = (l: Level) => `linear-gradient(135deg, ${LEVEL_STYLE[l].bg} 0%, ${LEVEL_STYLE[l].deep} 100%)`;
const LEVEL_ICON: Record<Level, React.ComponentType<{ className?: string }>> = {
    critical: PiWarningOctagonBold, high: PiWarningBold, medium: PiInfoBold, low: PiCheckCircleBold,
};
const LEVELS: Level[] = ['critical', 'high', 'medium', 'low'];

export const LevelTag = ({ level }: { level: Level }) => {
    const Icon = LEVEL_ICON[level];
    return (
        <span className="inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap rounded-full px-2 py-0.5 shadow-sm"
            style={{ color: LEVEL_STYLE[level].fg, background: fill(level) }}>
            <Icon className="w-3.5 h-3.5" />{LEVEL[level].label}
        </span>
    );
};

const thDT = (s: string | null) => (s ? dayjs(s).format('DD/MM/BB HH:mm') : '-');

export default function RiskMatrix({ rows, onOpen }: { rows: Row[]; onOpen: (caseId: number) => void }) {
    const [scope, setScope] = useState<'open' | 'all'>('open');
    const [cell, setCell] = useState<{ li: number; im: number } | null>(null);
    const [level, setLevel] = useState<Level | null>(null);
    const narrow = useNarrow();

    const all = useMemo(() => rows.filter(r => r.status !== 'cancelled').map(riskOf), [rows]);
    const list = useMemo(() => all.filter(c => scope === 'all' || c.row.status === 'open'), [all, scope]);
    const grid = useMemo(() => {
        const g = LIKELIHOOD.map(() => IMPACT.map(() => 0));
        for (const c of list) g[c.li][c.im]++;
        return g;
    }, [list]);
    const byLevel = useMemo(() => Object.fromEntries(LEVELS.map(l => [l, list.filter(c => c.level === l).length])) as Record<Level, number>, [list]);

    const shown = useMemo(() => list
        .filter(c => (!cell || (c.li === cell.li && c.im === cell.im)) && (!level || c.level === level))
        .sort((a, b) => b.score - a.score || b.gaps.filter(g => g.urgent).length - a.gaps.filter(g => g.urgent).length
            || b.gaps.length - a.gaps.length || (a.row.arrive_at ?? '').localeCompare(b.row.arrive_at ?? '')), [list, cell, level]);

    const columns: ColumnsType<RiskCase> = [
        { title: 'ระดับ', key: 'lv', width: 96, render: (_, c) => <LevelTag level={c.level} /> },
        { title: 'เคส', key: 'id', width: 64, render: (_, c) => <span className="tabular-nums">#{c.row.case_id}</span> },
        { title: 'มาถึง', key: 'a', width: 118, render: (_, c) => <span className="tabular-nums whitespace-nowrap">{thDT(c.row.arrive_at)}</span> },
        { title: 'HN', key: 'hn', width: 100, render: (_, c) => <span className="tabular-nums">{c.row.hn}</span> },
        {
            title: 'ความเสี่ยง', key: 'r', width: 96,
            render: (_, c) => (c.row.risk_level ? RISK_LABEL[c.row.risk_level] ?? c.row.risk_level : <span className="text-gray-400">ยังไม่ประเมิน</span>),
        },
        {
            title: 'สิ่งที่ต้องตาม', key: 'g',
            render: (_, c) => !c.gaps.length ? <span className="text-gray-400 text-xs">ครบตามแนวทาง</span> : (
                <div className="flex flex-wrap gap-1">
                    {c.gaps.map(g => (
                        <Tag key={g.code} className="m-0! text-xs" color={g.urgent ? 'error' : 'default'}
                            icon={g.urgent ? <PiWarningOctagonBold className="inline mr-0.5 -mt-0.5" /> : undefined}>{g.label}</Tag>
                    ))}
                </div>
            ),
        },
        { title: 'สถานะ', key: 's', width: 80, render: (_, c) => (c.row.status === 'open' ? 'ติดตามอยู่' : 'ปิดแล้ว') },
        { title: '', key: 'go', width: 76, align: 'center', render: (_, c) => <Button size="small" icon={<PiArrowRightBold />} onClick={() => onOpen(c.row.case_id)}>เปิด</Button> },
    ];

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {LEVELS.map(l => {
                    const Icon = LEVEL_ICON[l];
                    const active = level === l;
                    const st = LEVEL_STYLE[l];
                    const dim = level !== null && !active;
                    return (
                        <button key={l} type="button" onClick={() => { setLevel(active ? null : l); setCell(null); }}
                            aria-pressed={active}
                            className={`relative overflow-hidden text-left rounded-2xl p-4 cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg ${active ? 'shadow-lg ring-4 ring-offset-2 dark:ring-offset-[#141414]' : 'shadow-md'} ${dim ? 'opacity-55' : ''}`}
                            style={{ background: fill(l), color: st.fg, ['--tw-ring-color' as string]: st.bg }}>
                            {/* ไอคอนจาง ๆ มุมขวา ให้การ์ดมีมิติ */}
                            <Icon className="absolute -right-3 -bottom-3 w-20 h-20 opacity-20" />
                            <div className="relative flex items-center gap-1.5 text-sm font-bold">
                                <Icon className="w-5 h-5" />{LEVEL[l].label}
                            </div>
                            <div className="relative text-4xl font-extrabold tabular-nums mt-1 leading-none">{byLevel[l]}</div>
                            <div className="relative text-xs font-medium mt-1.5 opacity-95">{LEVEL[l].action}</div>
                        </button>
                    );
                })}
            </div>

            <Section title="Risk matrix: ความเสี่ยงทางคลินิก × ช่องว่างการดูแล"
                hint="แถว = ระดับความเสี่ยงจาก F5 (ยังไม่ประเมินนับเท่าความเสี่ยงสูง) · คอลัมน์ = จำนวนเรื่องที่ยังขาดของเคส (มีเรื่องด่วน เช่น เกินกำหนด CAG/ตีบไม่มีแผน/ไม่มาตามนัด จัดไปช่องขวาสุด) · ตัวเลข = จำนวนเคส · กดช่องเพื่อกรองรายชื่อ"
                >
                <div className="mb-4">
                    <Segmented size="small" value={scope} onChange={v => { setScope(v as 'open' | 'all'); setCell(null); }}
                        options={[{ value: 'open', label: 'เคสที่ติดตามอยู่' }, { value: 'all', label: 'ทุกเคสในช่วง' }]} />
                </div>
                <div className="overflow-x-auto">
                    <div className="min-w-[320px]">
                        <div className="grid grid-cols-[4.5rem_repeat(4,minmax(0,1fr))] sm:grid-cols-[7.5rem_repeat(4,minmax(0,1fr))] gap-1 sm:gap-1.5">
                            <div className="text-[11px] text-gray-500 flex items-end pb-1 leading-tight">ความเสี่ยง ↓<br className="sm:hidden" /> ช่องว่าง →</div>
                            {IMPACT.map(c => <div key={c.key} className="text-[11px] sm:text-xs font-semibold text-gray-600 dark:text-gray-200 text-center pb-1 flex items-end justify-center leading-tight">{c.label}</div>)}
                            {LIKELIHOOD.map((l, li) => (
                                <React.Fragment key={l.key}>
                                    <div className="text-xs sm:text-sm font-bold flex items-center leading-tight">{l.label}</div>
                                    {IMPACT.map((c, im) => {
                                        const lv = levelOf(l.w * c.w);
                                        const n = grid[li][im];
                                        const active = cell?.li === li && cell?.im === im;
                                        return (
                                            <button key={c.key} type="button" disabled={!n}
                                                onClick={() => { setCell(active ? null : { li, im }); setLevel(null); }}
                                                aria-pressed={active}
                                                aria-label={`ความเสี่ยง${l.label} · ${c.label} · ระดับ${LEVEL[lv].label} · ${n} เคส`}
                                                className={`rounded-xl h-16 sm:h-20 flex flex-col items-center justify-center transition-all duration-200 ${n ? 'cursor-pointer shadow-md hover:scale-[1.04] hover:shadow-lg' : 'cursor-default'} ${active ? 'ring-4 ring-offset-2 dark:ring-offset-[#1f1f1f] scale-[1.04]' : ''}`}
                                                style={n ? { background: fill(lv), color: LEVEL_STYLE[lv].fg, ['--tw-ring-color' as string]: LEVEL_STYLE[lv].bg }
                                                    : { background: LEVEL_STYLE[lv].soft, color: LEVEL_STYLE[lv].ink }}>
                                                <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums leading-none ${n ? '' : 'opacity-40'}`}>{n}</span>
                                                <span className={`text-[11px] font-bold mt-1 ${n ? 'opacity-95' : 'opacity-70'}`}>{LEVEL[lv].label}</span>
                                            </button>
                                        );
                                    })}
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-gray-500">
                    {LEVELS.map(l => <span key={l} className="inline-flex items-center gap-1"><LevelTag level={l} /> {LEVEL[l].action}</span>)}
                </div>
            </Section>

            <Section title={cell ? `เคสในช่อง: ความเสี่ยง${LIKELIHOOD[cell.li].label} · ${IMPACT[cell.im].label}` : level ? `เคสระดับ${LEVEL[level].label}` : 'รายชื่อเคสเรียงตามลำดับที่ต้องตาม'}
                hint={`${shown.length} เคส · เรียงจากระดับสูง → เรื่องด่วน → จำนวนเรื่องที่ขาด → มาถึงก่อน · แท็กแดง = ต้องตามทันที`}
                extra={(cell || level) ? <Button size="small" icon={<PiXBold />} onClick={() => { setCell(null); setLevel(null); }}>ล้างตัวกรอง</Button> : undefined}>
                {narrow ? (
                    /* จอแคบ: การ์ดต่อเคส ให้เห็น "สิ่งที่ต้องตาม" โดยไม่ต้องเลื่อนข้าง */
                    !shown.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={scope === 'open' ? 'ไม่มีเคสที่ติดตามอยู่' : 'ไม่มีเคส'} /> : (
                        <ul className="space-y-2 list-none p-0 m-0">
                            {shown.map(c => (
                                <li key={c.row.case_id} className="rounded-xl border border-gray-200 dark:border-[#303030] p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <LevelTag level={c.level} />
                                            <span className="font-semibold tabular-nums">#{c.row.case_id}</span>
                                            <span className="text-xs text-gray-500 truncate">{c.row.risk_level ? `เสี่ยง${RISK_LABEL[c.row.risk_level] ?? ''}` : 'ยังไม่ประเมิน'}</span>
                                        </div>
                                        <Button size="small" icon={<PiArrowRightBold />} onClick={() => onOpen(c.row.case_id)}>เปิด</Button>
                                    </div>
                                    <div className="text-xs text-gray-500 tabular-nums mt-1">มาถึง {thDT(c.row.arrive_at)} · HN {c.row.hn} · {c.row.status === 'open' ? 'ติดตามอยู่' : 'ปิดแล้ว'}</div>
                                    <div className="flex flex-wrap gap-1 mt-2">
                                        {c.gaps.length ? c.gaps.map(g => (
                                            <Tag key={g.code} className="m-0! text-xs whitespace-normal" color={g.urgent ? 'error' : 'default'}>{g.urgent ? '! ' : ''}{g.label}</Tag>
                                        )) : <span className="text-xs text-gray-400">ครบตามแนวทาง</span>}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )
                ) : (
                    <Table<RiskCase> size="small" rowKey={c => c.row.case_id} columns={columns} dataSource={shown} scroll={{ x: 'max-content' }}
                        pagination={shown.length > 20 ? { pageSize: 20, size: 'small' } : false}
                        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={scope === 'open' ? 'ไม่มีเคสที่ติดตามอยู่' : 'ไม่มีเคส'} /> }} />
                )}
            </Section>
        </div>
    );
}
