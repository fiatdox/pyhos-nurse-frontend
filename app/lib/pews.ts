/**
 * PEWS (Pediatric Early Warning Score) ตามฟอร์มปรอทเด็กของโรงพยาบาลพะเยา 4 ช่วงอายุ
 * ใช้กับผู้ป่วยอายุต่ำกว่า 16 ปี (16 ปีขึ้นไปใช้ NEWS2) · ต้องตรงกับ src/utils/pews.ts ฝั่ง backend
 *
 * อายุนับเป็นปีเต็ม: 12 ปี 6 เดือน = ฟอร์ม 5–12 ปี · 13–15 ปี = ฟอร์ม "มากกว่า 12 ถึง 15 ปี"
 * ทารกอายุต่ำกว่า 1 เดือนไม่มีฟอร์มแยก ใช้ฟอร์ม 1 เดือน–1 ปี
 *
 * สีตามฟอร์มกระดาษ: 1 คะแนน = เขียว · 2 = เหลือง · 3 = ชมพู
 */
import dayjs, { type Dayjs } from 'dayjs';

export type PewsBand = 'infant' | 'toddler' | 'school' | 'teen';

export interface PewsCriteria {
    /** ชื่อช่วงอายุบนหัวฟอร์ม */
    title: string;
    short: string;
    /** RR: เขียว (1) เมื่อ > green · เหลือง (2) เมื่อ > yellow · ชมพู (3) เมื่อ < pink */
    rr: { green: number; yellow: number; pink: number };
    /** HR: เหลือง (2) เมื่อ > yellow · ชมพู (3) เมื่อ > pink */
    hr: { yellow: number; pink: number };
    /** ช่วงแกน RR ของกราฟ (ครอบเกณฑ์ทุกสีให้เห็นแถบ) */
    rrAxis: [number, number];
}

export const PEWS_BANDS: Record<PewsBand, PewsCriteria> = {
    infant: { title: 'ผู้ป่วยอายุ 1 เดือนถึง 1 ปี', short: '1 ด.–1 ปี', rr: { green: 50, yellow: 60, pink: 25 }, hr: { yellow: 180, pink: 190 }, rrAxis: [20, 80] },
    toddler: { title: 'ผู้ป่วยอายุ 1 ปีถึง 4 ปี', short: '1–4 ปี', rr: { green: 40, yellow: 50, pink: 20 }, hr: { yellow: 160, pink: 170 }, rrAxis: [10, 70] },
    school: { title: 'ผู้ป่วยอายุ 5 ปีถึง 12 ปี', short: '5–12 ปี', rr: { green: 40, yellow: 50, pink: 15 }, hr: { yellow: 140, pink: 150 }, rrAxis: [10, 70] },
    teen: { title: 'ผู้ป่วยอายุมากกว่า 12 ปีถึง 15 ปี', short: '>12–15 ปี', rr: { green: 30, yellow: 40, pink: 10 }, hr: { yellow: 120, pink: 130 }, rrAxis: [0, 60] },
};

export const pewsBandOf = (years: number | null | undefined): PewsBand | null => {
    if (years === null || years === undefined || !Number.isFinite(years) || years < 0) return null;
    if (years < 1) return 'infant';
    if (years < 5) return 'toddler';
    if (years < 13) return 'school';
    if (years < 16) return 'teen';
    return null;
};

/** อายุ (ปี มีทศนิยม) ณ วันที่ at จากวันเกิดใน HIS · ไม่รู้วันเกิด = null */
export const ageYearsAt = (birthday: string | null | undefined, at: Dayjs = dayjs()): number | null => {
    if (!birthday) return null;
    const b = dayjs(birthday);
    if (!b.isValid() || b.isAfter(at)) return null;
    const y = at.diff(b, 'year', true);
    return y > 130 ? null : y;
};

/** สีบนกระดาษขาว (ตัวเลขในช่อง) และสีพื้นแถบในกราฟ */
export const PEWS_INK = ['#0f172a', '#15803d', '#a16207', '#be185d'] as const;
export const PEWS_FILL = { green: '#c3f0bf', yellow: '#fdf07a', pink: '#f7d0ef' } as const;

export type PewsPart = 'resp' | 'cvs' | 'behavior';
export const PEWS_PART_LABEL: Record<PewsPart, string> = { resp: 'Respi', cvs: 'CVS', behavior: 'Behavior' };

/** ข้อความเกณฑ์ 0–3 ของแต่ละด้าน ตามท้ายฟอร์มกระดาษ (ตัวเลขเปลี่ยนตามช่วงอายุ) */
export const pewsCriteriaText = (band: PewsBand): Record<PewsPart, [string, string, string, string]> => {
    const c = PEWS_BANDS[band];
    return {
        resp: [
            'O₂sat > 92% ไม่เหนื่อย',
            `RR > ${c.rr.green} (เขียว) · FiO₂ ≤ 0.3, 4 L/min`,
            `RR > ${c.rr.yellow} (เหลือง) · มี accessory muscle used 1 ที่ · FiO₂ 0.4, 6 L/min`,
            `RR < ${c.rr.pink} (ชมพู) · retraction หลายตำแหน่ง · grunting · FiO₂ 0.5, 8 L/min`,
        ],
        cvs: [
            'ชมพู CRT < 2 sec',
            'ซีด CRT 3 sec',
            `ตัวเขียว CRT 4 sec · HR > ${c.hr.yellow}/min (เหลือง)`,
            `เขียวตัวลาย CRT 5 sec · HR > ${c.hr.pink}/min (ชมพู)`,
        ],
        behavior: [
            'alert',
            'sleep, response to voice',
            'irritable, response to pain',
            'lethargic, confuse, unresponsive',
        ],
    };
};

export interface PewsInput {
    rr?: number | null; hr?: number | null; spo2?: number | null; crt?: number | null;
    onOxygen?: boolean; o2Flow?: number | null; fio2?: number | null; avpu?: string | null;
}

/**
 * คะแนนขั้นต่ำที่ค่าที่วัดได้บ่งบอก (เสนอให้พยาบาล ไม่ได้บังคับ)
 * ส่วนที่ต้องดูด้วยตา (accessory muscle, retraction, grunting, สีผิว) พยาบาลเพิ่มเองได้
 * null = ยังไม่มีค่าที่ใช้คิดด้านนั้น
 */
export const pewsSuggest = (band: PewsBand, x: PewsInput): Record<PewsPart, number | null> => {
    const c = PEWS_BANDS[band];
    const n = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const rr = n(x.rr), hr = n(x.hr), spo2 = n(x.spo2), crt = n(x.crt), flow = n(x.o2Flow), fio2 = n(x.fio2);

    const respHits: number[] = [];
    if (rr !== null) respHits.push(rr < c.rr.pink ? 3 : rr > c.rr.yellow ? 2 : rr > c.rr.green ? 1 : 0);
    /* 0 คะแนนต้อง O₂sat > 92% */
    if (spo2 !== null) respHits.push(spo2 > 92 ? 0 : 1);
    if (x.onOxygen) {
        respHits.push((flow !== null && flow >= 8) || (fio2 !== null && fio2 >= 50) ? 3
            : (flow !== null && flow >= 6) || (fio2 !== null && fio2 >= 40) ? 2 : 1);
    }
    const resp = respHits.length ? Math.max(...respHits) : null;

    const cvsHits: number[] = [];
    if (hr !== null) cvsHits.push(hr > c.hr.pink ? 3 : hr > c.hr.yellow ? 2 : 0);
    /* 0 = CRT < 2 sec · 3 sec = 1 · 4 = 2 · 5 = 3 */
    if (crt !== null) cvsHits.push(crt >= 5 ? 3 : crt >= 4 ? 2 : crt >= 2 ? 1 : 0);
    const cvs = cvsHits.length ? Math.max(...cvsHits) : null;

    const behavior = x.avpu === 'A' ? 0 : x.avpu === 'V' ? 1 : x.avpu === 'P' ? 2 : x.avpu === 'U' || x.avpu === 'C' ? 3 : null;
    return { resp, cvs, behavior };
};

export const pewsTotal = (p: Partial<Record<PewsPart, number | null | undefined>>) => {
    const v = [p.resp, p.cvs, p.behavior];
    return v.every(x => typeof x === 'number') ? (v as number[]).reduce((a, b) => a + b, 0) : null;
};
