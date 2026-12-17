'use client';

/**
 * แผนผังตำแหน่งแผลบนรูปร่างกาย 2 มิติ — รูปแบบตามไฟล์ต้นแบบ "Anatomy — วาดและบันทึกตำแหน่ง"
 *
 *   แบบจำลอง    ชาย · หญิง · เด็ก (เลือกตามเพศ/อายุผู้ป่วยให้ก่อน เปลี่ยนได้)
 *   มุมมอง      ด้านหน้า · ด้านหลัง · ด้านซ้าย · ด้านขวา
 *   ชั้นที่แสดง   ผิวภายนอก · กล้ามเนื้อ · ผิวซ้อนกล้ามเนื้อ (กล้ามเนื้อมีเฉพาะหน้า/หลัง · โหมดดูภาพ แตะกล้ามเนื้อเพื่ออ่านชื่อและหน้าที่)
 *   เครื่องมือ    ดูภาพ · ปักหมุด · วาดเส้น (ลากกลับมาใกล้จุดเริ่ม = วงรอบแผล · ไม่ปิด = เส้น เช่น แผลผ่าตัด) · วงตำแหน่ง (วงรี)
 *   ซูม         กดชื่อส่วน (ศีรษะ มือ เท้า ก้นกบ …)
 *
 * เก็บเป็นตัวเลข { no, view, x, y, path?, open?, body? } ในพิกัดของแบบจำลอง (กว้าง 200 สูง 480) ไม่เก็บรูปภาพ
 *   พิกัดผูกกับร่างกาย ไม่ใช่กรอบภาพ — สลับชาย/หญิง/เด็กแล้วรอยยังอยู่ที่อวัยวะเดิม
 * ตรวจซ้ำที่ server (recordFormsController → cleanWoundMap)
 * ทิศซ้าย/ขวาเป็นของผู้ป่วย: ด้านหน้า ขวาของผู้ป่วยอยู่ซ้ายมือคนดู · ด้านหลังกลับกัน
 * เป็นแผนภาพย่อ ไม่ใช้วัดขนาดแผล วินิจฉัย หรือวางแผนหัตถการ
 */

import React, { useId, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Segmented, Select, Tooltip } from 'antd';
import { PiMapPinBold, PiPencilSimpleLineBold, PiTrashBold, PiArrowsOutBold, PiEraserBold, PiHandPointingBold, PiCircleDashedBold } from 'react-icons/pi';

export type MapView = 'front' | 'back' | 'left' | 'right';
export type BodyType = 'male' | 'female' | 'child';
export interface WoundMark {
  no: number; view: MapView; x: number; y: number; path?: number[];
  /** เส้นเปิด (เช่น แผลผ่าตัด) — ไม่มี = วงรอบแผล */ open?: boolean;
  /** แบบจำลองที่ใช้วาด — บันทึกเก่าไม่มี = ชาย */ body?: BodyType;
}
type Layer = 'skin' | 'muscle' | 'overlay';
type Tool = 'inspect' | 'pin' | 'pen' | 'ellipse';

const W = 200, H = 480;
const VIEWS: { value: MapView; label: string }[] = [
  { value: 'front', label: 'ด้านหน้า' }, { value: 'back', label: 'ด้านหลัง' },
  { value: 'left', label: 'ด้านซ้าย' }, { value: 'right', label: 'ด้านขวา' },
];
export const VIEW_TH: Record<MapView, string> = { front: 'หน้า', back: 'หลัง', left: 'ซ้าย', right: 'ขวา' };
const BODIES: { value: BodyType; label: string }[] = [{ value: 'male', label: 'ชาย' }, { value: 'female', label: 'หญิง' }, { value: 'child', label: 'เด็ก' }];
export const BODY_TH: Record<BodyType, string> = { male: 'ชาย', female: 'หญิง', child: 'เด็ก' };
const LAYERS: { value: Layer; label: string }[] = [{ value: 'skin', label: 'ผิวภายนอก' }, { value: 'muscle', label: 'กล้ามเนื้อ' }, { value: 'overlay', label: 'ผิวซ้อนกล้ามเนื้อ' }];
const TOOLS: { value: Tool; label: string; icon: React.ReactNode }[] = [
  { value: 'inspect', label: 'ดูภาพ', icon: <PiHandPointingBold aria-hidden /> },
  { value: 'pin', label: 'ปักหมุด', icon: <PiMapPinBold aria-hidden /> },
  { value: 'pen', label: 'วาดเส้น', icon: <PiPencilSimpleLineBold aria-hidden /> },
  { value: 'ellipse', label: 'วงตำแหน่ง', icon: <PiCircleDashedBold aria-hidden /> },
];

/** แบบจำลองเทียบกับผู้ใหญ่ชาย: x' = a·x + b , y' = c·y + d (สัดส่วนตามไฟล์ต้นแบบ) — หมุดอยู่ในพิกัดก่อนแปลง */
const BODY_T: Record<BodyType, [number, number, number, number]> = {
  male: [1, 0, 1, 0],
  female: [0.94, 6, 1, 0],
  child: [0.82, 18, 0.77, 55],
};
const bodyMatrix = (b: BodyType) => { const [a, bx, c, dy] = BODY_T[b]; return `matrix(${a} 0 0 ${c} ${bx} ${dy})`; };

/** ส่วนของร่างกาย: กรอบสำหรับซูม + ชื่อ + ตำแหน่งในรายการเดิมของฟอร์ม (เติมช่อง "ตำแหน่ง" ให้) — พิกัดแบบจำลอง */
interface Region { key: string; name: string; box: [number, number, number, number]; loc: string }
const mirror = (r: Region, name: string, loc: string, key: string): Region => ({ key, name, loc, box: [W - r.box[0] - r.box[2], r.box[1], r.box[2], r.box[3]] });

/* ด้านหน้า: ขวาของผู้ป่วยอยู่ฝั่งซ้ายของรูป (x น้อย) · กรอบตรงกับรูปร่างกายใน BodyFigure */
const ARM_R: Region = { key: 'arm_r', name: 'แขนขวา', box: [12, 86, 60, 150], loc: 'แขนขวา' };
const HAND_R: Region = { key: 'hand_r', name: 'มือขวา', box: [0, 224, 42, 56], loc: 'มือขวา' };
const LEG_R: Region = { key: 'leg_r', name: 'ขาขวา', box: [48, 220, 54, 216], loc: 'ขาขวา' };
const FOOT_R: Region = { key: 'foot_r', name: 'เท้าขวา', box: [42, 428, 40, 42], loc: 'เท้าขวา' };
const FRONT_REGIONS: Region[] = [
  { key: 'head', name: 'ศีรษะ/ใบหน้า', box: [74, 6, 52, 64], loc: 'ศีรษะ' },
  { key: 'chest', name: 'หน้าอก', box: [54, 84, 92, 50], loc: 'หน้าอก' },
  { key: 'abdomen', name: 'หน้าท้อง', box: [56, 132, 88, 90], loc: 'ท้อง' },
  { key: 'groin', name: 'ขาหนีบ/อวัยวะเพศ', box: [62, 218, 76, 36], loc: 'อื่นๆ' },
  ARM_R, mirror(ARM_R, 'แขนซ้าย', 'แขนซ้าย', 'arm_l'),
  HAND_R, mirror(HAND_R, 'มือซ้าย', 'มือซ้าย', 'hand_l'),
  LEG_R, mirror(LEG_R, 'ขาซ้าย', 'ขาซ้าย', 'leg_l'),
  FOOT_R, mirror(FOOT_R, 'เท้าซ้าย', 'เท้าซ้าย', 'foot_l'),
];
/* ด้านหลัง: ซ้ายของผู้ป่วยอยู่ฝั่งซ้ายของรูป */
const BACK_REGIONS: Region[] = [
  { key: 'head', name: 'ศีรษะ (ท้ายทอย)', box: [74, 6, 52, 64], loc: 'ศีรษะ' },
  { key: 'back', name: 'หลัง', box: [54, 84, 92, 128], loc: 'หลัง' },
  { key: 'sacrum', name: 'ก้นกบ (Sacrum)', box: [86, 206, 28, 32], loc: 'ก้นกบ (Sacrum)' },
  { key: 'buttock', name: 'ก้น', box: [60, 214, 80, 46], loc: 'อื่นๆ' },
  { ...ARM_R, name: 'แขนซ้าย', loc: 'แขนซ้าย', key: 'arm_l' }, mirror(ARM_R, 'แขนขวา', 'แขนขวา', 'arm_r'),
  { ...HAND_R, name: 'มือซ้าย', loc: 'มือซ้าย', key: 'hand_l' }, mirror(HAND_R, 'มือขวา', 'มือขวา', 'hand_r'),
  { ...LEG_R, name: 'ขาซ้าย', loc: 'ขาซ้าย', key: 'leg_l' }, mirror(LEG_R, 'ขาขวา', 'ขาขวา', 'leg_r'),
  { ...FOOT_R, name: 'ส้นเท้าซ้าย', loc: 'เท้าซ้าย', key: 'heel_l' }, mirror(FOOT_R, 'ส้นเท้าขวา', 'เท้าขวา', 'heel_r'),
];
/* ด้านซ้าย: ผู้ป่วยหันหน้าไปทางซ้ายของรูป · ด้านขวา = กลับด้าน */
const SIDE_L: Region[] = [
  { key: 'head', name: 'ศีรษะ/หูซ้าย', box: [72, 6, 62, 64], loc: 'ศีรษะ' },
  { key: 'trunk', name: 'ลำตัวด้านซ้าย', box: [76, 78, 56, 150], loc: 'อื่นๆ' },
  { key: 'arm', name: 'แขนซ้าย', box: [88, 82, 36, 150], loc: 'แขนซ้าย' },
  { key: 'hand', name: 'มือซ้าย', box: [88, 228, 26, 52], loc: 'มือซ้าย' },
  { key: 'hip', name: 'สะโพกซ้าย', box: [100, 212, 34, 50], loc: 'สะโพก' },
  { key: 'leg', name: 'ขาซ้าย', box: [78, 250, 50, 190], loc: 'ขาซ้าย' },
  { key: 'foot', name: 'เท้า/ตาตุ่มซ้าย', box: [62, 430, 58, 42], loc: 'เท้าซ้าย' },
];
const SIDE_R: Region[] = SIDE_L.map(r => mirror(r, r.name.replace('ซ้าย', 'ขวา'), r.loc.replace('ซ้าย', 'ขวา'), r.key));
const REGIONS: Record<MapView, Region[]> = { front: FRONT_REGIONS, back: BACK_REGIONS, left: SIDE_L, right: SIDE_R };

/** ส่วนที่เล็กที่สุดที่หมุดอยู่ข้างใน (มือก่อนแขน เท้าก่อนขา) */
export const regionOf = (m: Pick<WoundMark, 'view' | 'x' | 'y'>): Region | null => {
  const hits = (REGIONS[m.view] ?? []).filter(r => m.x >= r.box[0] && m.x <= r.box[0] + r.box[2] && m.y >= r.box[1] && m.y <= r.box[1] + r.box[3]);
  return hits.sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0] ?? null;
};
export const markLabel = (m: WoundMark) => `${VIEW_TH[m.view]} · ${regionOf(m)?.name ?? 'ตำแหน่งที่ปัก'}`;

/* ---------- รูปร่างกาย (รูปทรง สี และเส้นจากไฟล์ต้นแบบ) ----------
 * ด้านหน้า/หลัง วาดในพิกัดกายวิภาค 620×880 แล้วย่อลงกรอบ 200×480 ด้วย FIT
 * ด้านข้าง วาดตรงในกรอบ 200×480 หันหน้าไปทางซ้ายของรูป · ด้านขวา = กลับด้าน
 */
const FIT = 'translate(100 12) scale(0.53 0.57) translate(-310 -33)';
const MIRROR = 'translate(620 0) scale(-1 1)';
function Pair({ d, ...rest }: React.SVGProps<SVGPathElement> & { d: string }) {
  return <><path d={d} {...rest} /><path d={d} {...rest} transform={MIRROR} /></>;
}

const C = {
  skinEdge: '#b4866c', skinMid: '#e6bd99', skinLine: '#a17a65', contour: '#805e50',
  red0: '#ed9381', red1: '#c35550', red2: '#8a343c', muscleLine: '#ffc1ab', fiber: '#ffd1bf',
  tendon: '#e3d9bf', tendonLine: '#b7ae98', sel: '#e8b44d', selLine: '#fff2bd',
};
/** paper = ใบพิมพ์เวชระเบียน: สีหมุดตายตัว ไม่สลับตามโหมดมืด */
const PAPER = { pin: '#e11d48', area: 'rgba(225,29,72,0.15)' };
/** เส้นของรูปหนาเท่าเดิมบนจอไม่ว่าจะซูมหรือย่อ (vector-effect ไม่สืบทอด จึงกำหนดผ่าน selector) */
const NON_SCALING = '[&_*]:[vector-effect:non-scaling-stroke]';
const SKIN = (uid: string) => ({ fill: `url(#${uid}-skin)`, stroke: C.skinLine, strokeWidth: 1.2, strokeLinejoin: 'round' as const });
const LINE = { fill: 'none', stroke: C.contour, strokeWidth: 1.2, strokeLinecap: 'round' as const, opacity: 0.6 };

const TORSO_M = 'M270 166 Q238 170 231 201 Q230 243 241 276 L245 327 Q240 364 239 403 Q244 432 277 443 L310 425 L343 443 Q376 432 381 403 Q380 364 375 327 L379 276 Q390 243 389 201 Q382 170 350 166 Q310 180 270 166 Z';
const TORSO_F = 'M270 166 Q243 177 240 209 Q236 245 251 283 Q262 320 251 356 Q231 388 236 426 Q258 453 288 444 L310 425 L332 444 Q363 453 384 426 Q389 388 369 356 Q358 320 369 283 Q384 245 380 209 Q377 177 350 166 Q310 180 270 166 Z';

function FrontBackSkin({ uid, view, body }: { uid: string; view: 'front' | 'back'; body: BodyType }) {
  const skin = SKIN(uid);
  const child = body === 'child';
  return (
    <g transform={FIT}>
      {/* เติมหว่างขา (ให้ลำตัว/ขาทับ เหลือเป็นเงา) — ไม่ให้เป็นช่องตรงฝีเย็บ/ก้นกบตอนซูม */}
      <path d="M292 420 L328 420 L319 456 L301 456 Z" fill={C.skinEdge} />
      <ellipse cx={310} cy={child ? 76 : 80} rx={child ? 42 : 35} ry={child ? 53 : 47} {...skin} />
      <Pair d="M276 74 Q267 70 271 93 Q275 105 280 99 Z" {...skin} />
      <path d="M287 115 L285 152 L268 175 L352 175 L335 152 L333 115 Z" {...skin} />
      <path d={body === 'female' ? TORSO_F : TORSO_M} {...skin} />
      <Pair d="M237 183 Q215 174 207 200 Q196 237 191 273 L181 314 Q179 342 168 373 L158 416 L180 427 Q199 387 212 355 L230 314 Q245 276 250 232 Z" {...skin} />
      <Pair d="M159 412 L181 422 L183 445 L192 460 Q194 470 188 469 L176 457 L174 486 Q169 494 166 483 L166 467 L161 492 Q156 498 153 490 L154 468 L147 491 Q141 496 139 488 L146 462 L136 481 Q129 486 128 478 L144 445 Z" {...skin} />
      <Pair d="M242 399 Q228 432 228 479 L231 550 Q232 578 235 601 Q226 632 230 668 L237 720 L232 781 Q238 793 257 785 L271 736 Q281 684 286 644 L280 600 Q290 558 296 511 L307 432 Q282 422 242 399 Z" {...skin} />
      <Pair d="M233 775 Q226 791 215 805 L213 818 Q230 830 251 819 L262 804 L257 778 Z" {...skin} />
      {view === 'front' ? (
        <g {...LINE}>
          <path d="M291 77 L299 77 M321 77 L329 77 M309 79 L306 95 L313 95 M299 106 Q310 110 321 106" />
          <path d="M271 178 Q291 175 305 184 M315 184 Q329 175 349 178 M310 245 L310 338 M306 344 Q310 349 314 344" />
          {body === 'female' && <Pair d="M249 221 Q254 251 279 252 Q300 250 303 230" />}
          <Pair d="M242 592 Q256 582 275 594 M241 601 Q256 611 274 603" />
        </g>
      ) : (
        <g {...LINE}>
          <path d="M310 146 L310 390 M310 399 L310 453" />
          <Pair d="M254 207 Q271 220 276 251 M250 447 Q277 464 305 448" />
        </g>
      )}
    </g>
  );
}

const SIDE_BODY = 'M104 12 C120 12 130 26 129 40 C128 52 122 60 116 64 L115 80 C123 86 127 98 127 118 C127 145 121 170 118 190 C117 205 129 214 131 232 C132 250 127 262 120 267 C123 290 123 320 118 340 C124 356 126 380 120 404 C116 420 112 430 112 444 C114 452 117 460 113 466 C111 468 108 468 104 468 L74 468 C67 468 66 461 73 458 C82 454 92 448 97 440 C98 420 96 380 93 360 C90 350 87 342 88 334 C84 310 82 280 84 254 C83 242 81 234 81 224 C78 206 77 186 79 172 C79 152 79 138 81 128 C77 116 79 100 89 88 L92 72 C88 68 86 65 86 62 C84 61 82 58 83 54 L81 50 L79 46 L76 43 L81 37 C80 29 83 19 92 14 C96 12 100 12 104 12 Z';
const SIDE_ARM = 'M102 86 C112 83 119 92 118 108 C118 140 116 158 115 172 C113 198 110 220 108 232 C111 246 110 268 103 276 C96 279 93 270 94 258 C94 246 97 236 97 230 C97 210 99 190 100 172 C99 150 98 122 99 106 C99 96 99 89 102 86 Z';

/** ด้านข้าง (ไม่มีในไฟล์ต้นแบบ — วาดเพิ่มให้สีและเส้นเหมือนกัน) รวมจุดกดทับ: ปุ่มกระดูกสะโพก ข้อศอก ตาตุ่ม */
function SideSkin({ uid, view, body }: { uid: string; view: 'left' | 'right'; body: BodyType }) {
  const skin = SKIN(uid);
  return (
    <g transform={view === 'right' ? `translate(${W} 0) scale(-1 1)` : undefined}>
      <path d={SIDE_BODY} {...skin} />
      {body === 'female' && <>
        <path d="M84 100 C72 106 69 124 79 131 L88 131 L88 100 Z" fill={`url(#${uid}-skin)`} />
        <path d="M82 101 C72 107 69 124 79 131" fill="none" stroke={C.skinLine} strokeWidth={1.2} />
      </>}
      <g {...LINE}>
        <ellipse cx={110} cy={40} rx={4} ry={7} />
        <path d="M85 33 L90 34 M110 236 Q117 242 113 252 M90 326 Q97 334 91 346" />
        <circle cx={106} cy={446} r={3} />
      </g>
      <path d={SIDE_ARM} {...skin} />
      <path d="M112 166 Q117 172 113 180" {...LINE} />
    </g>
  );
}

/* กล้ามเนื้อ (ข้อมูลและรูปจากไฟล์ต้นแบบ) — ภาพเชิงสัญลักษณ์ ไม่ใช่ข้อมูลกายวิภาคสำหรับหัตถการ */
interface Muscle { id: string; view: 'front' | 'back'; name: string; en: string; action: string; d: string; f: string }
const MUSCLES: Muscle[] = [
  { id: 'neck', view: 'front', name: 'กล้ามเนื้อคอด้านข้าง', en: 'Sternocleidomastoid', action: 'ช่วยเอียงคอไปด้านเดียวกัน และหมุนศีรษะไปด้านตรงข้าม', d: 'M283 121 Q284 145 305 172 L297 175 Q278 152 277 135 Z', f: 'M282 134 L299 168' },
  { id: 'deltoidF', view: 'front', name: 'กล้ามเนื้อหัวไหล่', en: 'Deltoid', action: 'ช่วยยกและกางแขน แต่ละส่วนมีบทบาทต่างกันในการเคลื่อนไหวข้อไหล่', d: 'M265 177 Q238 165 220 188 Q210 211 216 236 Q240 222 254 201 Z', f: 'M255 177 Q229 194 220 225 M246 179 Q226 194 218 216' },
  { id: 'chest', view: 'front', name: 'กล้ามเนื้อหน้าอกใหญ่', en: 'Pectoralis major', action: 'ช่วยหุบแขนและหมุนต้นแขนเข้าด้านใน ส่วนไหปลาร้าช่วยงอข้อไหล่', d: 'M305 180 Q278 170 259 183 L241 215 Q263 242 305 235 Z', f: 'M300 187 L250 208 M302 202 L252 213 M301 225 L257 219' },
  { id: 'biceps', view: 'front', name: 'กล้ามเนื้อหน้าแขน', en: 'Biceps brachii', action: 'ช่วยงอข้อศอกและหงายปลายแขน', d: 'M217 237 Q236 226 239 245 L221 300 Q210 317 201 305 Q201 277 217 237 Z', f: 'M224 245 L208 302 M232 243 L215 301' },
  { id: 'serratus', view: 'front', name: 'กล้ามเนื้อฟันเลื่อยหน้า', en: 'Serratus anterior', action: 'ช่วยเลื่อนสะบักไปด้านหน้า หมุนสะบักขึ้น และยึดสะบักให้แนบทรวงอก', d: 'M253 232 L269 242 L254 250 L245 243 Z M248 249 L267 258 L251 266 L242 259 Z M245 267 L263 277 L251 285 L241 278 Z', f: '' },
  { id: 'abs', view: 'front', name: 'กล้ามเนื้อหน้าท้องตรง', en: 'Rectus abdominis', action: 'ช่วยงอลำตัวและควบคุมเชิงกรานร่วมกับกล้ามเนื้ออื่น', d: 'M282 243 L306 242 L306 270 L280 270 Z M280 276 L306 276 L306 304 L279 304 Z M280 310 L306 310 L306 339 L283 339 Z M284 345 L306 345 L306 382 Q292 374 284 345 Z', f: 'M291 248 L290 266 M291 281 L290 300 M292 316 L294 335 M295 350 L301 371' },
  { id: 'oblique', view: 'front', name: 'กล้ามเนื้อท้องเฉียงภายนอก', en: 'External oblique', action: 'ช่วยงอและเอียงลำตัว หมุนลำตัวไปด้านตรงข้าม และเพิ่มแรงดันในช่องท้อง', d: 'M245 282 L273 279 Q270 322 279 352 L297 390 L258 368 Q243 329 245 282 Z', f: 'M248 294 L271 313 M248 312 L275 334 M252 333 L282 357 M259 352 L290 379' },
  { id: 'flexors', view: 'front', name: 'กลุ่มกล้ามเนื้องอปลายแขน', en: 'Forearm flexors', action: 'กล้ามเนื้อหลายมัดที่ช่วยงอข้อมือและนิ้วมือ', d: 'M198 318 Q214 313 217 328 L186 404 L174 413 Q174 378 198 318 Z', f: 'M199 330 L178 402 M207 329 L184 398' },
  { id: 'adductors', view: 'front', name: 'กลุ่มกล้ามเนื้อหุบสะโพก', en: 'Hip adductors', action: 'ช่วยดึงต้นขาเข้าหาแนวกึ่งกลางร่างกายและควบคุมข้อสะโพก', d: 'M299 404 L304 430 L286 536 L269 474 Z', f: 'M297 429 L285 505 M292 431 L280 486' },
  { id: 'rectusF', view: 'front', name: 'กล้ามเนื้อต้นขาตรง', en: 'Rectus femoris', action: 'ส่วนหนึ่งของกลุ่ม quadriceps ช่วยเหยียดเข่าและงอสะโพก', d: 'M268 402 Q283 408 282 441 L272 535 Q265 557 251 555 L246 463 Q247 421 268 402 Z', f: 'M264 425 L257 543 M273 428 L264 537' },
  { id: 'vastusL', view: 'front', name: 'กล้ามเนื้อต้นขาด้านนอก', en: 'Vastus lateralis', action: 'ส่วนหนึ่งของกลุ่ม quadriceps ทำหน้าที่เหยียดเข่า', d: 'M247 411 Q231 431 232 478 L236 547 Q240 568 250 570 L248 480 Z', f: 'M240 443 L242 539 M235 461 L239 525' },
  { id: 'sartorius', view: 'front', name: 'กล้ามเนื้อซาร์ทอเรียส', en: 'Sartorius', action: 'ช่วยงอ กาง และหมุนสะโพกออก รวมถึงช่วยงอเข่า', d: 'M245 396 L254 399 Q276 473 285 561 L276 570 Q268 480 245 396 Z', f: 'M251 407 Q272 485 280 558' },
  { id: 'vastusM', view: 'front', name: 'กล้ามเนื้อต้นขาด้านในใกล้เข่า', en: 'Vastus medialis', action: 'ช่วยเหยียดเข่าและควบคุมการเคลื่อนของกระดูกสะบ้า', d: 'M284 521 Q291 547 286 575 Q278 590 265 573 L268 557 Z', f: 'M283 539 L274 570 M286 552 L279 574' },
  { id: 'tibialis', view: 'front', name: 'กล้ามเนื้อหน้าแข้ง', en: 'Tibialis anterior', action: 'ช่วยกระดกข้อเท้าขึ้นและบิดฝ่าเท้าเข้าด้านใน', d: 'M261 615 Q274 612 274 633 L265 721 L255 768 L246 768 Q257 705 252 651 Z', f: 'M264 630 L258 710 M269 635 L261 714' },
  { id: 'fibularis', view: 'front', name: 'กล้ามเนื้อด้านข้างขาส่วนล่าง', en: 'Fibularis longus', action: 'ช่วยบิดฝ่าเท้าออก กดปลายเท้าลง และพยุงอุ้งเท้า', d: 'M240 616 L251 623 Q252 679 242 736 L236 752 Q239 690 232 648 Z', f: 'M242 633 Q245 678 239 728' },
  { id: 'trapezius', view: 'back', name: 'กล้ามเนื้อทราพีเซียส', en: 'Trapezius', action: 'ส่วนต่าง ๆ ช่วยยก ดึงเข้า กดลง และหมุนสะบักขึ้น', d: 'M306 128 L286 152 L249 179 L270 224 L306 275 Z', f: 'M301 147 L261 180 M301 172 L268 194 M302 199 L276 212 M303 250 L283 224' },
  { id: 'deltoidB', view: 'back', name: 'กล้ามเนื้อหัวไหล่ด้านหลัง', en: 'Posterior deltoid', action: 'ช่วยเหยียดข้อไหล่และหมุนต้นแขนออก', d: 'M248 180 Q219 176 214 205 L215 240 Q237 225 252 208 L262 193 Z', f: 'M247 187 L220 225 M252 194 L229 225' },
  { id: 'infra', view: 'back', name: 'กล้ามเนื้อใต้สันสะบัก', en: 'Infraspinatus', action: 'หนึ่งในกลุ่ม rotator cuff ช่วยหมุนต้นแขนออกและพยุงข้อไหล่', d: 'M256 208 L283 227 L270 257 L242 236 Z', f: 'M253 216 L270 243 M247 227 L266 249' },
  { id: 'triceps', view: 'back', name: 'กล้ามเนื้อหลังแขน', en: 'Triceps brachii', action: 'ช่วยเหยียดข้อศอก โดยหัวยาวมีส่วนช่วยเหยียดและหุบข้อไหล่', d: 'M217 242 Q234 229 240 245 L222 306 Q215 322 201 312 Q203 279 217 242 Z', f: 'M223 249 L208 303 M232 245 L216 305' },
  { id: 'lat', view: 'back', name: 'กล้ามเนื้อหลังส่วนกว้าง', en: 'Latissimus dorsi', action: 'ช่วยเหยียด หุบ และหมุนต้นแขนเข้าด้านใน', d: 'M245 250 L269 266 L298 285 L291 363 L260 382 Q242 338 245 289 Z', f: 'M249 264 L287 330 M248 287 L284 347 M250 310 L278 359 M254 337 L270 370' },
  { id: 'erectors', view: 'back', name: 'กลุ่มกล้ามเนื้อเหยียดแนวสันหลัง', en: 'Erector spinae', action: 'ช่วยเหยียดและเอียงแนวกระดูกสันหลัง ภาพเปิดให้เห็นบางส่วนแบบย่อ', d: 'M297 258 L306 272 L306 384 L294 373 Z', f: 'M301 286 L301 370' },
  { id: 'extensors', view: 'back', name: 'กลุ่มกล้ามเนื้อเหยียดปลายแขน', en: 'Forearm extensors', action: 'กล้ามเนื้อหลายมัดที่ช่วยเหยียดข้อมือและนิ้วมือ', d: 'M199 321 Q214 316 218 329 L186 405 L174 413 Q176 378 199 321 Z', f: 'M201 332 L180 401 M209 333 L186 398' },
  { id: 'gluteMed', view: 'back', name: 'กล้ามเนื้อสะโพกกลาง', en: 'Gluteus medius', action: 'ช่วยกางสะโพกและรักษาระดับเชิงกรานขณะลงน้ำหนักขาเดียว', d: 'M259 376 Q278 367 299 388 L282 412 L244 417 Q243 391 259 376 Z', f: 'M259 383 L250 410 M270 382 L260 408 M280 387 L271 409' },
  { id: 'gluteMax', view: 'back', name: 'กล้ามเนื้อสะโพกใหญ่', en: 'Gluteus maximus', action: 'ช่วยเหยียดและหมุนสะโพกออก เช่น ขณะลุกจากเก้าอี้หรือขึ้นบันได', d: 'M299 394 Q272 392 249 412 Q235 437 250 460 Q274 478 305 449 L305 412 Z', f: 'M296 402 L250 429 M302 414 L251 441 M302 428 L260 453 M299 443 L273 460' },
  { id: 'hamstrings', view: 'back', name: 'กลุ่มกล้ามเนื้อต้นขาด้านหลัง', en: 'Hamstrings', action: 'โดยรวมช่วยงอเข่าและเหยียดสะโพก ยกเว้นหัวสั้นของ biceps femoris ที่ไม่ข้ามสะโพก', d: 'M245 466 L262 472 L256 579 L240 581 Q230 525 245 466 Z M270 470 L290 458 Q294 508 281 577 L265 585 Z', f: 'M248 482 L247 568 M256 484 L251 570 M279 482 L274 570 M286 480 L279 559' },
  { id: 'gastro', view: 'back', name: 'กล้ามเนื้อน่อง', en: 'Gastrocnemius', action: 'ช่วยกดปลายเท้าลงและช่วยงอเข่า เชื่อมต่อกับเอ็นร้อยหวาย', d: 'M244 608 Q231 612 232 642 Q229 671 246 696 Q258 692 259 658 L258 619 Z M266 611 Q280 605 284 632 Q291 663 273 696 Q262 692 263 658 Z', f: 'M243 624 Q238 654 248 683 M269 624 Q280 651 271 683' },
  { id: 'soleus', view: 'back', name: 'กล้ามเนื้อโซเลียส', en: 'Soleus', action: 'ช่วยกดปลายเท้าลงและทรงตัวขณะยืน ส่วนใหญ่ถูกกล้ามเนื้อน่องปกคลุม', d: 'M233 664 Q237 688 248 703 L250 745 L241 737 Z M282 670 L275 739 L264 748 L265 704 Q275 697 282 670 Z', f: 'M239 690 L245 730 M278 691 L271 733' },
];

function MuscleLayer({ uid, view, overlay, fibers, selected }: { uid: string; view: 'front' | 'back'; overlay: boolean; fibers: boolean; selected: string }) {
  const tendon = { fill: C.tendon, stroke: C.tendonLine, strokeWidth: 0.8 };
  return (
    <g transform={FIT} opacity={overlay ? 0.5 : 1}>
      {MUSCLES.filter(m => m.view === view).map(m => {
        const on = m.id === selected;
        return (
          <g key={m.id} data-muscle={m.id} className="cursor-pointer hover:brightness-125">
            <Pair d={m.d} fill={on ? C.sel : `url(#${uid}-red)`} stroke={on ? C.selLine : C.muscleLine} strokeWidth={on ? 2 : 1.1} strokeLinejoin="round" />
            {fibers && m.f && <Pair d={m.f} fill="none" stroke={C.fiber} strokeWidth={0.85} opacity={0.35} pointerEvents="none" />}
          </g>
        );
      })}
      {view === 'front' ? <>
        <Pair d="M249 576 Q263 567 277 583 L276 603 Q260 614 245 602 Z" {...tendon} />
        <Pair d="M252 611 L258 613 L250 764 L244 779 L240 779 Z" {...tendon} />
      </> : <Pair d="M252 695 L263 695 L260 764 L254 787 L245 787 L249 758 Z" {...tendon} />}
      <Pair d="M179 400 L185 402 L173 434 L168 432 Z" {...tendon} />
    </g>
  );
}

function BodyFigure({ view, uid, body = 'male', layer = 'skin', fibers = true, muscle = '' }: { view: MapView; uid: string; body?: BodyType; layer?: Layer; fibers?: boolean; muscle?: string }) {
  if (view === 'left' || view === 'right') return <g className={NON_SCALING}><SideSkin uid={uid} view={view} body={body} /></g>;
  return (
    <g className={NON_SCALING}>
      <FrontBackSkin uid={uid} view={view} body={body} />
      {layer !== 'skin' && <MuscleLayer uid={uid} view={view} overlay={layer === 'overlay'} fibers={fibers} selected={muscle} />}
    </g>
  );
}

function FigureDefs({ uid }: { uid: string }) {
  return (
    <defs>
      <linearGradient id={`${uid}-skin`} x1="0" x2="1">
        <stop offset="0" stopColor={C.skinEdge} /><stop offset="0.5" stopColor={C.skinMid} /><stop offset="1" stopColor={C.skinEdge} />
      </linearGradient>
      <linearGradient id={`${uid}-red`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={C.red0} /><stop offset="0.5" stopColor={C.red1} /><stop offset="1" stopColor={C.red2} />
      </linearGradient>
    </defs>
  );
}

/** แบบจำลองของรอยชุดนี้ (บันทึกเก่าที่ไม่มี body = ชาย) */
const bodyOf = (marks: WoundMark[]): BodyType => marks.find(m => m.body)?.body ?? 'male';

/** ด้านที่มีแผล (เรียง หน้า หลัง ซ้าย ขวา) */
export const mapViewsOf = (marks?: WoundMark[] | null) => VIEWS.filter(v => marks?.some(m => m.view === v.value));

/**
 * แผนผังแผล 1 ด้าน (อ่านอย่างเดียว) — ใช้ในรูปเล็กของหน้าบันทึก และแปลงเป็นรูปสำหรับ PDF (woundMapImage)
 * uid ต้องไม่ซ้ำในหน้าเดียวกัน (ใช้ตั้งชื่อ gradient)
 */
export function WoundMapView({ marks, view, uid, height, paper = false, pinScale = 1.4 }: {
  marks: WoundMark[]; view: MapView; uid: string; height?: number; paper?: boolean; pinScale?: number;
}) {
  const body = bodyOf(marks);
  const [a, , c] = BODY_T[body];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ ...(height ? { height } : {}), ...(paper ? { background: '#fff', border: '1px solid #cbd5e1' } : {}) }} className={paper ? 'rounded-md' : 'rounded-md border border-gray-200 bg-white'} role="img"
      aria-label={`แผลด้าน${VIEW_TH[view]} (แบบจำลอง${BODY_TH[body]}): ${marks.filter(m => m.view === view).map(m => `แผล ${m.no} ${regionOf(m)?.name ?? ''}`).join(', ')}`}>
      <FigureDefs uid={uid} />
      <g transform={bodyMatrix(body)}>
        <BodyFigure view={view} uid={uid} body={body} />
        <MarksLayer marks={marks.filter(m => m.view === view)} k={pinScale / ((a + c) / 2)} paper={paper} />
      </g>
    </svg>
  );
}

/** รูปเล็กสำหรับประวัติ (อ่านอย่างเดียว) — แสดงเฉพาะด้านที่มีแผล */
export function WoundMapThumb({ marks, height = 170, paper = false, pinScale = 1.4 }: { marks?: WoundMark[] | null; height?: number; paper?: boolean; /** ขนาดหมุดในรูปเล็ก (ใบพิมพ์ใช้ใหญ่ขึ้นให้อ่านเลขได้) */ pinScale?: number }) {
  const uid = `wbt${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (!marks?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {mapViewsOf(marks).map(v => (
        <figure key={v.value} className="m-0 text-center">
          <WoundMapView marks={marks} view={v.value} uid={`${uid}-${v.value}`} height={height} paper={paper} pinScale={pinScale} />
          <figcaption className="text-[11px]" style={{ color: paper ? '#475569' : undefined }}>{v.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}

const pathD = (p: number[], open?: boolean) => p.reduce((s, n, i) => s + (i % 2 === 0 ? `${i === 0 ? 'M' : 'L'}${n} ` : `${n} `), '') + (open ? '' : 'Z');

function MarksLayer({ marks, k, selected, onSelect, paper = false }: { marks: WoundMark[]; k: number; selected?: number | null; onSelect?: (no: number) => void; paper?: boolean }) {
  return (
    <g>
      {marks.filter(m => m.path).map(m => (
        <path key={`p${m.no}`} d={pathD(m.path!, m.open)}
          className={paper ? undefined : m.open ? (m.no === selected ? 'stroke-rose-600' : 'stroke-rose-500') : m.no === selected ? 'fill-rose-500/30 stroke-rose-600' : 'fill-rose-500/20 stroke-rose-500'}
          fill={m.open ? 'none' : paper ? PAPER.area : undefined} stroke={paper ? PAPER.pin : undefined}
          strokeWidth={(m.open ? 2.4 : 1.6) * k} strokeLinejoin="round" strokeLinecap="round" />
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

const clampX = (n: number) => Math.min(W, Math.max(0, n));
const clampY = (n: number) => Math.min(H, Math.max(0, n));
const r1 = (n: number) => Math.round(n * 10) / 10;
/** วงรีจากกรอบที่ลาก → จุดรอบวง 36 จุด (เก็บเป็นเส้นรอบแผลแบบปิด) */
const ellipsePath = (x1: number, y1: number, x2: number, y2: number) => {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
  return Array.from({ length: 36 }, (_, i) => {
    const t = (i / 36) * Math.PI * 2;
    return [r1(clampX(cx + rx * Math.cos(t))), r1(clampY(cy + ry * Math.sin(t)))];
  }).flat();
};
const chip = (on: boolean) => `cursor-pointer rounded-full border px-2 py-0.5 text-xs ${on ? 'border-rose-600 bg-rose-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`;

export default function WoundBodyMap({ value, onChange, onPlaced, defaultBody }: {
  value?: WoundMark[] | null;
  onChange?: (v: WoundMark[] | null) => void;
  /** วางแผลใหม่แล้ว: ชื่อตำแหน่งในรายการของฟอร์ม (ให้ฟอร์มเติมช่อง "ตำแหน่ง" ถ้ายังว่าง) */
  onPlaced?: (loc: string) => void;
  /** แบบจำลองเริ่มต้นตามผู้ป่วย (เพศ/อายุ) — ใช้เมื่อยังไม่มีรอยและยังไม่ได้เลือกเอง */
  defaultBody?: BodyType;
}) {
  const marks = useMemo(() => value ?? [], [value]);
  const uid = `wb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [view, setView] = useState<MapView>(() => marks[0]?.view ?? 'front');
  const [bodyPick, setBodyPick] = useState<BodyType | null>(null);
  const body: BodyType = marks.find(m => m.body)?.body ?? bodyPick ?? defaultBody ?? 'male';
  const [layer, setLayer] = useState<Layer>('skin');
  const [fibers, setFibers] = useState(true);
  const [showMarks, setShowMarks] = useState(true);
  const [muscle, setMuscle] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('pin');
  const [selected, setSelected] = useState<number | null>(null);
  const [stroke, setStroke] = useState<number[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const modelRef = useRef<SVGGElement>(null);

  const [a, bx, c, dy] = BODY_T[body];
  const regions = REGIONS[view];
  const zr = regions.find(r => r.key === zoom) ?? null;
  const pad = 8;
  const vb = zr ? [a * zr.box[0] + bx - pad, c * zr.box[1] + dy - pad, a * zr.box[2] + pad * 2, c * zr.box[3] + pad * 2] : [0, 0, W, H];
  /* ขนาดหมุด/เส้นตามระดับซูม ให้เห็นขนาดเท่าเดิมบนจอ (หารสัดส่วนแบบจำลอง เพราะหมุดอยู่ในพิกัดก่อนแปลง) */
  const k = Math.max(0.25, Math.min(1, Math.max(vb[2] / W, vb[3] / H))) / ((a + c) / 2);
  const viewMarks = marks.filter(m => m.view === view);
  const sel = marks.find(m => m.no === selected) ?? null;
  const muscleView = view === 'front' || view === 'back';
  const muscleInfo = MUSCLES.find(m => m.id === muscle && m.view === view) ?? null;

  const emit = (next: WoundMark[]) => onChange?.(next.length ? next : null);
  const nextNo = () => marks.reduce((n, m) => Math.max(n, m.no), 0) + 1;
  /** พิกัดในแบบจำลอง (ไม่ขึ้นกับซูมหรือชาย/หญิง/เด็ก) */
  const toModel = (e: React.PointerEvent) => {
    const pt = svgRef.current!.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(modelRef.current!.getScreenCTM()!.inverse());
    return { x: clampX(p.x), y: clampY(p.y) };
  };

  const changeBody = (b: BodyType) => {
    setBodyPick(b);
    if (marks.length) emit(marks.map(m => ({ ...m, body: b })));
  };
  const addMark = (m: Omit<WoundMark, 'no'>) => {
    if (marks.length >= 12) return;
    const no = nextNo();
    emit([...marks, { ...m, no, body }]);
    setSelected(no);
    setShowMarks(true);
    const loc = regionOf(m)?.loc;
    if (loc) onPlaced?.(loc);
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (tool === 'inspect') {
      const id = (e.target as Element).closest?.('[data-muscle]')?.getAttribute('data-muscle');
      if (id) setMuscle(id === muscle ? '' : id);
      return;
    }
    const p = toModel(e);
    if (tool === 'pin') { addMark({ view, x: r1(p.x), y: r1(p.y) }); return; }
    svgRef.current?.setPointerCapture(e.pointerId);
    setStroke([r1(p.x), r1(p.y)]);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!stroke) return;
    const p = toModel(e);
    if (tool === 'ellipse') { setStroke([stroke[0], stroke[1], r1(p.x), r1(p.y)]); return; }
    const lx = stroke[stroke.length - 2], ly = stroke[stroke.length - 1];
    if (Math.hypot(p.x - lx, p.y - ly) < 0.8 * k) return;
    if (stroke.length >= 600) return;
    setStroke([...stroke, r1(p.x), r1(p.y)]);
  };
  const onUp = () => {
    if (!stroke) return;
    const s = stroke;
    setStroke(null);
    if (s.length < 4) return;
    let path = s, open = false;
    if (tool === 'ellipse') {
      if (Math.abs(s[2] - s[0]) < 3 * k || Math.abs(s[3] - s[1]) < 3 * k) return;
      path = ellipsePath(s[0], s[1], s[2], s[3]);
    } else {
      /* ลากกลับมาใกล้จุดเริ่ม = วงรอบแผล · ไม่งั้นเป็นเส้น (เช่น แผลผ่าตัด) */
      const xs = s.filter((_, i) => i % 2 === 0), ys = s.filter((_, i) => i % 2 === 1);
      const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      if (diag < 3 * k) return;
      const gap = Math.hypot(s[0] - s[s.length - 2], s[1] - s[s.length - 1]);
      open = s.length < 6 || gap > Math.max(8 * k, 0.25 * diag);
    }
    /* แผลที่เลือกอยู่ด้านนี้และยังไม่มีเส้น → ผูกเส้นให้แผลนั้น · ไม่งั้นแผลใหม่ */
    if (sel && sel.view === view && !sel.path) {
      emit(marks.map(m => (m.no === sel.no ? { ...m, path, ...(open ? { open: true } : {}) } : m)));
      return;
    }
    const n = path.length / 2;
    let x = 0, y = 0;
    if (open) { const i = Math.floor(n / 2) * 2; x = path[i]; y = path[i + 1]; } else {
      for (let i = 0; i < path.length; i += 2) { x += path[i]; y += path[i + 1]; }
      x /= n; y /= n;
    }
    addMark({ view, x: r1(x), y: r1(y), path, ...(open ? { open: true } : {}) });
  };

  const remove = (no: number) => { emit(marks.filter(m => m.no !== no)); if (selected === no) setSelected(null); };
  const clearPath = (no: number) => emit(marks.map(m => (m.no === no ? { no: m.no, view: m.view, x: m.x, y: m.y, ...(m.body ? { body: m.body } : {}) } : m)));
  const focus = (m: WoundMark) => { setView(m.view); setZoom(regionOf(m)?.key ?? null); setSelected(m.no); };

  const viewLabel = VIEWS.find(v => v.value === view)?.label;
  const leftLabel = view === 'front' ? 'ขวา' : view === 'back' ? 'ซ้าย' : view === 'left' ? 'หน้า' : 'หลัง';
  const rightLabel = view === 'front' ? 'ซ้าย' : view === 'back' ? 'ขวา' : view === 'left' ? 'หลัง' : 'หน้า';
  const hint = tool === 'inspect'
    ? (layer !== 'skin' && muscleView ? 'แตะกล้ามเนื้อเพื่ออ่านชื่อและหน้าที่ · แตะหมุดเพื่อเลือก' : 'โหมดดูภาพ — เลื่อนหน้าได้ปกติ · แตะหมุดเพื่อเลือก')
    : tool === 'pin' ? 'แตะบนรูปเพื่อปักหมุดแผลใหม่ · แตะหมุดเพื่อเลือก'
    : tool === 'ellipse' ? 'ลากเป็นกรอบเพื่อวงตำแหน่งแผล'
    : sel && sel.view === view && !sel.path ? `ลากเส้นรอบขอบแผล ${sel.no} (หรือเส้นแผลผ่าตัด)`
    : 'ลากกลับมาใกล้จุดเริ่ม = วงรอบแผล · ไม่ปิด = เส้นแผล (เช่น แผลผ่าตัด)';

  return (
    <div className="@container">
      {/* แบบจำลอง + มุมมอง + ชั้นที่แสดง */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Segmented<BodyType> size="small" value={body} options={BODIES} onChange={changeBody} aria-label="แบบจำลองร่างกาย" />
        <Segmented<MapView> size="small" value={view} options={VIEWS} aria-label="มุมมองร่างกาย"
          onChange={v => { setView(v); setZoom(null); setMuscle(''); }} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-gray-600">ชั้นที่แสดง</span>
        <Segmented<Layer> size="small" value={layer} options={LAYERS} aria-label="ชั้นที่แสดง"
          onChange={l => { setLayer(l); if (l === 'skin') setMuscle(''); }} />
      </div>

      {/* เครื่องมือ */}
      <div className="mb-2 grid grid-cols-2 gap-1.5 @sm:grid-cols-4" role="group" aria-label="เครื่องมือ">
        {TOOLS.map(t => (
          <button key={t.value} type="button" aria-pressed={tool === t.value} onClick={() => { setTool(t.value); setStroke(null); }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${tool === t.value ? 'border-teal-400 bg-teal-300 text-teal-950' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* ซูมส่วนของร่างกาย */}
      <div className="mb-2 flex flex-wrap gap-1">
        <button type="button" onClick={() => setZoom(null)} className={`inline-flex items-center gap-1 ${chip(zoom === null)}`}>
          <PiArrowsOutBold aria-hidden /> ทั้งตัว
        </button>
        {regions.map(r => (
          <button key={r.key} type="button" onClick={() => setZoom(r.key)} className={chip(zoom === r.key)}>{r.name}</button>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-slate-700" style={{ background: 'radial-gradient(ellipse at center, #28445a, #101c2b 75%)' }}>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between px-2.5 pt-1.5 text-[11px] font-semibold text-white/60">
          <span>{leftLabel}</span>
          <span>{rightLabel}</span>
        </div>
        <svg ref={svgRef} viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet"
          className={`block h-[400px] w-full select-none @md:h-[460px] ${tool === 'inspect' ? 'cursor-default' : tool === 'pin' ? 'cursor-copy' : 'cursor-crosshair'}`}
          /* วาดบนแท็บเล็ต: ห้ามหน้าเลื่อนระหว่างลาก · ดูภาพ/ปักหมุดยังเลื่อนหน้าได้ */
          style={{ touchAction: tool === 'pen' || tool === 'ellipse' ? 'none' : 'manipulation' }}
          role="img" aria-label={`รูปร่างกาย${BODY_TH[body]} ${viewLabel} — ${hint}`}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setStroke(null)}>
          <FigureDefs uid={uid} />
          <g ref={modelRef} transform={bodyMatrix(body)}>
            <BodyFigure view={view} uid={uid} body={body} layer={layer} fibers={fibers} muscle={muscle} />
            {showMarks && <MarksLayer marks={viewMarks} k={k} selected={selected} onSelect={setSelected} />}
            {stroke && stroke.length >= 4 && (tool === 'ellipse'
              ? <ellipse cx={(stroke[0] + stroke[2]) / 2} cy={(stroke[1] + stroke[3]) / 2} rx={Math.abs(stroke[2] - stroke[0]) / 2} ry={Math.abs(stroke[3] - stroke[1]) / 2}
                className="fill-rose-500/20 stroke-rose-500" strokeWidth={1.6 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
              : <polyline points={stroke.join(' ')} fill="none" className="stroke-rose-500" strokeWidth={2 * k} strokeLinecap="round" strokeLinejoin="round" />)}
          </g>
        </svg>
        <div className="pointer-events-none flex justify-between gap-2 px-2.5 pb-1.5 text-[10.5px] text-white/50">
          <span>ซ้าย–ขวาอ้างอิงจากตัวผู้ป่วย</span>
          <span className="font-semibold text-white/70">{BODY_TH[body]} · {viewLabel}</span>
        </div>
      </div>
      <div className="mt-1 text-[11px] text-gray-500">{hint} · กดชื่อส่วนด้านบนเพื่อขยาย</div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <Checkbox checked={showMarks} onChange={e => setShowMarks(e.target.checked)} className="text-xs">แสดงหมุดและรอยวาด</Checkbox>
        {layer !== 'skin' && muscleView && <Checkbox checked={fibers} onChange={e => setFibers(e.target.checked)} className="text-xs">แสดงเส้นใยเชิงสัญลักษณ์</Checkbox>}
      </div>

      {/* กล้ามเนื้อ */}
      {layer !== 'skin' && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs" aria-live="polite">
          {muscleView ? <>
            <Select size="small" className="w-full" placeholder="ดูกล้ามเนื้อ — เลือกจากรายการ" allowClear value={muscleInfo?.id}
              onChange={v => setMuscle(v ?? '')} aria-label="ดูกล้ามเนื้อ"
              options={MUSCLES.filter(m => m.view === view).map(m => ({ value: m.id, label: m.name }))} />
            {muscleInfo ? (
              <div className="mt-2">
                <b className="text-teal-700">{muscleInfo.name}</b>
                <div className="text-gray-500">{muscleInfo.en}</div>
                <p className="m-0 mt-1 text-gray-700">{muscleInfo.action}</p>
              </div>
            ) : <p className="m-0 mt-2 text-gray-500">ใช้โหมดดูภาพ แล้วแตะกล้ามเนื้อเพื่ออ่านชื่อและหน้าที่</p>}
          </> : <p className="m-0 text-gray-500">ชั้นกล้ามเนื้อมีเฉพาะด้านหน้าและด้านหลัง</p>}
          <p className="m-0 mt-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">รูปร่างและตำแหน่งเป็นแผนภาพย่อ ไม่ใช้วัดแผล วินิจฉัย หรือวางแผนหัตถการ</p>
        </div>
      )}

      {/* รายการแผลบนแผนผัง */}
      {marks.length > 0 && (
        <ul className="mt-2 space-y-1 p-0">
          {[...marks].sort((x, y) => x.no - y.no).map(m => (
            <li key={m.no} className={`flex list-none items-center gap-2 rounded-md border px-2 py-1 text-xs ${m.no === selected ? 'border-rose-300 bg-rose-50' : 'border-gray-100 bg-white'}`}>
              <button type="button" onClick={() => focus(m)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 text-[11px] font-bold text-white">{m.no}</span>
                <span className="truncate">{markLabel(m)}</span>
                {m.path && <span className="shrink-0 text-gray-400">· {m.open ? 'มีเส้นแผล' : 'มีเส้นรอบแผล'}</span>}
              </button>
              {m.path && (
                <Tooltip title="ลบเส้น (คงหมุดไว้)">
                  <Button type="text" size="small" icon={<PiEraserBold />} aria-label={`ลบเส้นของแผล ${m.no}`} onClick={() => clearPath(m.no)} />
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
