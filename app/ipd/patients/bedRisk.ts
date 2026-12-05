/*
  วิเคราะห์ความเสี่ยงได้รับเชื้อดื้อยารายเตียง/รายห้อง จากไทม์ไลน์ที่ backend ส่งมา (GET /api/v1/ic/bed-risk)
  คำนวณล้วน ไม่มี UI — ทดสอบได้ด้วย bun

  ตัวตั้ง   = ผู้ป่วยที่ได้รับเชื้อในโรงพยาบาล (HO: ผลแรกเก็บวันนอนที่ ≥ 4) ที่นับเป็นของเตียงนั้น
  ตัวหาร   = วันนอนที่ยังไม่มีเชื้อ (susceptible patient-days) ในเตียงนั้น
  อัตรา    = ต่อ 1,000 วันนอนที่ยังไม่มีเชื้อ

  ข้อมูลน้อยทำให้อัตรารายเตียงแกว่งมาก จึงปรับให้นิ่งแบบ empirical Bayes (Poisson–Gamma):
    อัตราปรับ = (ราย + 1) / (วัน + 1/อัตราหอ)  ≈ ใส่ "เหตุการณ์สมมติ 1 ครั้งที่อัตราเท่าหอ" ให้ทุกเตียง
  เตียงที่ใช้น้อยจึงถูกดึงเข้าหาค่าเฉลี่ยหอ ส่วนเตียงที่ใช้มากและสูงจริงยังสูงอยู่

  ความแตกต่างที่ "มีนัยสำคัญ" = ช่วงความเชื่อมั่น 95% ของอัตราส่วน (rate ratio เทียบส่วนที่เหลือของหอ) ไม่คร่อม 1
  ใช้วิธี conditional binomial + Wilson score — เหมาะกับจำนวนน้อย
*/

import { contactsOf, mdrLabel, slotIdOf, type Layout } from './wardLayout';

export interface BedRiskPatient {
  id: number;
  segs: [string, number, number][];
  status: 'NEG' | 'KNOWN' | 'POA' | 'HO';
  posDay: number | null;
  groups: string[];
}
export interface BedRiskEvent {
  id: number; day: number; bed: string; group: string; resistance: string; organism: string; specimen: string; hospDay: number;
}
export interface BedRiskData {
  ward: string; months: number; from: string; to: string; days: number;
  patients: BedRiskPatient[];
  events: BedRiskEvent[];
  beds: { bedno: string; roomno: string; room: string; name: string }[];
  meta: { admissions: number; missingStartBed: number; chainBreaks: number; stale: number; known: number; poa: number; ho: number; hoOtherWard: number; cultures: number };
}

export interface RateCI { rr: number | null; lo: number | null; hi: number | null; signif: 'high' | 'low' | null }

export interface UnitStat {
  key: string;
  label: string;
  /** ช่องในผัง (เตียง) หรือ id ห้อง — null = นอกผัง */
  slotId: string | null;
  roomId: string | null;
  patientDays: number;
  susDays: number;
  mdrDays: number;
  stays: number;
  acq: number;
  /** ต่อ 1,000 วันนอนที่ยังไม่มีเชื้อ */
  rate: number | null;
  /** อัตราหลังปรับให้นิ่ง ÷ อัตราหอ (1 = เท่าค่าเฉลี่ยหอ) */
  smoothRR: number | null;
  vsRest: RateCI;
  /** แรงกดดันเชื้อ: สัดส่วนวันนอนที่ผู้ป่วยมีเชื้อดื้อยา (%) */
  pressure: number | null;
  groups: Record<string, number>;
}

export interface Exposure2x2 {
  label: string;
  expDays: number; expAcq: number;
  unexpDays: number; unexpAcq: number;
  expRate: number | null; unexpRate: number | null;
  ci: RateCI;
}

export interface BedRiskResult {
  ward: { patientDays: number; susDays: number; mdrDays: number; acq: number; rate: number | null; pressure: number | null; stays: number };
  beds: UnitStat[];
  rooms: UnitStat[];
  /** เตียงที่อยู่ในประวัติแต่ไม่อยู่ในผัง (เช่น เตียง 00, เตียง ท) */
  outside: UnitStat[];
  priorOccupant: Exposure2x2;
  contact: Exposure2x2;
  wardPressure: Exposure2x2;
  hospDay: { median: number | null; q1: number | null; q3: number | null; buckets: { label: string; n: number }[] };
  groups: { group: string; n: number }[];
  monthly: { month: string; acq: number; susDays: number; pressure: number | null; rate: number | null }[];
  quality: { daysNoBed: number; daysOutside: number; totalDays: number; chainBreaks: number; missingStartBed: number; hoOtherWard: number };
  findings: { tone: 'high' | 'low' | 'info' | 'warn'; text: string }[];
}

const PER = 1000;
const Z = 1.96;

/** ช่วงความเชื่อมั่น Wilson ของสัดส่วน k/n */
const wilson = (k: number, n: number): [number, number] => {
  if (n === 0) return [0, 1];
  const p = k / n, z2 = Z * Z;
  const c = (p + z2 / (2 * n)) / (1 + z2 / n);
  const h = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return [Math.max(0, c - h), Math.min(1, c + h)];
};

/** อัตราส่วนอัตรา k1/T1 ÷ k2/T2 + ช่วงความเชื่อมั่น 95% (conditional binomial) */
export const rateRatio = (k1: number, t1: number, k2: number, t2: number): RateCI => {
  if (t1 <= 0 || t2 <= 0 || k1 + k2 === 0) return { rr: null, lo: null, hi: null, signif: null };
  const n = k1 + k2;
  const [pl, ph] = wilson(k1, n);
  const toRR = (p: number) => (p >= 1 ? Infinity : (p / (1 - p)) * (t2 / t1));
  const rr = k2 === 0 ? Infinity : (k1 / t1) / (k2 / t2);
  const lo = toRR(pl), hi = toRR(ph);
  return { rr, lo, hi, signif: lo > 1 ? 'high' : hi < 1 ? 'low' : null };
};

const rateOf = (k: number, t: number) => (t > 0 ? (k / t) * PER : null);

const quantile = (sorted: number[], q: number) => {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

export const fmtRR = (c: RateCI) =>
  c.rr === null ? '–' : `${c.rr === Infinity ? '∞' : c.rr.toFixed(2)} (95% CI ${c.lo === null ? '–' : c.lo.toFixed(2)}–${c.hi === null ? '–' : c.hi === Infinity ? '∞' : c.hi.toFixed(2)})`;

export const analyzeBedRisk = (data: BedRiskData, layout: Layout): BedRiskResult => {
  const slotSet = new Map(layout.beds.map(b => [b.id, b]));
  const slotOfBed = (bed: string) => { const id = slotIdOf(bed); return id && slotSet.has(id) ? id : null; };

  /* ───── ไทม์ไลน์รายวัน: วัน → รายการ (ผู้ป่วย, เตียง, มีเชื้อหรือยัง) ───── */
  type Cell = { id: number; bed: string; slot: string | null; pos: boolean };
  const byDay: Cell[][] = Array.from({ length: data.days }, () => []);
  const posFrom = new Map(data.patients.map(p => [p.id, p.posDay]));
  const isPos = (id: number, d: number) => { const p = posFrom.get(id); return p !== null && p !== undefined && d >= p; };
  for (const p of data.patients) {
    for (const [bed, d0, d1] of p.segs) {
      for (let d = Math.max(0, d0); d <= Math.min(data.days - 1, d1); d++) {
        byDay[d].push({ id: p.id, bed, slot: bed ? slotOfBed(bed) : null, pos: isPos(p.id, d) });
      }
    }
  }

  /* ───── สถิติรายเตียง (ใช้เลขเตียงจาก HIS เป็นคีย์ จับคู่ช่องในผังด้วย slotIdOf) ───── */
  type Acc = { patientDays: number; susDays: number; mdrDays: number; stays: number; acq: number; groups: Record<string, number> };
  const zero = (): Acc => ({ patientDays: 0, susDays: 0, mdrDays: 0, stays: 0, acq: 0, groups: {} });
  const bedAcc = new Map<string, Acc>();
  const keyOfBed = (bed: string) => slotIdOf(bed) ?? bed;
  const labelOfKey = new Map<string, string>();
  const accOf = (bed: string) => {
    const k = keyOfBed(bed);
    if (!labelOfKey.has(k)) labelOfKey.set(k, bed);
    let a = bedAcc.get(k);
    if (!a) { a = zero(); bedAcc.set(k, a); }
    return a;
  };
  let daysNoBed = 0, daysOutside = 0, totalDays = 0;
  for (const cells of byDay) for (const c of cells) {
    totalDays++;
    if (!c.bed) { daysNoBed++; continue; }
    if (!c.slot) daysOutside++;
    const a = accOf(c.bed);
    a.patientDays++;
    if (c.pos) a.mdrDays++; else a.susDays++;
  }
  for (const p of data.patients) for (const [bed, d0] of p.segs) if (bed && d0 >= 0) accOf(bed).stays++;
  for (const e of data.events) {
    if (!e.bed) continue;
    const a = accOf(e.bed);
    a.acq++;
    const g = mdrLabel(e);
    a.groups[g] = (a.groups[g] ?? 0) + 1;
  }

  /* รวมทั้งหอ (เฉพาะวันที่ระบุเตียงได้ เพื่อให้ตัวหารตรงกับรายเตียง) */
  const W = [...bedAcc.values()].reduce((t, a) => ({
    patientDays: t.patientDays + a.patientDays, susDays: t.susDays + a.susDays, mdrDays: t.mdrDays + a.mdrDays,
    stays: t.stays + a.stays, acq: t.acq + a.acq, groups: t.groups,
  }), zero());
  const wardRate = W.susDays > 0 ? W.acq / W.susDays : 0;

  const toStat = (key: string, label: string, a: Acc, slotId: string | null, roomId: string | null): UnitStat => {
    /* ไม่มีวันนอนเลย = ไม่มีข้อมูล ไม่ใช่ "เท่าค่าเฉลี่ยหอ" */
    const smooth = wardRate > 0 && a.susDays > 0 ? (a.acq + 1) / (a.susDays + 1 / wardRate) : null;
    return {
      key, label, slotId, roomId,
      patientDays: a.patientDays, susDays: a.susDays, mdrDays: a.mdrDays, stays: a.stays, acq: a.acq,
      rate: rateOf(a.acq, a.susDays),
      smoothRR: smooth !== null && wardRate > 0 ? smooth / wardRate : null,
      vsRest: rateRatio(a.acq, a.susDays, W.acq - a.acq, W.susDays - a.susDays),
      pressure: a.patientDays ? (a.mdrDays / a.patientDays) * 100 : null,
      groups: a.groups,
    };
  };

  const beds: UnitStat[] = [];
  const outside: UnitStat[] = [];
  /* ทุกช่องในผังต้องมีแถว แม้ไม่มีคนนอนในช่วงนี้ */
  for (const s of layout.beds) if (!bedAcc.has(s.id)) { bedAcc.set(s.id, zero()); labelOfKey.set(s.id, s.label); }
  for (const [k, a] of bedAcc) {
    const slot = slotSet.get(k) ?? null;
    const st = toStat(k, slot?.label ?? labelOfKey.get(k) ?? k, a, slot ? slot.id : null, slot?.roomId ?? null);
    (slot ? beds : outside).push(st);
  }
  beds.sort((a, b) => (b.smoothRR ?? 0) - (a.smoothRR ?? 0));
  outside.sort((a, b) => b.patientDays - a.patientDays);

  /* ───── รายห้อง ───── */
  const rooms: UnitStat[] = layout.rooms.map(r => {
    const a = zero();
    for (const s of layout.beds.filter(b => b.roomId === r.id)) {
      const x = bedAcc.get(s.id)!;
      a.patientDays += x.patientDays; a.susDays += x.susDays; a.mdrDays += x.mdrDays; a.stays += x.stays; a.acq += x.acq;
      for (const [g, n] of Object.entries(x.groups)) a.groups[g] = (a.groups[g] ?? 0) + n;
    }
    return toStat(r.id, r.label, a, null, r.id);
  });
  if (outside.length) {
    const a = zero();
    for (const o of outside) {
      const x = bedAcc.get(o.key)!;
      a.patientDays += x.patientDays; a.susDays += x.susDays; a.mdrDays += x.mdrDays; a.stays += x.stays; a.acq += x.acq;
      for (const [g, n] of Object.entries(x.groups)) a.groups[g] = (a.groups[g] ?? 0) + n;
    }
    rooms.push(toStat('__outside', 'เตียงนอกผัง', a, null, null));
  }

  /* ───── การสัมผัส: วันนอนที่ยังไม่มีเชื้อ แบ่งตามว่าวันนั้นมีผู้ป่วยเชื้อดื้อยาในห้องเดียวกัน/เตียงติดกัน หรือในหอ ─────
     เหตุการณ์นับที่วันก่อนเก็บสิ่งส่งตรวจ (วันสุดท้ายที่ยังไม่มีเชื้อ) ของผู้ป่วยคนนั้น ตัวหารจึงสอดคล้องกัน */
  const evOf = new Map<number, BedRiskEvent>();
  for (const e of data.events) evOf.set(e.id, e);
  const contactCache = new Map<string, Set<string>>();
  const contactSet = (slot: string) => {
    let s = contactCache.get(slot);
    if (!s) { s = new Set(contactsOf(layout, slot).map(b => b.id)); contactCache.set(slot, s); }
    return s;
  };
  const C = { expDays: 0, expAcq: 0, unexpDays: 0, unexpAcq: 0 };
  const WP = { expDays: 0, expAcq: 0, unexpDays: 0, unexpAcq: 0 };
  for (let d = 0; d < data.days; d++) {
    const cells = byDay[d];
    const posSlots = new Set(cells.filter(c => c.pos && c.slot).map(c => c.slot!));
    const anyPos = cells.some(c => c.pos);
    for (const c of cells) {
      if (c.pos) continue;
      const ev = evOf.get(c.id);
      const isEventDay = !!ev && ev.day - 1 === d;
      /* ห้อง/เตียงติดกัน — เฉพาะเตียงในผัง (รู้ว่าใครอยู่ใกล้ใคร) */
      if (c.slot) {
        const exp = [...contactSet(c.slot)].some(s => posSlots.has(s));
        if (exp) { C.expDays++; if (isEventDay) C.expAcq++; } else { C.unexpDays++; if (isEventDay) C.unexpAcq++; }
      }
      if (c.bed) {
        if (anyPos) { WP.expDays++; if (isEventDay) WP.expAcq++; } else { WP.unexpDays++; if (isEventDay) WP.unexpAcq++; }
      }
    }
  }
  const to2x2 = (label: string, x: typeof C): Exposure2x2 => ({
    label, ...x, expRate: rateOf(x.expAcq, x.expDays), unexpRate: rateOf(x.unexpAcq, x.unexpDays),
    ci: rateRatio(x.expAcq, x.expDays, x.unexpAcq, x.unexpDays),
  });

  /* ───── ผู้ป่วยคนก่อนบนเตียงเดียวกัน (prior occupant) ─────
     ทุกช่วงที่ผู้ป่วย (ยังไม่มีเชื้อ) เริ่มนอนเตียงหนึ่ง ดูคนสุดท้ายที่นอนเตียงนั้นก่อนหน้า ภายใน 30 วัน
     ถ้าคนก่อนมีเชื้อดื้อยาตอนออกจากเตียง = กลุ่มสัมผัส แล้วเทียบอัตราได้รับเชื้อในช่วงนั้นกับกลุ่มที่คนก่อนไม่มีเชื้อ */
  const lastOnBed = new Map<string, { id: number; day: number; pos: boolean }>();
  const segStarts: { id: number; bed: string; d0: number; d1: number }[] = [];
  for (const p of data.patients) for (const [bed, d0, d1] of p.segs) if (bed) segStarts.push({ id: p.id, bed: keyOfBed(bed), d0, d1 });
  segStarts.sort((a, b) => a.d0 - b.d0 || a.id - b.id);
  const PO = { expDays: 0, expAcq: 0, unexpDays: 0, unexpAcq: 0 };
  /* ต้องรู้ "คนสุดท้ายบนเตียงก่อนวัน d0" จึงไล่วันตามลำดับ แล้วอัปเดตเตียงทุกวัน */
  let si = 0;
  for (let d = 0; d < data.days; d++) {
    while (si < segStarts.length && segStarts[si].d0 <= d) {
      const s = segStarts[si++];
      if (s.d0 < 0) continue;
      const prev = lastOnBed.get(s.bed);
      if (!prev || prev.id === s.id || s.d0 - prev.day > 30) continue;
      let sus = 0;
      for (let x = s.d0; x <= Math.min(s.d1, data.days - 1); x++) if (!isPos(s.id, x)) sus++;
      if (sus === 0) continue;
      const ev = evOf.get(s.id);
      const hit = !!ev && keyOfBed(ev.bed) === s.bed && ev.day >= s.d0 && ev.day <= s.d1 + 2 ? 1 : 0;
      if (prev.pos) { PO.expDays += sus; PO.expAcq += hit; } else { PO.unexpDays += sus; PO.unexpAcq += hit; }
    }
    for (const c of byDay[d]) if (c.bed) lastOnBed.set(keyOfBed(c.bed), { id: c.id, day: d, pos: c.pos });
  }

  /* ───── วันนอนที่ได้รับเชื้อ / กลุ่มเชื้อ / รายเดือน ───── */
  const hd = data.events.filter(e => e.bed).map(e => e.hospDay).sort((a, b) => a - b);
  const bucket = (lo: number, hi: number) => hd.filter(x => x >= lo && x <= hi).length;
  const groupCount = new Map<string, number>();
  for (const e of data.events) if (e.bed) { const g = mdrLabel(e); groupCount.set(g, (groupCount.get(g) ?? 0) + 1); }

  const from = new Date(`${data.from}T00:00:00Z`);
  const monthOf = (d: number) => { const x = new Date(from.getTime() + d * 86_400_000); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  const mm = new Map<string, { acq: number; sus: number; pos: number; all: number }>();
  for (let d = 0; d < data.days; d++) {
    const m = monthOf(d);
    const x = mm.get(m) ?? { acq: 0, sus: 0, pos: 0, all: 0 };
    for (const c of byDay[d]) { if (!c.bed) continue; x.all++; if (c.pos) x.pos++; else x.sus++; }
    mm.set(m, x);
  }
  for (const e of data.events) if (e.bed) { const x = mm.get(monthOf(e.day)); if (x) x.acq++; }
  const monthly = [...mm.entries()].map(([month, x]) => ({
    month, acq: x.acq, susDays: x.sus, pressure: x.all ? (x.pos / x.all) * 100 : null, rate: rateOf(x.acq, x.sus),
  }));

  const result: BedRiskResult = {
    ward: { patientDays: W.patientDays, susDays: W.susDays, mdrDays: W.mdrDays, acq: W.acq, rate: rateOf(W.acq, W.susDays), pressure: W.patientDays ? (W.mdrDays / W.patientDays) * 100 : null, stays: W.stays },
    beds, rooms, outside,
    priorOccupant: to2x2('ผู้ป่วยคนก่อนบนเตียงเดียวกันมีเชื้อดื้อยา (ภายใน 30 วัน)', PO),
    contact: to2x2(layout.mode === 'glass' ? 'มีผู้ป่วยเชื้อดื้อยาอยู่ห้องกระจกเดียวกันในวันนั้น' : 'มีผู้ป่วยเชื้อดื้อยานอนเตียงติดกันในวันนั้น', C),
    wardPressure: to2x2('มีผู้ป่วยเชื้อดื้อยาอยู่ในหอในวันนั้น (ที่ใดก็ได้)', WP),
    hospDay: {
      median: quantile(hd, 0.5), q1: quantile(hd, 0.25), q3: quantile(hd, 0.75),
      buckets: [
        { label: 'วันที่ 4–7', n: bucket(4, 7) }, { label: '8–14', n: bucket(8, 14) },
        { label: '15–28', n: bucket(15, 28) }, { label: '> 28', n: bucket(29, 10_000) },
      ],
    },
    groups: [...groupCount.entries()].map(([group, n]) => ({ group, n })).sort((a, b) => b.n - a.n),
    monthly,
    quality: {
      daysNoBed, daysOutside, totalDays, chainBreaks: data.meta.chainBreaks,
      missingStartBed: data.meta.missingStartBed, hoOtherWard: data.meta.hoOtherWard,
    },
    findings: [],
  };
  result.findings = findingsOf(result, layout);
  return result;
};

const pct = (x: number | null) => (x === null ? '–' : `${x.toFixed(0)}%`);
const r1 = (x: number | null) => (x === null ? '–' : x.toFixed(1));

/** สรุปเป็นประโยค เรียงจากเรื่องที่ควรทำก่อน — ไม่สรุปเกินกว่าที่ข้อมูลบอก */
const findingsOf = (r: BedRiskResult, layout: Layout): BedRiskResult['findings'] => {
  const out: BedRiskResult['findings'] = [];
  const unit = layout.mode === 'glass' ? 'ห้อง' : 'โซน';

  if (r.ward.acq === 0) {
    out.push({ tone: 'info', text: 'ช่วงนี้ไม่มีผู้ป่วยที่ได้รับเชื้อดื้อยาในหอนี้ตามนิยาม (ผลแรกเก็บวันนอนที่ 4 ขึ้นไป) จึงเปรียบเทียบรายเตียงไม่ได้' });
    return out;
  }
  out.push({ tone: 'info', text: `ได้รับเชื้อในหอ ${r.ward.acq} ราย · ${r1(r.ward.rate)} ต่อ 1,000 วันนอนที่ยังไม่มีเชื้อ · วันนอนที่มีผู้ป่วยเชื้อดื้อยาอยู่ ${pct(r.ward.pressure)} ของวันนอนทั้งหมด` });

  for (const room of r.rooms.filter(x => x.vsRest.signif === 'high')) {
    out.push({ tone: 'high', text: `${room.label}: อัตราได้รับเชื้อ ${r1(room.rate)}/1,000 วัน สูงกว่าส่วนที่เหลือของหอ ${fmtRR(room.vsRest)} — มีนัยสำคัญ` });
  }
  for (const b of r.beds.filter(x => x.vsRest.signif === 'high')) {
    out.push({ tone: 'high', text: `เตียง ${b.label}: ${b.acq} ราย ใน ${b.susDays.toLocaleString()} วัน สูงกว่าส่วนที่เหลือ ${fmtRR(b.vsRest)} — มีนัยสำคัญ` });
  }
  if (!r.rooms.some(x => x.vsRest.signif === 'high') && !r.beds.some(x => x.vsRest.signif === 'high')) {
    const top = r.beds.filter(b => b.acq > 0).slice(0, 3).map(b => `${b.label} (×${r1(b.smoothRR)})`).join(', ');
    out.push({ tone: 'info', text: `ยังไม่มี${unit}หรือเตียงที่สูงกว่าหออย่างมีนัยสำคัญ ความต่างที่เห็นอาจเป็นความแปรปรวนตามธรรมชาติ${top ? ` · สูงสุดหลังปรับให้นิ่ง: ${top}` : ''}` });
  }
  if (r.beds.filter(x => x.vsRest.signif === 'high').length) {
    out.push({ tone: 'info', text: `ทดสอบ ${r.beds.length} เตียงพร้อมกัน คาดว่าจะเจอผลเด่นโดยบังเอิญได้ราว 1 ใน 20 — ให้น้ำหนักผลระดับ${unit}มากกว่าระดับเตียง และติดตามต่อเนื่องก่อนสรุป` });
  }
  for (const room of r.rooms.filter(x => x.vsRest.signif === 'low')) {
    out.push({ tone: 'low', text: `${room.label}: ต่ำกว่าส่วนที่เหลือของหอ ${fmtRR(room.vsRest)}` });
  }

  const add2x2 = (x: Exposure2x2, what: string) => {
    if (x.expDays === 0 || x.ci.rr === null) return;
    const base = `${x.label}: ${r1(x.expRate)} vs ${r1(x.unexpRate)} ต่อ 1,000 วัน · อัตราส่วน ${fmtRR(x.ci)}`;
    if (x.ci.signif === 'high') out.push({ tone: 'warn', text: `${base} — เสี่ยงสูงขึ้นอย่างมีนัยสำคัญ ${what}` });
    else out.push({ tone: 'info', text: `${base} — ยังไม่มีนัยสำคัญ` });
  };
  add2x2(r.priorOccupant, '→ ตรวจสอบการทำความสะอาดเตียง/ห้องหลังจำหน่าย (terminal cleaning)');
  add2x2(r.contact, layout.mode === 'glass' ? '→ ควรจัด cohort แยกห้อง และแยกพยาบาลดูแล' : '→ ควรเว้นเตียงข้างผู้ป่วยเชื้อดื้อยา');
  /* วันที่หอไม่มีผู้ป่วยเชื้อดื้อยาเลยน้อยมาก เปรียบเทียบไม่ได้ — บอกเป็นข้อเท็จจริงแทน */
  const wp = r.wardPressure, wpDays = wp.expDays + wp.unexpDays;
  if (wpDays > 0 && wp.unexpDays / wpDays < 0.1) {
    out.push({ tone: 'warn', text: `${pct((wp.expDays / wpDays) * 100)} ของวันนอนที่ยังไม่มีเชื้อ มีผู้ป่วยเชื้อดื้อยาอยู่ในหอด้วย — แรงกดดันเชื้อสูงต่อเนื่อง` });
  } else add2x2(wp, '→ แรงกดดันเชื้อในหอมีผล');

  if (r.hospDay.median !== null) {
    out.push({ tone: 'info', text: `ได้รับเชื้อกลางวันนอนที่ ${r1(r.hospDay.median)} (IQR ${r1(r.hospDay.q1)}–${r1(r.hospDay.q3)}) — ช่วงที่ควรเฝ้าระวัง/ส่งเพาะเชื้อคัดกรอง` });
  }
  if (r.groups.length) out.push({ tone: 'info', text: `เชื้อที่ได้รับบ่อย: ${r.groups.slice(0, 4).map(g => `${g.group} ${g.n}`).join(' · ')}` });

  const q = r.quality;
  const outsideShare = q.totalDays ? (q.daysOutside / q.totalDays) * 100 : 0;
  if (outsideShare >= 10) out.push({ tone: 'warn', text: `${pct(outsideShare)} ของวันนอนอยู่เตียงนอกผัง (เช่น เตียง 00 / เตียงเสริม) — วิเคราะห์ระดับห้องได้ไม่ครบ` });
  if (q.daysNoBed / Math.max(1, q.totalDays) >= 0.05) out.push({ tone: 'warn', text: `${pct((q.daysNoBed / q.totalDays) * 100)} ของวันนอนไม่ระบุเตียงใน HIS` });
  return out;
};
