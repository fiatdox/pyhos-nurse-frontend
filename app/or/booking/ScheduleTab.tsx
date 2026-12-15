'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Drawer, Input, Popconfirm, Select, Switch, Tag, TimePicker, Tooltip, message } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import axios from 'axios';
import { PiCheckBold, PiClockBold, PiMagnifyingGlassBold, PiMagicWandBold, PiTrashBold, PiWarningBold, PiXBold } from 'react-icons/pi';
import {
    ANES, DAY_END, DAY_START, N, ROLES, STEP, anesShort, autoFill, blockConflicts, blockHeld, blocksOn, capacity, diffFloor, effectiveReq, equipStatus, freeStaff,
    headers, missingFixed, occupancy, rankPool, releaseFrom, roleName, shortRoles, slotStart, tm, whyNot,
    type AnesType, type Assign, type Booking, type Role, type Setup,
} from './orLogic';
import type { Preset } from './FindTab';

const COL = 40;   // px ต่อช่อง 30 นาที
const LABEL = 190;
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';

interface Sel { room: number; a: number; b: number }

export default function ScheduleTab({ st, date, day, weekLoad, preset, reload, isToday }: {
    st: Setup; date: string; day: Booking[]; weekLoad: Record<number, number>; preset: Preset | null; reload: () => void; isToday: boolean;
}) {
    /* มาจาก "หาเวลาจอง" = เลือกห้อง/ช่วงเวลา/ประเภทเคสไว้ให้แล้ว (หน้าแม่สร้างตารางใหม่ด้วย key) */
    const [caseId, setCaseId] = useState<number | undefined>(preset?.caseId);
    const [sel, setSel] = useState<Sel | null>(preset ? { room: preset.room, a: (preset.s - DAY_START) / STEP, b: (preset.e - DAY_START) / STEP - 1 } : null);
    const [detail, setDetail] = useState<Booking | null>(null);
    const drag = useRef<{ room: number; anchor: number } | null>(null);
    const wrap = useRef<HTMLDivElement>(null);
    const occ = useMemo(() => occupancy(st.rooms, day), [st.rooms, day]);
    const c = st.case_types.find(x => x.id === caseId);

    /* วันนี้ = เลื่อนให้เห็นเวลาปัจจุบัน (เปลี่ยนวัน = หน้าแม่สร้างตารางใหม่ด้วย key จึงล้างช่วงที่เลือกเอง) */
    useEffect(() => {
        const w = wrap.current;
        if (!w) return;
        const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
        w.scrollLeft = isToday ? Math.max(0, (m - DAY_START) / STEP * COL - w.clientWidth * 0.3) : 0;
    }, [date, isToday]);

    /** ลากได้เฉพาะช่องว่างต่อเนื่องจากจุดเริ่ม */
    const clampEnd = (room: number, anchor: number, t: number) => {
        const arr = occ[room]; const dir = t >= anchor ? 1 : -1; let e = anchor;
        for (let k = anchor + dir; dir > 0 ? k <= t : k >= t; k += dir) { if (arr[k]) break; e = k; }
        return e;
    };
    const down = (room: number, i: number, ev: React.PointerEvent) => {
        if (ev.pointerType === 'touch') {
            /* มือถือ: แตะช่องเริ่ม แล้วแตะช่องสิ้นสุด */
            if (sel && sel.room === room && sel.a === sel.b && i !== sel.a) { const e = clampEnd(room, sel.a, i); setSel({ room, a: Math.min(sel.a, e), b: Math.max(sel.a, e) }); }
            else setSel({ room, a: i, b: i });
            setDetail(null); return;
        }
        drag.current = { room, anchor: i }; setSel({ room, a: i, b: i }); setDetail(null);
    };
    const enter = (room: number, i: number) => {
        const d = drag.current; if (!d || d.room !== room) return;
        const e = clampEnd(room, d.anchor, i); setSel({ room, a: Math.min(d.anchor, e), b: Math.max(d.anchor, e) });
    };
    useEffect(() => { const up = () => { drag.current = null; }; window.addEventListener('pointerup', up); return () => window.removeEventListener('pointerup', up); }, []);

    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    const showNow = isToday && nowM >= DAY_START && nowM < DAY_END;

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2 text-sm">ประเภทเคส (ตรวจอุปกรณ์ + กำลังคน)
                    <Select allowClear placeholder="— ยังไม่เลือก —" value={caseId} onChange={setCaseId} style={{ width: 220 }}
                        options={st.case_types.map(x => ({ value: x.id, label: x.name }))} />
                </label>
                <span className="text-xs text-gray-500">ลากเมาส์ในแถวห้องเพื่อเลือกช่วงเวลา (มือถือ: แตะช่องเริ่ม แล้วแตะช่องสิ้นสุด) · 1 ช่อง = 30 นาที</span>
                <span className="ml-auto flex flex-wrap gap-3 text-xs text-gray-500">
                    {st.case_types.map(k => <span key={k.id} className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded-sm" style={{ background: k.color }} />{k.name}</span>)}
                </span>
            </div>

            <div ref={wrap} className="overflow-x-auto rounded-xl border border-gray-200 bg-white select-none">
                <div className="relative" style={{ minWidth: LABEL + N * COL }}>
                    {/* หัวเวลา */}
                    <div className="flex border-b border-gray-200">
                        <div className="sticky left-0 z-3 shrink-0 border-r border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-500" style={{ width: LABEL }}>ห้องผ่าตัด / เวลา</div>
                        <div className="grid" style={{ gridTemplateColumns: `repeat(${N}, ${COL}px)` }}>
                            {Array.from({ length: N / 2 }, (_, h) => <div key={h} className="col-span-2 border-l border-gray-200 py-1.5 pl-1 text-xs text-gray-500">{tm(DAY_START + h * 60)}</div>)}
                        </div>
                    </div>
                    {/* กำลังคน/ทีมที่จัดได้ต่อช่อง */}
                    <div className="flex border-b border-gray-200">
                        <div className="sticky left-0 z-3 shrink-0 border-r border-gray-200 bg-white px-3 py-1 text-xs text-gray-500" style={{ width: LABEL }}>{c ? `ทีมที่จัดได้: ${c.name}` : 'พยาบาลว่าง (คน)'}</div>
                        <div className="grid" style={{ gridTemplateColumns: `repeat(${N}, ${COL}px)` }}>
                            {Array.from({ length: N }, (_, i) => {
                                const s0 = slotStart(i), e0 = s0 + STEP;
                                let v: number | string, tone: string, tip: string;
                                if (c) { const cp = capacity(st, day, c, date, s0, e0); v = cp ?? '–'; tone = cp === 0 ? 'bad' : cp === 1 ? 'warn' : 'ok'; tip = `${tm(s0)} จัดทีม “${c.name}” ได้อีก ${v} ทีม`; }
                                else { v = (['scrub', 'circ', 'anrn'] as Role[]).reduce((a, r) => a + freeStaff(st, day, r, date, s0, e0).length, 0); tone = v === 0 ? 'bad' : v < 4 ? 'warn' : 'ok'; tip = `${tm(s0)} พยาบาลว่าง ${v} คน`; }
                                const cls = tone === 'bad' ? 'bg-red-50 text-red-700' : tone === 'warn' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700';
                                return <div key={i} title={tip} className={`flex h-6 items-center justify-center border-l border-dashed border-gray-200 text-[11px] font-bold ${cls}`}>{v}</div>;
                            })}
                        </div>
                    </div>
                    {/* แถวห้อง */}
                    {st.rooms.map(r => {
                        const miss = r.status === 'active' ? missingFixed(st, r, c) : [];
                        const held = blocksOn(st.blocks, r.id, date).filter(b => blockHeld(b, date, st.today));
                        const inBlock = (i: number) => held.find(b => slotStart(i) >= b.start_min && slotStart(i) < b.end_min);
                        return (
                            <div key={r.id} className={`flex border-b border-gray-200 last:border-b-0 ${c && miss.length ? 'opacity-50' : ''}`}>
                                <div className="sticky left-0 z-3 shrink-0 border-r border-gray-200 bg-white px-3 py-2" style={{ width: LABEL }}>
                                    <div className="text-sm font-bold">{r.name}{r.floor ? ` · ${r.floor}` : ''}</div>
                                    {r.note && <div className="truncate text-xs text-gray-500">{r.note}</div>}
                                    {r.status !== 'active' ? <Tag className="m-0! mt-0.5! text-[11px]!">ปิดปรับปรุง</Tag>
                                        : c && (miss.length
                                            ? <Tooltip title={`ขาด: ${miss.map(id => st.equipment.find(q => q.id === id)?.name).join(', ')}`}><Tag color="red" className="m-0! mt-0.5! text-[11px]!">ขาดอุปกรณ์ {miss.length} รายการ</Tag></Tooltip>
                                            : <Tag color="green" className="m-0! mt-0.5! text-[11px]!">รองรับเคสนี้</Tag>)}
                                    {held.map(b => <Tooltip key={b.id} title={`กันไว้ให้ ${b.owner_name} ถึงวันที่ ${releaseFrom(b, date)} จากนั้นทุกคนจองได้`}><Tag color="purple" className="m-0! mt-0.5! block! w-fit text-[11px]!">บล็อก {b.owner_name} {tm(b.start_min)}–{tm(b.end_min)}</Tag></Tooltip>)}
                                </div>
                                <div className="grid min-h-14" style={{ gridTemplateColumns: `repeat(${N}, ${COL}px)` }}>
                                    {r.status !== 'active'
                                        ? <div className="flex items-center pl-3 text-sm text-gray-400" style={{ gridColumn: '1 / -1', background: 'repeating-linear-gradient(45deg,#eef0f2,#eef0f2 8px,transparent 8px,transparent 16px)' }}>ปิดปรับปรุง{r.note ? ` · ${r.note}` : ''}</div>
                                        : (() => {
                                            const out: React.ReactNode[] = []; const arr = occ[r.id];
                                            for (let i = 0; i < N;) {
                                                const id = arr[i];
                                                if (id) {
                                                    let j = i; while (j < N && arr[j] === id) j++;
                                                    const b = day.find(x => x.id === id)!; const k = st.case_types.find(x => x.id === b.case_type_id);
                                                    out.push(
                                                        <button key={`b${id}`} type="button" onClick={() => { setDetail(b); setSel(null); }}
                                                            className={`m-1 min-w-0 cursor-pointer overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left ${detail?.id === id ? 'ring-2 ring-gray-800' : ''}`}
                                                            style={{ gridColumn: `span ${j - i}`, borderColor: k?.color ?? '#888', background: `color-mix(in srgb, ${k?.color ?? '#888'} 18%, white)` }}
                                                            title={`${k?.name ?? ''} ${tm(b.start_min)}–${tm(b.end_min)} ${b.patient_name ?? ''}`}>
                                                            <b className="block truncate text-[13px]">{k?.name ?? '-'}</b>
                                                            <span className="block truncate text-[11px] text-gray-600">{tm(b.start_min)}–{tm(b.end_min)} {b.hn ? `HN ${b.hn}` : ''}</span>
                                                            {b.actual_in_min != null && <span className={`block truncate text-[11px] font-semibold ${b.actual_out_min != null && b.actual_out_min > b.end_min ? 'text-red-700' : 'text-teal-800'}`}>{b.actual_out_min != null ? `เสร็จ ${tm(b.actual_in_min)}–${tm(b.actual_out_min)}` : `กำลังผ่าตัด ตั้งแต่ ${tm(b.actual_in_min)}`}</span>}
                                                        </button>,
                                                    );
                                                    i = j;
                                                } else {
                                                    const on = sel && sel.room === r.id && i >= sel.a && i <= sel.b;
                                                    const ii = i;
                                                    const blk = inBlock(i);
                                                    out.push(<div key={`c${i}`} onPointerDown={e => down(r.id, ii, e)} onPointerEnter={() => enter(r.id, ii)}
                                                        title={blk ? `บล็อก ${blk.owner_name}` : undefined}
                                                        className={`cursor-crosshair border-l ${i % 2 === 0 ? 'border-gray-200' : 'border-dashed border-gray-200'} ${on ? 'bg-teal-600/85' : blk ? 'bg-violet-100/70 hover:bg-teal-50' : 'hover:bg-teal-50'}`} />);
                                                    i++;
                                                }
                                            }
                                            return out;
                                        })()}
                                </div>
                            </div>
                        );
                    })}
                    {!st.rooms.length && <div className="p-5 text-sm text-gray-500">ยังไม่มีห้องผ่าตัด — เพิ่มได้ที่แท็บ “ตั้งค่าห้อง/อุปกรณ์”</div>}
                    {showNow && (
                        <>
                            <div className="pointer-events-none absolute top-0 bottom-0 z-1 bg-slate-500/10" style={{ left: LABEL, width: (nowM - DAY_START) / STEP * COL }} />
                            <div className="pointer-events-none absolute top-0 bottom-0 z-2 w-0.5 bg-red-600" style={{ left: LABEL + (nowM - DAY_START) / STEP * COL }}>
                                <span className="absolute top-0.5 left-1/2 -translate-x-1/2 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{tm(nowM)}</span>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {sel && <BookingPanel key={`${sel.room}-${date}`} st={st} date={date} day={day} wk={weekLoad} sel={sel} setSel={setSel} occ={occ}
                caseId={caseId} setCaseId={setCaseId} preset={preset?.room === sel.room ? preset : null} onDone={() => { setSel(null); reload(); }} />}

            <BookingDetail st={st} date={date} booking={detail} onClose={() => setDetail(null)} onChanged={() => { setDetail(null); reload(); }} />
        </div>
    );
}

/* ---------- แผงจอง ---------- */
function BookingPanel({ st, date, day, wk, sel, setSel, occ, caseId, setCaseId, preset, onDone }: {
    st: Setup; date: string; day: Booking[]; wk: Record<number, number>; sel: Sel; setSel: (s: Sel | null) => void; occ: Record<number, (number | null)[]>;
    caseId?: number; setCaseId: (v?: number) => void; preset: Preset | null; onDone: () => void;
}) {
    const rm = st.rooms.find(r => r.id === sel.room)!;
    const c = st.case_types.find(x => x.id === caseId);
    const [anes, setAnes] = useState<AnesType | null>(preset?.anes ?? null);
    const anesType: AnesType = anes ?? c?.anes_default ?? 'ga';
    const [teamId, setTeamId] = useState<number | undefined>();
    const [picked, setPicked] = useState<Assign>(preset?.surgeonId ? { surg: [preset.surgeonId] } : {});
    /** แก้รายชื่อเองแล้ว = ไม่เติมคนอัตโนมัติอีก (กด "จัดคนอัตโนมัติใหม่" เพื่อกลับมาเติม) */
    const [manual, setManual] = useState(false);
    const [hn, setHn] = useState('');
    const [patient, setPatient] = useState<{ hn: string; name: string; sex: string | null; age: number | null } | null>(null);
    const [looking, setLooking] = useState(false);
    const [note, setNote] = useState('');
    const [asa, setAsa] = useState<string | undefined>();
    const [preop, setPreop] = useState(false);
    const [saving, setSaving] = useState(false);
    const [serverErrs, setServerErrs] = useState<string[]>([]);

    const s = slotStart(sel.a), e = slotStart(sel.b + 1);
    const req = c ? effectiveReq(c, anesType) : {};
    /* คนที่เลือกไว้ที่ยังว่างในช่วงนี้ + เติมคนว่างที่เหลืออัตโนมัติ */
    const asg: Assign = !c ? {} : manual
        ? Object.fromEntries((Object.entries(picked) as [Role, number[]][]).map(([r, ids]) => [r, ids.filter(id => { const sf = st.staff.find(x => x.id === id); return sf && !whyNot(sf, day, date, s, e); })]))
        : autoFill(st, day, req, rm, date, s, e, picked, wk);
    const short = c ? shortRoles(req, asg) : [];
    const eqs = c ? equipStatus(st, day, rm, c, s, e) : [];
    const eqBad = eqs.filter(x => !x.ok);
    const blockBad = c ? blockConflicts(st, rm.id, date, s, e, c.id, Object.values(asg).flat()) : [];
    const team = st.teams.find(t => t.id === teamId);
    const teamBad = team ? team.member_ids.map(id => st.staff.find(x => x.id === id)).filter(Boolean).map(sf => ({ sf: sf!, w: whyNot(sf!, day, date, s, e) })).filter(x => x.w) : [];
    const alt = c ? st.rooms.filter(r => r.id !== rm.id && r.status === 'active' && !missingFixed(st, r, c).length && occ[r.id].slice(sel.a, sel.b + 1).every(x => !x)) : [];

    const applyTeam = (id?: number) => {
        setTeamId(id); setManual(false);
        const t = st.teams.find(x => x.id === id);
        if (!t) { setPicked({}); return; }
        const cur: Assign = {};
        t.member_ids.forEach(mid => { const sf = st.staff.find(x => x.id === mid); if (sf) (cur[sf.role] = cur[sf.role] ?? []).push(mid); });
        setPicked(cur);
    };
    const setTimes = (a: number, b: number) => {
        if (b <= a) return;
        for (let i = a; i < b; i++) if (occ[sel.room][i]) { message.warning('ช่วงนี้มีการจองอื่นคั่นอยู่'); return; }
        setSel({ room: sel.room, a, b: b - 1 });
    };
    const lookup = async () => {
        if (!/^\d{1,12}$/.test(hn.trim())) { message.warning('HN ต้องเป็นตัวเลข'); return; }
        setLooking(true);
        try {
            const res = await axios.get('/api/v1/or/patient', { params: { hn: hn.trim() }, headers: headers() });
            setPatient(res.data.data); setHn(res.data.data.hn);
        } catch (err) { setPatient(null); message.error(errMsg(err)); }
        finally { setLooking(false); }
    };
    const book = async () => {
        if (!c) return;
        setSaving(true); setServerErrs([]);
        try {
            await axios.post('/api/v1/or/bookings', {
                room_id: rm.id, op_date: date, start_min: s, end_min: e, case_type_id: c.id, anes_type: anesType,
                staff_ids: Object.values(asg).flat(), team_id: teamId ?? null,
                hn: patient?.hn ?? (hn.trim() || null), patient_name: patient?.name ?? null, note: note.trim() || null,
                asa: asa ?? null, preop_done: preop,
            }, { headers: headers() });
            message.success('จองห้องผ่าตัดเรียบร้อย');
            onDone();
        } catch (err) {
            const errs = axios.isAxiosError(err) ? err.response?.data?.errors : null;
            if (Array.isArray(errs)) setServerErrs(errs); else message.error(errMsg(err));
        } finally { setSaving(false); }
    };
    const timeOpts = (from: number, to: number) => Array.from({ length: (to - from) / STEP + 1 }, (_, k) => ({ value: from + k * STEP, label: tm(from + k * STEP) }));
    const canBook = !!c && !eqBad.length && !short.length && !blockBad.length;

    return (
        <div className="mt-4 rounded-xl border-2 border-teal-600 bg-white p-4">
            <h3 className="m-0 mb-3 text-base font-bold">จอง {rm.name}{rm.floor ? ` · ${rm.floor}` : ''} · {tm(s)}–{tm(e)} <span className="text-sm font-normal text-gray-500">({(e - s) / 60} ชม.)</span></h3>
            <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs text-gray-500">เริ่ม<Select className="mt-0.5 w-full" value={s} options={timeOpts(DAY_START, DAY_END - STEP)} onChange={v => setTimes((v - DAY_START) / STEP, sel.b + 1)} /></label>
                <label className="text-xs text-gray-500">สิ้นสุด<Select className="mt-0.5 w-full" value={e} options={timeOpts(DAY_START + STEP, DAY_END)} onChange={v => setTimes(sel.a, (v - DAY_START) / STEP)} /></label>
                <label className="text-xs text-gray-500">ประเภทเคส *<Select className="mt-0.5 w-full" placeholder="— เลือกประเภทเคส —" value={caseId} onChange={v => { setCaseId(v); setAnes(null); }} options={st.case_types.map(x => ({ value: x.id, label: x.name }))} /></label>
                <label className="text-xs text-gray-500">การระงับความรู้สึก<Select className="mt-0.5 w-full" value={anesType} onChange={setAnes} disabled={!c} options={ANES.map(a => ({ value: a.id, label: a.name }))} /></label>
                <div className="text-xs text-gray-500 lg:col-span-2">ผู้ป่วย (HN จาก HIS)
                    <div className="mt-0.5 flex gap-2">
                        <Input value={hn} onChange={ev => { setHn(ev.target.value.replace(/\D/g, '')); setPatient(null); }} onPressEnter={lookup} placeholder="พิมพ์ HN แล้วกด Enter" inputMode="numeric" maxLength={12} style={{ maxWidth: 180 }} />
                        <Button icon={<PiMagnifyingGlassBold />} loading={looking} onClick={lookup}>ค้นหา</Button>
                        {patient && <span className="self-center text-sm text-gray-800"><b>{patient.name}</b>{patient.sex ? ` · ${patient.sex}` : ''}{patient.age != null ? ` · ${patient.age} ปี` : ''}</span>}
                    </div>
                </div>
                <label className="text-xs text-gray-500">ASA<Select className="mt-0.5 w-full" allowClear placeholder="ไม่ระบุ" value={asa} onChange={setAsa} disabled={anesType === 'none'} options={['1', '2', '3', '4', '5', '6'].map(x => ({ value: x, label: `ASA ${x}` }))} /></label>
                <label className="flex items-end gap-2 pb-1 text-sm"><Switch size="small" checked={preop} onChange={setPreop} disabled={anesType === 'none'} /> ประเมินก่อนดมยาแล้ว</label>
                <label className="text-xs text-gray-500 lg:col-span-4">หมายเหตุ<Input className="mt-0.5" value={note} onChange={ev => setNote(ev.target.value)} maxLength={500} placeholder="เช่น หัตถการ / ข้อควรระวัง" /></label>
            </div>

            {!c ? <Alert className="mt-3" type="info" showIcon title="เลือกประเภทเคสเพื่อตรวจอุปกรณ์ในห้อง และจัดกำลังคนของทีมผ่าตัด" /> : (
                <>
                    <div className={`mt-3 rounded-lg p-3 text-sm ${eqBad.length ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
                        <b>อุปกรณ์: {eqBad.length ? `ยังไม่พร้อม ${eqBad.length} รายการ` : `พร้อมสำหรับ “${c.name}” ครบ`}</b>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {eqs.map(x => <Tag key={x.id} color={x.ok ? 'green' : 'red'} className="m-0!">{x.ok ? '✓' : '✗'} {x.name}{x.shared ? ` · ใช้ร่วม ${x.info}` : x.ok ? '' : ' · ไม่มีในห้อง'}</Tag>)}
                            {!eqs.length && <span className="text-xs">ประเภทเคสนี้ยังไม่ได้กำหนดอุปกรณ์</span>}
                        </div>
                    </div>
                    <div className={`mt-2 rounded-lg p-3 text-sm ${short.length ? 'bg-red-50' : 'bg-emerald-50'}`}>
                        <b className={short.length ? 'text-red-800' : 'text-emerald-800'}>กำลังคน: {short.length ? `ยังไม่ครบ — ขาด ${short.map(x => `${roleName(x.role)} อีก ${x.need - x.have} คน`).join(', ')}` : 'ครบทุกตำแหน่ง'}</b>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Select allowClear placeholder="จัดรายบุคคล / ไม่ใช้ทีมสำเร็จรูป" value={teamId} onChange={applyTeam} style={{ minWidth: 240 }} options={st.teams.map(t => ({ value: t.id, label: t.name }))} />
                            <Button icon={<PiMagicWandBold />} onClick={() => { setPicked({}); setManual(false); }}>จัดคนอัตโนมัติใหม่</Button>
                        </div>
                        {(Object.entries(req) as [Role, number][]).filter(([, n]) => n > 0).map(([role, n]) => {
                            const have = asg[role] ?? [];
                            const pool = rankPool(freeStaff(st, day, role, date, s, e).filter(x => !have.includes(x.id)), rm, day, wk);
                            return (
                                <div key={role} className="mt-2 flex flex-wrap items-center gap-2 border-t border-black/5 pt-2">
                                    <b className="min-w-52 text-[13px]">{roleName(role)} <Tag color={have.length >= n ? 'green' : 'red'} className="ml-1!">{have.length}/{n}</Tag></b>
                                    {have.map(id => {
                                        const sf = st.staff.find(x => x.id === id)!; const df = diffFloor(sf, rm);
                                        return (
                                            <Tag key={id} color={df ? 'orange' : 'green'} className="m-0! flex! items-center gap-1" title={df ? `ประจำ${sf.floor} แต่ห้องอยู่${rm.floor}` : undefined}>
                                                {sf.name}{df ? ` ⚠ ${sf.floor}` : ''}
                                                <button type="button" aria-label={`เอา ${sf.name} ออก`} className="cursor-pointer" onClick={() => { setPicked({ ...asg, [role]: have.filter(x => x !== id) }); setManual(true); }}><PiXBold /></button>
                                            </Tag>
                                        );
                                    })}
                                    {have.length < n && (pool.length
                                        ? <Select size="small" placeholder={`＋ เลือกคน (ว่าง ${pool.length})`} value={null} style={{ minWidth: 200 }}
                                            onChange={(v: number) => { setPicked({ ...asg, [role]: [...have, v] }); setManual(true); }}
                                            options={pool.map(x => ({ value: x.id, label: `${x.name}${x.floor ? ` · ${x.floor}` : ''}${diffFloor(x, rm) ? ' (ต่างชั้น)' : ''}` }))} />
                                        : <Tag color="red" className="m-0!">ไม่มีคนว่างในช่วงนี้</Tag>)}
                                </div>
                            );
                        })}
                        {!!teamBad.length && <div className="mt-2 text-xs text-gray-600">สมาชิกทีมที่ไม่ว่าง (ระบบเติมคนแทนให้แล้ว): {teamBad.map(x => `${x.sf.name} (${x.w})`).join(', ')}</div>}
                    </div>
                    {!!blockBad.length && (
                        <Alert className="mt-2" type="error" showIcon title="ช่วงนี้ทับบล็อกที่ยังกันไว้ให้แผนก/แพทย์อื่น"
                            description={blockBad.map(b => `${tm(b.start_min)}–${tm(b.end_min)} เป็นบล็อกของ ${b.owner_name} · ทุกคนจองได้ตั้งแต่ ${releaseFrom(b, date)} (หรือให้ผู้ดูแลห้องผ่าตัดปล่อยบล็อกที่แท็บ “แผนล่วงหน้า”)`).join(' · ')} />
                    )}
                    <div className="mt-2 text-xs text-gray-500">
                        {alt.length ? <>ห้องที่ว่างและรองรับเคสนี้ในช่วงเดียวกัน: {alt.map(r => <Button key={r.id} size="small" className="ml-1" onClick={() => setSel({ room: r.id, a: sel.a, b: sel.b })}>{r.name}{r.floor ? ` · ${r.floor}` : ''}</Button>)}</>
                            : `ไม่มีห้องอื่นที่ว่างและรองรับเคสนี้ในช่วง ${tm(s)}–${tm(e)}`}
                    </div>
                </>
            )}
            {!!serverErrs.length && <Alert className="mt-3" type="error" showIcon title="เซิร์ฟเวอร์ไม่รับการจอง" description={<ul className="m-0 pl-4">{serverErrs.map(x => <li key={x}>{x}</li>)}</ul>} />}
            <div className="mt-3 flex flex-wrap gap-2">
                <Button type="primary" icon={<PiCheckBold />} disabled={!canBook} loading={saving} onClick={book}>ยืนยันการจอง</Button>
                <Button onClick={() => setSel(null)}>ยกเลิกการเลือก</Button>
                {c && !canBook && <span className="self-center text-xs text-gray-500">จองไม่ได้จนกว่าอุปกรณ์และกำลังคนจะครบ และไม่ทับบล็อกของคนอื่น — ลองเปลี่ยนห้อง ช่วงเวลา หรือเลือกคนเพิ่ม (หรือใช้แท็บ “หาเวลาจอง”)</span>}
            </div>
        </div>
    );
}

/* ---------- รายละเอียดการจอง ---------- */
function BookingDetail({ st, date, booking: b, onClose, onChanged }: { st: Setup; date: string; booking: Booking | null; onClose: () => void; onChanged: () => void }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const rm = b ? st.rooms.find(r => r.id === b.room_id) : undefined;
    const k = b ? st.case_types.find(x => x.id === b.case_type_id) : undefined;
    const team = b ? st.teams.find(t => t.id === b.team_id) : undefined;
    const miss = b && rm && k ? missingFixed(st, rm, k) : [];
    const cancel = async () => {
        if (!b) return;
        setBusy(true);
        try { await axios.post(`/api/v1/or/bookings/${b.id}/cancel`, { reason: reason.trim() }, { headers: headers() }); message.success('ยกเลิกการจองแล้ว'); setReason(''); onChanged(); }
        catch (err) { message.error(errMsg(err)); }
        finally { setBusy(false); }
    };
    return (
        <Drawer focusable={{ trap: false }} open={!!b} onClose={onClose} size="min(560px, 100vw)" title="รายละเอียดการจอง" destroyOnHidden>
            {b && (
                <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-2 gap-3">
                        <div><div className="text-xs text-gray-500">ห้อง</div><b>{rm ? `${rm.name}${rm.floor ? ` · ${rm.floor}` : ''}` : '-'}</b></div>
                        <div><div className="text-xs text-gray-500">เวลา</div><b>{tm(b.start_min)}–{tm(b.end_min)}</b> <span className="text-gray-500">({(b.end_min - b.start_min) / 60} ชม.)</span></div>
                        <div><div className="text-xs text-gray-500">ประเภทเคส</div><b>{k?.name ?? '-'}</b></div>
                        <div><div className="text-xs text-gray-500">ทีม</div>{team?.name ?? 'จัดรายบุคคล'}</div>
                        <div><div className="text-xs text-gray-500">ผู้ป่วย</div>{b.hn ? `HN ${b.hn}` : '-'}{b.patient_name ? ` · ${b.patient_name}` : ''}</div>
                        <div><div className="text-xs text-gray-500">หมายเหตุ</div>{b.note ?? '-'}</div>
                    </div>
                    <div><span className="text-gray-500">การระงับความรู้สึก:</span> <b>{anesShort(b.anes_type)}</b>
                        {b.anes_type !== 'none' && <> · ASA {b.asa ?? 'ยังไม่ระบุ'} · {b.preop_done ? 'ประเมินก่อนดมยาแล้ว' : <Tag color="red" className="ml-1!">ยังไม่ได้ประเมินก่อนดมยา</Tag>}</>}
                    </div>
                    <div>
                        <div className="text-xs text-gray-500">ทีมงานที่จัดไว้</div>
                        {ROLES.map(ro => {
                            const ids = b.staff_ids.filter(id => st.staff.find(x => x.id === id)?.role === ro.id);
                            return ids.length ? <div key={ro.id}><span className="text-gray-500">{ro.name}:</span> {ids.map(id => st.staff.find(x => x.id === id)?.name).join(', ')}</div> : null;
                        })}
                        {!b.staff_ids.length && <div className="text-gray-400">ยังไม่ได้ระบุทีมงาน</div>}
                    </div>
                    {k && <div><span className="text-gray-500">อุปกรณ์ที่ใช้:</span> {k.required_equipment_ids.map(id => st.equipment.find(q => q.id === id)?.name).filter(Boolean).join(', ') || '-'}</div>}
                    {!!miss.length && <Alert type="warning" showIcon icon={<PiWarningBold />} title={`ตอนนี้ห้องนี้ขาดอุปกรณ์สำหรับเคส: ${miss.map(id => st.equipment.find(q => q.id === id)?.name).join(', ')}`} />}
                    {b.created_by && <div className="text-xs text-gray-400">จองโดย {b.created_by}</div>}
                    <ActualTimes key={b.id} b={b} canRecord={date <= st.today} onSaved={onChanged} />
                    <div className="border-t border-gray-100 pt-3">
                        <Input value={reason} onChange={ev => setReason(ev.target.value)} maxLength={300} placeholder="เหตุผลที่ยกเลิก (ไม่บังคับ)" className="mb-2" />
                        <Popconfirm title="ยืนยันยกเลิกการจองนี้?" okText="ยกเลิกการจอง" cancelText="ไม่" okButtonProps={{ danger: true }} onConfirm={cancel}>
                            <Button danger icon={<PiTrashBold />} loading={busy}>ยกเลิกการจอง</Button>
                        </Popconfirm>
                    </div>
                </div>
            )}
        </Drawer>
    );
}

/* ---------- เวลาเข้า-ออกห้องจริง ---------- */
const toMin = (d: Dayjs | null) => (d ? d.hour() * 60 + d.minute() : null);
const toDay = (m: number | null) => (m == null ? null : dayjs().startOf('day').add(m, 'minute'));
function ActualTimes({ b, canRecord, onSaved }: { b: Booking; canRecord: boolean; onSaved: () => void }) {
    const [tin, setTin] = useState<number | null>(b.actual_in_min);
    const [tout, setTout] = useState<number | null>(b.actual_out_min);
    const [busy, setBusy] = useState(false);
    const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
    const save = async (i: number | null, o: number | null) => {
        setBusy(true);
        try {
            await axios.put(`/api/v1/or/bookings/${b.id}/actual`, { actual_in_min: i, actual_out_min: o }, { headers: headers() });
            message.success('บันทึกเวลาแล้ว'); onSaved();
        } catch (err) { message.error(errMsg(err)); }
        finally { setBusy(false); }
    };
    const dirty = tin !== b.actual_in_min || tout !== b.actual_out_min;
    const over = tout != null && tout > b.end_min ? tout - b.end_min : 0;
    return (
        <div className="rounded-lg bg-slate-50 p-3">
            <div className="mb-2 flex items-center gap-1.5 font-semibold"><PiClockBold /> เวลาเข้า-ออกห้องจริง
                {tin != null && tout != null && <span className="font-normal text-gray-500">· ใช้ห้อง {tout - tin} นาที (จองไว้ {b.end_min - b.start_min}){over ? <Tag color="red" className="ml-1!">เกินเวลา {over} นาที</Tag> : null}</span>}
            </div>
            {!canRecord ? <div className="text-xs text-gray-500">บันทึกได้ตั้งแต่วันผ่าตัด</div> : (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-gray-500">เข้าห้อง</span>
                    <TimePicker value={toDay(tin)} onChange={d => setTin(toMin(d))} format="HH:mm" minuteStep={5} needConfirm={false} placeholder="--:--" style={{ width: 100 }} />
                    <span className="text-xs text-gray-500">ออกห้อง</span>
                    <TimePicker value={toDay(tout)} onChange={d => setTout(toMin(d))} format="HH:mm" minuteStep={5} needConfirm={false} placeholder="--:--" style={{ width: 100 }} disabled={tin == null} />
                    {b.actual_in_min == null
                        ? <Button type="primary" loading={busy} onClick={() => save(nowMin(), null)}>เข้าห้องตอนนี้</Button>
                        : b.actual_out_min == null && <Button type="primary" loading={busy} onClick={() => save(b.actual_in_min, nowMin())}>ออกห้องตอนนี้</Button>}
                    {dirty && <Button loading={busy} onClick={() => save(tin, tout)}>บันทึกเวลาที่แก้</Button>}
                </div>
            )}
        </div>
    );
}
