'use client';

import React, { useMemo, useState } from 'react';
import { Button, Segmented, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Kpi, Section, STATUS, type Status } from '../../../lib/dashboardKit';
import { RISK_LABEL, type Row } from './analytics';
import { GAP_GROUP_LABEL, gapAnalysis, type GapGroup, type GapResult } from './gaps';
import type { Palette } from './charts';
import { PiArrowRightBold } from 'react-icons/pi';

/**
 * Gap analysis: ตัวชี้วัดแต่ละข้อ เป้า vs ผลจริง เรียงจากห่างเป้ามากที่สุด · กางแถวเพื่อดูเคสที่ไม่ผ่าน
 * ระดับ: ถึงเป้า = ดี · ห่าง ≤ 10 จุด = ควรดู · ห่าง > 10 จุด = ต้องแก้
 */

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);
const gapStatus = (g: GapResult): Status | null => g.gap === null ? null : g.gap <= 0 ? STATUS.good : g.gap <= 0.1 ? STATUS.warning : STATUS.critical;
const GROUP_COLOR: Record<GapGroup, string> = { time: 'blue', care: 'green', record: 'purple' };

export default function GapAnalysis({ rows, P, onOpen }: { rows: Row[]; P: Palette; onOpen: (caseId: number) => void }) {
    const [group, setGroup] = useState<'all' | GapGroup>('all');
    const live = useMemo(() => rows.filter(r => r.status !== 'cancelled'), [rows]);
    const byId = useMemo(() => new Map(live.map(r => [r.case_id, r])), [live]);
    const all = useMemo(() => gapAnalysis(live), [live]);
    const list = useMemo(() => all
        .filter(g => group === 'all' || g.group === group)
        .sort((a, b) => (a.gap === null ? 1 : 0) - (b.gap === null ? 1 : 0) || (b.gap ?? 0) - (a.gap ?? 0)), [all, group]);

    const measured = all.filter(g => g.gap !== null);
    const met = measured.filter(g => (g.gap ?? 0) <= 0).length;
    const near = measured.filter(g => (g.gap ?? 0) > 0 && (g.gap ?? 0) <= 0.1).length;
    const far = measured.filter(g => (g.gap ?? 0) > 0.1).length;
    const worst = list.find(g => g.gap !== null && g.gap > 0);

    const columns: ColumnsType<GapResult> = [
        {
            title: 'ตัวชี้วัด', key: 'l',
            render: (_, g) => (
                <div className="leading-tight min-w-52">
                    <div className="font-semibold">{g.label}</div>
                    <div className="text-[11px] text-gray-500">ตัวหาร: {g.base}</div>
                </div>
            ),
        },
        { title: 'กลุ่ม', key: 'g', width: 150, render: (_, g) => <Tag color={GROUP_COLOR[g.group]} className="m-0!">{GAP_GROUP_LABEL[g.group]}</Tag> },
        {
            title: 'ผลจริงเทียบเป้า', key: 'a', width: 240,
            render: (_, g) => (
                <div>
                    <div className="flex items-baseline justify-between text-xs">
                        <b className="tabular-nums text-sm">{pct(g.actual)}</b>
                        <span className="text-gray-500 tabular-nums">{g.n}/{g.d} · เป้า {pct(g.target)}</span>
                    </div>
                    {/* แถบผลจริง + ขีดเป้า */}
                    <div className="relative h-2 rounded-full mt-1" style={{ background: P.track }}
                        role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={g.actual === null ? 0 : Math.round(g.actual * 100)}
                        aria-label={`${g.label} ${pct(g.actual)} เป้า ${pct(g.target)}`}>
                        <div className="h-full rounded-full" style={{ width: `${(g.actual ?? 0) * 100}%`, background: P.s1 }} />
                        <div className="absolute -top-1 w-0.5 h-4 rounded" style={{ left: `calc(${g.target * 100}% - 1px)`, background: P.ink }} />
                    </div>
                </div>
            ),
        },
        {
            title: 'Gap', key: 'gap', width: 130, align: 'right',
            render: (_, g) => {
                const s = gapStatus(g);
                if (!s || g.gap === null) return <span className="text-gray-400 text-xs">ยังไม่มีเคส</span>;
                const Icon = s.icon;
                return (
                    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap tabular-nums" style={{ color: s.color }}>
                        <Icon className="w-4 h-4" />{g.gap <= 0 ? 'ถึงเป้า' : `ห่าง ${Math.round(g.gap * 100)} จุด`}
                    </span>
                );
            },
        },
        { title: 'ไม่ผ่าน', key: 'm', width: 76, align: 'right', render: (_, g) => <span className="tabular-nums">{g.missIds.length || '–'}</span> },
    ];

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Kpi label="ตัวชี้วัดที่วัดได้" value={`${measured.length}/${all.length}`} sub="ที่เหลือยังไม่มีเคสในตัวหาร" />
                <Kpi label="ถึงเป้า" value={String(met)} status={STATUS.good} sub="ผลจริง ≥ เป้า" />
                <Kpi label="ห่างเป้าเล็กน้อย" value={String(near)} status={near ? STATUS.warning : null} sub="ไม่เกิน 10 จุดร้อยละ" />
                <Kpi label="ห่างเป้ามาก" value={String(far)} status={far ? STATUS.critical : null}
                    sub={worst ? `มากสุด: ${worst.label}` : 'ไม่มี'} />
            </div>
            <Section title="Gap analysis: เป้าหมาย vs ผลจริง"
                hint="เรียงจากห่างเป้ามากที่สุด · ขีดดำบนแถบ = เป้า · เป้าเป็นค่าเริ่มต้นให้ทีมหัวใจยืนยัน (เวลา: ทันเป้า ≥ 90% · ยา/CAG ≥ 90–95% · การบันทึก 90–100%) · กดแถวเพื่อดูเคสที่ไม่ผ่าน"
                extra={<Segmented size="small" value={group} onChange={v => setGroup(v as 'all' | GapGroup)}
                    options={[{ value: 'all', label: 'ทั้งหมด' }, ...(Object.keys(GAP_GROUP_LABEL) as GapGroup[]).map(k => ({ value: k, label: GAP_GROUP_LABEL[k] }))]} />}>
                <Table<GapResult> size="small" rowKey="key" pagination={false} columns={columns} dataSource={list} scroll={{ x: 860 }}
                    rowClassName={g => (g.missIds.length ? 'cursor-pointer' : '')}
                    expandable={{
                        expandRowByClick: true,
                        rowExpandable: g => g.missIds.length > 0,
                        expandedRowRender: g => (
                            <div className="flex flex-wrap gap-2 whitespace-normal">
                                {g.missIds.map(id => byId.get(id)).filter((r): r is Row => !!r).map(r => (
                                    <Button key={r.case_id} size="small" onClick={() => onOpen(r.case_id)} icon={<PiArrowRightBold />} iconPlacement="end">
                                        <span className="tabular-nums">#{r.case_id} · HN {r.hn} · {dayjs(r.visit_date).format('DD/MM/BB')}{r.risk_level ? ` · ${RISK_LABEL[r.risk_level] ?? ''}` : ''}</span>
                                    </Button>
                                ))}
                            </div>
                        ),
                    }} />
            </Section>
        </div>
    );
}
