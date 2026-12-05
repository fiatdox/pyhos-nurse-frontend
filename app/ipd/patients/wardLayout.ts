/*
  ผังเตียง + โซนเสี่ยงการแพร่เชื้อดื้อยา (ไม่มี three.js ในไฟล์นี้ — คำนวณล้วน ทดสอบได้)

  ผังมีสองแบบ
  1) ห้องรวม (bay) — ค่าเริ่มต้น เดาจากเลขเตียงเพราะยังไม่มีผังจริงในระบบ
     - เลขเตียง = ชื่อนำหน้า + ตัวเลข เช่น ด01, PP02 · ชื่อนำหน้าเดียวกัน = ห้องเดียวกัน
     - ห้องที่มีเตียงมากที่สุดเป็นห้องรวมหลัก เตียงสองแถวหันหน้าเข้าหาทางเดิน
       เรียงแบบ Nightingale: แถวบนซ้าย→ขวา แล้ววนกลับแถวล่างขวา→ซ้าย เตียงเลขติดกันจึงอยู่ติดกันเสมอ
     - ห้องอื่นต่อท้ายตามทางเดิน ห้องที่มีไม่เกิน 2 เตียงถือเป็นห้องแยกได้
     - เสี่ยงสัมผัส = นอนเตียงข้างกันในแถวเดียวกัน
  2) ห้องกระจก (glass) — หอที่รู้ผังจริง (wardPresets.ts) เช่น ICU ห้องละ 4 เตียง ล้อมเคาน์เตอร์ central monitor
     - ห้องสี่เหลี่ยมจัตุรัส หัวเตียงชิดผนังซ้าย/ขวาข้างละครึ่ง ปลายเท้าหันเข้าหากัน ทางเดินกลางห้องจากประตูกระจก
     - เลขเตียงในห้อง: ผนังซ้ายก่อน (ด้านในห้องไปทางประตู) แล้วผนังขวา
     - เตียงเรียงเลขเข้าห้องทีละ N เตียง ห้องเรียงต่อกันเป็นแถวยาวฝั่งเดียว หน้าห้องกระจกหันออกทางเดิน
       เคาน์เตอร์ central monitor อยู่ในทางเดินหน้าแถวห้อง
     - ห้องปิดใช้อากาศ พื้นที่ และพยาบาลชุดเดียวกัน → ผู้ป่วยทุกคนในห้องเดียวกับผู้ป่วยเชื้อดื้อยา = เสี่ยงร่วมห้อง
     - จัด cohort = รวมผู้ป่วยเชื้อดื้อยาไว้ทั้งห้อง

  เป็นแบบจำลองเพื่อวางแผน ไม่ใช่การประเมินทางระบาดวิทยาที่สมบูรณ์
*/

export interface MdrLite {
  group: string;
  resistance: string;
  organism: string;
  specimen: string;
  source?: string;
  /** ตำแหน่งที่เก็บ เช่น c-line, PCN Rt. (ถ้ามี) */
  site?: string;
  /** วันที่ผลออก YYYY-MM-DD */
  confirm_date?: string;
}

export interface BedPatient {
  key: string;
  name: string;
  hn: string;
  an: string;
  bedno: string;
  mdr: MdrLite[] | null | undefined;
}

export interface BedSlot {
  id: string;
  label: string;
  roomId: string;
  /** 0 = ฝั่งบน (หัวเตียงชิดผนังด้าน -z) · 1 = ฝั่งล่าง */
  row: 0 | 1;
  col: number;
  x: number;
  z: number;
  /** ทิศจากกลางเตียงไปหัวเตียง (เวกเตอร์หนึ่งหน่วยบนพื้น) — ห้องรวมหัวชิดผนังหลัง ห้องกระจกหัวชิดผนังข้าง */
  head: { x: number; z: number };
}

export type RoomKind = 'bay' | 'isolation' | 'glass';

export interface Room {
  id: string;
  label: string;
  kind: RoomKind;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  beds: number;
  /** ฝั่งของห้องกระจก/ห้องแยก (ประตูอยู่ด้านทางเดิน) */
  side: 0 | 1;
}

/** ผังที่รู้จริงของหอ (ดู wardPresets.ts) */
export interface LayoutPreset {
  kind: 'glass-rooms';
  bedsPerRoom: number;
  /** จำนวนเตียงในห้องกระจก (เตียง 01..beds) */
  beds: number;
  /** ชื่อนำหน้าเลขเตียงใน HIS เช่น ICU, MICU — เตียงอื่นของหอเป็น "เตียงนอกผัง" */
  prefix: string;
}

export interface Layout {
  mode: 'bay' | 'glass';
  beds: BedSlot[];
  rooms: Room[];
  width: number;
  /** ระยะในแนว z ของผัง (ต่างกันระหว่างห้องรวมกับห้องกระจก) */
  geo: { rowZ: number; wallZ: number; front: number };
  /** ขอบเขตพื้นในแนว z [หลังสุด, หน้าสุด] — ห้องรวมสมมาตรรอบทางเดิน ห้องกระจกมีห้องฝั่งเดียว */
  zRange: [number, number];
  /** เคาน์เตอร์พยาบาล: ห้องรวม = ที่ทางเข้า · ห้องกระจก = กลางหอ มี central monitor */
  station: { x: number; z: number; w: number; d: number; central: boolean };
  /** ผู้ป่วยที่เลขเตียงอ่านไม่ได้ (ว่าง, "-"), เลขซ้ำ หรือเตียงนอกห้องกระจก — แสดงในรายการ ไม่วางในผัง */
  unplaced: BedPatient[];
  /** ตำแหน่งจริงของผู้ป่วยแต่ละคน: slotId → patientKey */
  initial: Map<string, string>;
}

/** ขนาดในฉาก (หน่วย ≈ เมตร) */
export const GEO = {
  BED_W: 1.0,
  BED_L: 2.0,
  PITCH: 1.7,
  ROOM_GAP: 0.5,
  PAD: 0.6,
} as const;

const BAY_GEO = { rowZ: 2.3, wallZ: 3.5, front: 1.1 };
/** ห้องกระจกสี่เหลี่ยมจัตุรัส: หัวเตียงห่างผนัง 0.15 ม. ทางเดินกลางห้องระหว่างปลายเท้า ~1.6 ม. */
export const GLASS_ROOM = 2 * (0.15 + 2.0) + 1.9;
const GLASS_FRONT = 1.5;
const GLASS_GEO = { rowZ: GLASS_FRONT + GLASS_ROOM / 2, wallZ: GLASS_FRONT + GLASS_ROOM, front: GLASS_FRONT };
/** ระยะห่างกลางเตียงสองเตียงบนผนังเดียวกัน */
const GLASS_PITCH = 2.1;

/** กลุ่มที่ต้องแยกผู้ป่วยทันที (ตรงกับงาน IC) */
export const CRITICAL = ['CRE', 'CRAB', 'CRPA', 'VRE'];
export const isMdr = (p?: BedPatient | null) => !!p?.mdr?.length;
export const isCritical = (p?: BedPatient | null) => !!p?.mdr?.some(h => CRITICAL.includes(h.group));
export const groupsOf = (p?: BedPatient | null) => [...new Set((p?.mdr ?? []).map(h => (h.group === 'OTHER' ? h.resistance : h.group)))];
/** ป้ายแสดงผลตามที่แล็บรายงานครบ เช่น "Acinetobacter baumannii (CRAB,MDR)" → "CRAB,MDR" (groupsOf ใช้จัดกลุ่ม/cohort) */
export const mdrLabel = (h: { group: string; resistance: string }) =>
  h.resistance.split(',').map(x => x.trim()).filter(Boolean).join(',') || h.group;
export const labelsOf = (p?: BedPatient | null) => [...new Set((p?.mdr ?? []).map(mdrLabel))];

const MAX_BEDS_PER_ROOM = 60;

export const parseBed = (bedno: string | null | undefined): { prefix: string; num: number; digits: number } | null => {
  /* HIS มีทั้ง ICU06 และ icu06 — ถือเป็นเตียงเดียวกัน */
  const s = String(bedno ?? '').trim().toUpperCase();
  const m = /^(.*?)(\d+)$/.exec(s);
  if (!m) return null;
  return { prefix: m[1].trim(), num: Number(m[2]), digits: m[2].length };
};

const slotKey = (prefix: string, num: number) => `${prefix}|${num}`;
/** คีย์ของเตียงจากเลขเตียงใด ๆ (ใช้จับคู่ประวัติเตียงจาก HIS กับช่องในผัง) */
export const slotIdOf = (bedno: string | null | undefined) => { const b = parseBed(bedno); return b ? slotKey(b.prefix, b.num) : null; };

export const buildLayout = (patients: BedPatient[], totalBeds: number | null | undefined, preset?: LayoutPreset | null): Layout => {
  type G = { prefix: string; nums: Set<number>; digits: number; min: number };
  const groups = new Map<string, G>();
  const unplaced: BedPatient[] = [];
  const wanted = new Map<string, BedPatient[]>();

  for (const p of patients) {
    const b = parseBed(p.bedno);
    if (!b) { unplaced.push(p); continue; }
    const g = groups.get(b.prefix) ?? { prefix: b.prefix, nums: new Set<number>(), digits: 1, min: 1 };
    g.nums.add(b.num);
    g.digits = Math.max(g.digits, b.digits);
    g.min = Math.min(g.min, b.num);
    groups.set(b.prefix, g);
    const k = slotKey(b.prefix, b.num);
    wanted.set(k, [...(wanted.get(k) ?? []), p]);
  }
  if (groups.size === 0) groups.set('', { prefix: '', nums: new Set(), digits: 2, min: 1 });

  /* ห้องหลัก = ชื่อนำหน้าที่มีเลขเตียงสูงสุด · จำนวนเตียงของหอ (ถ้ามี) ใช้กับห้องหลัก หักเตียงของห้องอื่นออก */
  const list = [...groups.values()].sort((a, b) => Math.max(...b.nums, 0) - Math.max(...a.nums, 0) || a.prefix.localeCompare(b.prefix));
  const main = list[0];
  const others = list.slice(1);
  const othersCount = others.reduce((s, g) => s + Math.max(...g.nums), 0);
  const wardBeds = totalBeds || preset?.beds || 0;

  const rangeOf = (g: G, isMain: boolean) => {
    const maxSeen = g.nums.size ? Math.max(...g.nums) : 0;
    const fromWard = isMain && wardBeds ? wardBeds - othersCount : 0;
    const n = Math.min(MAX_BEDS_PER_ROOM, Math.max(maxSeen, fromWard, isMain ? 4 : 1));
    const start = g.min === 0 ? 0 : 1;
    return { start, count: n - start + 1 };
  };
  const labelOf = (g: G, num: number) => `${g.prefix}${String(num).padStart(g.digits, '0')}`;

  const rooms: Room[] = [];
  const beds: BedSlot[] = [];
  let width = 0;
  let geo = BAY_GEO;
  let station: Layout['station'];

  if (preset?.kind === 'glass-rooms') {
    /* ห้องกระจก: ทุกชื่อนำหน้าแบ่งเป็นห้องละ bedsPerRoom เตียง เรียงเป็นแถวยาวฝั่งเดียว เคาน์เตอร์อยู่ในทางเดินหน้าแถว */
    geo = GLASS_GEO;
    const per = Math.max(1, preset.bedsPerRoom);
    const roomW = GLASS_ROOM;
    const pre = preset.prefix.toUpperCase();
    const pg = groups.get(pre);
    const glassGroup: G = { prefix: pre, nums: pg?.nums ?? new Set(), digits: Math.max(pg?.digits ?? 2, 2), min: 1 };
    let idx = 0;
    for (const g of [glassGroup]) {
      const start = 1, count = Math.min(MAX_BEDS_PER_ROOM, preset.beds);
      for (let r0 = 0; r0 < count; r0 += per) {
        const n = Math.min(per, count - r0);
        const side = 0 as 0 | 1;
        const col = idx;
        const x0 = col * (roomW + GEO.ROOM_GAP);
        const x1 = x0 + roomW;
        const z0 = side === 0 ? -geo.wallZ : geo.front, z1 = side === 0 ? -geo.front : geo.wallZ;
        const id = `${g.prefix || 'main'}#${idx}`;
        const first = labelOf(g, start + r0), last = labelOf(g, start + r0 + n - 1);
        rooms.push({
          id, kind: 'glass', side, beds: n,
          label: `ห้อง ${idx + 1} (${n > 1 ? `${first}–${last.replace(g.prefix, '')}` : first})`,
          x0, x1, z0, z1,
        });
        /* ผนังซ้ายได้ครึ่งแรก ผนังขวาได้ที่เหลือ · เตียงแรกของแต่ละผนังอยู่ด้านในห้อง (ห่างประตู) */
        const nLeft = Math.ceil(n / 2);
        const back = side === 0 ? z0 : z1;
        const inward = side === 0 ? 1 : -1;
        const zc = (z0 + z1) / 2;
        for (let i = 0; i < n; i++) {
          const left = i < nLeft;
          const k = left ? i : i - nLeft;
          const onWall = left ? nLeft : n - nLeft;
          /* กระจายเตียงบนผนังรอบกลางห้อง (ขยับเข้าหาผนังหลังเล็กน้อยให้หน้าห้องโล่งสำหรับทำงาน) */
          const z = zc - inward * 0.3 + inward * (k - (onWall - 1) / 2) * GLASS_PITCH;
          const num = start + r0 + i;
          beds.push({
            id: slotKey(g.prefix, num), label: labelOf(g, num), roomId: id, row: side, col: i,
            x: left ? x0 + 0.15 + GEO.BED_L / 2 : x1 - 0.15 - GEO.BED_L / 2,
            z: Math.abs(z - back) < 1 ? back + inward * 1 : z,
            head: { x: left ? -1 : 1, z: 0 },
          });
        }
        idx++;
      }
    }
    width = Math.max(...rooms.map(r => r.x1));
    /* เคาน์เตอร์ยาวขนานแถวห้อง ห่างกระจกหน้าห้อง ~1.6 ม. ให้เดินผ่านและมองเห็นทุกห้อง */
    station = { x: width / 2, z: 0.6, w: Math.min(Math.max(width * 0.5, 2.4), 8), d: 1.0, central: true };
  } else {
    let cursor = 0;
    const placeRoom = (g: G, isMain: boolean) => {
      const { start, count } = rangeOf(g, isMain);
      const isolation = !isMain && count <= 2;
      /* ห้องแยก 1-2 เตียงใช้ฝั่งบนฝั่งเดียว · ห้องอื่นแบ่งสองแถว */
      const nTop = isolation ? count : Math.ceil(count / 2);
      const cols = Math.max(nTop, 1);
      const x0 = cursor;
      const x1 = x0 + cols * GEO.PITCH + GEO.PAD;
      const roomId = g.prefix || 'main';
      rooms.push({
        id: roomId, kind: isolation ? 'isolation' : 'bay', side: 0, beds: count,
        label: g.prefix ? `ห้อง ${g.prefix}` : 'ห้องรวม',
        x0, x1, z0: -geo.wallZ, z1: isolation ? -geo.front : geo.wallZ,
      });
      for (let i = 0; i < count; i++) {
        const num = start + i;
        const top = i < nTop;
        const row: 0 | 1 = top ? 0 : 1;
        /* แถวล่างวนกลับจากขวาไปซ้าย (เตียงสุดท้ายอยู่ตรงข้ามเตียงแรก) */
        const c = top ? i : nTop - 1 - (i - nTop);
        beds.push({
          id: slotKey(g.prefix, num), label: labelOf(g, num), roomId, row, col: c,
          x: x0 + GEO.PAD / 2 + (c + 0.5) * GEO.PITCH,
          z: row === 0 ? -geo.rowZ : geo.rowZ,
          head: { x: 0, z: row === 0 ? -1 : 1 },
        });
      }
      cursor = x1 + GEO.ROOM_GAP;
    };
    placeRoom(main, true);
    for (const g of others) placeRoom(g, false);
    width = cursor - GEO.ROOM_GAP;
    station = { x: -1.6, z: 0, w: 1.2, d: 2.0, central: false };
  }

  /* ผู้ป่วยสองคนเลขเตียงซ้ำกัน (ข้อมูลค้าง) — คนแรกได้เตียง คนที่เหลือไปอยู่รายการไม่มีเตียง */
  const initial = new Map<string, string>();
  const slotIds = new Set(beds.map(b => b.id));
  for (const [k, ps] of wanted) {
    if (!slotIds.has(k)) { unplaced.push(...ps); continue; }
    initial.set(k, ps[0].key);
    unplaced.push(...ps.slice(1));
  }

  const zRange: [number, number] = preset?.kind === 'glass-rooms' ? [-geo.wallZ - 0.5, geo.front + 1.5] : [-geo.wallZ - 0.5, geo.wallZ + 0.5];
  return { mode: preset?.kind === 'glass-rooms' ? 'glass' : 'bay', beds, rooms, width, geo, zRange, station, unplaced, initial };
};

/* ───────────────────────── โซนเสี่ยง ───────────────────────── */

export interface Exposure {
  mdrSlot: string;
  slot: string;
  patientKey: string;
  /** adjacent = นอนเตียงข้างกัน (ห้องรวม) · room = อยู่ห้องกระจกเดียวกัน */
  kind: 'adjacent' | 'room';
}

/** ก้อนผู้ป่วยเชื้อดื้อยาที่อยู่ด้วยกัน — วาดเป็นโซนเดียว */
export interface Cohort {
  roomId: string;
  slots: string[];
  /** ทั้งห้องเป็นผู้ป่วยเชื้อดื้อยา (ห้องกระจก) — วาดทั้งห้องเป็นห้อง cohort */
  wholeRoom: boolean;
}

export interface Zones {
  exposures: Exposure[];
  exposedPatients: Set<string>;
  /** เตียงว่างที่ไม่ควรรับผู้ป่วยอื่น: ข้างผู้ป่วยเชื้อดื้อยา (ห้องรวม) / ในห้องเดียวกัน (ห้องกระจก) */
  bufferSlots: Set<string>;
  cohorts: Cohort[];
  /** ผู้ป่วยกลุ่มต้องแยก (CRE/CRAB/CRPA/VRE) ที่ยังอยู่ร่วมกับผู้ป่วยอื่น (ห้องรวม หรือห้องกระจกที่มีผู้ป่วยไม่มีเชื้อ) */
  criticalShared: string[];
  /** เตียงที่ใช้แยกผู้ป่วยได้ทันที: เตียงห้องแยกที่ว่าง / เตียงในห้องกระจกที่ว่างทั้งห้อง */
  freeIsolation: string[];
}

export const neighborsOf = (layout: Layout, slotId: string) => {
  const s = layout.beds.find(b => b.id === slotId);
  if (!s) return [];
  return layout.beds.filter(b => b.roomId === s.roomId && b.row === s.row && Math.abs(b.col - s.col) === 1);
};

/** เตียงที่ได้รับผลจากผู้ป่วยเชื้อดื้อยาที่ slot นี้: ห้องกระจก = ทุกเตียงในห้อง · ห้องรวม = เตียงข้างกัน · ห้องแยก = ไม่มี */
export const contactsOf = (layout: Layout, slotId: string) => {
  const s = layout.beds.find(b => b.id === slotId);
  const room = layout.rooms.find(r => r.id === s?.roomId);
  if (!s || !room || room.kind === 'isolation') return [];
  return room.kind === 'glass' ? layout.beds.filter(b => b.roomId === s.roomId && b.id !== s.id) : neighborsOf(layout, slotId);
};

export const computeZones = (layout: Layout, assign: Map<string, string>, byKey: Map<string, BedPatient>): Zones => {
  const at = (slot: string) => { const k = assign.get(slot); return k ? byKey.get(k) ?? null : null; };
  const roomOf = new Map(layout.rooms.map(r => [r.id, r]));
  const bedsIn = (roomId: string) => layout.beds.filter(b => b.roomId === roomId);
  const exposures: Exposure[] = [];
  const exposedPatients = new Set<string>();
  const bufferSlots = new Set<string>();
  const criticalShared: string[] = [];

  for (const b of layout.beds) {
    const p = at(b.id);
    if (!isMdr(p)) continue;
    const room = roomOf.get(b.roomId)!;
    if (isCritical(p) && (room.kind === 'bay' || (room.kind === 'glass' && bedsIn(room.id).some(x => { const q = at(x.id); return q && !isMdr(q); })))) {
      criticalShared.push(b.id);
    }
    for (const nb of contactsOf(layout, b.id)) {
      const q = at(nb.id);
      if (!q) bufferSlots.add(nb.id);
      else if (!isMdr(q)) {
        exposures.push({ mdrSlot: b.id, slot: nb.id, patientKey: q.key, kind: room.kind === 'glass' ? 'room' : 'adjacent' });
        exposedPatients.add(q.key);
      }
    }
  }

  const cohorts: Cohort[] = [];
  for (const room of layout.rooms) {
    const inRoom = bedsIn(room.id);
    const mdrBeds = inRoom.filter(b => isMdr(at(b.id)));
    if (room.kind === 'glass') {
      if (mdrBeds.length >= 2) {
        cohorts.push({ roomId: room.id, slots: mdrBeds.map(b => b.id), wholeRoom: !inRoom.some(b => { const q = at(b.id); return q && !isMdr(q); }) });
      }
      continue;
    }
    /* ห้องรวม: กลุ่มเตียงที่เชื่อมกัน (ข้างกันแถวเดียวกัน หรือคอลัมน์เดียวกันคนละแถว) 2 เตียงขึ้นไป */
    const seen = new Set<string>();
    const linked = (a: BedSlot, b: BedSlot) => (a.row === b.row && Math.abs(a.col - b.col) === 1) || (a.row !== b.row && a.col === b.col);
    for (const start of mdrBeds) {
      if (seen.has(start.id)) continue;
      const comp: BedSlot[] = [];
      const stack = [start];
      seen.add(start.id);
      while (stack.length) {
        const cur = stack.pop()!;
        comp.push(cur);
        for (const nb of mdrBeds) if (!seen.has(nb.id) && linked(cur, nb)) { seen.add(nb.id); stack.push(nb); }
      }
      if (comp.length >= 2) cohorts.push({ roomId: room.id, slots: comp.map(c => c.id), wholeRoom: false });
    }
  }

  const freeIsolation = layout.mode === 'glass'
    ? layout.rooms.filter(r => bedsIn(r.id).every(b => !assign.get(b.id))).flatMap(r => bedsIn(r.id).map(b => b.id))
    : layout.beds.filter(b => roomOf.get(b.roomId)?.kind === 'isolation' && !assign.get(b.id)).map(b => b.id);
  return { exposures, exposedPatients, bufferSlots, cohorts, criticalShared, freeIsolation };
};

/* ───────────────────────── จัด cohort ให้ดู ───────────────────────── */

const rankOf = (p?: BedPatient) => {
  const g = groupsOf(p)[0] ?? '';
  const i = CRITICAL.indexOf(g);
  return `${i < 0 ? 9 : i}${g}`;
};

/**
 * จัด cohort ให้ดู (จำลอง ไม่บันทึก) — ผลลัพธ์เป็นแค่ข้อเสนอให้ทีมพิจารณา
 * การย้ายจริงขึ้นกับอาการ อุปกรณ์ และนโยบาย IC
 */
export const suggestCohort = (layout: Layout, assign: Map<string, string>, byKey: Map<string, BedPatient>): Map<string, string> =>
  layout.mode === 'glass' ? suggestRooms(layout, assign, byKey) : suggestBay(layout, assign, byKey);

/**
 * ห้องรวม:
 * 1) ผู้ป่วยเชื้อดื้อยาที่อยู่ห้องแยกแล้วไม่ย้าย · กลุ่มต้องแยกที่เหลือเข้าห้องแยกที่ว่าง
 * 2) ผู้ป่วยเชื้อดื้อยาที่เหลือรวมไว้ท้ายห้องรวม (ไกลเคาน์เตอร์/ทางเข้า) เรียงตามกลุ่มเชื้อ
 * 3) คนอื่นอยู่เตียงเดิมถ้ายังว่างและไม่ติดผู้ป่วยเชื้อดื้อยา ไม่งั้นย้ายไปเตียงว่างที่ไม่ติด (ใกล้ทางเข้าก่อน)
 */
const suggestBay = (layout: Layout, assign: Map<string, string>, byKey: Map<string, BedPatient>) => {
  const roomOf = new Map(layout.rooms.map(r => [r.id, r]));
  const placed = [...assign.entries()];
  const mdrKeys = placed.map(([, k]) => k).filter(k => isMdr(byKey.get(k)));
  mdrKeys.sort((a, b) => rankOf(byKey.get(a)).localeCompare(rankOf(byKey.get(b))));

  const next = new Map<string, string>();
  const used = new Set<string>();
  const put = (slot: string, key: string) => { next.set(slot, key); used.add(key); };

  const iso = layout.beds.filter(b => roomOf.get(b.roomId)?.kind === 'isolation');
  for (const b of iso) {
    const k = assign.get(b.id);
    if (k && isMdr(byKey.get(k))) put(b.id, k);
  }
  for (const k of mdrKeys.filter(k => isCritical(byKey.get(k)) && !used.has(k))) {
    const free = iso.find(b => !next.has(b.id));
    if (free) put(free.id, k);
  }

  const main = layout.rooms[0];
  const far = layout.beds.filter(b => b.roomId === main.id).sort((a, b) => b.col - a.col || a.row - b.row);
  let fi = 0;
  for (const k of mdrKeys) {
    if (used.has(k)) continue;
    while (fi < far.length && next.has(far[fi].id)) fi++;
    if (fi >= far.length) break;
    put(far[fi].id, k);
  }
  placeOthers(layout, assign, byKey, next, used, b => roomOf.get(b.roomId)?.kind !== 'isolation');
  return next;
};

/**
 * ห้องกระจก:
 * 1) เรียงผู้ป่วยเชื้อดื้อยาตามกลุ่ม (กลุ่มต้องแยกก่อน) ให้กลุ่มเดียวกันอยู่ห้องเดียวกัน
 * 2) ใช้ห้องที่มีผู้ป่วยเชื้อดื้อยาอยู่มากที่สุดก่อน (ย้ายน้อยที่สุด) เต็มแล้วค่อยใช้ห้องถัดไป
 *    คนที่อยู่ห้องนั้นอยู่แล้วไม่ต้องย้ายเตียง
 * 3) ผู้ป่วยไม่มีเชื้อย้ายไปห้องที่ไม่มีผู้ป่วยเชื้อดื้อยา (อยู่เตียงเดิมถ้าห้องนั้นไม่ถูกใช้เป็น cohort)
 */
const suggestRooms = (layout: Layout, assign: Map<string, string>, byKey: Map<string, BedPatient>) => {
  const bedsIn = (roomId: string) => layout.beds.filter(b => b.roomId === roomId);
  const roomOfSlot = new Map(layout.beds.map(b => [b.id, b.roomId]));
  const mdrKeys = [...assign.values()].filter(k => isMdr(byKey.get(k)));
  mdrKeys.sort((a, b) => rankOf(byKey.get(a)).localeCompare(rankOf(byKey.get(b))));
  const slotOf = new Map([...assign].map(([s, k]) => [k, s]));

  const mdrCount = (roomId: string) => bedsIn(roomId).filter(b => isMdr(byKey.get(assign.get(b.id) ?? ''))).length;
  const order = [...layout.rooms].sort((a, b) => mdrCount(b.id) - mdrCount(a.id) || a.x0 - b.x0 || a.side - b.side);

  /* เลือกห้อง cohort ให้พอจำนวนผู้ป่วยเชื้อดื้อยา */
  const cohortRooms: string[] = [];
  let cap = 0;
  for (const r of order) { if (cap >= mdrKeys.length) break; cohortRooms.push(r.id); cap += r.beds; }

  const next = new Map<string, string>();
  const used = new Set<string>();
  const put = (slot: string, key: string) => { next.set(slot, key); used.add(key); };

  /* คนที่อยู่ห้อง cohort แล้วอยู่เตียงเดิม */
  for (const k of mdrKeys) {
    const s = slotOf.get(k)!;
    if (cohortRooms.includes(roomOfSlot.get(s)!)) put(s, k);
  }
  /* ที่เหลือเติมเข้าห้อง cohort ตามลำดับกลุ่ม — ห้องที่มีกลุ่มเดียวกันอยู่แล้วก่อน */
  for (const k of mdrKeys) {
    if (used.has(k)) continue;
    const g = groupsOf(byKey.get(k))[0];
    const roomScore = (rid: string) => bedsIn(rid).some(b => groupsOf(byKey.get(next.get(b.id) ?? ''))[0] === g) ? 0 : 1;
    const target = [...cohortRooms]
      .sort((a, b) => roomScore(a) - roomScore(b))
      .map(rid => bedsIn(rid).find(b => !next.has(b.id)))
      .find(Boolean);
    if (target) put(target.id, k);
  }
  placeOthers(layout, assign, byKey, next, used, b => !cohortRooms.includes(b.roomId));
  return next;
};

/** ผู้ป่วยที่เหลือ: อยู่เตียงเดิมถ้ายังว่างและไม่เสี่ยง ไม่งั้นไปเตียงว่างที่ไม่เสี่ยง (ใกล้เคาน์เตอร์ก่อน) เตียงไม่พอค่อยยอม */
const placeOthers = (
  layout: Layout, assign: Map<string, string>, byKey: Map<string, BedPatient>,
  next: Map<string, string>, used: Set<string>, allowed: (b: BedSlot) => boolean,
) => {
  const risky = new Set<string>();
  for (const [slot, k] of next) if (isMdr(byKey.get(k))) for (const nb of contactsOf(layout, slot)) risky.add(nb.id);
  const put = (slot: string, key: string) => { next.set(slot, key); used.add(key); };
  const rest = [...assign.entries()].filter(([, k]) => !used.has(k));
  const homeless: [string, string][] = [];
  for (const [slot, k] of rest) { if (!next.has(slot) && !risky.has(slot)) put(slot, k); else homeless.push([slot, k]); }
  const dist = (b: BedSlot) => Math.abs(b.x - layout.station.x) + Math.abs(b.z - layout.station.z);
  const free = (safe: boolean) => layout.beds
    .filter(b => !next.has(b.id) && allowed(b) && (!safe || !risky.has(b.id)))
    .sort((a, b) => dist(a) - dist(b));
  for (const [home, k] of homeless) {
    const s = free(true)[0]
      ?? (!next.has(home) ? layout.beds.find(b => b.id === home) : undefined)
      ?? free(false)[0]
      ?? layout.beds.find(b => !next.has(b.id));
    if (s) put(s.id, k);
  }
};
