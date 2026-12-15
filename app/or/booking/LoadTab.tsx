'use client';

import React, { useMemo, useState } from 'react';
import { Segmented, Select, Switch, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { ROLES, dateRange, roleDay, roleName, weekdayOf, type Booking, type Role, type Setup, type Staff } from './orLogic';

const hr = (m: number) => { const h = m / 60; return Number.isInteger(h) ? `${h}` : h.toFixed(1); };
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** เกิน 90% = ตึงเกิน (ล้า/ไม่มีคนสำรอง) · 60–90% = ใช้คนคุ้ม · ต่ำกว่า 30% = ว่างมาก */
const tone = (u: number) => (u > 0.9 ? 'bg-red-100 text-red-800' : u >= 0.6 ? 'bg-emerald-100 text-emerald-800' : u >= 0.3 ? 'bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-500');
type Sort = 'role' | 'low' | 'high';

const cellOf = (sf: Staff, d: string, byDate: Record<string, Booking[]>) => {
    const leave = sf.leave.includes(d);
    const mine = (byDate[d] ?? []).filter(b => b.staff_ids.includes(sf.id));
    const used = mine.reduce((t, b) => t + b.end_min - b.start_min, 0);
    const shift = sf.shift_end - sf.shift_start;
    return { leave, used, shift, n: mine.length, util: !leave && shift ? used / shift : 0 };
};

/**
 * ภาระงานบุคลากร: ต่อคน ต่อวัน = ชั่วโมงที่ถูกจัดเข้าเคส / ชั่วโมงเวร
 * ตารางบนเป็นรายตำแหน่ง (เห็นคอขวดของแต่ละวัน) · ตารางล่างเป็นรายคน (เห็นคนงานล้น/คนว่างเพื่อเกลี่ย)
 */
export default function LoadTab({ st, from, days, setDays, bookings, openDay }: {
    st: Setup; from: string; days: number; setDays: (n: number) => void; bookings: Booking[]; openDay: (d: string) => void;
}) {
    const [weekend, setWeekend] = useState(false);
    const [role, setRole] = useState<Role | undefined>();
    const [sort, setSort] = useState<Sort>('role');
    const dates = useMemo(() => dateRange(from, days).filter(d => weekend || ![0, 6].includes(weekdayOf(d))), [from, days, weekend]);
    const byDate = useMemo(() => {
        const m: Record<string, Booking[]> = {};
        bookings.forEach(b => { (m[b.op_date] = m[b.op_date] ?? []).push(b); });
        return m;
    }, [bookings]);
    const roleRows = useMemo(() => dates.map(d => roleDay(st, d, byDate[d] ?? [])), [dates, st, byDate]);

    const rows = useMemo(() => {
        const list = st.staff.filter(x => !role || x.role === role).map(sf => {
            const cs = dates.map(d => cellOf(sf, d, byDate));
            const used = cs.reduce((t, c) => t + c.used, 0), shift = cs.filter(c => !c.leave).reduce((t, c) => t + c.shift, 0);
            return { sf, cs, used, shift, util: shift ? used / shift : 0 };
        });
        const ri = (r: string) => ROLES.findIndex(x => x.id === r);
        return list.sort((a, b) => sort === 'low' ? a.util - b.util : sort === 'high' ? b.util - a.util : ri(a.sf.role) - ri(b.sf.role) || a.sf.name.localeCompare(b.sf.name, 'th'));
    }, [st.staff, role, dates, byDate, sort]);
    const over = rows.filter(r => r.util > 0.9).length, idle = rows.filter(r => r.shift && r.util < 0.3).length;

    const head = (first: string) => (
        <tr className="border-b border-gray-200 text-xs text-gray-500">
            <th className="sticky left-0 z-2 min-w-48 bg-white px-3 py-2 text-left font-medium">{first}</th>
            {dates.map(d => (
                <th key={d} className={`min-w-20 cursor-pointer px-1 py-2 text-center font-medium hover:text-teal-700 ${d === st.today ? 'bg-teal-50 text-teal-800' : ''}`} onClick={() => openDay(d)}>
                    {dayjs(d).locale('th').format('dd D/M')}
                </th>
            ))}
            <th className="min-w-28 px-2 py-2 text-right font-medium">รวมช่วงนี้</th>
        </tr>
    );

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <Segmented value={days} onChange={v => setDays(Number(v))} options={[{ value: 7, label: '7 วัน' }, { value: 14, label: '14 วัน' }, { value: 28, label: '28 วัน' }]} />
                <label className="flex items-center gap-2 text-sm"><Switch size="small" checked={weekend} onChange={setWeekend} /> รวมเสาร์-อาทิตย์</label>
                <span className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded bg-red-100 px-1.5 text-red-800">&gt; 90% ตึงเกิน</span>
                    <span className="rounded bg-emerald-100 px-1.5 text-emerald-800">60–90% ใช้คนคุ้ม</span>
                    <span className="rounded bg-amber-50 px-1.5 text-amber-800">30–60% ยังรับงานได้</span>
                    <span className="rounded bg-slate-50 px-1.5 text-slate-500">&lt; 30% ว่างมาก</span>
                </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <h3 className="m-0 px-3 pt-3 text-[15px] font-bold">รายตำแหน่ง <span className="text-xs font-normal text-gray-500">ชั่วโมงที่จัดเข้าเคส / ชั่วโมงเวรของคนที่ไม่ลา — ตำแหน่งที่สูงสุดของวันคือคอขวด จะเปิดห้องเพิ่มได้ต้องเพิ่มคนตำแหน่งนี้ก่อน</span></h3>
                <table className="w-full border-collapse text-sm">
                    <thead>{head('ตำแหน่ง')}</thead>
                    <tbody>
                        {ROLES.map(({ id }) => {
                            const any = roleRows.some(rs => rs.some(r => r.role === id));
                            if (!any) return null;
                            const tot = roleRows.map(rs => rs.find(r => r.role === id));
                            const used = tot.reduce((t, r) => t + (r?.used ?? 0), 0), sup = tot.reduce((t, r) => t + (r?.supply ?? 0), 0);
                            return (
                                <tr key={id} className="border-b border-gray-100">
                                    <td className="sticky left-0 z-1 bg-white px-3 py-1.5 font-semibold">{roleName(id)}</td>
                                    {tot.map((r, i) => (
                                        <td key={dates[i]} className="p-0.5 text-center">
                                            {r && r.onDuty ? <Tooltip title={`${r.onDuty} คนเข้าเวร · จัดแล้ว ${hr(r.used)} จาก ${hr(r.supply)} ชม.`}><div className={`rounded px-1 py-1 text-xs font-bold ${tone(r.util)}`}>{pct(r.util)}</div></Tooltip>
                                                : <span className="text-xs text-gray-300">–</span>}
                                        </td>
                                    ))}
                                    <td className="px-2 text-right text-xs"><b>{sup ? pct(used / sup) : '–'}</b> <span className="text-gray-500">{hr(used)}/{hr(sup)} ชม.</span></td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
                    <h3 className="m-0 text-[15px] font-bold">รายคน</h3>
                    <span className="text-xs text-gray-500">ตึงเกิน {over} คน · ว่างมาก {idle} คน — การจัดคนอัตโนมัติเลือกคนที่มีงานน้อยในวันนั้นและทั้งสัปดาห์ก่อน</span>
                    <Select allowClear placeholder="ทุกตำแหน่ง" value={role} onChange={setRole} style={{ width: 220 }} className="ml-auto" options={ROLES.map(r => ({ value: r.id, label: r.name }))} />
                    <Segmented value={sort} onChange={v => setSort(v as Sort)} options={[{ value: 'role', label: 'ตามตำแหน่ง' }, { value: 'low', label: 'ว่างสุดก่อน' }, { value: 'high', label: 'งานมากสุดก่อน' }]} />
                </div>
                <table className="mt-2 w-full border-collapse text-sm">
                    <thead>{head('ชื่อ')}</thead>
                    <tbody>
                        {rows.map(({ sf, cs, used, shift, util }) => (
                            <tr key={sf.id} className="border-b border-gray-100">
                                <td className="sticky left-0 z-1 bg-white px-3 py-1">
                                    <div className="font-semibold">{sf.name}</div>
                                    <div className="text-[11px] text-gray-500">{roleName(sf.role)}{sf.floor ? ` · ${sf.floor}` : ''}</div>
                                </td>
                                {cs.map((c, i) => (
                                    <td key={dates[i]} className="p-0.5 text-center">
                                        {c.leave ? <div className="rounded bg-orange-50 py-1 text-xs text-orange-700">ลา</div>
                                            : <Tooltip title={`${c.n} เคส · ${hr(c.used)} จากเวร ${hr(c.shift)} ชม.`}><div className={`rounded py-1 text-xs ${tone(c.util)}`}>{c.used ? `${hr(c.used)}/${hr(c.shift)}` : '–'}</div></Tooltip>}
                                    </td>
                                ))}
                                <td className="px-2 text-right text-xs"><b className={util > 0.9 ? 'text-red-700' : util < 0.3 ? 'text-slate-500' : 'text-emerald-700'}>{shift ? pct(util) : '–'}</b> <span className="text-gray-500">{hr(used)}/{hr(shift)} ชม.</span></td>
                            </tr>
                        ))}
                        {!rows.length && <tr><td colSpan={dates.length + 2} className="p-5 text-gray-500">ยังไม่มีบุคลากร</td></tr>}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
