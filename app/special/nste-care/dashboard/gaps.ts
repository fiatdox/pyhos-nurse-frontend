/**
 * NSTE-CARE: Gap analysis (ตัวชี้วัด → เป้า vs ผลจริง) และ Risk matrix (รายเคส → ความเสี่ยงทางคลินิก × ช่องว่างการดูแล)
 * ไม่มี UI · เป้าทุกข้อเป็น "ค่าเริ่มต้น" ให้ทีมหัวใจยืนยัน แล้วแก้ที่ GAP_DEFS / CASE_GAPS ที่เดียว
 */
import dayjs from 'dayjs';
import { IV, ivStat, targetOf, type IvKey, type Row } from './analytics';

/* ---------------- Gap analysis: ระดับตัวชี้วัด ---------------- */

export type GapGroup = 'time' | 'care' | 'record';
export const GAP_GROUP_LABEL: Record<GapGroup, string> = { time: 'เวลา', care: 'การดูแลตามแนวทาง', record: 'การบันทึก / ให้คำปรึกษา' };

export interface GapResult {
    key: string; group: GapGroup; label: string; base: string;
    /** เป้า (สัดส่วน 0–1) */
    target: number;
    n: number; d: number; actual: number | null;
    /** เป้า − ผลจริง (บวก = ยังไม่ถึงเป้า) */
    gap: number | null;
    /** เคสที่ไม่ผ่านตัวชี้วัดนี้ */
    missIds: number[];
}

const isCardiac = (r: Row) => r.final_dx !== 'non_cardiac';
const isHigh = (r: Row) => r.risk_level === 'high' || r.risk_level === 'very_high';
const hoursSince = (at: string | null) => (at ? dayjs().diff(dayjs(at), 'minute') / 60 : null);

/** ตัวชี้วัดจากสัดส่วน: base = ตัวหาร, pass = ผ่าน */
interface RatioDef { key: string; group: GapGroup; label: string; base: string; target: number; inBase: (r: Row) => boolean; pass: (r: Row) => boolean }

/** ช่วงเวลาที่มีเป้า → ทันเป้า ≥ 90% (ใช้นิยามเป้าเดียวกับกราฟเวลา) */
const TIME_KEYS: IvKey[] = ['door_ecg', 'open_ack', 'door_trop_result', 'door_aspirin', 'door_dx', 'consult_reply', 'dx_cag', 'echo_wait'];
export const TIME_TARGET = 0.9;

const RATIOS: RatioDef[] = [
    { key: 'trop_serial', group: 'care', label: 'ตรวจ Troponin ซ้ำ (≥ 2 ครั้ง)', base: 'เคสที่ตรวจ Troponin และไม่ได้สรุปว่าไม่ใช่โรคหัวใจ', target: 0.9,
      inBase: r => r.trop_done && isCardiac(r), pass: r => r.care.trop_serial },
    { key: 'aspirin', group: 'care', label: 'ได้ Aspirin', base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ', target: 0.95, inBase: isCardiac, pass: r => r.care.aspirin },
    { key: 'p2y12', group: 'care', label: 'ได้ P2Y12 inhibitor (ความเสี่ยงสูง/สูงมาก)', base: 'เคสความเสี่ยงสูง/สูงมาก', target: 0.9,
      inBase: r => isHigh(r) && isCardiac(r), pass: r => r.care.p2y12 },
    { key: 'anticoag', group: 'care', label: 'ได้ Anticoagulant (ความเสี่ยงสูง/สูงมาก)', base: 'เคสความเสี่ยงสูง/สูงมาก', target: 0.9,
      inBase: r => isHigh(r) && isCardiac(r), pass: r => r.care.anticoag },
    { key: 'statin', group: 'care', label: 'ได้ Statin', base: 'ไม่รวมที่สรุปว่าไม่ใช่โรคหัวใจ', target: 0.9, inBase: isCardiac, pass: r => r.care.statin },
    { key: 'high_cag', group: 'care', label: 'ทำ CAG ในเคสความเสี่ยงสูง/สูงมาก', base: 'เคสความเสี่ยงสูง/สูงมากที่ปิดแล้ว (ไม่นับที่ F5 เลือก Selective/ไม่ทำ)', target: 0.9,
      inBase: r => isHigh(r) && r.status === 'closed' && r.cag_target !== 'selective' && r.cag_target !== 'none', pass: r => r.care.cag_done },
    { key: 'follow', group: 'care', label: 'มาตามนัดหลังจำหน่าย', base: 'เคสที่ถึงกำหนดนัดแล้ว (F12)', target: 0.8,
      inBase: r => r.care.follow_attended === 'yes' || r.care.follow_attended === 'no', pass: r => r.care.follow_attended === 'yes' },
    { key: 'risk_done', group: 'record', label: 'ประเมินระดับความเสี่ยง (F5)', base: 'เคสที่มาถึงเกิน 6 ชม.', target: 1,
      inBase: r => (hoursSince(r.arrive_at) ?? 0) > 6, pass: r => !!r.risk_level },
    { key: 'consult_high', group: 'record', label: 'มีแบบบันทึกให้คำปรึกษา (ความเสี่ยงสูง/สูงมาก)', base: 'เคสความเสี่ยงสูง/สูงมาก', target: 1,
      inBase: isHigh, pass: r => !!r.consult },
    { key: 'cag_result', group: 'record', label: 'บันทึกผลสวนหัวใจรายเส้น หลังทำ CAG', base: 'เคสที่ทำ CAG แล้ว (F9)', target: 1,
      inBase: r => r.care.cag_done, pass: r => !!r.consult?.cag_reported },
    { key: 'decision', group: 'record', label: 'ได้คำตอบการตัดสินใจของผู้ป่วย', base: 'เคสที่มีแบบบันทึกให้คำปรึกษา', target: 0.9,
      inBase: r => !!r.consult, pass: r => r.consult?.decision === 'consent' || r.consult?.decision === 'refuse' },
    { key: 'stenosis_plan', group: 'record', label: 'หลอดเลือดตีบมีนัยสำคัญ มีแผนการรักษา', base: 'ตีบ LM ≥ 50% หรือเส้นอื่น ≥ 70%', target: 1,
      inBase: r => !!r.consult?.significant.length, pass: r => hasPlan(r) },
    { key: 'opd', group: 'record', label: 'มีวันนัด OPD หลังให้คำปรึกษา', base: 'เคสที่มีแบบบันทึกและปิดแล้ว', target: 0.9,
      inBase: r => !!r.consult && r.status === 'closed', pass: r => !!r.consult?.opd_date },
];

const hasPlan = (r: Row) => !!r.consult && (r.consult.revasc.length > 0 || r.consult.plan_medical || r.consult.plan_cabg);

export const gapAnalysis = (rows: Row[]): GapResult[] => {
    const out: GapResult[] = [];
    for (const k of TIME_KEYS) {
        const def = IV[k];
        const s = ivStat(def, rows);
        const n = s.withTarget - s.over;
        const actual = s.withTarget ? n / s.withTarget : null;
        out.push({
            key: k, group: 'time', label: `${def.label} ${def.targetText ?? ''}`.trim(), base: `เคสที่มีเวลา (${def.source})`,
            target: TIME_TARGET, n, d: s.withTarget, actual, gap: actual === null ? null : TIME_TARGET - actual,
            missIds: rows.filter(r => { const v = r.iv[k], t = targetOf(def, r); return v !== null && t !== null && v > t; }).map(r => r.case_id),
        });
    }
    for (const g of RATIOS) {
        const base = rows.filter(g.inBase);
        const pass = base.filter(g.pass);
        const actual = base.length ? pass.length / base.length : null;
        out.push({
            key: g.key, group: g.group, label: g.label, base: g.base, target: g.target,
            n: pass.length, d: base.length, actual, gap: actual === null ? null : g.target - actual,
            missIds: base.filter(r => !g.pass(r)).map(r => r.case_id),
        });
    }
    return out;
};

const CAG_MIN: Record<string, number> = { immediate_2h: 120, early_24h: 1440, within_72h: 4320 };
const isCagLate = (r: Row) => { const t = r.cag_target ? CAG_MIN[r.cag_target] : undefined; return t !== undefined && r.iv.dx_cag !== null && r.iv.dx_cag > t; };

/* ---------------- Risk matrix: ระดับเคส ---------------- */

export interface CaseGap { code: string; label: string; urgent: boolean }

/** ช่องว่างของเคสนี้ที่ยังตามแก้ได้ (urgent = ต้องตามทันที) */
export const caseGaps = (r: Row): CaseGap[] => {
    const g: CaseGap[] = [];
    const open = r.status === 'open';
    const sinceArrive = hoursSince(r.arrive_at);
    if (!r.risk_level && (sinceArrive ?? 0) > 6) g.push({ code: 'risk', label: 'ยังไม่ประเมินความเสี่ยง (F5)', urgent: open });
    if (open && !r.ack_at) g.push({ code: 'ack', label: 'Case Manager ยังไม่รับเคส', urgent: (hoursSince(r.opened_at) ?? 0) * 60 > 30 });
    const cagGoal = r.cag_target ? CAG_MIN[r.cag_target] : undefined;
    if (isHigh(r) && cagGoal !== undefined && !r.care.cag_done && r.dx_at) {
        const passed = dayjs().diff(dayjs(r.dx_at), 'minute');
        if (open && passed > cagGoal) g.push({ code: 'cag_overdue', label: `เกินกำหนดทำ CAG (${Math.round(passed / 60)} ชม. จากวินิจฉัย)`, urgent: true });
    }
    if (isCagLate(r)) g.push({ code: 'cag_late', label: 'ทำ CAG เกินเป้าตามความเสี่ยง', urgent: false });
    if (r.trop_done && r.trop_count < 2 && isCardiac(r)) g.push({ code: 'trop', label: 'Troponin ยังไม่ซ้ำ', urgent: open && (sinceArrive ?? 0) > 3 });
    if (isCardiac(r) && !r.care.aspirin && r.risk_level) g.push({ code: 'aspirin', label: 'ไม่พบคำสั่ง Aspirin', urgent: open && isHigh(r) });
    if (isHigh(r) && isCardiac(r) && !r.care.anticoag) g.push({ code: 'anticoag', label: 'ไม่พบคำสั่ง Anticoagulant', urgent: false });
    if (isHigh(r) && isCardiac(r) && !r.care.p2y12) g.push({ code: 'p2y12', label: 'ไม่พบคำสั่ง P2Y12', urgent: false });
    if (isHigh(r) && !r.consult) g.push({ code: 'consult', label: 'ยังไม่มีแบบบันทึกให้คำปรึกษา', urgent: false });
    if (r.care.cag_done && !r.consult?.cag_reported) g.push({ code: 'cag_result', label: 'ยังไม่บันทึกผลสวนหัวใจรายเส้น', urgent: false });
    if (r.consult?.decision === 'pending') g.push({ code: 'pending', label: 'ผู้ป่วยรอตัดสินใจ', urgent: false });
    if (r.consult?.decision === 'refuse' && !r.consult.plan_medical) g.push({ code: 'refuse', label: 'ไม่ยินยอม และยังไม่มีแผน Medical', urgent: false });
    if (r.consult?.significant.length && !hasPlan(r))
        g.push({ code: 'no_plan', label: `ตีบมีนัยสำคัญ (${r.consult.significant.map(v => v.toUpperCase()).join(', ')}) ยังไม่มีแผนรักษา`, urgent: true });
    if (r.consult && r.status === 'closed' && !r.consult.opd_date) g.push({ code: 'opd', label: 'ไม่มีวันนัด OPD', urgent: false });
    if (r.care.follow_attended === 'no') g.push({ code: 'fu_missed', label: 'ไม่มาตามนัด', urgent: true });
    return g;
};

/** แถว (โอกาสเกิดผลไม่พึงประสงค์) — ยังไม่ประเมินนับเท่าความเสี่ยงสูง เพราะยังไม่รู้ */
export const LIKELIHOOD = [
    { key: 'very_high', label: 'สูงมาก', w: 4 },
    { key: 'high', label: 'สูง', w: 3 },
    { key: 'none', label: 'ยังไม่ประเมิน', w: 3 },
    { key: 'low', label: 'ต่ำ', w: 1 },
] as const;
/** คอลัมน์ (ความรุนแรงของช่องว่าง) */
export const IMPACT = [
    { key: 0, label: 'ครบตามแนวทาง', w: 1 },
    { key: 1, label: 'ขาด 1 ข้อ', w: 2 },
    { key: 2, label: 'ขาด 2 ข้อ', w: 3 },
    { key: 3, label: 'ขาด ≥ 3 ข้อ / มีเรื่องด่วน', w: 4 },
] as const;

export type Level = 'low' | 'medium' | 'high' | 'critical';
export const LEVEL: Record<Level, { label: string; action: string }> = {
    critical: { label: 'วิกฤต', action: 'ตามทันที' },
    high: { label: 'สูง', action: 'ตามภายในเวรนี้' },
    medium: { label: 'ปานกลาง', action: 'ตามภายใน 24 ชม.' },
    low: { label: 'ต่ำ', action: 'ดูตามรอบปกติ' },
};
export const levelOf = (score: number): Level => (score >= 12 ? 'critical' : score >= 8 ? 'high' : score >= 4 ? 'medium' : 'low');

export interface RiskCase { row: Row; gaps: CaseGap[]; li: number; im: number; score: number; level: Level }

export const riskOf = (r: Row): RiskCase => {
    const gaps = caseGaps(r);
    const li = LIKELIHOOD.findIndex(l => l.key === (r.risk_level ?? 'none'));
    const im = gaps.some(x => x.urgent) ? 3 : Math.min(3, gaps.length);
    const score = LIKELIHOOD[li < 0 ? 2 : li].w * IMPACT[im].w;
    return { row: r, gaps, li: li < 0 ? 2 : li, im, score, level: levelOf(score) };
};
