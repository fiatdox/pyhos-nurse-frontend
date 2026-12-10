'use client';

/**
 * แผนผังตำแหน่งแผลบนรูปร่างกาย 2 มิติ (ด้านหน้า · ด้านหลัง · ด้านซ้าย · ด้านขวา)
 *
 *   ปักหมุด    แตะบนรูป = แผลใหม่ (เลข ①②…) · แตะหมุดเดิม = เลือก
 *   วาดรอบแผล  ลากเส้นรอบขอบแผล — ผูกกับแผลที่เลือกอยู่ (ถ้ายังไม่มีเส้น) หรือสร้างแผลใหม่
 *   ซูม       กดชื่อส่วน (ศีรษะ มือ เท้า ก้นกบ …) ขยายส่วนนั้นให้วาดละเอียด — พิกัดยังเป็นระบบเดียวกับทั้งตัว
 *
 * เก็บเป็นพิกัดตัวเลข { no, view, x, y, path? } ในระบบพิกัดของรูป (กว้าง 200 สูง 480) ไม่เก็บรูปภาพ
 * ตรวจซ้ำที่ server (recordFormsController → cleanWoundMap)
 * ทิศซ้าย/ขวาเป็นของผู้ป่วย: ด้านหน้า ขวาของผู้ป่วยอยู่ซ้ายมือคนดู · ด้านหลังกลับกัน
 */

import React, { useId, useMemo, useRef, useState } from 'react';
import { Button, Segmented, Tooltip } from 'antd';
import { PiMapPinBold, PiPencilSimpleLineBold, PiTrashBold, PiArrowsOutBold, PiEraserBold } from 'react-icons/pi';

export type MapView = 'front' | 'back' | 'left' | 'right';
export interface WoundMark { no: number; view: MapView; x: number; y: number; path?: number[] }

const W = 200, H = 480;
const VIEWS: { value: MapView; label: string }[] = [
  { value: 'front', label: 'ด้านหน้า' }, { value: 'back', label: 'ด้านหลัง' },
  { value: 'left', label: 'ด้านซ้าย' }, { value: 'right', label: 'ด้านขวา' },
];
export const VIEW_TH: Record<MapView, string> = { front: 'หน้า', back: 'หลัง', left: 'ซ้าย', right: 'ขวา' };

/** ส่วนของร่างกาย: กรอบสำหรับซูม + ชื่อ + ตำแหน่งในรายการเดิมของฟอร์ม (เติมช่อง "ตำแหน่ง" ให้) */
interface Region { key: string; name: string; box: [number, number, number, number]; loc: string }
const mirror = (r: Region, name: string, loc: string, key: string): Region => ({ key, name, loc, box: [W - r.box[0] - r.box[2], r.box[1], r.box[2], r.box[3]] });

/* ด้านหน้า: ขวาของผู้ป่วยอยู่ฝั่งซ้ายของรูป (x น้อย) */
const ARM_R: Region = { key: 'arm_r', name: 'แขนขวา', box: [22, 78, 48, 170], loc: 'แขนขวา' };
const HAND_R: Region = { key: 'hand_r', name: 'มือขวา', box: [22, 234, 32, 46], loc: 'มือขวา' };
const LEG_R: Region = { key: 'leg_r', name: 'ขาขวา', box: [54, 236, 48, 214], loc: 'ขาขวา' };
const FOOT_R: Region = { key: 'foot_r', name: 'เท้าขวา', box: [56, 436, 40, 40], loc: 'เท้าขวา' };
const FRONT_REGIONS: Region[] = [
  { key: 'head', name: 'ศีรษะ/ใบหน้า', box: [72, 4, 56, 64], loc: 'ศีรษะ' },
  { key: 'chest', name: 'หน้าอก', box: [52, 70, 96, 82], loc: 'หน้าอก' },
  { key: 'abdomen', name: 'หน้าท้อง', box: [56, 150, 88, 78], loc: 'ท้อง' },
  { key: 'groin', name: 'ขาหนีบ/อวัยวะเพศ', box: [64, 224, 72, 42], loc: 'อื่นๆ' },
  ARM_R, mirror(ARM_R, 'แขนซ้าย', 'แขนซ้าย', 'arm_l'),
  HAND_R, mirror(HAND_R, 'มือซ้าย', 'มือซ้าย', 'hand_l'),
  LEG_R, mirror(LEG_R, 'ขาซ้าย', 'ขาซ้าย', 'leg_l'),
  FOOT_R, mirror(FOOT_R, 'เท้าซ้าย', 'เท้าซ้าย', 'foot_l'),
];
/* ด้านหลัง: ซ้ายของผู้ป่วยอยู่ฝั่งซ้ายของรูป */
const BACK_REGIONS: Region[] = [
  { key: 'head', name: 'ศีรษะ (ท้ายทอย)', box: [72, 4, 56, 64], loc: 'ศีรษะ' },
  { key: 'back', name: 'หลัง', box: [52, 70, 96, 130], loc: 'หลัง' },
  { key: 'sacrum', name: 'ก้นกบ (Sacrum)', box: [78, 196, 44, 38], loc: 'ก้นกบ (Sacrum)' },
  { key: 'buttock', name: 'ก้น', box: [58, 222, 84, 46], loc: 'อื่นๆ' },
  { ...ARM_R, name: 'แขนซ้าย', loc: 'แขนซ้าย', key: 'arm_l' }, mirror(ARM_R, 'แขนขวา', 'แขนขวา', 'arm_r'),
  { ...HAND_R, name: 'มือซ้าย', loc: 'มือซ้าย', key: 'hand_l' }, mirror(HAND_R, 'มือขวา', 'มือขวา', 'hand_r'),
  { ...LEG_R, name: 'ขาซ้าย', loc: 'ขาซ้าย', key: 'leg_l' }, mirror(LEG_R, 'ขาขวา', 'ขาขวา', 'leg_r'),
  { ...FOOT_R, name: 'ส้นเท้าซ้าย', loc: 'เท้าซ้าย', key: 'heel_l' }, mirror(FOOT_R, 'ส้นเท้าขวา', 'เท้าขวา', 'heel_r'),
];
/* ด้านซ้าย: ผู้ป่วยหันหน้าไปทางซ้ายของรูป · ด้านขวา = กลับด้าน */
const SIDE_L: Region[] = [
  { key: 'head', name: 'ศีรษะ/หูซ้าย', box: [74, 4, 60, 64], loc: 'ศีรษะ' },
  { key: 'trunk', name: 'ลำตัวด้านซ้าย', box: [78, 76, 58, 140], loc: 'อื่นๆ' },
  { key: 'arm', name: 'แขนซ้าย', box: [92, 82, 32, 186], loc: 'แขนซ้าย' },
  { key: 'hip', name: 'สะโพกซ้าย', box: [86, 210, 56, 58], loc: 'สะโพก' },
  { key: 'leg', name: 'ขาซ้าย', box: [80, 246, 52, 204], loc: 'ขาซ้าย' },
  { key: 'foot', name: 'เท้า/ตาตุ่มซ้าย', box: [70, 430, 64, 44], loc: 'เท้าซ้าย' },
];
const SIDE_R: Region[] = SIDE_L.map(r => mirror(r, r.name.replace('ซ้าย', 'ขวา'), r.loc.replace('ซ้าย', 'ขวา'), r.key));
const REGIONS: Record<MapView, Region[]> = { front: FRONT_REGIONS, back: BACK_REGIONS, left: SIDE_L, right: SIDE_R };

/** ส่วนที่เล็กที่สุดที่หมุดอยู่ข้างใน (มือก่อนแขน เท้าก่อนขา) */
export const regionOf = (m: Pick<WoundMark, 'view' | 'x' | 'y'>): Region | null => {
  const hits = (REGIONS[m.view] ?? []).filter(r => m.x >= r.box[0] && m.x <= r.box[0] + r.box[2] && m.y >= r.box[1] && m.y <= r.box[1] + r.box[3]);
  return hits.sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0] ?? null;
};
export const markLabel = (m: WoundMark) => `${VIEW_TH[m.view]} · ${regionOf(m)?.name ?? 'ตำแหน่งที่ปัก'}`;

/* ---------- รูปร่างกาย (รูปทรงพื้นฐาน รวมเป็นเงาเดียวด้วย filter เส้นขอบ) ---------- */
const mx = (x: number) => W - x;
function FrontShapes() {
  const limb = (s: 1 | -1) => {
    const X = (x: number) => (s === 1 ? x : mx(x));
    return (
      <g key={s}>
        <line x1={X(58)} y1={90} x2={X(44)} y2={170} strokeWidth={20} />
        <line x1={X(44)} y1={170} x2={X(38)} y2={236} strokeWidth={15} />
        <ellipse cx={X(37)} cy={254} rx={9} ry={15} />
        <line x1={X(81)} y1={244} x2={X(78)} y2={350} strokeWidth={36} />
        <line x1={X(78)} y1={350} x2={X(77)} y2={440} strokeWidth={22} />
        <ellipse cx={X(76)} cy={456} rx={12} ry={14} />
      </g>
    );
  };
  return (
    <>
      <ellipse cx={100} cy={34} rx={19} ry={24} />
      <line x1={100} y1={52} x2={100} y2={74} strokeWidth={16} />
      <path d="M62 78 Q100 68 138 78 Q148 84 148 100 L142 160 Q140 205 140 250 L60 250 Q60 205 58 160 L52 100 Q52 84 62 78 Z" />
      {limb(1)}{limb(-1)}
    </>
  );
}
function SideShapes() {
  return (
    <>
      <ellipse cx={104} cy={34} rx={21} ry={24} />
      <ellipse cx={84} cy={40} rx={5} ry={5} />
      <line x1={106} y1={54} x2={108} y2={78} strokeWidth={16} />
      <path d="M92 80 Q120 72 128 84 Q133 110 128 150 Q126 200 132 250 L90 250 Q86 210 86 170 Q80 140 84 110 Q85 88 92 80 Z" />
      <ellipse cx={124} cy={238} rx={14} ry={22} />
      <line x1={108} y1={246} x2={104} y2={350} strokeWidth={36} />
      <line x1={104} y1={350} x2={108} y2={440} strokeWidth={22} />
      <ellipse cx={98} cy={458} rx={22} ry={9} />
    </>
  );
}
/** แขนด้านข้างวาดทับลำตัว (สีเข้มกว่าเล็กน้อยให้เห็นขอบแขน) */
function SideArm() {
  return (
    <>
      <line x1={108} y1={90} x2={108} y2={168} strokeWidth={18} />
      <line x1={108} y1={168} x2={104} y2={236} strokeWidth={14} />
      <ellipse cx={103} cy={252} rx={7} ry={14} />
    </>
  );
}

/** paper = ใบพิมพ์เวชระเบียน: สีตายตัว ไม่สลับตามโหมดมืด */
const PAPER = { skin: '#fde9d6', arm: '#f6d6bb', detail: '#d9a983', pin: '#e11d48', area: 'rgba(225,29,72,0.15)' };
function BodyFigure({ view, uid, paper = false }: { view: MapView; uid: string; paper?: boolean }) {
  const side = view === 'left' || view === 'right';
  const flip = view === 'right' ? `translate(${W} 0) scale(-1 1)` : undefined;
  return (
    <g transform={flip}>
      <g filter={`url(#${uid}-outline)`} className={paper ? undefined : 'fill-orange-100 stroke-orange-100 text-orange-100'}
        fill={paper ? PAPER.skin : undefined} stroke={paper ? PAPER.skin : undefined} strokeLinecap="round">
        {side ? <SideShapes /> : <FrontShapes />}
      </g>
      {side && <g className={paper ? undefined : 'fill-orange-200 stroke-orange-200'} fill={paper ? PAPER.arm : undefined} stroke={paper ? PAPER.arm : undefined} strokeLinecap="round" opacity={0.9}><SideArm /></g>}
      {/* รายละเอียดเล็กน้อยให้รู้ว่าหน้าหรือหลัง */}
      <g className={paper ? undefined : 'stroke-orange-300'} stroke={paper ? PAPER.detail : undefined} fill="none" strokeWidth={1} strokeLinecap="round">
        {view === 'front' && <><circle cx={100} cy={200} r={1.6} className={paper ? undefined : 'fill-orange-300'} fill={paper ? PAPER.detail : undefined} /><path d="M93 40 Q100 44 107 40" /></>}
        {view === 'back' && <><path d="M100 82 L100 222" strokeDasharray="2 3" /><path d="M100 228 L100 262" /><path d="M74 104 Q84 120 80 136 M126 104 Q116 120 120 136" /></>}
      </g>
    </g>
  );
}

/** รูปเล็กสำหรับประวัติ (อ่านอย่างเดียว) — แสดงเฉพาะด้านที่มีแผล */
export function WoundMapThumb({ marks, height = 170, paper = false, pinScale = 1.4 }: { marks?: WoundMark[] | null; height?: number; paper?: boolean; /** ขนาดหมุดในรูปเล็ก (ใบพิมพ์ใช้ใหญ่ขึ้นให้อ่านเลขได้) */ pinScale?: number }) {
  const uid = `wbt${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const views = VIEWS.filter(v => marks?.some(m => m.view === v.value));
  if (!marks?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {views.map(v => (
        <figure key={v.value} className="m-0 text-center">
          <svg viewBox={`0 0 ${W} ${H}`} style={{ height, ...(paper ? { background: '#fff', border: '1px solid #cbd5e1' } : {}) }} className={paper ? 'rounded-md' : 'rounded-md border border-gray-200 bg-white'} role="img"
            aria-label={`แผลด้าน${VIEW_TH[v.value]}: ${marks.filter(m => m.view === v.value).map(m => `แผล ${m.no} ${regionOf(m)?.name ?? ''}`).join(', ')}`}>
            <OutlineFilter id={`${uid}-${v.value}-outline`} />
            <BodyFigure view={v.value} uid={`${uid}-${v.value}`} paper={paper} />
            <MarksLayer marks={marks.filter(m => m.view === v.value)} k={pinScale} paper={paper} />
          </svg>
          <figcaption className="text-[11px]" style={{ color: paper ? '#475569' : undefined }}>{v.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function OutlineFilter({ id, k = 1 }: { id: string; k?: number }) {
  return (
    <defs>
      <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
        <feMorphology operator="dilate" radius={1.2 * k} in="SourceAlpha" result="d" />
        <feFlood floodColor="#c2a48a" />
        <feComposite in2="d" operator="in" result="o" />
        <feMerge><feMergeNode in="o" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
  );
}

const pathD = (p: number[]) => p.reduce((s, n, i) => s + (i % 2 === 0 ? `${i === 0 ? 'M' : 'L'}${n} ` : `${n} `), '') + 'Z';

function MarksLayer({ marks, k, selected, onSelect, paper = false }: { marks: WoundMark[]; k: number; selected?: number | null; onSelect?: (no: number) => void; paper?: boolean }) {
  return (
    <g>
      {marks.filter(m => m.path).map(m => (
        <path key={`p${m.no}`} d={pathD(m.path!)} className={paper ? undefined : m.no === selected ? 'fill-rose-500/25 stroke-rose-600' : 'fill-rose-500/15 stroke-rose-500'}
          fill={paper ? PAPER.area : undefined} stroke={paper ? PAPER.pin : undefined}
          strokeWidth={1.6 * k} strokeLinejoin="round" />
      ))}
      {marks.map(m => (
        <g key={`m${m.no}`} transform={`translate(${m.x} ${m.y})`} className={onSelect ? 'cursor-pointer' : undefined}
          onPointerDown={onSelect ? e => { e.stopPropagation(); onSelect(m.no); } : undefined}>
          <circle r={9 * k} className={paper ? undefined : m.no === selected ? 'fill-rose-700 stroke-amber-300' : 'fill-rose-600 stroke-white'}
            fill={paper ? PAPER.pin : undefined} stroke={paper ? '#fff' : undefined} strokeWidth={1.6 * k} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={10.5 * k} fontWeight={700} fill="#fff" pointerEvents="none">{m.no}</text>
        </g>
      ))}
    </g>
  );
}

export default function WoundBodyMap({ value, onChange, onPlaced }: {
  value?: WoundMark[] | null;
  onChange?: (v: WoundMark[] | null) => void;
  /** วางแผลใหม่แล้ว: ชื่อตำแหน่งในรายการของฟอร์ม (ให้ฟอร์มเติมช่อง "ตำแหน่ง" ถ้ายังว่าง) */
  onPlaced?: (loc: string) => void;
}) {
  const marks = useMemo(() => value ?? [], [value]);
  const uid = `wb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [view, setView] = useState<MapView>(() => marks[0]?.view ?? 'front');
  const [zoom, setZoom] = useState<string | null>(null);
  const [tool, setTool] = useState<'pin' | 'draw'>('pin');
  const [selected, setSelected] = useState<number | null>(null);
  const [stroke, setStroke] = useState<number[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const regions = REGIONS[view];
  const zr = regions.find(r => r.key === zoom) ?? null;
  const pad = 8;
  const vb = zr ? [zr.box[0] - pad, zr.box[1] - pad, zr.box[2] + pad * 2, zr.box[3] + pad * 2] : [0, 0, W, H];
  /* ขนาดหมุด/เส้นตามระดับซูม ให้เห็นขนาดเท่าเดิมบนจอ */
  const k = Math.max(0.25, Math.min(1, Math.max(vb[2] / W, vb[3] / H)));
  const viewMarks = marks.filter(m => m.view === view);
  const sel = marks.find(m => m.no === selected) ?? null;

  const emit = (next: WoundMark[]) => onChange?.(next.length ? next : null);
  const nextNo = () => marks.reduce((n, m) => Math.max(n, m.no), 0) + 1;
  const toSvg = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.min(W, Math.max(0, p.x)), y: Math.min(H, Math.max(0, p.y)) };
  };
  const r1 = (n: number) => Math.round(n * 10) / 10;

  const addMark = (m: Omit<WoundMark, 'no'>) => {
    if (marks.length >= 12) return;
    const no = nextNo();
    emit([...marks, { ...m, no }]);
    setSelected(no);
    const loc = regionOf(m)?.loc;
    if (loc) onPlaced?.(loc);
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toSvg(e);
    if (tool === 'pin') { addMark({ view, x: r1(p.x), y: r1(p.y) }); return; }
    svgRef.current?.setPointerCapture(e.pointerId);
    setStroke([r1(p.x), r1(p.y)]);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!stroke) return;
    const p = toSvg(e);
    const lx = stroke[stroke.length - 2], ly = stroke[stroke.length - 1];
    if (Math.hypot(p.x - lx, p.y - ly) < 0.8 * k) return;
    if (stroke.length >= 600) return;
    setStroke([...stroke, r1(p.x), r1(p.y)]);
  };
  const onUp = () => {
    if (!stroke) return;
    const s = stroke;
    setStroke(null);
    if (s.length < 6) return;
    /* แผลที่เลือกอยู่ด้านนี้และยังไม่มีเส้น → ผูกเส้นให้แผลนั้น · ไม่งั้นแผลใหม่ หมุดอยู่กลางเส้น */
    if (sel && sel.view === view && !sel.path) {
      emit(marks.map(m => (m.no === sel.no ? { ...m, path: s } : m)));
      return;
    }
    let cx = 0, cy = 0;
    for (let i = 0; i < s.length; i += 2) { cx += s[i]; cy += s[i + 1]; }
    const n = s.length / 2;
    addMark({ view, x: r1(cx / n), y: r1(cy / n), path: s });
  };

  const remove = (no: number) => { emit(marks.filter(m => m.no !== no)); if (selected === no) setSelected(null); };
  const clearPath = (no: number) => emit(marks.map(m => (m.no === no ? { no: m.no, view: m.view, x: m.x, y: m.y } : m)));
  const focus = (m: WoundMark) => { setView(m.view); setZoom(regionOf(m)?.key ?? null); setSelected(m.no); };

  const leftLabel = view === 'front' ? 'ขวา' : view === 'back' ? 'ซ้าย' : view === 'left' ? 'หน้า' : 'หลัง';
  const rightLabel = view === 'front' ? 'ซ้าย' : view === 'back' ? 'ขวา' : view === 'left' ? 'หลัง' : 'หน้า';

  return (
    <div className="@container">
      {/* มุมมอง + เครื่องมือ */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Segmented<MapView> size="small" value={view} options={VIEWS} aria-label="มุมมองร่างกาย"
          onChange={v => { setView(v); setZoom(null); }} />
        <Segmented<'pin' | 'draw'> size="small" value={tool} onChange={setTool} aria-label="เครื่องมือ"
          options={[
            { value: 'pin', label: <span className="inline-flex items-center gap-1"><PiMapPinBold aria-hidden />ปักหมุด</span> },
            { value: 'draw', label: <span className="inline-flex items-center gap-1"><PiPencilSimpleLineBold aria-hidden />วาดรอบแผล</span> },
          ]} />
      </div>

      {/* ซูมส่วนของร่างกาย */}
      <div className="mb-2 flex flex-wrap gap-1">
        <button type="button" onClick={() => setZoom(null)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${zoom === null ? 'border-rose-600 bg-rose-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`}>
          <PiArrowsOutBold aria-hidden /> ทั้งตัว
        </button>
        {regions.map(r => (
          <button key={r.key} type="button" onClick={() => setZoom(r.key)}
            className={`cursor-pointer rounded-full border px-2 py-0.5 text-xs ${zoom === r.key ? 'border-rose-600 bg-rose-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`}>
            {r.name}
          </button>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-lg border border-rose-100 bg-white">
        <span className="pointer-events-none absolute left-2 top-1.5 text-[11px] font-semibold text-gray-400">{leftLabel}</span>
        <span className="pointer-events-none absolute right-2 top-1.5 text-[11px] font-semibold text-gray-400">{rightLabel}</span>
        <svg ref={svgRef} viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet"
          className={`block h-[380px] w-full select-none @md:h-[440px] ${tool === 'draw' ? 'cursor-crosshair' : 'cursor-copy'}`}
          /* วาดบนแท็บเล็ต: ห้ามหน้าเลื่อนระหว่างลาก · ปักหมุดยังเลื่อนหน้าได้ */
          style={{ touchAction: tool === 'draw' ? 'none' : 'manipulation' }}
          role="img" aria-label={`รูปร่างกาย${VIEWS.find(v => v.value === view)?.label} — แตะเพื่อ${tool === 'pin' ? 'ปักหมุดแผล' : 'วาดรอบแผล'}`}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setStroke(null)}>
          <OutlineFilter id={`${uid}-outline`} k={k} />
          <BodyFigure view={view} uid={uid} />
          <MarksLayer marks={viewMarks} k={k} selected={selected} onSelect={setSelected} />
          {stroke && stroke.length >= 4 && (
            <polyline points={stroke.join(' ')} fill="none" className="stroke-rose-600" strokeWidth={1.6 * k} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </div>
      <div className="mt-1 text-[11px] text-gray-500">
        {tool === 'pin' ? 'แตะบนรูปเพื่อปักหมุดแผลใหม่ · แตะหมุดเพื่อเลือก' : sel && sel.view === view && !sel.path ? `ลากเส้นรอบขอบแผล ${sel.no}` : 'ลากเส้นรอบขอบแผล — ถ้ายังไม่ได้เลือกแผล จะสร้างแผลใหม่'}
        {' · '}กดชื่อส่วนด้านบนเพื่อขยาย
      </div>

      {/* รายการแผลบนแผนผัง */}
      {marks.length > 0 && (
        <ul className="mt-2 space-y-1 p-0">
          {[...marks].sort((a, b) => a.no - b.no).map(m => (
            <li key={m.no} className={`flex list-none items-center gap-2 rounded-md border px-2 py-1 text-xs ${m.no === selected ? 'border-rose-300 bg-rose-50' : 'border-gray-100 bg-white'}`}>
              <button type="button" onClick={() => focus(m)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 text-[11px] font-bold text-white">{m.no}</span>
                <span className="truncate">{markLabel(m)}</span>
                {m.path && <span className="shrink-0 text-gray-400">· มีเส้นรอบแผล</span>}
              </button>
              {m.path && (
                <Tooltip title="ลบเส้นรอบแผล (คงหมุดไว้)">
                  <Button type="text" size="small" icon={<PiEraserBold />} aria-label={`ลบเส้นรอบแผล ${m.no}`} onClick={() => clearPath(m.no)} />
                </Tooltip>
              )}
              <Tooltip title="ลบแผลนี้ออกจากแผนผัง">
                <Button type="text" danger size="small" icon={<PiTrashBold />} aria-label={`ลบแผล ${m.no}`} onClick={() => remove(m.no)} />
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
      {marks.length >= 12 && <div className="mt-1 text-xs text-orange-600">ปักได้สูงสุด 12 แผลต่อการบันทึก</div>}
    </div>
  );
}
