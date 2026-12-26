/**
 * สรุปบันทึกระหว่างเวรเป็นร่างส่งเวร (SBAR)
 *
 * ข้อมูลมาจาก GET /nursing-records/chart/:an (ทุกแบบบันทึกของ AN ตัวเดียวกับใบพิมพ์เวชระเบียน)
 * คัดเฉพาะที่บันทึกในช่วงเวรที่ส่ง แล้วเรียบเรียงเป็นบรรทัดสั้น ๆ ต่อช่อง
 *
 * เป็นแค่ร่าง: หน้าจอให้พยาบาลติ๊กเลือกบรรทัดก่อนเติม และไม่บันทึกเอง
 * ไม่เดาสิ่งที่ไม่มีในบันทึก (เช่น IV ที่เหลือ อาหาร) — ช่องพวกนั้นยังใช้ "ดึงจากเวรก่อน" หรือพิมพ์เอง
 */
import dayjs from 'dayjs';
import { REASON_LABEL } from '../../../lib/mar';

type Row = Record<string, unknown>;
export interface ChartSection { key: string; title: string; time_column: string; rows: Row[] }

export type DraftField = 'situation' | 'assessment' | 'recommendation' | 'safety_concerns' | 'pending_orders';
export interface DraftLine { field: DraftField; text: string; source: string }
export interface HandoverDraft {
  start: dayjs.Dayjs;
  end: dayjs.Dayjs;
  lines: DraftLine[];
  /** จำนวนบันทึกในเวรต่อแบบ — ให้หน้าจอบอกว่าสรุปมาจากอะไร */
  counts: { title: string; n: number }[];
}

const SHIFT_START: Record<string, number> = { 'ดึก': 0, 'เช้า': 8, 'บ่าย': 16 };

/**
 * ช่วงเวรที่ส่ง: เวรล่าสุดชื่อนี้ที่เริ่มก่อนเวลาส่งเวร ยาว 8 ชม.
 * ส่งเวรบ่ายตอน 00:10 = เวรบ่ายของเมื่อวาน · ส่งช้ากว่าสิ้นเวร ขยายช่วงท้ายให้ไม่เกิน 2 ชม. (บันทึกตามหลังที่ทำก่อนส่ง)
 * เกินกว่านั้นเป็นงานของเวรถัดไปแล้ว ไม่เอามาปน
 */
export const shiftWindow = (shift: string, at: dayjs.Dayjs) => {
  const h = SHIFT_START[shift] ?? 8;
  let start = at.startOf('day').add(h, 'hour');
  if (start.isAfter(at)) start = start.subtract(1, 'day');
  const shiftEnd = start.add(8, 'hour');
  const latest = shiftEnd.add(2, 'hour');
  return { start, end: at.isAfter(latest) ? latest : at.isAfter(shiftEnd) ? at : shiftEnd };
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, max = 160): string => {
  const s = String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const hhmm = (v: unknown) => dayjs(String(v)).format('HH:mm');

const MORSE: Record<string, string> = { low: 'เสี่ยงต่ำ', moderate: 'เสี่ยงปานกลาง', high: 'เสี่ยงสูง' };
const BRADEN: Record<string, string> = { very_high: 'เสี่ยงสูงมาก', high: 'เสี่ยงสูง', moderate: 'เสี่ยงปานกลาง', mild: 'เสี่ยงเล็กน้อย', no_risk: 'ไม่เสี่ยง' };
const GCS: Record<string, string> = { coma_deep: 'coma', severe: 'รุนแรง', moderate: 'ปานกลาง', mild: 'เล็กน้อย' };
const NEWS2: Record<string, string> = { low: 'ต่ำ', low_medium: 'ต่ำ-ปานกลาง', medium: 'ปานกลาง', high: 'สูง' };
const MAR_SKIP: Record<string, string> = { held: 'งดให้', refused: 'ปฏิเสธ', omitted: 'ไม่ได้ให้', not_given: 'ไม่ได้ให้' };
/* ป้ายชุดเดียวกับหน้า RRT */
const RRT_REASON: Record<string, string> = { news2: 'NEWS2 ถึงเกณฑ์', nurse_concern: 'พยาบาลกังวลอาการ' };
const RRT_OUTCOME: Record<string, string> = { stay_ward: 'ดูแลต่อที่หอเดิม', transfer_icu: 'ย้าย ICU', transfer_other: 'ย้ายหอ/ส่งต่ออื่น', cpr: 'CPR', death: 'เสียชีวิต' };
const FORM_TITLE: Record<string, string> = { special_care: 'การดูแลพิเศษ', wound_care: 'ทำแผล', restraint: 'ผูกยึด', education: 'ให้ความรู้' };

export const buildHandoverDraft = (
  sections: ChartSection[],
  opts: { shift: string; at: dayjs.Dayjs },
): HandoverDraft => {
  const { start, end } = shiftWindow(opts.shift, opts.at);
  const inShift = (s: ChartSection, timeCol = s.time_column) => s.rows.filter(r => {
    const t = dayjs(String(r[timeCol] ?? ''));
    return t.isValid() && !t.isBefore(start) && t.isBefore(end);
  });
  const sec = (key: string) => sections.find(s => s.key === key);
  const rowsOf = (key: string, timeCol?: string) => { const s = sec(key); return s ? inShift(s, timeCol) : []; };

  const lines: DraftLine[] = [];
  const add = (field: DraftField, text: string, source: string) => {
    if (text && !lines.some(l => l.field === field && l.text === text)) lines.push({ field, text, source });
  };
  const counts: { title: string; n: number }[] = [];
  const count = (title: string, n: number) => { if (n) counts.push({ title, n }); };

  /* ── สัญญาณชีพ ── */
  const vitals = rowsOf('vital');
  count('สัญญาณชีพ', vitals.length);
  if (vitals.length) {
    const last = vitals[vitals.length - 1];
    const parts = [
      num(last.vital_t) !== null && `T ${last.vital_t} °C`,
      num(last.vital_p) !== null && `P ${last.vital_p}/min`,
      num(last.vital_r) !== null && `R ${last.vital_r}/min`,
      num(last.vital_bp_s) !== null && `BP ${last.vital_bp_s}/${last.vital_bp_d ?? '-'} mmHg`,
      num(last.vital_o2sat) !== null && `SpO₂ ${last.vital_o2sat}%`,
      str(last.o2_device) && `on ${str(last.o2_device, 40)}${num(last.o2_flow) !== null ? ` ${last.o2_flow} LPM` : ''}`,
    ].filter(Boolean);
    if (parts.length) add('situation', `V/S ล่าสุด ${hhmm(last.record_datetime)} น.: ${parts.join(', ')}`, 'สัญญาณชีพ');

    const temps = vitals.map(v => num(v.vital_t)).filter((n): n is number => n !== null);
    const maxT = temps.length ? Math.max(...temps) : null;
    if (maxT !== null && maxT >= 37.5) {
      const at = vitals.find(v => num(v.vital_t) === maxT);
      add('situation', `มีไข้ในเวรนี้ สูงสุด T ${maxT} °C เวลา ${hhmm(at?.record_datetime)} น.`, 'สัญญาณชีพ');
    }
    const sats = vitals.map(v => num(v.vital_o2sat)).filter((n): n is number => n !== null);
    const minSat = sats.length ? Math.min(...sats) : null;
    if (minSat !== null && minSat < 95) add('situation', `SpO₂ ต่ำสุดในเวร ${minSat}%`, 'สัญญาณชีพ');

    const scored = vitals.filter(v => num(v.news2_score) !== null);
    if (scored.length) {
      const top = scored.reduce((a, b) => (num(b.news2_score)! > num(a.news2_score)! ? b : a));
      const lastN = scored[scored.length - 1];
      const risk = NEWS2[String(lastN.news2_risk)] ?? '';
      add('assessment', `NEWS2 ล่าสุด ${lastN.news2_score}${risk ? ` (เสี่ยง${risk})` : ''}${top !== lastN ? ` · สูงสุดในเวร ${top.news2_score} เวลา ${hhmm(top.record_datetime)} น.` : ''}`, 'สัญญาณชีพ');
      if (str(lastN.monitor_freq)) add('recommendation', `ติดตาม V/S ${str(lastN.monitor_freq, 60)} (ตาม NEWS2)`, 'สัญญาณชีพ');
    }
    const pews = vitals.filter(v => num(v.pews_score) !== null);
    if (pews.length) add('assessment', `PEWS ล่าสุด ${pews[pews.length - 1].pews_score}`, 'สัญญาณชีพ');
    const dtx = vitals.filter(v => num(v.blood_glucose) !== null);
    if (dtx.length) add('assessment', `DTX ${dtx.map(v => `${hhmm(v.record_datetime)} น. ${v.blood_glucose}`).join(', ')} mg/dL`, 'สัญญาณชีพ');
  }

  /* ── ความปวด ── */
  const pains = rowsOf('pain');
  count('ความปวด', pains.length);
  if (pains.length) {
    const p = pains[pains.length - 1];
    const loc = str(p.location, 60);
    const re = num(p.reassess_score);
    /* CPOT เต็ม 8 และต้องจัดการตั้งแต่ 3 · เครื่องมืออื่นเต็ม 10 ตั้งแต่ 4 (เกณฑ์เดียวกับหน้าความปวด) */
    const cpot = p.assessment_tool === 'CPOT';
    const max = cpot ? 8 : 10;
    add('situation', `ปวด${loc ? ` ${loc}` : ''} ${cpot ? 'CPOT' : 'pain score'} ${p.pain_score ?? '-'}/${max} เวลา ${hhmm(p.record_datetime)} น.${str(p.intervention) ? ` · ${str(p.intervention, 80)}` : ''}${re !== null ? ` · ประเมินซ้ำ ${re}/${max}` : ''}`, 'ความปวด');
    if ((num(p.pain_score) ?? 0) >= (cpot ? 3 : 4) && re === null) add('recommendation', 'ประเมิน pain score ซ้ำหลังให้การพยาบาล', 'ความปวด');
  }

  /* ── RRT ── */
  /* เวลาของเหตุการณ์คือ trigger_at ไม่ใช่เวลาที่บันทึก */
  const rrt = rowsOf('rrt', 'trigger_at');
  count('การตาม RRT', rrt.length);
  for (const r of rrt) {
    const why = RRT_REASON[String(r.trigger_reason)] ?? '';
    const at = `${hhmm(r.trigger_at)} น.`;
    if (r.status === 'not_called') {
      add('situation', `เข้าเกณฑ์ RRT เวลา ${at}${why ? ` (${why})` : ''} แต่ไม่ได้ตาม${str(r.not_called_reason) ? `: ${str(r.not_called_reason, 80)}` : ''}`, 'การตาม RRT');
      continue;
    }
    const out = [RRT_OUTCOME[String(r.outcome)], str(r.outcome_note, 80)].filter(Boolean).join(' ');
    add('situation', `ตาม RRT เวลา ${r.called_at ? `${hhmm(r.called_at)} น.` : at}${why ? ` (${why})` : ''}${out ? ` ผล: ${out}` : ''}`, 'การตาม RRT');
  }

  /* ── แบบประเมินที่มีคะแนน ── */
  const morse = [...rowsOf('fall_risk')];
  count('Morse', morse.length);
  if (morse.length) {
    const m = morse[morse.length - 1];
    add('assessment', `Morse ${m.total_score ?? '-'} (${MORSE[String(m.risk_level)] ?? str(m.risk_level, 20)})`, 'Morse');
    if (m.risk_level === 'high' || m.risk_level === 'moderate') { add('safety_concerns', `Fall risk (Morse ${m.total_score})`, 'Morse'); add('recommendation', 'เฝ้าระวังพลัดตกหกล้ม', 'Morse'); }
  }
  const braden = rowsOf('braden');
  count('Braden', braden.length);
  if (braden.length) {
    const b = braden[braden.length - 1];
    add('assessment', `Braden ${b.total_score ?? '-'} (${BRADEN[String(b.risk_level)] ?? str(b.risk_level, 20)})`, 'Braden');
    if (['very_high', 'high', 'moderate'].includes(String(b.risk_level))) { add('safety_concerns', `เสี่ยงแผลกดทับ (Braden ${b.total_score})`, 'Braden'); add('recommendation', 'พลิกตะแคงตัวทุก 2 ชม.', 'Braden'); }
  }
  const gcs = rowsOf('gcs');
  count('GCS', gcs.length);
  if (gcs.length) { const g = gcs[gcs.length - 1]; add('assessment', `GCS ${g.total_score ?? '-'}${GCS[String(g.risk_level)] ? ` (${GCS[String(g.risk_level)]})` : ''} เวลา ${hhmm(g.record_datetime)} น.`, 'GCS'); }

  /* ── I/O ของเวร (ฟอร์มปรอทรายเวร เก็บเป็นวันที่ + ชื่อเวร) ── */
  const gs = sec('graphic_shift');
  const io = gs?.rows.find(r => String(r.shift ?? '') === opts.shift && dayjs(String(r.record_date)).isSame(start, 'day'));
  if (io) {
    count('I/O', 1);
    const sum = (ks: string[]) => ks.reduce((a, k) => a + (num(io[k]) ?? 0), 0);
    const intake = sum(['oral_ml', 'parenteral_ml', 'intake_other1_ml', 'intake_other2_ml', 'blood_ml']);
    const output = sum(['urine_ml', 'drainage_ml', 'output_other1_ml', 'output_other2_ml', 'blood_loss_ml']);
    const bal = intake - output;
    add('assessment', `I/O เวรนี้ intake ${intake} ml / output ${output} ml (สมดุล ${bal > 0 ? '+' : ''}${bal} ml)${num(io.urine_ml) !== null ? ` · urine ${io.urine_ml} ml` : ''}`, 'I/O');
  }

  /* ── ยา (MAR) ── */
  const admins = rowsOf('mar_admins');
  count('การให้ยา', admins.length);
  if (admins.length) {
    const given = admins.filter(a => a.status === 'given');
    const prn = given.filter(a => str(a.prn_indication));
    if (given.length) add('assessment', `ให้ยาตามแผน ${given.length - prn.length} ครั้ง${prn.length ? ` · PRN ${prn.length} ครั้ง` : ''}`, 'การให้ยา');
    for (const a of prn) add('situation', `ให้ ${str(a.medication_name, 60)} (PRN: ${str(a.prn_indication, 60)}) เวลา ${hhmm(a.admin_datetime)} น.`, 'การให้ยา');
    for (const a of admins.filter(x => MAR_SKIP[String(x.status)])) {
      const code = String(a.reason_code ?? '');
      const why = [code === 'OTHER' ? '' : REASON_LABEL[code] ?? '', str(a.held_reason, 60) || str(a.note, 60)].filter(Boolean).join(' · ');
      add('pending_orders', `${str(a.medication_name, 60)} ${MAR_SKIP[String(a.status)]} ${hhmm(a.scheduled_at ?? a.admin_datetime)} น.${why ? ` (${why})` : ''}`, 'การให้ยา');
    }
    for (const a of admins.filter(x => x.adverse_reaction === true))
      add('situation', `อาการไม่พึงประสงค์จาก ${str(a.medication_name, 60)}${str(a.adverse_note) ? `: ${str(a.adverse_note, 80)}` : ''}`, 'การให้ยา');
  }

  /* ── Focus list และบันทึกทางการพยาบาล ── */
  /* ร่างยังไม่ใช่บันทึกที่ยืนยันแล้ว ไม่เอามาสรุป */
  const usable = (f: Row) => f.status !== 'cancelled' && f.status !== 'draft';
  const focus = rowsOf('focus').filter(usable);
  count('Focus list', focus.length);
  for (const f of focus) add('assessment', `${str(f.template_title, 80) || 'Focus'}${str(f.note) ? `: ${str(f.note, 100)}` : ''}`, 'Focus list');
  /* Focus ที่ยังไม่ปิด (ทั้ง AN ไม่ใช่แค่เวรนี้) = เรื่องที่เวรถัดไปต้องตามต่อ */
  for (const f of (sec('focus')?.rows ?? []).filter(x => !x.completed_at && usable(x)))
    add('recommendation', `ติดตาม: ${str(f.template_title, 80)}`, 'Focus list');
  /* บันทึกของนักศึกษาเป็นร่างจนกว่าพยาบาลวิชาชีพอนุมัติ — ไม่สรุป แต่บอกจำนวนให้ไปอนุมัติก่อน */
  const allNotes = rowsOf('progress');
  const notes = allNotes.filter(usable);
  count('บันทึกทางการพยาบาล', notes.length);
  count('ร่างรออนุมัติ (ไม่นำมาสรุป)', allNotes.filter(n => n.status === 'draft').length);
  for (const n of notes) {
    const head = str(n.focus ?? n.nanda_label, 60);
    const body = str(n.evaluation, 100) || str(n.assessment, 100);
    if (head || body) add('assessment', [head, body].filter(Boolean).join(': '), 'บันทึกทางการพยาบาล');
    if (str(n.plan)) add('recommendation', str(n.plan, 120), 'บันทึกทางการพยาบาล');
  }

  /* ── ฟอร์มอื่นที่ทำในเวร ── */
  for (const key of Object.keys(FORM_TITLE)) {
    const rows = rowsOf(key);
    count(FORM_TITLE[key], rows.length);
    if (rows.length) add('assessment', `${FORM_TITLE[key]} ${rows.map(r => `${hhmm(r.record_datetime)} น.`).join(', ')}`, FORM_TITLE[key]);
    if (key === 'restraint' && rows.length) add('safety_concerns', 'ผูกยึด', FORM_TITLE[key]);
  }

  return { start, end, lines, counts };
};
