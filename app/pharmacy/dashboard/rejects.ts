import * as XLSX from 'xlsx';
import dayjs from 'dayjs';
import { PRIORITY, PRIORITY_ORDER, type RxPriority } from '../../lib/rxPriority';
import { share } from '../../lib/dashboardKit';
import { DOW } from './shared';
import { DAY_LABEL, SHIFTS, hourLabel, slotLabel, type DayType } from './arrivals';
import { INT, PCT, appendSheet, makeSheet, reportHead, thaiDate, type Col, type Scope, type Sheet } from './exports';

/* ───────────────────────── รูปข้อมูลจาก GET /api/v1/rx/dashboard/rejects ───────────────────────── */

export interface Cell {
    ward: number; off: boolean; hour: number; priority: RxPriority; tube: boolean;
    /** กลุ่มเหตุผลที่ส่งกลับ · null = ใบที่ไม่ถูกส่งกลับ */
    category: string | null;
    n: number;
}
export interface Rejects {
    range: { from: string; to: string };
    holidays: string[];
    holidays_ready: boolean;
    wards: { ward: number; ward_name: string }[];
    categories: { code: string; label: string }[];
    cells: Cell[];
    daily: { date: string; off: boolean; priority: RxPriority; tube: boolean; orders: number; rejected: number }[];
}

/** ใบที่ส่งมา กับใบที่ถูกส่งกลับในจำนวนนั้น */
export interface Tally { orders: number; rejected: number }
export type Grain = 'shift' | 'hour' | 'date';
export type Dim = 'shift' | 'type' | 'reason';
export type TypeKey = RxPriority | 'tube';

export const rate = (t: Tally) => share(t.rejected, t.orders);
export const inDay = (day: DayType) => (r: { off: boolean }) => day === 'all' || r.off === (day === 'off');

/** ประเภทที่หอเลือกตอนส่ง · NG-Tube เป็นป้ายเพิ่มบนใบ ใบเดียวจึงอยู่ทั้งในความด่วนและ NG-Tube */
export const TYPES: { key: TypeKey; label: string }[] = [
    ...PRIORITY_ORDER.map(p => ({ key: p, label: PRIORITY[p].label })),
    { key: 'tube', label: 'NG-Tube' },
];
export const TUBE_NOTE = 'NG-Tube นับซ้ำกับความด่วน (ใบเดียวเป็นได้ทั้งสองอย่าง)';
const isType = (r: { priority: RxPriority; tube: boolean }, k: TypeKey) => (k === 'tube' ? r.tube : r.priority === k);

export const tally = (cells: Cell[]): Tally => cells.reduce((a, c) => {
    a.orders += c.n;
    if (c.category) a.rejected += c.n;
    return a;
}, { orders: 0, rejected: 0 });

export interface SlotRow extends Tally { key: string; label: string; short: string; types: Record<TypeKey, Tally> }

/** ใบที่ส่งและส่งกลับของแต่ละช่วงเวลา แยกตามประเภท ช่วงที่ไม่มีใบก็มีแถว */
export const slotRows = (data: Rejects, day: DayType, grain: Grain): SlotRow[] => {
    const row = (key: string, label: string, short: string): SlotRow => ({
        key, label, short, orders: 0, rejected: 0,
        types: Object.fromEntries(TYPES.map(t => [t.key, { orders: 0, rejected: 0 }])) as Record<TypeKey, Tally>,
    });
    const add = (r: SlotRow | undefined, c: { priority: RxPriority; tube: boolean }, orders: number, rejected: number) => {
        if (!r) return;
        for (const t of [r, r.types[c.priority], ...(c.tube ? [r.types.tube] : [])]) { t.orders += orders; t.rejected += rejected; }
    };
    if (grain === 'date') {
        const src = data.daily.filter(inDay(day));
        const map = new Map([...new Set(src.map(d => d.date))].map(d => (
            [d, row(d, `${DOW[dayjs(d).day() || 7]} ${thaiDate(d)}`, dayjs(d).format('D/M'))]
        )));
        src.forEach(d => add(map.get(d.date), d, d.orders, d.rejected));
        return [...map.values()];
    }
    const rows = Array.from({ length: grain === 'hour' ? 24 : 3 }, (_, i) => (
        row(String(i), slotLabel(grain, i), grain === 'hour' ? String(i).padStart(2, '0') : SHIFTS[i].label)
    ));
    data.cells.filter(inDay(day)).forEach(c => (
        add(rows[grain === 'hour' ? c.hour : Math.floor(c.hour / 8)], c, c.n, c.category ? c.n : 0)
    ));
    return rows;
};

export const typeRows = (cells: Cell[]) => TYPES.map(t => ({ ...t, ...tally(cells.filter(c => isType(c, t.key))) }));

export interface MatrixCol { key: string; label: string; has: (c: Cell) => boolean }
export const matrixCols = (data: Rejects, dim: Dim): MatrixCol[] => {
    if (dim === 'shift') return SHIFTS.map((s, i) => ({ key: s.key, label: s.label, has: c => Math.floor(c.hour / 8) === i }));
    if (dim === 'type') return TYPES.map(t => ({ key: t.key, label: t.label, has: c => isType(c, t.key) }));
    return data.categories.map(r => ({ key: r.code, label: r.label, has: c => c.category === r.code }));
};

export interface MatrixRow extends Tally { key: string; label: string; values: number[] }
/** จำนวนใบที่ส่งกลับ: หอ หรือ เหตุผล × (เวร / ประเภท / เหตุผล) เรียงจากมากไปน้อย */
export const matrix = (data: Rejects, cells: Cell[], by: 'ward' | 'reason', cols: MatrixCol[]): MatrixRow[] => {
    const groups = new Map<string, Cell[]>();
    for (const c of cells) {
        const k = by === 'ward' ? String(c.ward) : c.category;
        if (k === null) continue;
        const g = groups.get(k);
        if (g) g.push(c); else groups.set(k, [c]);
    }
    const name = (k: string) => (by === 'ward'
        ? data.wards.find(w => String(w.ward) === k)?.ward_name
        : data.categories.find(c => c.code === k)?.label) ?? k;
    return [...groups].map(([key, list]) => ({
        key, label: name(key), ...tally(list),
        values: cols.map(col => list.reduce((a, c) => a + (c.category && col.has(c) ? c.n : 0), 0)),
    })).sort((a, b) => b.rejected - a.rejected || b.orders - a.orders);
};

/* ───────────────────────── ส่งออก Excel ───────────────────────── */

const TALLY_COLS: Col<Tally>[] = [
    { title: 'ใบที่ส่ง', z: INT, v: r => r.orders },
    { title: 'ส่งกลับ', z: INT, v: r => r.rejected },
    { title: '% ส่งกลับ', z: PCT, v: rate },
];

export const slotSheet = (rows: SlotRow[]): Sheet => makeSheet(rows, [
    { title: 'ช่วงเวลา', width: 24, v: r => r.label },
    ...TALLY_COLS,
    ...TYPES.flatMap((t): Col<SlotRow>[] => [
        { title: `${t.label} · ใบที่ส่ง`, width: 18, z: INT, v: r => r.types[t.key].orders },
        { title: `${t.label} · ส่งกลับ`, width: 18, z: INT, v: r => r.types[t.key].rejected },
        { title: `${t.label} · % ส่งกลับ`, width: 20, z: PCT, v: r => rate(r.types[t.key]) },
    ]),
]);

/** ประเภทที่ส่ง พร้อมจำนวนแยกตามเหตุผล */
export const typeSheet = (data: Rejects, cells: Cell[]): Sheet => makeSheet(typeRows(cells), [
    { title: 'ประเภทที่ส่ง', width: 16, v: r => r.label },
    ...TALLY_COLS,
    ...data.categories.map((c): Col<ReturnType<typeof typeRows>[number]> => ({
        title: c.label, width: 24,
        v: r => cells.reduce((a, x) => a + (x.category === c.code && isType(x, r.key) ? x.n : 0), 0),
    })),
]);

export const matrixSheet = (rows: MatrixRow[], cols: MatrixCol[], by: 'ward' | 'reason'): Sheet => makeSheet(rows, [
    { title: by === 'ward' ? 'หอผู้ป่วย' : 'กลุ่มเหตุผล', width: by === 'ward' ? 26 : 44, v: r => r.label },
    /* แถวเหตุผลมีแต่ใบที่ส่งกลับ จึงไม่มีตัวหารให้คิดอัตรา */
    ...(by === 'ward' ? TALLY_COLS : [TALLY_COLS[1]]),
    ...cols.map((c, i): Col<MatrixRow> => ({ title: c.label, width: 18, v: r => r.values[i] })),
]);

interface Flat { c: Cell; t: Tally; reasons: Map<string, number> }

export function exportRejects(data: Rejects, scope: Scope) {
    const wb = XLSX.utils.book_new();
    const add = (name: string, title: string, sheet: Sheet, note?: string) => (
        appendSheet(wb, name, reportHead(title, scope, note), sheet)
    );

    add('รายเวร', 'ใบส่งกลับ แยกตามเวรและประเภทที่ส่ง', slotSheet(slotRows(data, 'all', 'shift')), TUBE_NOTE);
    add('รายชั่วโมง', 'ใบส่งกลับ แยกตามชั่วโมงและประเภทที่ส่ง', slotSheet(slotRows(data, 'all', 'hour')), TUBE_NOTE);
    add('รายวัน', 'ใบส่งกลับรายวัน แยกตามประเภทที่ส่ง', slotSheet(slotRows(data, 'all', 'date')), TUBE_NOTE);
    add('ประเภทที่ส่ง', 'ใบส่งกลับ แยกตามประเภทที่ส่งและเหตุผล', typeSheet(data, data.cells), TUBE_NOTE);
    for (const [dim, name] of [['shift', 'เวร'], ['type', 'ประเภท'], ['reason', 'เหตุผล']] as [Dim, string][]) {
        const cols = matrixCols(data, dim);
        add(`หอ x ${name}`, `จำนวนใบส่งกลับ แยกตามหอผู้ป่วยและ${name}`,
            matrixSheet(matrix(data, data.cells, 'ward', cols), cols, 'ward'), dim === 'type' ? TUBE_NOTE : undefined);
    }

    /* ตารางแบน หนึ่งแถวต่อหนึ่งชุด (หอ ชนิดวัน ชั่วโมง ประเภท) เอาไปทำ PivotTable ได้ทุกมุม */
    const flat = new Map<string, Flat>();
    for (const c of data.cells) {
        const k = [c.ward, c.off, c.hour, c.priority, c.tube].join('|');
        let r = flat.get(k);
        if (!r) { r = { c, t: { orders: 0, rejected: 0 }, reasons: new Map() }; flat.set(k, r); }
        r.t.orders += c.n;
        if (c.category) { r.t.rejected += c.n; r.reasons.set(c.category, (r.reasons.get(c.category) ?? 0) + c.n); }
    }
    const wardName = new Map(data.wards.map(w => [w.ward, w.ward_name]));
    add('ข้อมูลสำหรับ Pivot', 'ใบที่ส่งและใบส่งกลับ ทุกช่วงเวลา x ประเภท x หอ', makeSheet<Flat>(
        [...flat.values()].sort((a, b) => a.c.ward - b.c.ward || a.c.hour - b.c.hour), [
            { title: 'หอผู้ป่วย', width: 26, v: r => wardName.get(r.c.ward) ?? `หอ ${r.c.ward}` },
            { title: 'ชนิดวัน', v: r => DAY_LABEL[r.c.off ? 'off' : 'work'] },
            { title: 'เวร', v: r => SHIFTS[Math.floor(r.c.hour / 8)].label },
            { title: 'ชั่วโมง', width: 14, v: r => hourLabel(r.c.hour) },
            { title: 'ความด่วน', v: r => PRIORITY[r.c.priority].label },
            { title: 'NG-Tube', v: r => (r.c.tube ? 'ใช่' : 'ไม่ใช่') },
            { title: 'ใบที่ส่ง', v: r => r.t.orders },
            { title: 'ส่งกลับ', v: r => r.t.rejected },
            ...data.categories.map((c): Col<Flat> => ({ title: c.label, width: 24, v: r => r.reasons.get(c.code) ?? 0 })),
        ]));

    const notes = XLSX.utils.aoa_to_sheet([
        ...reportHead('คำอธิบายตัวเลข', scope),
        ['ส่งกลับ', 'ใบที่ห้องยากดส่งกลับ (ตีกลับ) ให้หอแก้ไข'],
        ['ช่วงเวลา', 'นับจากเวลาที่หอส่งใบ ไม่ใช่เวลาที่ห้องยากดส่งกลับ · ดึก 00:00–07:59 · เช้า 08:00–15:59 · บ่าย 16:00–23:59'],
        ['% ส่งกลับ', 'ใบที่ถูกส่งกลับ หารด้วยใบทั้งหมดที่ส่งในช่วงหรือกลุ่มเดียวกัน · กลุ่มที่มีใบน้อย เปอร์เซ็นต์แกว่งมาก ควรดูจำนวนใบประกอบ'],
        ['ประเภทที่ส่ง', `ประเภทที่หอเลือกตอนส่งใบ · ${TUBE_NOTE}`],
        ['วันหยุด', data.holidays_ready
            ? 'เสาร์ อาทิตย์ และวันหยุดที่ประกาศในระบบ'
            : 'เฉพาะเสาร์ อาทิตย์ (ตอนออกรายงานอ่านรายการวันหยุดที่ประกาศไม่ได้)'],
        ['ข้อมูลผู้ป่วย', 'รายงานนี้มีเฉพาะผลรวม ไม่มีชื่อ HN หรือ AN'],
    ]);
    notes['!cols'] = [{ wch: 18 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, notes, 'คำอธิบาย');
    XLSX.writeFile(wb, `ใบส่งกลับ_${scope.from}_ถึง_${scope.to}.xlsx`);
}
