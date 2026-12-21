import { STATUS } from '../../lib/dashboardKit';
import type { RxPriority } from '../../lib/rxPriority';

/* สี ชื่อวัน และรูปแบบตัวเลขที่หน้าภาพรวมกับรายงานตามช่วงเวลาใช้ร่วมกัน */

export interface Dur { p50: number | null; p90: number | null; n?: number }
export interface Sla { met: number; n: number; rate: number | null }

/* ───────────────────────── สี ─────────────────────────
   ผ่านตัวตรวจสีของ dataviz แล้วทั้งสองโหมด (scripts/validate_palette.js)
   - ความด่วน: ปกติ=น้ำเงิน · กลับบ้าน=เหลือง · STAT=แดง (STAT แดงเหมือนหน้าคิว)
     ส้มคู่แดงแบบหน้าคิวไม่ผ่าน (คนตาบอดสีแยกไม่ออก) กราฟจึงใช้เหลืองแทนส้ม
     โหมดมืดคู่เหลือง-แดงอยู่ในช่วงเตือน จึงมีชื่อกำกับ ช่องว่างระหว่างแท่ง และตาราง เสมอ
   - ขั้นของใบ: น้ำเงินเฉดเดียวไล่อ่อน→เข้มตามลำดับขั้น
   - ปริมาณ (heatmap / แท่งเดี่ยว): น้ำเงินเฉดเดียว */
export const PALETTE = {
    light: {
        prio: { routine: '#2a78d6', discharge: '#eda100', stat: '#e34948' } as Record<RxPriority, string>,
        stage: ['#86b6ef', '#2a78d6', '#104281'],
        one: '#2a78d6',
        context: '#a3a29d',
        heat: ['#eef4fc', '#cde2fb', '#86b6ef', '#3987e5', '#1c5cab', '#0d366b'],
        surface: '#ffffff',
    },
    dark: {
        prio: { routine: '#3987e5', discharge: '#c98500', stat: '#e34948' } as Record<RxPriority, string>,
        stage: ['#86b6ef', '#3987e5', '#184f95'],
        one: '#3987e5',
        context: '#6e6d68',
        heat: ['#1f2630', '#0d366b', '#1c5cab', '#3987e5', '#86b6ef', '#cde2fb'],
        surface: '#1f1f1f',
    },
};

export const DOW = ['', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

/** วินาที → ข้อความอ่านง่าย ใบที่ยังไม่มีข้อมูลขึ้นขีด ไม่ขึ้น 0 ซึ่งแปลว่าเร็วมาก */
export const fmtDur = (s: number | null | undefined) => {
    if (s === null || s === undefined || !Number.isFinite(s)) return '–';
    if (s < 60) return '< 1 นาที';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} นาที`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}`;
    return `${Math.floor(h / 24)} วัน${h % 24 ? ` ${h % 24} ชม.` : ''}`;
};
export const minutes = (s: number | null | undefined) => (s === null || s === undefined ? null : Math.round(s / 6) / 10);

/** เกณฑ์รับทันเวลา: 90% ขึ้นไปดี 75–89% ควรดู ต่ำกว่านั้นต้องแก้ */
export const slaStatus = (r: number | null) => (r === null ? null : r >= 0.9 ? STATUS.good : r >= 0.75 ? STATUS.warning : STATUS.critical);
