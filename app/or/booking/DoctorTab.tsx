'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { Alert, Button, Empty, Select, Tag } from 'antd';
import dayjs from 'dayjs';
import { PiCalendarCheckBold, PiXBold } from 'react-icons/pi';
import { getUserProfile } from '../../lib/auth';
import { useStoredChoice } from '../../lib/useStoredChoice';
import {
    ANES, DAY_START, N, ROLES, STEP, addDays, autoFill, blockConflicts, blockFits, blockHeld, blocksOn, busyWith, diffFloor,
    effectiveReq, equipStatus, missingFixed, occupancy, onDuty, shortRoles, slotStart, tm,
    type AnesType, type Assign, type Booking, type CaseType, type Room, type Setup, type Staff,
} from './orLogic';
import type { Preset } from './FindTab';

/** ช่วงต่อเนื่องที่เป็นจริง [a, b) */
const runs = (arr: boolean[]) => {
    const out: [number, number][] = []; let cur: number | null = null;
    for (let i = 0; i <= arr.length; i++) {
        const ok = i < arr.length && arr[i];
        if (ok && cur === null) cur = i;
        if (!ok && cur !== null) { out.push([cur, i]); cur = null; }
    }
    return out;
};
const hrs = (l: [number, number][]) => l.reduce((t, [a, b]) => t + (b - a) * STEP, 0) / 60;
const fmtH = (h: number) => String(Math.round(h * 10) / 10);
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const noSubscribe = () => () => {};
/** id ของ preset ให้ตารางจองเปิดช่องใหม่ทุกครั้งที่กด (ค่าลบ ไม่ชนกับ FindTab ที่ใช้เวลา) */
let presetSeq = 0;
const nextId = () => --presetSeq;

/** ช่องนี้ติดบล็อกที่ยังกันไว้ให้คนอื่น (ไม่ใช่ของแพทย์คนนี้ และไม่ใช่ของประเภทเคสที่เลือก) */
const blockedFor = (st: Setup, roomId: number, date: string, s: number, e: number, caseId: number | undefined, surgId: number) =>
    blocksOn(st.blocks, roomId, date).find(b => b.start_min < e && b.end_min > s && blockHeld(b, date, st.today) && !blockFits(b, caseId ?? 0, [surgId]));

const shortName = (role: string) => ROLES.find(q => q.id === role)?.name.replace(/ \(.*\)/, '') ?? role;
/** ห้องนี้ช่วง [s, e) ใช้กับเคสนี้ของแพทย์คนนี้ได้ไหม: เหตุผลที่ไม่ได้ (ว่าง = ได้) และทีมที่ระบบจัดให้ */
const roomCheck = (st: Setup, sf: Staff, date: string, day: Booking[], wk: Record<number, number>, c: CaseType, anes: AnesType, r: Room, s: number, e: number) => {
    const req = { ...effectiveReq(c, anes) }; req.surg = Math.max(1, req.surg ?? 0);
    const why: string[] = [];
    if (r.status !== 'active') return { why: ['ปิดปรับปรุง'], asg: {} as Assign };
    if (day.some(b => b.room_id === r.id && b.start_min < e && b.end_min > s)) why.push('ไม่ว่างในช่วงนี้');
    const miss = missingFixed(st, r, c);
    if (miss.length) why.push(`ขาดอุปกรณ์: ${miss.map(id => st.equipment.find(q => q.id === id)?.name).join(', ')}`);
    const sh = equipStatus(st, day, r, c, s, e).filter(x => x.shared && !x.ok);
    if (sh.length) why.push(`อุปกรณ์ใช้ร่วมหมด: ${sh.map(x => x.name).join(', ')}`);
    const asg = autoFill(st, day, req, r, date, s, e, { surg: [sf.id] }, wk);
    const short = shortRoles(req, asg);
    if (short.length) why.push(`คนไม่พอ: ${short.map(x => `${shortName(x.role)} ขาด ${x.need - x.have}`).join(', ')}`);
    const bc = blockConflicts(st, r.id, date, s, e, c.id, Object.values(asg).flat());
    if (bc.length) why.push(`ติดบล็อกของ ${bc.map(b => b.owner_name).join(', ')}`);
    return { why, asg };
};

interface Slots { dfree: boolean[]; book: boolean[]; occ: Record<number, (number | null)[]>; why: Record<number, string[]> }
/**
 * ต่อช่อง 30 นาที: แพทย์ว่างไหม (ในเวร ไม่ลา ไม่ติดเคส ไม่ใช่เวลาที่ผ่านไปแล้ว)
 * และต่อห้อง: ใช้ได้ไหม (why = '' ได้) — ห้องว่าง รองรับเคส ไม่ติดบล็อกคนอื่น
 * ถ้าเลือกประเภทเคสแล้ว ตรวจอุปกรณ์ใช้ร่วมและจัดคนครบทุกตำแหน่งด้วย (ตรวจเฉพาะช่องที่แพทย์ว่าง)
 * book = แพทย์ว่าง และมีห้องที่ใช้ได้อย่างน้อย 1 ห้อง
 */
const slotsOf = (st: Setup, sf: Staff, date: string, day: Booking[], c: CaseType | undefined, anes: AnesType, wk: Record<number, number>): Slots => {
    const occ = occupancy(st.rooms, day);
    const past = date < st.today ? N : date === st.today ? Math.ceil((nowMin() - DAY_START) / STEP) : 0;
    const dfree: boolean[] = [], book: boolean[] = [], why: Record<number, string[]> = {};
    st.rooms.forEach(r => { why[r.id] = []; });
    for (let i = 0; i < N; i++) {
        const s = slotStart(i), e = s + STEP;
        dfree[i] = i >= past && onDuty(sf, date, s, e) && !busyWith(day, sf.id, s, e);
        for (const r of st.rooms) {
            const blk = blockedFor(st, r.id, date, s, e, c?.id, sf.id);
            why[r.id][i] = r.status !== 'active' ? 'ปิดปรับปรุง'
                : occ[r.id][i] ? 'ไม่ว่าง'
                    : missingFixed(st, r, c).length ? 'อุปกรณ์ไม่รองรับเคสที่เลือก'
                        : blk ? `บล็อกของ ${blk.owner_name} (ทุกคนจองได้ตั้งแต่ ${addDays(date, -blk.release_days)})`
                            : c && dfree[i] ? roomCheck(st, sf, date, day, wk, c, anes, r, s, e).why.join(' · ') : '';
        }
        book[i] = dfree[i] && st.rooms.some(r => why[r.id][i] === '');
    }
    return { dfree, book, occ, why };
};

/**
 * ตารางแพทย์: เลือกศัลยแพทย์ (และประเภทเคส) แล้วเห็นในไทม์ไลน์เดียวกันว่า
 * ช่วงไหนแพทย์ว่าง และห้องผ่าตัดห้องไหนว่างตรงกัน → เลือกช่วง เลือกห้อง แล้วไปหน้าจองเพื่อกรอก HN
 */
export default function DoctorTab({ st, date, bookings, weekLoad, setDate, openDay }: {
    st: Setup; date: string; bookings: Booking[]; weekLoad: Record<number, number>;
    setDate: (d: string) => void; openDay: (d: string, p: Preset) => void;
}) {
    const surgeons = st.staff.filter(x => x.role === 'surg');
    const me = useSyncExternalStore(noSubscribe, () => getUserProfile()?.username ?? '', () => '');
    const mine0 = surgeons.find(x => x.username && x.username === me) ?? surgeons[0];
    const [docId, pickDoc] = useStoredChoice<string>('or-booking.doc', String(mine0?.id ?? ''), surgeons.map(x => String(x.id)));
    const [caseId, setCaseId] = useState<number | undefined>();
    const [anes, setAnes] = useState<AnesType | null>(null);
    /** ช่วงที่เลือก: a,b = ช่อง [a, b) · wa,wb = ขอบของช่วงว่างที่เลือกมา · room = ห้องที่คลิก */
    const [sel, setSel] = useState<{ date: string; a: number; b: number; wa: number; wb: number; room?: number } | null>(null);
    const [roomPick, setRoomPick] = useState<number | null>(null);

    const sf = surgeons.find(x => String(x.id) === docId) ?? surgeons[0];
    const day = bookings.filter(b => b.op_date === date);
    const c = st.case_types.find(x => x.id === caseId);
    const anesType: AnesType = anes ?? c?.anes_default ?? 'ga';
    const Sl = sf ? slotsOf(st, sf, date, day, c, anesType, weekLoad) : null;

    if (!sf || !Sl) return <div className="rounded-xl bg-white p-5 shadow-sm">ยังไม่มีศัลยแพทย์ในระบบ — เพิ่มได้ที่แท็บ “บุคลากร/ทีม” (ตำแหน่งศัลยแพทย์)</div>;

    const cur = sel?.date === date ? sel : null;
    const leave = sf.leave.includes(date);
    const myCases = day.filter(b => b.staff_ids.includes(sf.id)).sort((a, b) => a.start_min - b.start_min);
    const book = runs(Sl.book), freeW = runs(Sl.dfree), noRoom = runs(Sl.dfree.map((d, i) => d && !Sl.book[i]));
    const caseH = myCases.reduce((t, b) => t + b.end_min - b.start_min, 0) / 60;
    const inSel = (i: number) => !!cur && i >= cur.a && i < cur.b;

    /** เลือกช่วงจากช่วงว่าง [wa, wb) เริ่มที่ a (ค่าเริ่มต้นยาว 2 ชม. หรือเท่าที่ว่าง) */
    const pick = (wa: number, wb: number, a = wa, room?: number) => {
        setSel({ date, a, b: Math.min(wb, a + 4), wa, wb, room }); setRoomPick(room ?? null);
    };
    /** คลิกช่องห้องที่ว่าง: หาช่วงที่ทั้งแพทย์ว่าง และห้องนี้ว่างต่อเนื่อง */
    const clickRoomCell = (r: Room, i: number) => {
        const ok = (k: number) => Sl.dfree[k] && Sl.why[r.id][k] === '';
        if (!ok(i)) return;
        let wa = i, wb = i + 1;
        while (wa > 0 && ok(wa - 1)) wa--;
        while (wb < N && ok(wb)) wb++;
        pick(wa, wb, i, r.id);
    };

    const cand = cur && c ? st.rooms.map(r => { const k = roomCheck(st, sf, date, day, weekLoad, c, anesType, r, slotStart(cur.a), slotStart(cur.b)); return { r, ok: !k.why.length, why: k.why, asg: k.asg }; }) : null;
    const chosen = cand ? (cand.find(x => x.r.id === roomPick && x.ok) ?? cand.find(x => x.ok)) : undefined;

    const caseColor = (b: Booking) => st.case_types.find(x => x.id === b.case_type_id)?.color ?? '#888';
    const caseName = (b: Booking) => st.case_types.find(x => x.id === b.case_type_id)?.name ?? '-';
    const roomName = (id: number) => { const r = st.rooms.find(x => x.id === id); return r ? `${r.name}${r.floor ? ` · ${r.floor}` : ''}` : '-'; };
    const labels = Array.from({ length: N / 4 }, (_, k) => <span key={k} className="text-[10px] text-gray-400" style={{ gridColumn: 'span 4' }}>{tm(DAY_START + k * 120)}</span>);

    const cell = (key: React.Key, cls: string, title?: string, style?: React.CSSProperties, onClick?: () => void) =>
        <i key={key} title={title} style={style} onClick={onClick}
            className={`block h-full border-r border-white/70 not-italic ${onClick ? 'cursor-pointer hover:outline-2 hover:outline-teal-700' : ''} ${cls}`} />;

    const docCells = Array.from({ length: N }, (_, i) => {
        const s = slotStart(i), e = s + STEP;
        const bk = myCases.find(b => b.start_min < e && b.end_min > s);
        if (bk) return cell(i, '', `${caseName(bk)} · ${roomName(bk.room_id)} ${tm(bk.start_min)}–${tm(bk.end_min)}`, { background: caseColor(bk) });
        if (inSel(i)) return cell(i, 'bg-teal-700');
        if (Sl.book[i]) return cell(i, 'bg-emerald-500/60', 'แพทย์ว่าง และมีห้องว่าง — นัดได้', undefined, () => { const w = book.find(([a, b]) => i >= a && i < b)!; pick(w[0], w[1], i); });
        if (Sl.dfree[i]) return cell(i, 'bg-amber-100 outline outline-amber-400 -outline-offset-1', 'แพทย์ว่าง แต่ไม่มีห้องว่าง/ห้องที่รองรับ');
        return cell(i, 'bg-slate-200', leave ? 'ลา' : 'นอกเวร / ติดเคส / เลยเวลาแล้ว');
    });

    /* 7 วันถัดไป: จำนวนเคสของแพทย์ และชั่วโมงที่นัดได้ */
    const week = Array.from({ length: 7 }, (_, k) => {
        const d = addDays(date, k), dd = bookings.filter(b => b.op_date === d);
        const n = dd.filter(b => b.staff_ids.includes(sf.id)).length;
        return { d, n, h: hrs(runs(slotsOf(st, sf, d, dd, c, anesType, weekLoad).book)), lv: sf.leave.includes(d) };
    });

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3 rounded-xl bg-white p-4 shadow-sm">
                <label className="flex flex-col gap-0.5 text-xs text-gray-500">แพทย์
                    <Select className="w-64" showSearch optionFilterProp="label" value={sf.id}
                        onChange={v => { pickDoc(String(v)); setSel(null); }} options={surgeons.map(x => ({ value: x.id, label: x.name }))} />
                </label>
                <label className="flex flex-col gap-0.5 text-xs text-gray-500">ประเภทเคสที่จะนัด
                    <Select className="w-64" allowClear placeholder="ยังไม่เลือก (ดูห้องว่างทุกห้อง)" value={caseId}
                        onChange={v => { setCaseId(v); setAnes(null); setRoomPick(null); }} options={st.case_types.map(x => ({ value: x.id, label: x.name }))} />
                </label>
                {c && (
                    <label className="flex flex-col gap-0.5 text-xs text-gray-500">การระงับความรู้สึก
                        <Select className="w-52" value={anesType} onChange={v => { setAnes(v); setRoomPick(null); }} options={ANES.map(a => ({ value: a.id, label: a.name }))} />
                    </label>
                )}
                <span className="pb-1.5 text-sm text-gray-500">เวร {tm(sf.shift_start)}–{tm(sf.shift_end)}{sf.floor ? ` · ${sf.floor}` : ''}</span>
            </div>

            {leave && <Alert type="warning" showIcon title="แพทย์ท่านนี้ลาในวันที่เลือก — นัดผ่าตัดไม่ได้" />}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi v={myCases.length} t="เคสผ่าตัดของแพทย์" />
                <Kpi v={fmtH(caseH)} t="ชม. ที่มีเคส" />
                <Kpi v={fmtH(hrs(freeW))} t={`ชม. แพทย์ว่าง${date === st.today ? ' (นับจากตอนนี้)' : ''}`} />
                <Kpi v={fmtH(hrs(book))} t="ชม. นัดได้จริง (แพทย์ว่าง + มีห้องว่าง)" good />
            </div>

            <div className="rounded-xl bg-white p-4 shadow-sm">
                <h3 className="m-0 mb-2 text-[15px] font-bold">ไทม์ไลน์ของวัน — แพทย์และห้องผ่าตัดในเวลาเดียวกัน</h3>
                <div className="overflow-x-auto">
                    <div className="min-w-[760px]">
                        <Row label={<b>{sf.name}</b>}><div className="grid h-9 overflow-hidden rounded-md" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>{docCells}</div></Row>
                        <Row label={null}><div className="grid" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>{labels}</div></Row>
                        <div className="mt-2 mb-1 text-xs text-gray-500">สถานะห้องผ่าตัด{c ? ` (กรองตามเคส “${c.name}”)` : ''} — คลิกช่องสีเขียวเพื่อนัดในห้องนั้น{!c && <b className="text-amber-700"> · เลือกประเภทเคสเพื่อให้ระบบตรวจอุปกรณ์และจำนวนคนด้วย</b>}</div>
                        {st.rooms.map(r => {
                            const miss = c ? missingFixed(st, r, c) : [];
                            const tag = r.status !== 'active' ? 'ปิดปรับปรุง' : miss.length ? 'ไม่รองรับเคสนี้' : '';
                            const cells = Array.from({ length: N }, (_, i) => {
                                const id = Sl.occ[r.id][i];
                                if (id) { const b = day.find(x => x.id === id)!; return cell(i, '', `${r.name} ไม่ว่าง · ${caseName(b)} ${tm(b.start_min)}–${tm(b.end_min)}`, { background: caseColor(b) }); }
                                const why = Sl.why[r.id][i], s = slotStart(i);
                                if (r.status !== 'active' || miss.length) return cell(i, 'bg-slate-200', why);
                                if (why.startsWith('บล็อก')) return cell(i, 'bg-violet-200', why);
                                if (cur?.room === r.id && inSel(i)) return cell(i, 'bg-teal-700');
                                if (!Sl.dfree[i]) return cell(i, 'bg-emerald-50 outline outline-emerald-200 -outline-offset-1', `${r.name} ว่าง (แพทย์ไม่ว่าง)`);
                                if (why) return cell(i, 'bg-amber-100 outline outline-amber-400 -outline-offset-1', `${r.name} ห้องว่าง แต่ ${why}`);
                                const outHours = s < r.open_min || s >= r.close_min;
                                return cell(i, outHours ? 'bg-emerald-200' : 'bg-emerald-400/70', `${r.name} ว่าง${outHours ? ' (นอกเวลาเคสนัด)' : ''} — คลิกเพื่อนัด`, undefined, () => clickRoomCell(r, i));
                            });
                            return (
                                <Row key={r.id} label={<span className="text-sm">{r.name}{r.floor ? <span className="text-gray-400"> · {r.floor}</span> : null}{tag && <Tag className="m-0! ml-1! text-[11px]!">{tag}</Tag>}</span>}>
                                    <div className="grid h-6 overflow-hidden rounded" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }}>{cells}</div>
                                </Row>
                            );
                        })}
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                            <Legend cls="bg-emerald-500/60">แพทย์ว่าง + ห้องว่าง (นัดได้)</Legend>
                            <Legend cls="bg-amber-100 outline outline-amber-400">แพทย์ว่าง แต่ห้อง/อุปกรณ์/คนไม่พอ</Legend>
                            <Legend cls="bg-emerald-200">ห้องว่าง นอกเวลาเคสนัด</Legend>
                            <Legend cls="bg-violet-200">บล็อกของแผนก/แพทย์อื่น</Legend>
                            <Legend cls="bg-slate-200">นอกเวร/ปิด/ไม่รองรับ</Legend>
                            {st.case_types.map(k => <Legend key={k.id} color={k.color}>{k.name}</Legend>)}
                        </div>
                    </div>
                </div>
            </div>

            {cur && (
                <div className="rounded-xl border-2 border-teal-600 bg-white p-4 shadow-sm">
                    <div className="mb-3 flex items-center gap-2">
                        <h3 className="m-0 text-[15px] font-bold">นัดผ่าตัดกับ {sf.name} · {tm(slotStart(cur.a))}–{tm(slotStart(cur.b))} <span className="font-normal text-gray-500">({(cur.b - cur.a) * STEP / 60} ชม.)</span></h3>
                        <Button className="ml-auto" type="text" aria-label="ปิด" icon={<PiXBold />} onClick={() => setSel(null)} />
                    </div>
                    <div className="flex flex-wrap gap-3">
                        <label className="flex flex-col gap-0.5 text-xs text-gray-500">เริ่ม
                            <Select className="w-28" value={cur.a} onChange={a => setSel({ ...cur, a, b: Math.max(cur.b, a + 1) })}
                                options={Array.from({ length: cur.wb - cur.wa }, (_, k) => ({ value: cur.wa + k, label: tm(slotStart(cur.wa + k)) }))} />
                        </label>
                        <label className="flex flex-col gap-0.5 text-xs text-gray-500">สิ้นสุด
                            <Select className="w-28" value={cur.b} onChange={b => setSel({ ...cur, b })}
                                options={Array.from({ length: cur.wb - cur.a }, (_, k) => ({ value: cur.a + k + 1, label: tm(slotStart(cur.a + k + 1)) }))} />
                        </label>
                        {!c && (
                            <label className="flex flex-col gap-0.5 text-xs text-gray-500">ประเภทเคส *
                                <Select className="w-64" placeholder="— เลือกประเภทเคส —" value={caseId}
                                    onChange={v => { setCaseId(v); setAnes(null); }} options={st.case_types.map(x => ({ value: x.id, label: x.name }))} />
                            </label>
                        )}
                    </div>
                    {!cand ? (
                        <Alert className="mt-3" type="info" showIcon title="เลือกประเภทเคส ระบบจะแสดงห้องที่ว่าง อุปกรณ์ครบ และมีคนพอในช่วงเวลานี้" />
                    ) : (
                        <>
                            <div className="mt-3 mb-1 text-sm font-bold">เลือกห้อง</div>
                            <div className="space-y-1.5">
                                {cand.map(x => (
                                    <div key={x.r.id} className="flex flex-wrap items-center gap-2">
                                        <Button size="small" disabled={!x.ok} type={chosen?.r.id === x.r.id ? 'primary' : 'default'} onClick={() => setRoomPick(x.r.id)} className="min-w-28">
                                            {chosen?.r.id === x.r.id ? '✓ ' : ''}{x.r.name}{x.r.floor ? ` · ${x.r.floor}` : ''}
                                        </Button>
                                        <span className={`text-xs ${x.ok ? 'text-emerald-700' : 'text-gray-500'}`}>{x.ok ? 'ว่าง อุปกรณ์ครบ คนพอ' : x.why.join(' · ')}</span>
                                    </div>
                                ))}
                            </div>
                            {chosen ? (
                                <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm">
                                    <b>ทีมที่ระบบจัดให้ใน {chosen.r.name}</b>
                                    {ROLES.map(ro => {
                                        const ids = chosen.asg[ro.id] ?? [];
                                        return ids.length ? <div key={ro.id}><span className="text-gray-500">{ro.name}:</span> {ids.map(id => { const p = st.staff.find(q => q.id === id); return p ? `${p.name}${diffFloor(p, chosen.r) ? ' ⚠ต่างชั้น' : ''}` : id; }).join(', ')}</div> : null;
                                    })}
                                </div>
                            ) : (
                                <Alert className="mt-3" type="error" showIcon title={`ไม่มีห้องที่พร้อมสำหรับ “${c!.name}” ในช่วง ${tm(slotStart(cur.a))}–${tm(slotStart(cur.b))} — ลองปรับช่วงให้สั้นลง หรือเลือกวันอื่น`} />
                            )}
                        </>
                    )}
                    <div className="mt-3 flex gap-2">
                        <Button type="primary" icon={<PiCalendarCheckBold />} disabled={!chosen}
                            onClick={() => chosen && openDay(date, { id: nextId(), date, room: chosen.r.id, s: slotStart(cur.a), e: slotStart(cur.b), caseId: c!.id, anes: anesType, surgeonId: sf.id })}>
                            ไปหน้าจอง (กรอก HN ผู้ป่วย)
                        </Button>
                        <Button onClick={() => setSel(null)}>ปิด</Button>
                    </div>
                </div>
            )}

            <div className="grid gap-3 lg:grid-cols-2">
                <div className="space-y-3">
                    <div className="rounded-xl bg-white p-4 shadow-sm">
                        <h3 className="m-0 mb-2 text-[15px] font-bold">ช่วงที่นัดคนไข้ได้ — เลือกเพื่อนัด</h3>
                        {!book.length ? <div className="text-sm text-gray-500">ไม่มีช่วงที่ทั้งแพทย์และห้องว่างพร้อมกันในวันนี้</div> : book.map(([a, b]) => {
                            const full = st.rooms.filter(r => Sl.why[r.id].slice(a, b).every(x => x === ''));
                            return (
                                <div key={a} className="flex flex-wrap items-center gap-2 border-b border-gray-100 py-2 last:border-b-0">
                                    <b>นัดได้ {tm(slotStart(a))}–{tm(slotStart(b))}</b><Tag color="green" className="m-0!">{(b - a) * STEP / 60} ชม.</Tag>
                                    <span className="flex flex-col gap-0.5 text-xs text-gray-500">{full.length ? `ห้องว่างตลอดช่วง: ${full.map(r => r.name).join(', ')}` : 'ห้องว่างไม่ตลอดช่วง — ปรับช่วงเวลาให้สั้นลงในแผงนัด'}</span>
                                    <Button size="small" type="primary" className="ml-auto" onClick={() => pick(a, b)}>นัดผ่าตัดในช่วงนี้</Button>
                                </div>
                            );
                        })}
                        {!!noRoom.length && (
                            <>
                                <div className="mt-2 text-xs text-gray-500">ช่วงที่แพทย์ว่างแต่นัดไม่ได้:</div>
                                {noRoom.map(([a, b]) => <div key={a} className="flex items-center gap-2 py-1 text-sm"><b>{tm(slotStart(a))}–{tm(slotStart(b))}</b><Tag color="red" className="m-0!">{c ? `ไม่มีห้องที่พร้อมสำหรับ ${c.name} (ห้อง/อุปกรณ์/คนไม่พอ)` : 'ไม่มีห้องว่าง'}</Tag></div>)}
                            </>
                        )}
                    </div>
                    <div className="rounded-xl bg-white p-4 shadow-sm">
                        <h3 className="m-0 mb-2 text-[15px] font-bold">เคสผ่าตัดของแพทย์วันนี้ ({myCases.length})</h3>
                        {!myCases.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีเคสในวันที่เลือก" /> : myCases.map(b => (
                            <div key={b.id} className="mb-1.5 flex flex-wrap items-center gap-3 rounded-lg border-l-4 bg-gray-50 px-3 py-2 text-sm" style={{ borderColor: caseColor(b) }}>
                                <b className="min-w-24">{tm(b.start_min)}–{tm(b.end_min)}</b>
                                <b>{caseName(b)}</b>
                                <span className="text-gray-500">{roomName(b.room_id)}</span>
                                <span className="text-gray-500">{b.hn ? `HN ${b.hn}` : 'ไม่ระบุผู้ป่วย'}</span>
                                <span className="text-gray-500">ทีมงานอีก {b.staff_ids.filter(id => id !== sf.id).length} คน</span>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="rounded-xl bg-white p-4 shadow-sm">
                    <h3 className="m-0 mb-2 text-[15px] font-bold">7 วันถัดไป (กดเพื่อดูวันนั้น)</h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                        {week.map((w, k) => (
                            <button key={w.d} type="button" onClick={() => { setDate(w.d); setSel(null); }}
                                className={`cursor-pointer rounded-lg border px-3 py-2 text-left ${k === 0 ? 'border-teal-600 bg-teal-50' : 'border-gray-200 bg-white hover:border-teal-400'}`}>
                                <b className="block text-sm">{dayjs(w.d).locale('th').format('ddd D MMM')}</b>
                                <span className={`text-xs ${w.lv ? 'text-red-600' : 'text-gray-500'}`}>{w.lv ? 'ลา' : `${w.n} เคส · นัดได้ ${fmtH(w.h)} ชม.`}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-2 py-0.5">
            <div className="w-40 shrink-0 truncate">{label}</div>
            <div className="min-w-0 flex-1">{children}</div>
        </div>
    );
}
function Legend({ cls, color, children }: { cls?: string; color?: string; children: React.ReactNode }) {
    return <span className="flex items-center gap-1.5"><i className={`inline-block h-3 w-3 rounded-sm ${cls ?? ''}`} style={color ? { background: color } : undefined} />{children}</span>;
}
function Kpi({ v, t, good }: { v: React.ReactNode; t: string; good?: boolean }) {
    return (
        <div className={`rounded-xl border-l-4 bg-white px-4 py-3 shadow-sm ${good ? 'border-emerald-500' : 'border-gray-200'}`}>
            <b className={`block text-2xl ${good ? 'text-emerald-700' : ''}`}>{v}</b>
            <span className="flex flex-col gap-0.5 text-xs text-gray-500">{t}</span>
        </div>
    );
}
