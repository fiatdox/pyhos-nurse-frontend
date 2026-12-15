'use client';

import React, { useMemo, useState } from 'react';
import { Button, Popconfirm, Segmented, Switch, Tag, Tooltip, message } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import { PiLockOpenBold } from 'react-icons/pi';
import {
    MIN_GAP, bottleneck, dateRange, headers, roleDay, roleName, roomDay, tm, weekdayOf,
    type Booking, type RoomDay, type Setup,
} from './orLogic';

const hr = (m: number) => { const h = m / 60; return `${Number.isInteger(h) ? h : h.toFixed(1)} ชม.`; };
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** % ใช้ห้อง: ต่ำ = เสียโอกาส (แดง) · กลาง = ยังเติมได้ (เหลือง) · สูง = เต็มประสิทธิภาพ (เขียว) */
const utilTone = (u: number) => (u >= 0.85 ? 'bg-emerald-50 text-emerald-800' : u >= 0.6 ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-800');
const barTone = (u: number) => (u >= 0.85 ? 'bg-emerald-500' : u >= 0.6 ? 'bg-amber-500' : 'bg-red-400');
/** % ใช้คน: เกิน 90% = ตึง (เสี่ยงล้า/ไม่มีคนสำรอง) */
const staffTone = (u: number) => (u > 0.9 ? 'text-red-700' : u >= 0.6 ? 'text-emerald-700' : 'text-amber-700');

function Kpi({ label, value, sub, tone = '' }: { label: string; value: string; sub?: string; tone?: string }) {
    return (
        <div className="min-w-40 flex-1 rounded-xl bg-white px-4 py-3 shadow-sm">
            <div className="text-xs text-gray-500">{label}</div>
            <div className={`text-2xl font-bold ${tone}`}>{value}</div>
            {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
        </div>
    );
}

/**
 * แผนล่วงหน้า: ห้อง × วัน
 * ต่อช่อง = % ใช้ห้องในเวลาเปิดห้องสำหรับเคสนัด · ชั่วโมงที่ยังรับเคสได้ · ช่องเศษที่สั้นเกินจะรับเคส · บล็อกที่ยังไม่ถูกใช้
 * แถวล่าง = % ใช้ห้องรวม และตำแหน่งที่เป็นคอขวดของวัน
 */
export default function PlanTab({ st, from, days, setDays, bookings, canManage, reload, openDay }: {
    st: Setup; from: string; days: number; setDays: (n: number) => void; bookings: Booking[];
    canManage: boolean; reload: () => void; openDay: (d: string) => void;
}) {
    const [weekend, setWeekend] = useState(false);
    const dates = useMemo(() => dateRange(from, days).filter(d => weekend || ![0, 6].includes(weekdayOf(d))), [from, days, weekend]);
    const rooms = st.rooms.filter(r => r.status === 'active');
    const byDate = useMemo(() => {
        const m: Record<string, Booking[]> = {};
        bookings.forEach(b => { (m[b.op_date] = m[b.op_date] ?? []).push(b); });
        return m;
    }, [bookings]);
    const grid = useMemo(() => {
        const g: Record<string, Record<number, RoomDay>> = {};
        dates.forEach(d => { g[d] = {}; rooms.forEach(r => { g[d][r.id] = roomDay(st, r, d, byDate[d] ?? []); }); });
        return g;
    }, [dates, rooms, st, byDate]);

    /* ภาพรวมทั้งช่วง */
    const cells = dates.flatMap(d => rooms.map(r => grid[d][r.id]));
    const sum = (f: (x: RoomDay) => number) => cells.reduce((t, x) => t + f(x), 0);
    const open = sum(x => x.open), booked = sum(x => x.booked), usable = sum(x => x.usable), frag = sum(x => x.frag);
    const unusedBlock = sum(x => x.held.reduce((t, h) => t + h.unused, 0));
    const past = dates.filter(d => d <= st.today).flatMap(d => rooms.map(r => grid[d][r.id]));
    const doneN = past.reduce((t, x) => t + x.done, 0), actual = past.reduce((t, x) => t + x.actual, 0), overrun = past.reduce((t, x) => t + x.overrun, 0);
    const pastOpen = past.reduce((t, x) => t + x.open, 0);
    const roles = dates.map(d => roleDay(st, d, byDate[d] ?? []));
    const staffSupply = roles.flat().reduce((t, r) => t + r.supply, 0), staffUsed = roles.flat().reduce((t, r) => t + r.used, 0);

    const release = async (blockId: number, date: string) => {
        try { await axios.post(`/api/v1/or/blocks/${blockId}/release`, { date, on: true }, { headers: headers() }); message.success('ปล่อยบล็อกแล้ว ทุกคนจองช่วงนี้ได้'); reload(); }
        catch (e) { message.error((axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'ปล่อยบล็อกไม่สำเร็จ'); }
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <Segmented value={days} onChange={v => setDays(Number(v))} options={[{ value: 7, label: '7 วัน' }, { value: 14, label: '14 วัน' }, { value: 28, label: '28 วัน' }]} />
                <label className="flex items-center gap-2 text-sm"><Switch size="small" checked={weekend} onChange={setWeekend} /> รวมเสาร์-อาทิตย์</label>
                <span className="text-xs text-gray-500">นับเฉพาะเวลาเปิดห้องสำหรับเคสนัด (ตั้งได้ที่ “ตั้งค่าห้อง/อุปกรณ์”) · ช่องว่างสั้นกว่า {MIN_GAP} นาที = ช่องเศษ · กดช่องเพื่อไปจองวันนั้น</span>
            </div>

            <div className="flex flex-wrap gap-3">
                <Kpi label="ใช้ห้อง (ตามแผน)" value={open ? pct(booked / open) : '–'} sub={`จองแล้ว ${hr(booked)} จาก ${hr(open)}`} tone={open ? (booked / open >= 0.85 ? 'text-emerald-700' : booked / open >= 0.6 ? 'text-amber-700' : 'text-red-700') : ''} />
                <Kpi label="ยังรับเคสได้อีก" value={hr(usable)} sub={`ช่องว่างที่ยาวพอ (≥ ${MIN_GAP} นาที)`} />
                <Kpi label="ช่องเศษ" value={hr(frag)} sub="ว่างแต่สั้นเกินจะรับเคส — เลื่อนเคสให้ชิดกัน" tone={frag ? 'text-amber-700' : ''} />
                <Kpi label="บล็อกที่ยังไม่ถูกใช้" value={hr(unusedBlock)} sub="กันไว้ให้แผนก/แพทย์ แต่ยังไม่มีเคส — พิจารณาปล่อยคืน" tone={unusedBlock ? 'text-violet-700' : ''} />
                <Kpi label="ใช้คน (ชั่วโมงเวร)" value={staffSupply ? pct(staffUsed / staffSupply) : '–'} sub={`จัดเข้าเคส ${hr(staffUsed)} จากเวร ${hr(staffSupply)}`} />
                <Kpi label="ใช้ห้องจริง (วันที่ผ่านมา)" value={doneN ? pct(actual / (pastOpen || 1)) : '–'} sub={doneN ? `บันทึกเวลาจริง ${doneN} เคส · เกินเวลารวม ${overrun} นาที` : 'ยังไม่มีเคสที่บันทึกเวลาจริง'} />
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="w-full border-collapse text-sm">
                    <thead>
                        <tr className="border-b border-gray-200 text-xs text-gray-500">
                            <th className="sticky left-0 z-2 min-w-40 bg-white px-3 py-2 text-left font-medium">ห้อง / วัน</th>
                            {dates.map(d => (
                                <th key={d} className={`min-w-36 px-2 py-2 text-left font-medium ${d === st.today ? 'bg-teal-50 text-teal-800' : ''}`}>
                                    {dayjs(d).locale('th').format('ddd D MMM')}{d === st.today ? ' · วันนี้' : ''}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rooms.map(r => (
                            <tr key={r.id} className="border-b border-gray-100">
                                <td className="sticky left-0 z-1 bg-white px-3 py-2 align-top">
                                    <b>{r.name}</b>{r.floor ? <span className="text-gray-500"> · {r.floor}</span> : null}
                                    <div className="text-[11px] text-gray-500">เปิดรับเคสนัด {tm(r.open_min)}–{tm(r.close_min)}</div>
                                </td>
                                {dates.map(d => {
                                    const x = grid[d][r.id];
                                    return (
                                        <td key={d} className="p-1 align-top">
                                            <div role="button" tabIndex={0} onClick={() => openDay(d)} onKeyDown={e => { if (e.key === 'Enter') openDay(d); }}
                                                className={`cursor-pointer rounded-lg p-2 hover:ring-2 hover:ring-teal-500 ${utilTone(x.util)}`}>
                                                <div className="flex items-baseline justify-between">
                                                    <b className="text-base">{pct(x.util)}</b>
                                                    <span className="text-[11px]">{hr(x.booked)}</span>
                                                </div>
                                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10"><div className={`h-full ${barTone(x.util)}`} style={{ width: `${Math.min(100, x.util * 100)}%` }} /></div>
                                                <div className="mt-1 text-[11px]">
                                                    {x.usable ? <>รับเคสได้อีก <b>{hr(x.usable)}</b></> : 'เต็ม'}
                                                    {x.frag ? <span className="text-amber-800"> · เศษ {x.frag} นาที</span> : null}
                                                </div>
                                                {x.done > 0 && <div className="text-[11px] text-gray-600">จริง {hr(x.actual)}{x.overrun ? <span className="text-red-700"> · เกิน {x.overrun} นาที</span> : null}</div>}
                                                {x.held.map(h => (
                                                    <div key={h.block.id} className="mt-1 flex items-center gap-1" onClick={e => e.stopPropagation()}>
                                                        <Tooltip title={`บล็อก ${h.block.owner_name} ${tm(h.block.start_min)}–${tm(h.block.end_min)} · ยังว่าง ${h.unused} นาที`}>
                                                            <Tag color="purple" className="m-0! whitespace-normal! text-[11px]!">{h.block.owner_name}{h.unused ? ` ว่าง ${hr(h.unused)}` : ' ใช้เต็ม'}</Tag>
                                                        </Tooltip>
                                                        {canManage && h.unused > 0 && (
                                                            <Popconfirm title="ปล่อยบล็อกนี้ให้ทุกคนจอง?" description={`${dayjs(d).locale('th').format('D MMM BBBB')} · ${h.block.owner_name}`} okText="ปล่อยบล็อก" cancelText="ไม่" onConfirm={() => release(h.block.id, d)}>
                                                                <Button size="small" type="text" aria-label="ปล่อยบล็อก" icon={<PiLockOpenBold />} />
                                                            </Popconfirm>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                        {!rooms.length && <tr><td colSpan={dates.length + 1} className="p-5 text-gray-500">ยังไม่มีห้องที่เปิดใช้งาน</td></tr>}
                    </tbody>
                    <tfoot>
                        <tr className="border-t-2 border-gray-200 text-xs">
                            <td className="sticky left-0 z-1 bg-white px-3 py-2 font-semibold">ใช้ห้องรวม</td>
                            {dates.map(d => {
                                const o = rooms.reduce((t, r) => t + grid[d][r.id].open, 0), b = rooms.reduce((t, r) => t + grid[d][r.id].booked, 0);
                                return <td key={d} className="px-2 py-2 font-bold">{o ? pct(b / o) : '–'} <span className="font-normal text-gray-500">({hr(o - b)} ว่าง)</span></td>;
                            })}
                        </tr>
                        <tr className="text-xs">
                            <td className="sticky left-0 z-1 bg-white px-3 py-2 font-semibold">คอขวดกำลังคน</td>
                            {dates.map((d, i) => {
                                const bn = bottleneck(roles[i]);
                                const noShift = roles[i].length === 0;
                                return (
                                    <td key={d} className="px-2 py-2">
                                        {noShift ? <span className="text-gray-400">ไม่มีคนเข้าเวร</span>
                                            : bn ? <Tooltip title={roles[i].map(r => `${roleName(r.role)} ${pct(r.util)} (${r.onDuty} คน)`).join(' · ')}>
                                                <span className={staffTone(bn.util)}><b>{roleName(bn.role).replace(/ \(.*\)/, '')}</b> {pct(bn.util)}</span>
                                            </Tooltip>
                                                : <span className="text-gray-400">ยังไม่มีเคส</span>}
                                    </td>
                                );
                            })}
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
}
