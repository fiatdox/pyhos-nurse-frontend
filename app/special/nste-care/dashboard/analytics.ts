/**
 * NSTE-CARE Dashboard: นิยามช่วงเวลา เป้าหมาย และฟังก์ชันสรุปสถิติ (ไม่มี UI)
 *
 * เป้าหมายแต่ละช่วงเป็น "ค่าเริ่มต้น" — Door-to-ECG ≤ 10 นาที เป็นมาตรฐานสากล (ESC/AHA)
 * ช่วงอื่นตั้งไว้ให้เริ่มวัดได้ ทีมหัวใจ/องค์กรแพทย์ควรยืนยันหรือปรับ แล้วแก้ที่ตาราง INTERVALS ที่เดียว
 */

import type { StepCode, StepStatus } from '../steps';

export type IvKey =
    | 'door_ecg' | 'door_open' | 'open_ack' | 'door_trop_order' | 'trop_tat' | 'door_trop_result' | 'trop_repeat' | 'door_aspirin'
    | 'door_anticoag' | 'door_p2y12' | 'door_dx' | 'consult_reply' | 'dx_cag' | 'echo_wait' | 'door_discharge';

export interface Row {
    case_id: number; hn: string; visit_date: string; arrive_at: string | null; entry_point: string; status: 'open' | 'closed' | 'cancelled';
    risk_level: string | null; cag_target: string | null; final_dx: string | null; disposition: string | null;
    dx_at: string | null; opened_at: string | null; ack_at: string | null; closed_at: string | null;
    trop_count: number; trop_done: boolean;
    /** สรุปแบบบันทึกให้คำปรึกษา-ผลหัตถการ · null = ยังไม่บันทึก */
    consult: ConsultSummary | null;
    iv: Record<IvKey, number | null>;
    steps: Record<StepCode, { status: StepStatus; delay: string | null; dur: number | null }>;
    care: {
        trop_serial: boolean; aspirin: boolean; p2y12: boolean; anticoag: boolean; statin: boolean; beta_blocker: boolean; acei_arb: boolean;
        echo_done: boolean; cag_done: boolean; follow_attended: string | null;
    };
}

/** ตรงกับ consultSummary ฝั่ง backend (src/utils/nsteConsult.ts) */
export interface ConsultSummary {
    decision: 'consent' | 'refuse' | 'pending' | null; decision_changed: boolean;
    procedures: string[]; cag_overview: string[]; cag_reported: boolean;
    max_stenosis: number | null; significant: string[]; revasc: string[];
    plan_medical: boolean; plan_cabg: boolean;
    consult_date: string | null; advice_date: string | null; refer_date: string | null; opd_date: string | null; record_date: string | null;
}

export interface IvDef {
    key: IvKey; label: string; short: string;
    /** acute = นาที (ระยะฉุกเฉิน) · care = ชั่วโมง (ระยะรักษาต่อ) */
    phase: 'acute' | 'care';
    /** เป้า (นาที) · 'cag' = ตามระดับความเสี่ยงของเคส (F5) · null = ยังไม่มีเป้า แสดงเวลาอย่างเดียว */
    target: number | 'cag' | null;
    targetText: string | null;
    /** ขั้นที่ใช้ดูรหัสสาเหตุความล่าช้า */
    step: StepCode;
    source: string;
}

export const INTERVALS: IvDef[] = [
    { key: 'door_ecg', label: 'มาถึง → ทำ ECG', short: 'Door-to-ECG', phase: 'acute', target: 10, targetText: '≤ 10 นาที (มาตรฐาน)', step: 'F2', source: 'เวลา ECG กรอกใน F2' },
    { key: 'door_open', label: 'มาถึง → เปิดเคส (แจ้งเตือน)', short: 'Door-to-Alert', phase: 'acute', target: 30, targetText: '≤ 30 นาที', step: 'F1', source: 'เวลามาถึงจาก HIS · เวลาเปิดเคส' },
    { key: 'open_ack', label: 'เปิดเคส → Case Manager รับ', short: 'Alert-to-Ack', phase: 'acute', target: 30, targetText: '≤ 30 นาที', step: 'F1', source: 'เวลาเปิดเคส · เวลากดรับเคส' },
    { key: 'door_trop_order', label: 'มาถึง → สั่ง Troponin', short: 'Door-to-Trop order', phase: 'acute', target: 30, targetText: '≤ 30 นาที', step: 'F3', source: 'HIS (lab_head)' },
    { key: 'trop_tat', label: 'สั่ง → ผล Troponin (แล็บ)', short: 'Trop TAT', phase: 'acute', target: 60, targetText: '≤ 60 นาที', step: 'F3', source: 'HIS (lab_head)' },
    { key: 'door_trop_result', label: 'มาถึง → ได้ผล Troponin', short: 'Door-to-Trop result', phase: 'acute', target: 90, targetText: '≤ 90 นาที', step: 'F3', source: 'HIS (lab_head)' },
    { key: 'trop_repeat', label: 'Troponin ครั้งที่ 1 → 2', short: 'Trop repeat', phase: 'acute', target: 180, targetText: '≤ 3 ชม. (0/1–3 ชม.)', step: 'F3', source: 'HIS (lab_head)' },
    { key: 'door_aspirin', label: 'มาถึง → สั่ง Aspirin', short: 'Door-to-Aspirin', phase: 'acute', target: 60, targetText: '≤ 60 นาที', step: 'F4', source: 'HIS (คำสั่งยา)' },
    { key: 'door_anticoag', label: 'มาถึง → สั่ง Anticoagulant', short: 'Door-to-Anticoag', phase: 'care', target: null, targetText: null, step: 'F4', source: 'HIS (คำสั่งยา)' },
    { key: 'door_p2y12', label: 'มาถึง → สั่ง P2Y12', short: 'Door-to-P2Y12', phase: 'care', target: null, targetText: null, step: 'F4', source: 'HIS (คำสั่งยา)' },
    { key: 'door_dx', label: 'มาถึง → วินิจฉัย', short: 'Door-to-Dx', phase: 'care', target: 360, targetText: '≤ 6 ชม.', step: 'F5', source: 'เวลาวินิจฉัยกรอกใน F5' },
    { key: 'consult_reply', label: 'ส่ง Consult → ได้คำตอบ', short: 'Consult reply', phase: 'care', target: 60, targetText: '≤ 60 นาที', step: 'F6', source: 'กรอกใน F6' },
    { key: 'dx_cag', label: 'วินิจฉัย → ทำ CAG', short: 'Dx-to-CAG', phase: 'care', target: 'cag', targetText: 'ตามความเสี่ยง 2 / 24 / 72 ชม.', step: 'F9', source: 'F5 + F9' },
    { key: 'echo_wait', label: 'ขอ Echo → ได้ตรวจ', short: 'Echo wait', phase: 'care', target: 5 * 1440, targetText: '≤ 5 วัน', step: 'F7', source: 'กรอกใน F7' },
    { key: 'door_discharge', label: 'มาถึง → จำหน่าย', short: 'Door-to-Discharge', phase: 'care', target: null, targetText: null, step: 'F10', source: 'HIS (ipt)' },
];
export const IV = Object.fromEntries(INTERVALS.map(d => [d.key, d])) as Record<IvKey, IvDef>;

const CAG_MIN: Record<string, number> = { immediate_2h: 120, early_24h: 1440, within_72h: 4320 };

/** เป้าของเคสนี้ (นาที) หรือ null ถ้าไม่มีเป้า */
export const targetOf = (d: IvDef, r: Row): number | null =>
    d.target === 'cag' ? (r.cag_target ? CAG_MIN[r.cag_target] ?? null : null) : d.target;

/** เปอร์เซ็นไทล์แบบ linear interpolation (ข้อมูลต้องเรียงแล้ว) */
export const quantile = (sorted: number[], p: number) => {
    if (!sorted.length) return null;
    const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

export interface IvStat {
    def: IvDef; n: number; p10: number | null; p25: number | null; median: number | null; p75: number | null; p90: number | null;
    withTarget: number; over: number; overPct: number | null;
}

export const ivStat = (def: IvDef, rows: Row[]): IvStat => {
    const vals: number[] = [];
    let withTarget = 0, over = 0;
    for (const r of rows) {
        const v = r.iv[def.key];
        if (v === null || v === undefined) continue;
        vals.push(v);
        const t = targetOf(def, r);
        if (t !== null) { withTarget++; if (v > t) over++; }
    }
    vals.sort((a, b) => a - b);
    return {
        def, n: vals.length,
        p10: quantile(vals, 0.1), p25: quantile(vals, 0.25), median: quantile(vals, 0.5), p75: quantile(vals, 0.75), p90: quantile(vals, 0.9),
        withTarget, over, overPct: withTarget ? over / withTarget : null,
    };
};

/** ช่วงเวลาที่มาถึง: ในเวลาราชการ (จ.–ศ. 08:00–15:59) / นอกเวลา / เสาร์-อาทิตย์ — ยังไม่รวมวันหยุดนักขัตฤกษ์ */
export type Shift = 'in' | 'off' | 'weekend';
export const SHIFT_LABEL: Record<Shift, string> = { in: 'ในเวลาราชการ', off: 'นอกเวลา (จ.–ศ.)', weekend: 'เสาร์–อาทิตย์' };
export const shiftOf = (at: string | null): Shift | null => {
    if (!at) return null;
    const d = new Date(at.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return null;
    const day = d.getDay(), h = d.getHours();
    if (day === 0 || day === 6) return 'weekend';
    return h >= 8 && h < 16 ? 'in' : 'off';
};

/** นาที → ข้อความสั้น */
export const dur = (mins: number | null | undefined) => {
    if (mins === null || mins === undefined || !Number.isFinite(mins) || mins < 0) return '–';
    /* ปัดก่อนแยกหน่วย กันผลแบบ "1 ชม. 60 น." หรือ "3 วัน 24 ชม." */
    const mm = Math.round(mins);
    if (mm < 60) return `${mm} นาที`;
    if (mm < 1440) { const h = Math.floor(mm / 60), m = mm % 60; return m ? `${h} ชม. ${m} น.` : `${h} ชม.`; }
    const hh = Math.round(mins / 60), d = Math.floor(hh / 24), h = hh % 24;
    return h ? `${d} วัน ${h} ชม.` : `${d} วัน`;
};

export const RISK_LABEL: Record<string, string> = { very_high: 'สูงมาก', high: 'สูง', low: 'ต่ำ' };
