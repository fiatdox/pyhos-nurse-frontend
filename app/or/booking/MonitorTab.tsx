'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Select, Tag } from 'antd';
import {
    DAY_END, DAY_START, N, ROLES, STEP, effectiveReq, freeStaff, missingFixed, occupancy, sharedUsage, shortRoles, slotStart, tm,
    type Assign, type Booking, type Role, type Setup,
} from './orLogic';

type State = 'free' | 'part' | 'busy' | 'closed';
const STATE: Record<State, { label: string; border: string; pill: string }> = {
    free: { label: 'ว่าง', border: 'border-l-emerald-500', pill: 'bg-emerald-50 text-emerald-700' },
    part: { label: 'ว่างบางส่วน', border: 'border-l-amber-500', pill: 'bg-amber-50 text-amber-700' },
    busy: { label: 'ไม่ว่าง', border: 'border-l-red-500', pill: 'bg-red-50 text-red-700' },
    closed: { label: 'ปิดปรับปรุง', border: 'border-l-gray-400', pill: 'bg-gray-100 text-gray-500' },
};

export default function MonitorTab({ st, date, day, isToday }: { st: Setup; date: string; day: Booking[]; isToday: boolean }) {
    const [range, setRange] = useState({ s: 480, e: 720 });
    const [caseId, setCaseId] = useState<number | undefined>();
    const [onlyOk, setOnlyOk] = useState(false);
    const [live, setLive] = useState(false);
    const [tick, setTick] = useState(0);
    const occ = useMemo(() => occupancy(st.rooms, day), [st.rooms, day]);
    const c = st.case_types.find(x => x.id === caseId);
    const req = c ? effectiveReq(c, c.anes_default) : {};
    const { s, e } = range;
    const a = (s - DAY_START) / STEP, z = (e - DAY_START) / STEP;

    /* ติดตามเวลาปัจจุบัน: ช่วงตรวจ = ช่อง 30 นาทีปัจจุบัน อัปเดตทุก 30 วินาที */
    useEffect(() => {
        if (!live) return;
        const id = setInterval(() => setTick(t => t + 1), 30000);
        return () => clearInterval(id);
    }, [live]);
    const nowM = (() => { void tick; const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
    const liveRange = live && isToday ? (() => { const m = Math.min(Math.max(Math.floor(nowM / STEP) * STEP, DAY_START), DAY_END - STEP); return { s: m, e: m + STEP }; })() : null;
    const R = liveRange ?? range;
    const ra = (R.s - DAY_START) / STEP, rz = (R.e - DAY_START) / STEP;

    const eqShort = c ? c.required_equipment_ids.map(id => st.equipment.find(q => q.id === id)).filter(q => q?.shared)
        .map(q => ({ q: q!, ...sharedUsage(q!, st.case_types, day, R.s, R.e) })).filter(x => x.avail < 1) : [];
    const items = st.rooms.map(r => {
        const arr = occ[r.id].slice(ra, rz); const busy = arr.filter(Boolean).length;
        const state: State = r.status !== 'active' ? 'closed' : busy === arr.length ? 'busy' : busy ? 'part' : 'free';
        const miss = missingFixed(st, r, c);
        const pool: Assign = {};
        if (c && r.status === 'active') for (const ro of Object.keys(req) as Role[]) pool[ro] = freeStaff(st, day, ro, date, R.s, R.e).map(x => x.id);
        const sSh = c && r.status === 'active' ? shortRoles(req, pool) : [];
        return { r, state, miss, sSh };
    });
    const cnt = (k: State) => items.filter(i => i.state === k).length;
    const shown = items.filter(i => !onlyOk || (!eqShort.length && !i.miss.length && !i.sSh.length && (i.state === 'free' || i.state === 'part')));
    const timeOpts = (from: number, to: number) => Array.from({ length: (to - from) / STEP + 1 }, (_, k) => ({ value: from + k * STEP, label: tm(from + k * STEP) }));
    const nowIdx = Math.floor((nowM - DAY_START) / STEP);
    void a; void z;

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gray-200 bg-white p-3">
                <b>ช่วงเวลา</b>
                <Select value={R.s} disabled={!!liveRange} options={timeOpts(DAY_START, DAY_END - STEP)} onChange={v => setRange({ s: v, e: Math.max(v + STEP, range.e) })} style={{ width: 90 }} /> ถึง
                <Select value={R.e} disabled={!!liveRange} options={timeOpts(DAY_START + STEP, DAY_END)} onChange={v => setRange({ s: Math.min(range.s, v - STEP), e: v })} style={{ width: 90 }} />
                <Button size="small" onClick={() => { setLive(false); setRange({ s: 480, e: 720 }); }}>เช้า 08–12</Button>
                <Button size="small" onClick={() => { setLive(false); setRange({ s: 780, e: 1020 }); }}>บ่าย 13–17</Button>
                <Button size="small" onClick={() => { setLive(false); setRange({ s: DAY_START, e: DAY_END }); }}>ทั้งวัน</Button>
                <Checkbox checked={live} onChange={ev => setLive(ev.target.checked)} disabled={!isToday}>ติดตามเวลาปัจจุบัน{!isToday ? ' (เฉพาะวันนี้)' : ''}</Checkbox>
                <span className="ml-auto" />
                <label className="flex items-center gap-2 text-sm">เคส <Select allowClear placeholder="ทุกประเภท" value={caseId} onChange={setCaseId} style={{ width: 200 }} options={st.case_types.map(x => ({ value: x.id, label: x.name }))} /></label>
                <Checkbox checked={onlyOk} onChange={ev => setOnlyOk(ev.target.checked)}>เฉพาะห้องที่ว่าง รองรับ และคนพอ</Checkbox>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
                {(['free', 'part', 'busy', 'closed'] as State[]).map(k => (
                    <div key={k} className="min-w-28 rounded-lg border border-gray-200 bg-white px-4 py-2">
                        <b className={`block text-2xl leading-tight ${k === 'free' ? 'text-emerald-600' : k === 'part' ? 'text-amber-600' : k === 'busy' ? 'text-red-600' : 'text-gray-400'}`}>{cnt(k)}</b>
                        <span className="text-sm">{k === 'free' ? 'ว่างตลอดช่วง' : STATE[k].label}</span>
                    </div>
                ))}
            </div>

            <div className="mb-3 rounded-xl border border-gray-200 bg-white p-3">
                <h3 className="m-0 mb-2 text-[15px] font-bold">กำลังคนและอุปกรณ์ใช้ร่วม ในช่วง {tm(R.s)}–{tm(R.e)}</h3>
                {ROLES.map(ro => {
                    const all = st.staff.filter(x => x.role === ro.id);
                    const fr = freeStaff(st, day, ro.id, date, R.s, R.e);
                    const need = c ? req[ro.id] : 0;
                    return (
                        <div key={ro.id} className="flex flex-wrap items-center gap-2 border-t border-gray-100 py-1.5 text-sm">
                            <b className="min-w-56 text-[13px]">{ro.name}</b>
                            <Tag color={fr.length ? 'green' : 'red'} className="m-0!">ว่าง {fr.length}</Tag>
                            <span className="text-xs text-gray-500">ทั้งหมด {all.length} คน{need ? ` · เคสนี้ต้องการ ${need}` : ''}</span>
                        </div>
                    );
                })}
                {c && c.required_equipment_ids.map(id => st.equipment.find(q => q.id === id)).filter(q => q?.shared).map(q => {
                    const u = sharedUsage(q!, st.case_types, day, R.s, R.e);
                    return (
                        <div key={q!.id} className="flex flex-wrap items-center gap-2 border-t border-gray-100 py-1.5 text-sm">
                            <b className="min-w-56 text-[13px]">{q!.name} <span className="font-normal text-gray-500">(ใช้ร่วม)</span></b>
                            <Tag color={u.avail >= 1 ? 'green' : 'red'} className="m-0!">ว่าง {Math.max(0, u.avail)}/{q!.qty}</Tag>
                            <span className="text-xs text-gray-500">ใช้พร้อมกันสูงสุด {u.used}{q!.turn_min ? ` · รวมพัก/ฆ่าเชื้อ ${q!.turn_min} นาที` : ''}</span>
                        </div>
                    );
                })}
            </div>
            {!!eqShort.length && <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800"><b>ห้องว่างก็จองไม่ได้:</b> อุปกรณ์ใช้ร่วมไม่พอในช่วงนี้ — {eqShort.map(x => `${x.q.name} (ใช้ครบ ${x.q.qty} เครื่อง)`).join(', ')}</div>}

            <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                {shown.map(({ r, state, miss, sSh }) => {
                    const row = occ[r.id];
                    const ids = [...new Set(row.slice(ra, rz).filter(Boolean))] as number[];
                    const frees: [number, number][] = [];
                    if (r.status === 'active') { let cur: number | null = null; for (let i = ra; i < rz; i++) { if (!row[i]) { if (cur === null) cur = i; } else if (cur !== null) { frees.push([cur, i]); cur = null; } } if (cur !== null) frees.push([cur, rz]); }
                    return (
                        <div key={r.id} className={`rounded-xl border border-l-[6px] border-gray-200 bg-white p-3 ${STATE[state].border}`}>
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="m-0 text-base font-bold">{r.name}{r.floor && <span className="ml-1 text-sm font-normal text-gray-500">{r.floor}</span>}</h4>
                                <span className={`rounded-full px-2.5 text-xs font-bold ${STATE[state].pill}`}>{STATE[state].label}</span>
                            </div>
                            {r.note && <div className="text-xs text-gray-500">{r.note}</div>}
                            {c && <div className="mt-1.5"><Tag color={miss.length ? 'red' : 'green'} className="m-0!">{miss.length ? `ไม่รองรับ · ขาด ${miss.map(id => st.equipment.find(q => q.id === id)?.name).join(', ')}` : `รองรับ ${c.name}`}</Tag></div>}
                            {c && r.status === 'active' && <div className="mt-1"><Tag color={sSh.length ? 'red' : 'green'} className="m-0!">{sSh.length ? `คนไม่พอ · ขาด ${sSh.map(x => `${ROLES.find(q => q.id === x.role)?.name} ${x.need - x.have}`).join(', ')}` : 'กำลังคนพอ'}</Tag></div>}
                            <div className="mt-2.5 grid h-3 gap-px" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>
                                {row.map((id, i) => (
                                    <i key={i} className={`rounded-sm ${r.status !== 'active' ? 'bg-gray-200' : id ? 'bg-red-500/75' : 'bg-emerald-100'} ${i >= ra && i < rz ? 'shadow-[inset_0_0_0_1.5px_#1f2937]' : ''} ${isToday && i === nowIdx ? 'relative z-1 ring-2 ring-amber-500' : ''}`} />
                                ))}
                            </div>
                            <div className="flex justify-between text-[10px] text-gray-500"><span>06:00</span><span>12:00</span><span>18:00</span><span>22:00</span></div>
                            {r.status === 'active' ? (
                                <div className="mt-2 text-[13px]">
                                    {frees.length ? <><b className="text-emerald-700">ว่าง:</b> {frees.map(([x, y]) => `${tm(slotStart(x))}–${tm(slotStart(y))}`).join(', ')}</> : <b className="text-red-700">ไม่มีช่วงว่างในเวลาที่เลือก</b>}
                                    {ids.map(id => { const b = day.find(x => x.id === id)!; const k = st.case_types.find(x => x.id === b.case_type_id); return <div key={id} className="text-xs text-gray-500">• {tm(b.start_min)}–{tm(b.end_min)} {k?.name ?? ''}</div>; })}
                                </div>
                            ) : <div className="mt-2 text-sm text-gray-500">ห้องไม่เปิดให้บริการ{r.note ? `: ${r.note}` : ''}</div>}
                            <div className="mt-2 flex flex-wrap gap-1">
                                {r.equipment_ids.map(id => st.equipment.find(q => q.id === id)).filter(Boolean).map(q => <Tag key={q!.id} color={c?.required_equipment_ids.includes(q!.id) ? 'green' : undefined} className="m-0! text-[11px]!">{q!.name}</Tag>)}
                            </div>
                        </div>
                    );
                })}
                {!shown.length && <div className="text-sm text-gray-500">ไม่มีห้องที่ตรงเงื่อนไข</div>}
            </div>
        </div>
    );
}
