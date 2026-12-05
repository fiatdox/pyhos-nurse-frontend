import dayjs, { type Dayjs } from 'dayjs';

/**
 * ช่วงเวลาของแดชบอร์ด IC: ปีงบประมาณ หรือช่วงวันที่กำหนดเอง
 * ตรงกับ periodRange ฝั่งเซิร์ฟเวอร์ (?fy= หรือ ?from=&to= ไม่เกิน 366 วัน)
 */
export type IcPeriod = { kind: 'fy'; fy: number } | { kind: 'range'; from: string; to: string };

/** ช่วงกำหนดเองยาวได้ไม่เกินนี้ (ต้องตรงกับ PERIOD_MAX_DAYS ฝั่งเซิร์ฟเวอร์) */
export const PERIOD_MAX_DAYS = 366;

export const periodParams = (p: IcPeriod) => (p.kind === 'fy' ? { fy: p.fy } : { from: p.from, to: p.to });
export const periodKey = (p: IcPeriod) => (p.kind === 'fy' ? `fy${p.fy}` : `${p.from}|${p.to}`);

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** "2026-11-05" → "5 พ.ย. 2569" */
export const beDay = (s: string) => `${Number(s.slice(8, 10))} ${TH_MONTH[Number(s.slice(5, 7)) - 1]} ${Number(s.slice(0, 4)) + 543}`;
/** "2026-11" → "พ.ย. 69" */
export const beMonth = (ym: string) => `${TH_MONTH[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(-2)}`;

/** ป้ายสั้นของช่วงเปรียบเทียบ: ปีงบ = "ปีงบ 2568", กำหนดเอง = "ช่วงเดียวกันปีก่อน" */
export const priorName = (priorFy: number | null | undefined) => (priorFy ? `ปีงบ ${priorFy}` : 'ปีก่อน');

/** ช่วงลัดที่ใช้บ่อย (นับถึงวันนี้) */
export const RANGE_PRESETS: { label: string; range: () => [Dayjs, Dayjs] }[] = [
    { label: '30 วัน', range: () => [dayjs().subtract(29, 'day'), dayjs()] },
    { label: '3 เดือน', range: () => [dayjs().subtract(3, 'month').add(1, 'day'), dayjs()] },
    { label: '6 เดือน', range: () => [dayjs().subtract(6, 'month').add(1, 'day'), dayjs()] },
    { label: '12 เดือน', range: () => [dayjs().subtract(12, 'month').add(1, 'day'), dayjs()] },
    { label: 'ปีปฏิทินนี้', range: () => [dayjs().startOf('year'), dayjs()] },
    { label: 'ปีปฏิทินก่อน', range: () => [dayjs().subtract(1, 'year').startOf('year'), dayjs().subtract(1, 'year').endOf('year')] },
];
