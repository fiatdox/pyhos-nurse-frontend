'use client';

import React, { useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Empty, Select, Switch, Table, Tag, Tooltip } from 'antd';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import { PiCalendarCheckBold, PiMagnifyingGlassBold } from 'react-icons/pi';
import {
    ANES, STEP, dateRange, findSlots, headers, roleName, tm, weekdayOf,
    type AnesType, type Booking, type Role, type Setup, type SlotHit,
} from './orLogic';

/** ช่องที่เลือกจากผลค้นหา → เปิดตารางจองวันนั้นพร้อมเลือกห้อง/เวลา/ประเภทเคสไว้ */
export interface Preset { id: number; date: string; room: number; s: number; e: number; caseId: number; anes: AnesType; surgeonId?: number }

interface Stat { case_type_id: number; n_actual: number; median_actual: number | null; n_booked: number; median_booked: number | null }
const MAX_DAYS = 28;
const DUR_OPTS = Array.from({ length: 16 }, (_, i) => (i + 1) * STEP).map(m => ({ value: m, label: m < 60 ? `${m} นาที` : `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}` }));
const roundUp = (m: number) => Math.max(STEP, Math.ceil(m / STEP) * STEP);

/**
 * หาเวลาจองที่ดีที่สุด: ไล่ทุกห้อง ทุกวัน ทุกช่อง 30 นาที ในเวลาเปิดห้อง
 * เอาเฉพาะช่องที่จองได้จริง (ห้องว่าง อุปกรณ์ครบ ไม่ทับบล็อกคนอื่น คนครบทุกตำแหน่ง)
 * แล้วเรียงให้ช่องที่ทำให้ห้องไม่เหลือช่องเศษ และใช้บล็อกของเจ้าของ ขึ้นก่อน
 */
export default function FindTab({ st, onPick }: { st: Setup; onPick: (p: Preset) => void }) {
    const [caseId, setCaseId] = useState<number | undefined>();
    const [anes, setAnes] = useState<AnesType | null>(null);
    const [dur, setDur] = useState<number | null>(null);
    const [surgeonId, setSurgeonId] = useState<number | undefined>();
    const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().add(1, 'day').startOf('day'), dayjs().add(14, 'day').startOf('day')]);
    const [weekend, setWeekend] = useState(false);
    const [stats, setStats] = useState<Stat[]>([]);
    const [busy, setBusy] = useState(false);
    const [hits, setHits] = useState<SlotHit[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/or/stats', { headers: headers() }).then(r => { if (alive) setStats(r.data.data ?? []); }).catch(() => { /* ไม่มีสถิติ = ใช้ค่าเริ่มต้น */ });
        return () => { alive = false; };
    }, []);

    const c = st.case_types.find(x => x.id === caseId);
    const stat = stats.find(x => x.case_type_id === caseId);
    /** ระยะเวลาแนะนำ: ค่ากลางเวลาจริง (≥3 เคส) → ค่ากลางที่จอง (≥3 เคส) → 2 ชม. */
    const suggest = stat?.n_actual && stat.n_actual >= 3 && stat.median_actual
        ? { m: roundUp(stat.median_actual), why: `ค่ากลางเวลาจริง ${Math.round(stat.median_actual)} นาที จาก ${stat.n_actual} เคส` }
        : stat?.n_booked && stat.n_booked >= 3 && stat.median_booked
            ? { m: roundUp(stat.median_booked), why: `ค่ากลางเวลาที่จอง จาก ${stat.n_booked} เคส (ยังมีเวลาจริงไม่พอ)` }
            : { m: 120, why: 'ยังไม่มีสถิติของประเภทเคสนี้ ใช้ 2 ชม.' };
    const duration = dur ?? suggest.m;
    const anesType: AnesType = anes ?? c?.anes_default ?? 'ga';
    const surgeons = st.staff.filter(x => x.role === 'surg');

    const search = async () => {
        if (!c) return;
        const [a, z] = range;
        const n = z.diff(a, 'day') + 1;
        if (n > MAX_DAYS) { setError(`ค้นได้ครั้งละไม่เกิน ${MAX_DAYS} วัน`); return; }
        setBusy(true); setError(null);
        try {
            const from = a.format('YYYY-MM-DD'), to = z.format('YYYY-MM-DD');
            const res = await axios.get('/api/v1/or/bookings', { params: { from, to }, headers: headers() });
            const all: Booking[] = res.data.data ?? [];
            const dates = dateRange(from, n).filter(d => d >= st.today && (weekend || ![0, 6].includes(weekdayOf(d))));
            setHits(findSlots(st, all, { caseId: c.id, anes: anesType, dur: duration, dates, surgeonId }).slice(0, 40));
        } catch (e) {
            setError((axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'โหลดการจองไม่สำเร็จ'); setHits(null);
        } finally { setBusy(false); }
    };

    const names = (h: SlotHit) => (Object.entries(h.asg) as [Role, number[]][]).filter(([, ids]) => ids.length)
        .map(([r, ids]) => `${roleName(r).replace(/ \(.*\)/, '')}: ${ids.map(id => st.staff.find(x => x.id === id)?.name ?? id).join(', ')}`).join(' · ');

    return (
        <div className="space-y-3">
            <div className="rounded-xl bg-white p-4 shadow-sm">
                <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="text-xs text-gray-500">ประเภทเคส *
                        <Select className="mt-0.5 w-full" placeholder="— เลือกประเภทเคส —" value={caseId} onChange={v => { setCaseId(v); setAnes(null); setDur(null); setHits(null); }}
                            options={st.case_types.map(x => ({ value: x.id, label: x.name }))} />
                    </label>
                    <label className="text-xs text-gray-500">ระยะเวลาผ่าตัด
                        <Select className="mt-0.5 w-full" value={duration} onChange={v => { setDur(v); setHits(null); }} options={DUR_OPTS} disabled={!c} />
                        {c && <span className="mt-0.5 block text-[11px] text-gray-400">{dur == null ? `แนะนำจาก${suggest.why}` : `ระบบแนะนำ ${suggest.m} นาที (${suggest.why})`}</span>}
                    </label>
                    <label className="text-xs text-gray-500">การระงับความรู้สึก
                        <Select className="mt-0.5 w-full" value={anesType} onChange={v => { setAnes(v); setHits(null); }} disabled={!c} options={ANES.map(a => ({ value: a.id, label: a.name }))} />
                    </label>
                    <label className="text-xs text-gray-500">ศัลยแพทย์ (ไม่บังคับ)
                        <Select className="mt-0.5 w-full" allowClear showSearch optionFilterProp="label" placeholder="ใครก็ได้ที่ว่าง" value={surgeonId}
                            onChange={v => { setSurgeonId(v); setHits(null); }} options={surgeons.map(x => ({ value: x.id, label: x.name }))} />
                    </label>
                    <label className="text-xs text-gray-500">ช่วงวันที่ (ไม่เกิน {MAX_DAYS} วัน)
                        <DatePicker.RangePicker className="mt-0.5 w-full" value={range} format="DD/MM/BBBB" allowClear={false}
                            disabledDate={d => d.isBefore(dayjs(st.today), 'day')}
                            onChange={v => { if (v?.[0] && v[1]) { setRange([v[0].startOf('day'), v[1].startOf('day')]); setHits(null); } }} />
                    </label>
                    <div className="flex items-end gap-3 pb-1">
                        <label className="flex items-center gap-2 text-sm"><Switch size="small" checked={weekend} onChange={v => { setWeekend(v); setHits(null); }} /> รวมเสาร์-อาทิตย์</label>
                        <Button type="primary" icon={<PiMagnifyingGlassBold />} disabled={!c} loading={busy} onClick={search} className="ml-auto">หาเวลาจอง</Button>
                    </div>
                </div>
                <p className="m-0 mt-3 text-xs text-gray-500">
                    ระบบตรวจทุกห้อง ทุกช่วง 30 นาที ในเวลาเปิดห้องสำหรับเคสนัด แสดงเฉพาะช่องที่จองได้จริง (ห้องว่าง อุปกรณ์ครบ ไม่ทับบล็อกคนอื่น และจัดคนครบทุกตำแหน่ง)
                    แล้วเรียงช่องที่ <b>ต่อจากเคสเดิมหรือชนพอดีเคสถัดไป</b> (ห้องไม่เหลือช่องเศษ) และ <b>อยู่ในบล็อกของแผนก/แพทย์นั้น</b> ขึ้นก่อน · คนที่ระบบจัดให้คือคนชั้นเดียวกับห้องและมีงานน้อยที่สุด
                </p>
            </div>

            {error && <Alert type="error" showIcon title={error} />}
            {hits && (
                <div className="rounded-xl bg-white p-4 shadow-sm">
                    <h3 className="m-0 mb-2 text-[15px] font-bold">ช่องที่แนะนำ{c ? ` · ${c.name} ${duration} นาที` : ''} <span className="text-sm font-normal text-gray-500">({hits.length} ช่อง เรียงจากเหมาะที่สุด)</span></h3>
                    {!hits.length ? (
                        <Empty description="ไม่มีช่องที่จองได้ในช่วงนี้ — ลองขยายช่วงวันที่ ลดระยะเวลา ไม่ระบุศัลยแพทย์ หรือรวมเสาร์-อาทิตย์" />
                    ) : (
                        <Table<SlotHit> size="small" rowKey={h => `${h.date}-${h.room.id}-${h.s}`} dataSource={hits} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 900 }}
                            columns={[
                                { title: 'ลำดับ', key: 'no', width: 56, align: 'center', render: (_v, _r, i) => i + 1 },
                                { title: 'วันที่', key: 'd', width: 150, render: (_v, h) => <b>{dayjs(h.date).locale('th').format('ddd D MMM BBBB')}</b> },
                                { title: 'ห้อง', key: 'r', width: 110, render: (_v, h) => `${h.room.name}${h.room.floor ? ` · ${h.room.floor}` : ''}` },
                                { title: 'เวลา', key: 't', width: 110, render: (_v, h) => <b>{tm(h.s)}–{tm(h.e)}</b> },
                                { title: 'ทำไมเหมาะ', key: 'why', render: (_v, h) => <span className="flex flex-wrap gap-1">{h.tags.map(t => <Tag key={t.text} color={t.good ? 'green' : 'orange'} className="m-0!">{t.text}</Tag>)}{!h.tags.length && <span className="text-xs text-gray-400">ช่องว่างกลางวัน</span>}</span> },
                                { title: 'ทีมที่ระบบจัดให้', key: 'team', width: 300, render: (_v, h) => <Tooltip title={names(h)}><span className="line-clamp-2 text-xs text-gray-600">{names(h)}</span></Tooltip> },
                                {
                                    title: '', key: 'go', width: 120, fixed: 'right',
                                    render: (_v, h) => <Button size="small" type="primary" icon={<PiCalendarCheckBold />}
                                        onClick={() => onPick({ id: Date.now(), date: h.date, room: h.room.id, s: h.s, e: h.e, caseId: c!.id, anes: anesType, surgeonId })}>จองช่องนี้</Button>,
                                },
                            ]} />
                    )}
                </div>
            )}
        </div>
    );
}
