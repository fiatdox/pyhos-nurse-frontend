import * as XLSX from 'xlsx';
import dayjs from 'dayjs';
import { PRIORITY, PRIORITY_ORDER, type RxPriority } from '../../lib/rxPriority';
import { share } from '../../lib/dashboardKit';
import { DOW, minutes, type Dur, type Sla } from './shared';
import { DEC, PCT, appendSheet, makeSheet, reportHead, thaiDate as d, type Col, type Scope } from './exports';

/* ───────────────────────── รูปข้อมูลจาก GET /api/v1/rx/dashboard/arrivals ───────────────────────── */

export type DayType = 'all' | 'work' | 'off';
export type Grain = 'shift' | 'hour';
export type ShiftKey = 'night' | 'day' | 'evening';

export interface Counts { orders: number; stat: number; discharge: number; routine: number }

export interface Slot extends Counts {
    /** เวร 0–2 หรือชั่วโมง 0–23 · null = รวมทั้งวัน */
    slot: number | null;
    patients: number; wards: number;
    tube_feed: number; resends: number; rejected: number; hn_manual: number;
    file_pdf: number; file_image: number; pages: number;
    sla: Sla; t_first: Dur; t_lead: Dur;
    /** วันที่ใบเข้าช่วงนี้มากที่สุด */
    peak: { n: number; date: string } | null;
}

export interface Profile { days: number; total: Slot | null; shift: Slot[]; hour: Slot[] }

export interface Arrivals {
    range: { from: string; to: string; counted_from: string; counted_to: string };
    holidays: string[];
    holidays_ready: boolean;
    sla_seconds: Record<RxPriority, number>;
    profiles: Record<DayType, Profile>;
    daily: ({ date: string; off: boolean } & Record<ShiftKey, Counts>)[];
    ward_hour: ({ ward: number; ward_name: string; off: boolean; hour: number } & Counts)[];
    dow_hour: ({ dow: number; hour: number } & Counts)[];
}

export const DAY_LABEL: Record<DayType, string> = { all: 'ทุกวัน', work: 'วันทำการ', off: 'วันหยุด' };

/** ลำดับตามนาฬิกา ตรงกับ slot 0–2 ของเซิร์ฟเวอร์ */
export const SHIFTS: { key: ShiftKey; label: string; time: string }[] = [
    { key: 'night', label: 'เวรดึก', time: '00:00–07:59' },
    { key: 'day', label: 'เวรเช้า', time: '08:00–15:59' },
    { key: 'evening', label: 'เวรบ่าย', time: '16:00–23:59' },
];

const hh = (h: number) => String(h).padStart(2, '0');
export const hourLabel = (h: number) => `${hh(h)}:00–${hh(h)}:59`;
export const slotLabel = (grain: Grain, slot: number) => (
    grain === 'hour' ? hourLabel(slot) : `${SHIFTS[slot].label} (${SHIFTS[slot].time})`
);

const EMPTY: Omit<Slot, 'slot'> = {
    orders: 0, stat: 0, discharge: 0, routine: 0, patients: 0, wards: 0,
    tube_feed: 0, resends: 0, rejected: 0, hn_manual: 0, file_pdf: 0, file_image: 0, pages: 0,
    sla: { met: 0, n: 0, rate: null }, t_first: { p50: null, p90: null }, t_lead: { p50: null, p90: null }, peak: null,
};

/** เติมช่วงที่ไม่มีใบให้ครบ 3 เวร / 24 ชั่วโมง ช่วงที่เงียบเป็นข้อมูล ไม่ใช่ช่องที่หายไป */
export const fillSlots = (p: Profile, grain: Grain): (Slot & { slot: number })[] => (
    Array.from({ length: grain === 'hour' ? 24 : 3 }, (_, i) => ({ ...EMPTY, ...p[grain].find(s => s.slot === i), slot: i }))
);

export interface WardRow extends Counts { ward: number; ward_name: string; slots: Counts[] }

/** หอ × ช่วงเวลา เรียงจากหอที่ส่งมากที่สุด */
export const wardMatrix = (data: Arrivals, day: DayType, grain: Grain): WardRow[] => {
    const zero = (): Counts => ({ orders: 0, stat: 0, discharge: 0, routine: 0 });
    const add = (a: Counts, b: Counts) => {
        a.orders += b.orders; a.stat += b.stat; a.discharge += b.discharge; a.routine += b.routine;
    };
    const map = new Map<number, WardRow>();
    for (const r of data.ward_hour) {
        if (day !== 'all' && r.off !== (day === 'off')) continue;
        let row = map.get(r.ward);
        if (!row) {
            row = { ward: r.ward, ward_name: r.ward_name, ...zero(), slots: Array.from({ length: grain === 'hour' ? 24 : 3 }, zero) };
            map.set(r.ward, row);
        }
        add(row, r);
        add(row.slots[grain === 'hour' ? r.hour : Math.floor(r.hour / 8)], r);
    }
    return [...map.values()].sort((a, b) => b.orders - a.orders);
};

/* ───────────────────────── ส่งออก Excel ───────────────────────── */

const SLOT_COLS: Col<Slot & { days: number; dayTotal: number }>[] = [
    { title: 'ใบสั่งยา', v: r => r.orders, z: '#,##0' },
    { title: '% ของทั้งวัน', v: r => share(r.orders, r.dayTotal), z: PCT },
    { title: 'เฉลี่ย/วัน', v: r => (r.days ? r.orders / r.days : null), z: DEC },
    { title: 'สูงสุดในหนึ่งวัน', width: 15, v: r => r.peak?.n ?? null },
    { title: 'วันที่สูงสุด', v: r => (r.peak ? dayjs(r.peak.date).format('DD/MM/BBBB') : null) },
    ...PRIORITY_ORDER.flatMap((p): Col<Slot>[] => [
        { title: PRIORITY[p].label, v: r => r[p] },
        { title: `% ${PRIORITY[p].label}`, v: r => share(r[p], r.orders), z: PCT },
    ]),
    { title: 'ผู้ป่วย (คน)', v: r => r.patients },
    { title: 'หอที่ส่ง', v: r => r.wards },
    { title: 'ส่งเป็น PDF', v: r => r.file_pdf },
    { title: 'ส่งเป็นรูปภาพ', width: 14, v: r => r.file_image },
    { title: 'จำนวนหน้า', v: r => r.pages },
    { title: 'พิมพ์ HN เอง', v: r => r.hn_manual },
    { title: 'NG-Tube', v: r => r.tube_feed },
    { title: 'ฉบับแก้', v: r => r.resends },
    { title: 'ถูกส่งกลับ', v: r => r.rejected },
    { title: '% ส่งกลับ', v: r => share(r.rejected, r.orders), z: PCT },
    { title: 'รับทันเวลา', v: r => r.sla.rate, z: PCT },
    { title: 'รอรับ P50 (นาที)', width: 16, v: r => minutes(r.t_first.p50), z: DEC },
    { title: 'รอรับ P90 (นาที)', width: 16, v: r => minutes(r.t_first.p90), z: DEC },
    { title: 'ส่ง→ยาพร้อม P50 (นาที)', width: 22, v: r => minutes(r.t_lead.p50), z: DEC },
    { title: 'ส่ง→ยาพร้อม P90 (นาที)', width: 22, v: r => minutes(r.t_lead.p90), z: DEC },
];

type SlotExport = Slot & { slot: number };

/** ข้อมูลของกราฟ "ใบเข้ารายชั่วโมง" */
export const hourSheet = (rows: SlotExport[], days: number) => {
    const dayTotal = rows.reduce((a, r) => a + r.orders, 0);
    return makeSheet(rows.map(r => ({ ...r, days, dayTotal })), [
        { title: 'ช่วงเวลา', width: 16, v: r => hourLabel(r.slot) }, ...SLOT_COLS,
    ]);
};

/** ข้อมูลของตาราง "หอไหนส่งช่วงไหน" ตามที่เห็นบนจอ */
export const wardSheet = (rows: WardRow[], grain: Grain) => makeSheet(rows, [
    { title: 'หอผู้ป่วย', width: 26, v: r => r.ward_name },
    { title: 'รวม', v: r => r.orders },
    ...PRIORITY_ORDER.map((p): Col<WardRow> => ({ title: PRIORITY[p].label, v: r => r[p] })),
    ...Array.from({ length: grain === 'hour' ? 24 : 3 }, (_, i): Col<WardRow> => (
        { title: grain === 'hour' ? hourLabel(i) : SHIFTS[i].label, v: r => r.slots[i].orders }
    )),
]);

export function exportArrivals(data: Arrivals, filter: Pick<Scope, 'wards' | 'priorities'>) {
    const scope: Scope = { from: data.range.from, to: data.range.to, ...filter };
    const wb = XLSX.utils.book_new();
    const sheet = <T,>(name: string, title: string, cols: Col<T>[], rows: T[]) => (
        appendSheet(wb, name, reportHead(title, scope), makeSheet(rows, cols))
    );

    const days: DayType[] = ['all', 'work', 'off'];
    for (const [grain, name, title] of [
        ['shift', 'รายเวร', 'ใบสั่งยาที่เข้าห้องยา แยกตามเวร'],
        ['hour', 'รายชั่วโมง', 'ใบสั่งยาที่เข้าห้องยา แยกตามชั่วโมง'],
    ] as [Grain, string, string][]) {
        const rows = days.flatMap(day => {
            const p = data.profiles[day];
            const extra = { day, days: p.days, dayTotal: p.total?.orders ?? 0 };
            return [
                ...fillSlots(p, grain).map(s => ({ ...s, ...extra, label: slotLabel(grain, s.slot) })),
                { ...EMPTY, ...p.total, slot: null, ...extra, label: 'รวมทั้งวัน' },
            ];
        });
        sheet<(typeof rows)[number]>(name, title, [
            { title: 'ชนิดวัน', v: r => DAY_LABEL[r.day] },
            { title: 'จำนวนวัน', v: r => r.days },
            { title: 'ช่วงเวลา', width: 24, v: r => r.label },
            ...SLOT_COLS,
        ], rows);
    }

    const hours = Array.from({ length: 24 }, (_, h) => h);
    const dowRows = DOW.slice(1).map((label, i) => ({ label, cells: data.dow_hour.filter(r => r.dow === i + 1) }));
    sheet<(typeof dowRows)[number]>('วันในสัปดาห์ x ชั่วโมง', 'จำนวนใบ แยกตามวันในสัปดาห์และชั่วโมง', [
        { title: 'วัน', v: r => r.label },
        { title: 'รวม', v: r => r.cells.reduce((a, c) => a + c.orders, 0) },
        ...hours.map(h => ({ title: hourLabel(h), v: (r: (typeof dowRows)[number]) => r.cells.find(c => c.hour === h)?.orders ?? 0 })),
    ], dowRows);

    sheet<WardRow>('หอ x เวร', 'จำนวนใบ แยกตามหอผู้ป่วย เวร และความด่วน (ทุกวัน)', [
        { title: 'หอผู้ป่วย', width: 26, v: r => r.ward_name },
        { title: 'รวม', v: r => r.orders },
        ...PRIORITY_ORDER.map(p => ({ title: PRIORITY[p].label, v: (r: WardRow) => r[p] })),
        ...SHIFTS.flatMap((s, i) => [
            { title: s.label, v: (r: WardRow) => r.slots[i].orders },
            ...PRIORITY_ORDER.map(p => ({ title: `${s.label} · ${PRIORITY[p].label}`, width: 20, v: (r: WardRow) => r.slots[i][p] })),
        ]),
    ], wardMatrix(data, 'all', 'shift'));

    sheet<WardRow>('หอ x ชั่วโมง', 'จำนวนใบ แยกตามหอผู้ป่วยและชั่วโมง (ทุกวัน)', [
        { title: 'หอผู้ป่วย', width: 26, v: r => r.ward_name },
        { title: 'รวม', v: r => r.orders },
        ...hours.map(h => ({ title: hourLabel(h), v: (r: WardRow) => r.slots[h].orders })),
    ], wardMatrix(data, 'all', 'hour'));

    type Day = Arrivals['daily'][number];
    const sum = (r: Day, k: keyof Counts) => SHIFTS.reduce((a, s) => a + r[s.key][k], 0);
    sheet<Day>('รายวัน', 'จำนวนใบรายวัน แยกตามเวรและความด่วน', [
        { title: 'วันที่', v: r => d(r.date) },
        { title: 'วัน', width: 8, v: r => DOW[dayjs(r.date).day() || 7] },
        { title: 'ชนิดวัน', v: r => DAY_LABEL[r.off ? 'off' : 'work'] },
        { title: 'รวม', v: r => sum(r, 'orders') },
        ...PRIORITY_ORDER.map(p => ({ title: PRIORITY[p].label, v: (r: Day) => sum(r, p) })),
        ...SHIFTS.flatMap(s => [
            { title: s.label, v: (r: Day) => r[s.key].orders },
            ...PRIORITY_ORDER.map(p => ({ title: `${s.label} · ${PRIORITY[p].label}`, width: 20, v: (r: Day) => r[s.key][p] })),
        ]),
    ], data.daily);

    const notes = XLSX.utils.aoa_to_sheet([
        ...reportHead('คำอธิบายตัวเลข', scope),
        ['ช่วงเวลา', 'นับจากเวลาที่หอกดส่งใบ · ดึก 00:00–07:59 · เช้า 08:00–15:59 · บ่าย 16:00–23:59'],
        ['วันหยุด', data.holidays_ready
            ? `เสาร์ อาทิตย์ และวันหยุดที่ประกาศในระบบ${data.holidays.length ? ` (ในช่วงนี้: ${data.holidays.map(d).join(', ')})` : ''}`
            : 'เฉพาะเสาร์ อาทิตย์ (ตอนออกรายงานอ่านรายการวันหยุดที่ประกาศไม่ได้)'],
        ['เฉลี่ย/วัน', `จำนวนใบหารด้วยจำนวนวันของชนิดวันนั้น นับตั้งแต่ ${d(data.range.counted_from)} ถึง ${d(data.range.counted_to)} (ไม่นับวันก่อนเริ่มใช้ระบบ และวันที่ยังมาไม่ถึง)`],
        ['รับทันเวลา', PRIORITY_ORDER.map(p => `${PRIORITY[p].label} ${data.sla_seconds[p] / 60} นาที`).join(' · ')],
        ['รอรับ', 'เวลาตั้งแต่หอส่งใบ จนห้องยากดรับหรือส่งกลับ'],
        ['ส่ง→ยาพร้อม', 'เวลาตั้งแต่หอส่งใบ จนจัดยาเสร็จ'],
        ['P50 / P90', 'P50 = ครึ่งหนึ่งของใบเร็วกว่านี้ (มัธยฐาน) · P90 = 9 ใน 10 ใบเร็วกว่านี้'],
        ['ผู้ป่วย (คน)', 'นับคนไม่ซ้ำในช่วงนั้น คนเดียวมีใบได้หลายช่วง จึงรวมทุกช่วงแล้วเกินยอดรวมทั้งวันได้'],
        ['ข้อมูลผู้ป่วย', 'รายงานนี้มีเฉพาะผลรวม ไม่มีชื่อ HN หรือ AN'],
    ]);
    notes['!cols'] = [{ wch: 18 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, notes, 'คำอธิบาย');

    XLSX.writeFile(wb, `ใบสั่งยาตามช่วงเวลา_${data.range.from}_ถึง_${data.range.to}.xlsx`);
}
