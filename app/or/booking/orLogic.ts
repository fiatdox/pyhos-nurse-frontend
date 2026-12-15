/**
 * ระบบจองห้องผ่าตัด — ชนิดข้อมูลและกติกา (สำเนาฝั่งหน้าจอเพื่อแสดงผลทันที)
 * กติกาจริงที่ใช้ตอนบันทึกอยู่ที่เซิร์ฟเวอร์ src/utils/orBooking.ts — แก้ต้องแก้ให้ตรงกัน
 */
import { getAuthHeaders } from '../../lib/auth';

export const DAY_START = 360;   // 06:00
export const DAY_END = 1320;    // 22:00
export const STEP = 30;
export const N = (DAY_END - DAY_START) / STEP;

export const ROLES = [
    { id: 'surg', name: 'ศัลยแพทย์' },
    { id: 'anes', name: 'วิสัญญีแพทย์' },
    { id: 'scrub', name: 'พยาบาลส่งเครื่องมือ (Scrub)' },
    { id: 'circ', name: 'พยาบาลช่วยรอบนอก (Circulating)' },
    { id: 'anrn', name: 'วิสัญญีพยาบาล' },
    { id: 'aide', name: 'ผู้ช่วย/พนักงานเปล' },
] as const;
export type Role = typeof ROLES[number]['id'];
export const roleName = (r: string) => ROLES.find(x => x.id === r)?.name ?? r;

export const ANES = [
    { id: 'ga', name: 'ดมยาสลบทั่วตัว (GA)', short: 'GA' },
    { id: 'reg', name: 'ระงับความรู้สึกเฉพาะส่วน (Regional)', short: 'Regional' },
    { id: 'mac', name: 'ยาชาเฉพาะที่ + ยาระงับประสาท (MAC)', short: 'MAC' },
    { id: 'none', name: 'ไม่ต้องใช้วิสัญญี', short: 'ไม่ใช้วิสัญญี' },
] as const;
export type AnesType = typeof ANES[number]['id'];
export const anesShort = (t: string) => ANES.find(x => x.id === t)?.short ?? t;

export interface Equipment { id: number; name: string; shared: boolean; qty: number; turn_min: number }
export interface Room { id: number; name: string; floor: string | null; status: 'active' | 'maint' | string; note: string | null; equipment_ids: number[]; sort_order: number; open_min: number; close_min: number }
export interface CaseType { id: number; name: string; color: string; anes_default: AnesType; required_equipment_ids: number[]; staff_req: Partial<Record<Role, number>> }
export interface Staff { id: number; name: string; role: Role; floor: string | null; shift_start: number; shift_end: number; username: string | null; leave: string[] }
export interface Team { id: number; name: string; note: string | null; member_ids: number[] }
export interface Booking {
    id: number; room_id: number; op_date: string; start_min: number; end_min: number; case_type_id: number;
    hn: string | null; patient_name: string | null; note: string | null; anes_type: AnesType; asa: string | null;
    preop_done: boolean; anes_note: string | null; team_id: number | null; staff_ids: number[]; created_by: string | null;
    actual_in_min: number | null; actual_out_min: number | null;
}
/** บล็อกห้องรายสัปดาห์ของแผนก/แพทย์ · released = วันที่ปล่อยก่อนกำหนด */
export interface Block {
    id: number; room_id: number; weekday: number; start_min: number; end_min: number; owner_name: string;
    case_type_ids: number[]; surgeon_ids: number[]; release_days: number; valid_from: string | null; valid_to: string | null; released: string[];
}
export interface Setup { equipment: Equipment[]; rooms: Room[]; case_types: CaseType[]; staff: Staff[]; teams: Team[]; blocks: Block[]; today: string }

export const headers = () => getAuthHeaders();
export const pad = (n: number) => String(n).padStart(2, '0');
export const tm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const slotStart = (i: number) => DAY_START + i * STEP;

/** ไม่ใช้วิสัญญี = ไม่ต้องมีวิสัญญีแพทย์/พยาบาล · GA = อย่างน้อยอย่างละ 1 */
export const effectiveReq = (c: CaseType, anes: AnesType): Partial<Record<Role, number>> => {
    const r = { ...(c.staff_req ?? {}) };
    if (anes === 'none') { r.anes = 0; r.anrn = 0; }
    else if (anes === 'ga') { r.anes = Math.max(1, r.anes ?? 0); r.anrn = Math.max(1, r.anrn ?? 0); }
    return r;
};

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && a1 > b0;

export const onDuty = (sf: Staff, date: string, s: number, e: number) => sf.shift_start <= s && sf.shift_end >= e && !sf.leave.includes(date);
export const busyWith = (day: Booking[], id: number, s: number, e: number) => day.find(b => b.staff_ids.includes(id) && overlaps(s, e, b.start_min, b.end_min));
export const freeStaff = (st: Setup, day: Booking[], role: Role, date: string, s: number, e: number) =>
    st.staff.filter(x => x.role === role && onDuty(x, date, s, e) && !busyWith(day, x.id, s, e));
/** เหตุที่คนนี้มาไม่ได้ (ว่าง = มาได้) */
export const whyNot = (sf: Staff, day: Booking[], date: string, s: number, e: number) =>
    sf.leave.includes(date) ? 'ลา' : !(sf.shift_start <= s && sf.shift_end >= e) ? `นอกเวร ${tm(sf.shift_start)}–${tm(sf.shift_end)}` : busyWith(day, sf.id, s, e) ? 'ติดเคสอื่น' : '';
export const workload = (day: Booking[], id: number) => day.filter(b => b.staff_ids.includes(id)).reduce((a, b) => a + b.end_min - b.start_min, 0);
export const diffFloor = (sf: Staff, rm: Room) => !!rm.floor && !!sf.floor && sf.floor !== rm.floor;
const floorRank = (sf: Staff, rm: Room) => (sf.floor === rm.floor ? 0 : !sf.floor ? 1 : 2);
/** นาทีที่ได้รับมอบหมายต่อคน ในชุดการจองที่ให้มา (เช่น ทั้งสัปดาห์) */
export const loadMap = (bookings: Booking[]) => { const m: Record<number, number> = {}; bookings.forEach(b => b.staff_ids.forEach(id => { m[id] = (m[id] ?? 0) + b.end_min - b.start_min; })); return m; };
/** เรียงคนว่าง: ชั้นเดียวกับห้องก่อน แล้วคนที่มีงานวันนี้น้อยกว่า แล้วคนที่งานทั้งสัปดาห์น้อยกว่า (เกลี่ยงาน) */
export const rankPool = (pool: Staff[], rm: Room, day: Booking[], wk: Record<number, number> = {}) =>
    pool.slice().sort((a, b) => floorRank(a, rm) - floorRank(b, rm) || workload(day, a.id) - workload(day, b.id) || (wk[a.id] ?? 0) - (wk[b.id] ?? 0));

export type Assign = Partial<Record<Role, number[]>>;
/** เติมคนให้ครบตามจำนวนที่เคสต้องการ โดยคงคนที่เลือกไว้แล้ว (ถ้ายังว่าง) */
export const autoFill = (st: Setup, day: Booking[], req: Partial<Record<Role, number>>, rm: Room, date: string, s: number, e: number, cur: Assign, wk: Record<number, number> = {}): Assign => {
    const out: Assign = {};
    for (const [role, n] of Object.entries(req) as [Role, number][]) {
        if (!n) continue;
        const keep = (cur[role] ?? []).filter(id => { const sf = st.staff.find(x => x.id === id); return sf && sf.role === role && onDuty(sf, date, s, e) && !busyWith(day, id, s, e); }).slice(0, n);
        const pool = rankPool(freeStaff(st, day, role, date, s, e).filter(x => !keep.includes(x.id)), rm, day, wk);
        out[role] = [...keep, ...pool.slice(0, n - keep.length).map(x => x.id)];
    }
    return out;
};
export const shortRoles = (req: Partial<Record<Role, number>>, asg: Assign) =>
    (Object.entries(req) as [Role, number][]).filter(([r, n]) => n > 0 && (asg[r] ?? []).length < n).map(([r, n]) => ({ role: r, need: n, have: (asg[r] ?? []).length }));

/** อุปกรณ์ใช้ร่วม: ใช้พร้อมกันสูงสุดในช่วง [s, e) รวมเวลาพัก/ฆ่าเชื้อหลังแต่ละเคส */
export const sharedUsage = (eq: Equipment, cases: CaseType[], day: Booking[], s: number, e: number) => {
    const turn = eq.turn_min || 0;
    const iv = day.filter(b => cases.find(c => c.id === b.case_type_id)?.required_equipment_ids.includes(eq.id))
        .map(b => [b.start_min, b.end_min + turn] as const).filter(([a, z]) => a < e + turn && z > s);
    const pts = [s, ...iv.map(x => x[0]).filter(a => a > s && a < e + turn)];
    const used = Math.max(0, ...pts.map(p => iv.filter(([a, z]) => a <= p && p < z).length));
    return { used, avail: eq.qty - used };
};
/** สถานะอุปกรณ์ของเคสในห้องนี้ ช่วงนี้ */
export const equipStatus = (st: Setup, day: Booking[], rm: Room, c: CaseType, s: number, e: number) =>
    c.required_equipment_ids.map(id => {
        const eq = st.equipment.find(x => x.id === id);
        if (!eq) return { id, name: `#${id}`, shared: false, ok: true, info: '' };
        if (eq.shared) { const u = sharedUsage(eq, st.case_types, day, s, e); return { id, name: eq.name, shared: true, ok: u.avail >= 1, info: `ว่าง ${Math.max(0, u.avail)}/${eq.qty}` }; }
        return { id, name: eq.name, shared: false, ok: rm.equipment_ids.includes(id), info: '' };
    });
/** อุปกรณ์ประจำห้องที่ขาดสำหรับเคสนี้ (ไม่นับอุปกรณ์ใช้ร่วม) */
export const missingFixed = (st: Setup, rm: Room, c: CaseType | undefined) =>
    c ? c.required_equipment_ids.filter(id => { const q = st.equipment.find(x => x.id === id); return q && !q.shared && !rm.equipment_ids.includes(id); }) : [];

/** ช่องเวลาของแต่ละห้อง: id การจองที่ครอบช่องนั้น หรือ null */
export const occupancy = (rooms: Room[], day: Booking[]) => {
    const o: Record<number, (number | null)[]> = {};
    rooms.forEach(r => { o[r.id] = new Array(N).fill(null); });
    day.forEach(b => {
        for (let i = (b.start_min - DAY_START) / STEP; i < (b.end_min - DAY_START) / STEP; i++) if (o[b.room_id] && i >= 0 && i < N) o[b.room_id][i] = b.id;
    });
    return o;
};

/** ทีมของเคสนี้จัดได้อีกกี่ทีมในช่วงนี้ (ตามคนว่าง และอุปกรณ์ใช้ร่วม) — null = เคสไม่ระบุจำนวนคน */
export const capacity = (st: Setup, day: Booking[], c: CaseType, date: string, s: number, e: number) => {
    const req = (Object.entries(effectiveReq(c, c.anes_default)) as [Role, number][]).filter(([, n]) => n > 0);
    let v: number | null = req.length ? Math.min(...req.map(([r, n]) => Math.floor(freeStaff(st, day, r, date, s, e).length / n))) : null;
    const sq = c.required_equipment_ids.map(id => st.equipment.find(x => x.id === id)).filter(q => q?.shared).map(q => sharedUsage(q!, st.case_types, day, s, e).avail);
    if (sq.length) { const m = Math.max(0, Math.min(...sq)); v = v === null ? m : Math.min(v, m); }
    return v;
};

/* ---------- บล็อกห้อง (ตรงกับเซิร์ฟเวอร์) ---------- */
export const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export const dateRange = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
export const WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
/** วันแรกที่บล็อกเปิดให้ทุกคนจอง */
export const releaseFrom = (b: Block, date: string) => addDays(date, -b.release_days);
export const blocksOn = (blocks: Block[], roomId: number, date: string) =>
    blocks.filter(b => b.room_id === roomId && b.weekday === weekdayOf(date) && (!b.valid_from || b.valid_from <= date) && (!b.valid_to || b.valid_to >= date));
export const blockHeld = (b: Block, date: string, today: string) => !b.released.includes(date) && today < releaseFrom(b, date);
export const blockFits = (b: Block, caseTypeId: number, staffIds: number[]) => b.case_type_ids.includes(caseTypeId) || b.surgeon_ids.some(id => staffIds.includes(id));
/** บล็อกที่ยังกันไว้และการจองนี้ทับโดยไม่ใช่เจ้าของ */
export const blockConflicts = (st: Setup, roomId: number, date: string, s: number, e: number, caseTypeId: number, staffIds: number[]) =>
    blocksOn(st.blocks, roomId, date).filter(b => overlaps(s, e, b.start_min, b.end_min) && blockHeld(b, date, st.today) && !blockFits(b, caseTypeId, staffIds));

/* ---------- การใช้ห้อง ---------- */
/** ช่องว่างที่สั้นกว่านี้ถือเป็น "เศษ" (รับเคสได้ยาก) */
export const MIN_GAP = 60;
const clip = (a: number, z: number, lo: number, hi: number) => Math.max(0, Math.min(z, hi) - Math.max(a, lo));
export interface RoomDay {
    open: number; booked: number; util: number; gaps: [number, number][]; usable: number; frag: number;
    done: number; actual: number; overrun: number; held: { block: Block; unused: number }[];
}
/** สรุปการใช้ห้องหนึ่งวัน ภายในเวลาเปิดห้องสำหรับเคสนัด */
export const roomDay = (st: Setup, rm: Room, date: string, day: Booking[]): RoomDay => {
    const lo = rm.open_min, hi = rm.close_min, open = Math.max(0, hi - lo);
    const mine = day.filter(b => b.room_id === rm.id).sort((a, b) => a.start_min - b.start_min);
    const booked = mine.reduce((t, b) => t + clip(b.start_min, b.end_min, lo, hi), 0);
    const gaps: [number, number][] = []; let cur = lo;
    for (const b of mine) { if (b.start_min > cur && cur < hi) gaps.push([cur, Math.min(b.start_min, hi)]); cur = Math.max(cur, b.end_min); }
    if (cur < hi) gaps.push([cur, hi]);
    const usable = gaps.filter(([a, z]) => z - a >= MIN_GAP).reduce((t, [a, z]) => t + z - a, 0);
    const frag = gaps.filter(([a, z]) => z - a < MIN_GAP).reduce((t, [a, z]) => t + z - a, 0);
    const doneB = mine.filter(b => b.actual_in_min != null && b.actual_out_min != null);
    const actual = doneB.reduce((t, b) => t + clip(b.actual_in_min!, b.actual_out_min!, lo, hi), 0);
    const overrun = doneB.reduce((t, b) => t + Math.max(0, b.actual_out_min! - b.end_min), 0);
    const held = blocksOn(st.blocks, rm.id, date).filter(b => blockHeld(b, date, st.today)).map(b => ({
        block: b,
        unused: (b.end_min - b.start_min) - mine.filter(x => blockFits(b, x.case_type_id, x.staff_ids)).reduce((t, x) => t + clip(x.start_min, x.end_min, b.start_min, b.end_min), 0),
    }));
    return { open, booked, util: open ? booked / open : 0, gaps, usable, frag, done: doneB.length, actual, overrun, held };
};

/* ---------- ภาระงานบุคลากร ---------- */
export interface RoleDay { role: Role; supply: number; used: number; util: number; onDuty: number }
/** ต่อวัน ต่อตำแหน่ง: ชั่วโมงเวรของคนที่ไม่ลา เทียบชั่วโมงที่ถูกจัดเข้าเคส */
export const roleDay = (st: Setup, date: string, day: Booking[]): RoleDay[] => ROLES.map(({ id: role }) => {
    const ppl = st.staff.filter(x => x.role === role && !x.leave.includes(date));
    const supply = ppl.reduce((t, x) => t + x.shift_end - x.shift_start, 0);
    const ids = new Set(ppl.map(x => x.id));
    const used = day.reduce((t, b) => t + b.staff_ids.filter(id => ids.has(id)).length * (b.end_min - b.start_min), 0);
    return { role, supply, used, util: supply ? used / supply : 0, onDuty: ppl.length };
}).filter(r => r.onDuty > 0 || r.used > 0);
/** ตำแหน่งที่ใช้คนเต็มที่สุดของวัน (คอขวด) */
export const bottleneck = (rows: RoleDay[]) => rows.filter(r => r.used > 0).sort((a, b) => b.util - a.util)[0];

/* ---------- หาช่องจองที่ดีที่สุด ---------- */
export interface SlotHit { date: string; room: Room; s: number; e: number; score: number; tags: { text: string; good: boolean }[]; asg: Assign }
/**
 * ทุกช่องที่จองได้จริง (ห้อง อุปกรณ์ บล็อก และคนครบ) ภายในเวลาเปิดห้อง แล้วให้คะแนน:
 * ต่อจากเคสเดิม/ชนพอดีเคสถัดไป = ห้องไม่เหลือช่องเศษ · อยู่ในบล็อกของเจ้าของ = ใช้บล็อกให้เต็ม · วันใกล้กว่าได้เปรียบเล็กน้อย
 */
export const findSlots = (st: Setup, bookings: Booking[], o: { caseId: number; anes: AnesType; dur: number; dates: string[]; surgeonId?: number }): SlotHit[] => {
    const c = st.case_types.find(x => x.id === o.caseId);
    if (!c) return [];
    const req = effectiveReq(c, o.anes);
    const wk = loadMap(bookings);
    const out: SlotHit[] = [];
    o.dates.forEach((date, di) => {
        const day = bookings.filter(b => b.op_date === date);
        for (const rm of st.rooms) {
            if (rm.status !== 'active' || missingFixed(st, rm, c).length) continue;
            const mine = day.filter(b => b.room_id === rm.id);
            const perRoom: SlotHit[] = [];
            for (let s = rm.open_min; s + o.dur <= rm.close_min; s += STEP) {
                const e = s + o.dur;
                if (mine.some(b => overlaps(s, e, b.start_min, b.end_min))) continue;
                if (equipStatus(st, day, rm, c, s, e).some(x => !x.ok)) continue;
                const cur: Assign = {};
                if (o.surgeonId) {
                    const sf = st.staff.find(x => x.id === o.surgeonId);
                    if (!sf || whyNot(sf, day, date, s, e)) continue;
                    cur.surg = [o.surgeonId];
                }
                const asg = autoFill(st, day, req, rm, date, s, e, cur, wk);
                if (shortRoles(req, asg).length) continue;
                const ids = Object.values(asg).flat();
                if (blockConflicts(st, rm.id, date, s, e, c.id, ids).length) continue;
                const tags: SlotHit['tags'] = []; let score = 0;
                const prevEnd = Math.max(rm.open_min, ...mine.filter(b => b.end_min <= s).map(b => b.end_min));
                const nextStart = Math.min(rm.close_min, ...mine.filter(b => b.start_min >= e).map(b => b.start_min));
                const before = s - prevEnd, after = nextStart - e;
                if (before === 0) { score += 3; tags.push({ text: prevEnd === rm.open_min && !mine.some(b => b.end_min === s) ? 'เริ่มตอนเปิดห้อง' : 'ต่อจากเคสก่อนหน้า', good: true }); }
                else if (before < MIN_GAP) { score -= 3; tags.push({ text: `เหลือเศษก่อนหน้า ${before} นาที`, good: false }); }
                if (after === 0) { score += 3; tags.push({ text: nextStart === rm.close_min && !mine.some(b => b.start_min === e) ? 'จบพอดีเวลาปิดห้อง' : 'ชนพอดีเคสถัดไป', good: true }); }
                else if (after < MIN_GAP) { score -= 3; tags.push({ text: `เหลือเศษหลังเคส ${after} นาที`, good: false }); }
                const own = blocksOn(st.blocks, rm.id, date).find(b => overlaps(s, e, b.start_min, b.end_min) && blockHeld(b, date, st.today) && blockFits(b, c.id, ids));
                if (own) { score += 4; tags.push({ text: `ในบล็อกของ ${own.owner_name}`, good: true }); }
                const far = ids.map(id => st.staff.find(x => x.id === id)!).filter(sf => sf && diffFloor(sf, rm)).length;
                if (far) { score -= far * 0.5; tags.push({ text: `คนต่างชั้น ${far} คน`, good: false }); }
                score -= di * 0.3;
                perRoom.push({ date, room: rm, s, e, score, tags, asg });
            }
            out.push(...perRoom.sort((a, b) => b.score - a.score).slice(0, 2));
        }
    });
    return out.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date) || a.s - b.s);
};
