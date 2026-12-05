'use client';

/*
  ผัง 3D การนอนของผู้ป่วยในหอ — ดูว่าผู้ป่วยเชื้อดื้อยาอยู่ตรงไหน ใครนอนติด/ร่วมห้อง และลองจำลองย้ายเตียงเพื่อจัด cohort

  - ผังห้องรวมเดาจากเลขเตียง (wardLayout.ts) · หอที่รู้ผังจริง (wardPresets.ts เช่น ICU ห้องกระจก) ใช้ผังนั้น
  - การย้ายในหน้านี้เป็นการจำลองเท่านั้น ไม่บันทึกและไม่เปลี่ยนเตียงในระบบ
  - แคนวาสอ่านด้วยโปรแกรมอ่านหน้าจอไม่ได้ ข้อมูลทั้งหมดจึงมีในแผงรายการด้านข้างด้วย และย้ายเตียงจากรายการได้
*/

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Button, Segmented, Select, Switch, Tag } from 'antd';
import { PiArrowCounterClockwiseBold, PiMagicWandBold, PiVirusBold, PiWarningBold, PiDoorOpenBold, PiInfoBold, PiXBold, PiShieldWarningBold } from 'react-icons/pi';
import { colorOfResistance } from '@/app/components/ic/resistance';
import { specimenTone } from '@/app/components/ic/specimen';
import { useThemeMode } from '@/app/lib/theme';
import axios from 'axios';
import BedRiskPanel, { RISK_STEPS, riskColor } from './BedRiskPanel';
import { analyzeBedRisk, type BedRiskData } from './bedRisk';
import {
  GEO, buildLayout, computeZones, suggestCohort, isMdr, isCritical, labelsOf, mdrLabel,
  type BedPatient, type BedSlot, type Layout, type LayoutPreset,
} from './wardLayout';

interface Props {
  patients: BedPatient[];
  wardName: string;
  totalBeds: number | null;
  /** ผังจริงของหอ (wardPresets.ts) — ไม่มี = ห้องรวมที่เดาจากเลขเตียง */
  preset?: LayoutPreset | null;
  /** his_code ของหอ — ใช้ดึงประวัติเตียงสำหรับโหมดวิเคราะห์ย้อนหลัง */
  wardCode?: string | null;
}

const authHeaders = () => {
  const token = typeof document === 'undefined' ? undefined : document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/* สีในฉาก — ฉาก WebGL ไม่ได้รับสีจาก globals.css จึงกำหนดแยกตามธีม */
const PALETTE = {
  light: {
    bg: '#f1f5f9', floor: '#e2e8f0', corridor: '#f8fafc', wall: '#94a3b8', iso: '#dbeafe', frame: '#64748b',
    mattress: '#ffffff', buffer: '#fef3c7', exposedBed: '#fde68a', station: '#0f766e',
    room: '#f8fafc', glass: '#7dd3fc', glassEdge: '#0369a1', screen: '#22c55e',
    patient: '#14b8a6', exposed: '#eab308', mdr: '#ea580c', critical: '#dc2626', selected: '#2563eb', cohort: '#dc2626',
  },
  dark: {
    bg: '#0b1220', floor: '#1e293b', corridor: '#273449', wall: '#475569', iso: '#1e3a5f', frame: '#94a3b8',
    mattress: '#cbd5e1', buffer: '#78601a', exposedBed: '#a16207', station: '#14b8a6',
    room: '#223047', glass: '#38bdf8', glassEdge: '#7dd3fc', screen: '#4ade80',
    patient: '#2dd4bf', exposed: '#facc15', mdr: '#fb923c', critical: '#f87171', selected: '#60a5fa', cohort: '#f87171',
  },
} as const;
type Pal = (typeof PALETTE)[keyof typeof PALETTE];

/** ชื่อ-สกุลบนป้ายในฉาก: ตัดคำนำหน้าออกให้ป้ายสั้นลง (คำนำหน้ายาวและไม่ช่วยแยกคน) */
const displayName = (n: string) => n.replace(/^(นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง)\s*/, '').trim().replace(/\s+/g, ' ') || n;
const sourcesOf = (p: BedPatient, group: string) =>
  [...new Set((p.mdr ?? []).filter(h => mdrLabel(h) === group).map(h => h.source || h.specimen))];

/** ปล่อยหน่วยความจำ GPU ของทุกอย่างใต้ object */
const disposeTree = (root: THREE.Object3D) => {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.();
  });
};

const label = (html: string, className: string) => {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  return new CSS2DObject(el);
};
/** ข้อความจากข้อมูลผู้ป่วย ต้องหนีอักขระก่อนใส่ใน innerHTML */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * มุมหมุนรอบแกน y ที่ทำให้หัวเตียงในพิกัดของเตียง (0, 0, -1) ชี้ไปทาง b.head
 * หมุน θ: (x, z) → (x cosθ + z sinθ, −x sinθ + z cosθ) · (0, −1) → (−sinθ, −cosθ) = head
 */
const headAngle = (b: BedSlot) => Math.atan2(-b.head.x, -b.head.z);
/** ครึ่งความกว้าง/ยาวของเตียงตามแกนโลก (เตียงหันหัวไปแกน x กว้างยาวสลับกัน) */
const footprint = (b: BedSlot, pad = 0) => Math.abs(b.head.x) > 0.5
  ? { hx: GEO.BED_L / 2 + pad, hz: GEO.PITCH / 2 }
  : { hx: GEO.PITCH / 2, hz: GEO.BED_L / 2 + pad };

/** ขอบเขตแนว x ของฉาก (รวมเคาน์เตอร์ที่ทางเข้าของห้องรวม) */
const extentX = (layout: Layout) => {
  const minX = Math.min(0, layout.station.x - layout.station.w / 2 - 0.6);
  return { minX, maxX: layout.width, mid: (minX + layout.width) / 2, span: layout.width - minX };
};

/** ฉากคงที่: พื้น ทางเดิน ผนัง/กระจก เคาน์เตอร์ เตียง — อยู่นอกคอมโพเนนต์ (สร้างวัตถุ three.js ล้วน ไม่แตะ state) */
const buildStatic = (stat: THREE.Group, layout: Layout, C: Pal) => {
  const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
  const { wallZ, front } = layout.geo;
  const glassMode = layout.mode === 'glass';
  const ex = extentX(layout);

  /* พื้นทั้งหอ + ทางเดินกลาง */
  const [zMin, zMax] = layout.zRange;
  const floorW = ex.span + 2, floorD = zMax - zMin;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), std(C.floor));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(ex.mid, 0, (zMin + zMax) / 2);
  floor.receiveShadow = true;
  stat.add(floor);
  /* ทางเดิน: ห้องรวม = กลางระหว่างสองแถว · ห้องกระจก = หน้าแถวห้องจนสุดพื้น */
  const corZ0 = -front, corZ1 = glassMode ? zMax : front;
  const corridor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, corZ1 - corZ0), std(C.corridor));
  corridor.rotation.x = -Math.PI / 2;
  corridor.position.set(ex.mid, 0.005, (corZ0 + corZ1) / 2);
  corridor.receiveShadow = true;
  stat.add(corridor);

  const wallMat = std(C.wall, { transparent: true, opacity: 0.55 });
  const wall = (x: number, z: number, sx: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 1.1, sz), wallMat);
    m.position.set(x, 0.55, z);
    m.castShadow = true;
    stat.add(m);
  };
  /* กระจก: แผ่นใสสีฟ้า สูง 2 ม. + กรอบอะลูมิเนียม (เส้นขอบ) ให้เห็นแนวผนังชัดแม้มองทะลุ */
  const glassMat = new THREE.MeshStandardMaterial({ color: C.glass, transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const glassEdge = new THREE.LineBasicMaterial({ color: C.glassEdge });
  const glass = (x: number, z: number, sx: number, sz: number) => {
    const geo = new THREE.BoxGeometry(sx, 2.0, sz);
    const m = new THREE.Mesh(geo, glassMat);
    m.position.set(x, 1.0, z);
    stat.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), glassEdge);
    e.position.copy(m.position);
    stat.add(e);
  };

  for (const r of layout.rooms) {
    const rw = r.x1 - r.x0, rc = (r.x0 + r.x1) / 2, rd = r.z1 - r.z0, rz = (r.z0 + r.z1) / 2;
    /* ด้านทางเดินของห้อง (ประตูอยู่ด้านนี้) และด้านผนังหลัง */
    const frontZ = r.side === 0 ? r.z1 : r.z0, backZ = r.side === 0 ? r.z0 : r.z1;
    if (r.kind === 'glass') {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(rw, rd), std(C.room));
      f.rotation.x = -Math.PI / 2;
      f.position.set(rc, 0.01, rz);
      f.receiveShadow = true;
      stat.add(f);
      wall(rc, backZ, rw, 0.12);
      glass(r.x0, rz, 0.06, rd);
      glass(r.x1, rz, 0.06, rd);
      /* หน้าห้องเป็นกระจก มีประตูบานเลื่อนกลางห้อง กว้าง 1.4 ม. */
      const door = 1.4, side = (rw - door) / 2;
      glass(r.x0 + side / 2, frontZ, side, 0.06);
      glass(r.x1 - side / 2, frontZ, side, 0.06);
    } else if (r.kind === 'isolation') {
      /* ห้องแยก: พื้นสีฟ้า ล้อมผนังสี่ด้าน ประตูด้านทางเดิน */
      const f = new THREE.Mesh(new THREE.PlaneGeometry(rw, rd), std(C.iso));
      f.rotation.x = -Math.PI / 2;
      f.position.set(rc, 0.01, rz);
      f.receiveShadow = true;
      stat.add(f);
      wall(rc, backZ, rw, 0.12);
      wall(r.x0, rz, 0.12, rd);
      wall(r.x1, rz, 0.12, rd);
      const door = 0.9, side = (rw - door) / 2;
      if (side > 0.05) { wall(r.x0 + side / 2, frontZ, side, 0.12); wall(r.x1 - side / 2, frontZ, side, 0.12); }
    } else {
      wall(rc, -wallZ, rw, 0.12);
      wall(rc, wallZ, rw, 0.12);
      for (const x of [r.x0, r.x1]) {
        wall(x, -(wallZ + front) / 2, 0.12, wallZ - front);
        wall(x, (wallZ + front) / 2, 0.12, wallZ - front);
      }
    }
    const tone = r.kind === 'isolation' ? 'bg-blue-600 text-white' : r.kind === 'glass' ? 'bg-sky-700 text-white' : 'bg-slate-700 text-white';
    const rl = label(`${esc(r.label)}${r.kind === 'isolation' ? ' · ห้องแยก' : ''}`, `px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${tone}`);
    /* ห้องฝั่งล่างผนังหลังอยู่ใกล้กล้อง ป้ายบนผนังจะทับป้ายผู้ป่วย จึงวางป้ายบนพื้นนอกผนังแทน */
    if (r.side === 1 && r.kind !== 'bay') rl.position.set(rc, 0.05, backZ + 0.45);
    else rl.position.set(rc, r.kind === 'glass' ? 2.3 : 1.4, backZ);
    stat.add(rl);
  }

  /* เคาน์เตอร์พยาบาล: ห้องรวม = ทางเข้า · ห้องกระจก = กลางหอ พร้อมจอ central monitor หันเข้าหาห้องทั้งสองฝั่ง */
  const S = layout.station;
  const st = new THREE.Mesh(new THREE.BoxGeometry(S.w, 1.0, S.d), std(C.station, { roughness: 0.6 }));
  st.position.set(S.x, 0.5, S.z);
  st.castShadow = true;
  stat.add(st);
  if (S.central) {
    const screenMat = new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: C.screen, emissiveIntensity: 0.55, roughness: 0.3 });
    const n = Math.max(2, Math.round(S.w / 0.8));
    for (const sideZ of [-1]) for (let i = 0; i < n; i++) {
      const sc = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.05), screenMat);
      sc.position.set(S.x - S.w / 2 + (i + 0.5) * (S.w / n), 1.25, S.z + sideZ * 0.15);
      sc.rotation.x = sideZ * -0.12;
      sc.castShadow = true;
      stat.add(sc);
    }
  }
  const sl = label(S.central ? 'เคาน์เตอร์ · central monitor' : 'เคาน์เตอร์พยาบาล', 'px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap bg-teal-700 text-white');
  sl.position.set(S.x, S.central ? 1.75 : 1.5, S.z);
  stat.add(sl);

  /* เตียง: โครง + ฟูก (สีฟูกเปลี่ยนตามโซน) + หัวเตียงชิดผนัง · ห้องกระจกมีจอ bedside monitor ที่หัวเตียง */
  const mattress = new Map<string, THREE.MeshStandardMaterial>();
  const pickables: THREE.Object3D[] = [];
  const frameMat = std(C.frame, { roughness: 0.5, metalness: 0.3 });
  const monMat = new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: C.screen, emissiveIntensity: 0.5, roughness: 0.3 });
  for (const b of layout.beds) {
    /* สร้างเตียงในพิกัดของเตียงเอง (หัวเตียงทาง -z) แล้วหมุนทั้งชุดตามทิศหัวเตียงจริง */
    const bed = new THREE.Group();
    bed.position.set(b.x, 0, b.z);
    bed.rotation.y = headAngle(b);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(GEO.BED_W, 0.12, GEO.BED_L), frameMat);
    frame.position.set(0, 0.38, 0);
    frame.castShadow = true;
    frame.userData.slot = b.id;
    const mm = std(C.mattress, { roughness: 0.95 });
    mattress.set(b.id, mm);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(GEO.BED_W - 0.08, 0.16, GEO.BED_L - 0.1), mm);
    mat.position.set(0, 0.52, 0);
    mat.castShadow = true;
    mat.receiveShadow = true;
    mat.userData.slot = b.id;
    const head = new THREE.Mesh(new THREE.BoxGeometry(GEO.BED_W, 0.7, 0.08), frameMat);
    head.position.set(0, 0.55, -GEO.BED_L / 2);
    head.userData.slot = b.id;
    for (const leg of [-1, 1]) for (const end of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), frameMat);
      l.position.set(leg * (GEO.BED_W / 2 - 0.06), 0.16, end * (GEO.BED_L / 2 - 0.08));
      bed.add(l);
    }
    if (glassMode) {
      /* bedside monitor บนเสาข้างหัวเตียง จอหันมาทางเตียง */
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), frameMat);
      pole.position.set(0.62, 0.75, -GEO.BED_L / 2 - 0.12);
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.05), monMat);
      mon.position.set(0.62, 1.45, -GEO.BED_L / 2 - 0.09);
      mon.castShadow = true;
      bed.add(pole, mon);
    }
    bed.add(frame, mat, head);
    stat.add(bed);
    pickables.push(frame, mat, head);
    const bl = label(esc(b.label), 'px-1 rounded text-[10px] font-bold tabular-nums whitespace-nowrap bg-white text-slate-700 border border-slate-300');
    /* ป้ายเลขเตียงที่ปลายเท้า */
    bl.position.set(b.x - b.head.x * (GEO.BED_L / 2 + 0.25), 0.7, b.z - b.head.z * (GEO.BED_L / 2 + 0.25));
    stat.add(bl);
  }
  return { mattress, pickables };
};

/** ตัวเลขสรุป — มี base = ค่าจากตำแหน่งจริง แสดงเทียบเมื่อจำลองย้ายแล้วค่าเปลี่ยน */
const Metric = ({ value, label: l, tone, base }: { value: number; label: string; tone: string; base?: number }) => (
  <div className="rounded-lg border border-gray-200 bg-white px-3 py-2">
    <div className={`text-xl font-bold tabular-nums leading-tight ${tone}`}>
      {value}
      {base !== undefined && base !== value && <span className="ml-1.5 text-xs font-normal text-gray-500">(จริง {base})</span>}
    </div>
    <div className="text-[11px] leading-snug text-gray-500">{l}</div>
  </div>
);

/** วันที่แบบ พ.ศ. ย่อ dd/mm/yy และจำนวนวันที่ผ่านมา (ตัดเวลาก่อนลบ) */
const beDate = (iso?: string) => {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const ago = Math.round((today.getTime() - d.getTime()) / 864e5);
  const s = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear() + 543).slice(-2)}`;
  return { s, ago: ago <= 0 ? 'วันนี้' : ago === 1 ? 'เมื่อวาน' : `${ago} วันที่แล้ว` };
};

/**
 * รายละเอียดผลเชื้อดื้อยาของผู้ป่วยที่เลือกในผัง: เชื้อ กลุ่มดื้อยา สิ่งส่งตรวจ ตำแหน่งที่เก็บ วันที่ผลออก
 * และใครอยู่ในเขตสัมผัส (ร่วมห้อง/นอนติด) — ผู้ป่วยไม่มีเชื้อก็แสดงว่าสัมผัสกับใคร
 */
const PatientMdrCard = ({ p, bed, room, contacts, exposedBy, onClose }: {
  p: BedPatient; bed: string; room?: string;
  contacts: { name: string; bed: string }[];
  exposedBy: { name: string; bed: string; labels: string[] }[];
  onClose: () => void;
}) => {
  const hits = p.mdr ?? [];
  const crit = isCritical(p);
  return (
    <section className={`rounded-lg border-2 bg-white px-3 py-2.5 text-xs ${crit ? 'border-red-400' : hits.length ? 'border-orange-300' : 'border-blue-300'}`} aria-label={`รายละเอียดผู้ป่วย ${p.name}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold leading-snug text-gray-900">{p.name}</div>
          <div className="text-gray-500">เตียง <b className="text-gray-700">{bed}</b>{room ? ` · ${room}` : ''}{p.an ? ` · AN ${p.an}` : ''}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="ปิดรายละเอียด" className="-mr-1 -mt-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded text-gray-500 hover:bg-gray-100"><PiXBold /></button>
      </div>
      {crit && (
        <div className="mt-2 flex items-center gap-1.5 rounded bg-red-50 px-2 py-1 font-semibold text-red-700">
          <PiShieldWarningBold aria-hidden /> เชื้อกลุ่มต้องแยกผู้ป่วย (Contact precaution)
        </div>
      )}
      <h4 className="m-0 mt-2 mb-1 text-[11px] font-semibold text-gray-500">ผลเพาะเชื้อดื้อยาใน 90 วัน</h4>
      {hits.length === 0 ? (
        <div className="text-gray-500">ไม่พบเชื้อดื้อยา</div>
      ) : (
        <ul className="m-0 list-none space-y-1.5 p-0">
          {hits.map((h, i) => {
            const d = beDate(h.confirm_date);
            return (
              <li key={i} className="rounded-md border border-gray-100 bg-gray-50 px-2 py-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tag color={colorOfResistance(mdrLabel(h))} className="m-0! font-semibold">{mdrLabel(h)}</Tag>
                  <i className="text-gray-900">{h.organism}</i>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-gray-600">
                  {h.specimen && <span className={`rounded border px-1.5 py-px ${specimenTone(h.specimen).tone}`}>{h.specimen}</span>}
                  {h.site && <span>ตำแหน่ง {h.site}</span>}
                  {d && <span className="tabular-nums">· ผลออก {d.s} ({d.ago})</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {contacts.length > 0 && (
        <div className="mt-2 flex items-start gap-1 text-yellow-800">
          <PiWarningBold className="mt-0.5 shrink-0" aria-hidden />
          <span>ผู้ป่วยที่สัมผัส: {contacts.map(c => `${c.name} (${c.bed})`).join(', ')}</span>
        </div>
      )}
      {exposedBy.length > 0 && (
        <div className="mt-2 flex items-start gap-1 text-yellow-800">
          <PiWarningBold className="mt-0.5 shrink-0" aria-hidden />
          <span>อยู่ใกล้ผู้ป่วยเชื้อดื้อยา: {exposedBy.map(c => `${c.name} (${c.bed}) ${c.labels.join(', ')}`).join(' · ')}</span>
        </div>
      )}
    </section>
  );
};

export default function WardMdr3D({ patients, wardName, totalBeds, preset, wardCode }: Props) {
  const { resolved } = useThemeMode();
  const C = PALETTE[resolved === 'dark' ? 'dark' : 'light'];

  const layout: Layout = useMemo(() => buildLayout(patients, totalBeds, preset), [patients, totalBeds, preset]);
  const glassMode = layout.mode === 'glass';
  /* ข้อความที่ความหมายต่างกันระหว่างห้องรวมกับห้องกระจก */
  const T = useMemo(() => glassMode
    ? {
      exposedTag: 'เสี่ยงร่วมห้อง', legendExposed: 'เสี่ยงร่วมห้อง (ห้องกระจกเดียวกัน)', buffer: 'เตียงว่างในห้องที่มีเชื้อ',
      exposedMetric: 'ผู้ป่วยอื่นอยู่ห้องเดียวกับผู้ป่วยเชื้อดื้อยา', criticalMetric: 'กลุ่มต้องแยกที่ยังอยู่ห้องเดียวกับผู้ป่วยอื่น',
      freeMetric: 'เตียงในห้องที่ว่างทั้งห้อง', contact: 'ร่วมห้อง', moveSummary: 'ผู้ป่วยเสี่ยงร่วมห้อง',
    }
    : {
      exposedTag: 'เสี่ยงสัมผัส', legendExposed: 'เสี่ยงสัมผัส (นอนติดกัน)', buffer: 'เตียงว่างกันชน',
      exposedMetric: 'ผู้ป่วยอื่นนอนติดผู้ป่วยเชื้อดื้อยา', criticalMetric: 'กลุ่มต้องแยกที่ยังอยู่ห้องรวม',
      freeMetric: 'เตียงห้องแยกที่ว่าง', contact: 'นอนติด', moveSummary: 'ผู้ป่วยเสี่ยงสัมผัส',
    }, [glassMode]);
  const byKey = useMemo(() => new Map(patients.map(p => [p.key, p])), [patients]);
  const slotById = useMemo(() => new Map(layout.beds.map(b => [b.id, b])), [layout]);
  const roomById = useMemo(() => new Map(layout.rooms.map(r => [r.id, r])), [layout]);

  const [assign, setAssign] = useState<Map<string, string>>(() => new Map(layout.initial));
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'tilt' | 'top'>('tilt');
  const [showNames, setShowNames] = useState(true);

  /* ───── โหมดวิเคราะห์ย้อนหลัง: ดึงไทม์ไลน์เตียงจาก HIS แล้วคำนวณที่นี่ ─────
     กำลังโหลด = ผลที่มียังไม่ใช่ของ (หอ, ช่วงเวลา) ปัจจุบัน — ไม่ต้อง setState ในเอฟเฟกต์ */
  const [mode, setMode] = useState<'now' | 'risk'>('now');
  const [months, setMonths] = useState(24);
  const [riskSel, setRiskSel] = useState<string | null>(null);
  const [risk, setRisk] = useState<{ key: string; data: BedRiskData | null; error: string | null } | null>(null);
  const riskKey = `${wardCode ?? ''}|${months}`;
  const riskLoading = mode === 'risk' && !!wardCode && risk?.key !== riskKey;
  useEffect(() => {
    if (mode !== 'risk' || !wardCode) return;
    let alive = true;
    const key = `${wardCode}|${months}`;
    axios.get('/api/v1/ic/bed-risk', { params: { ward: wardCode, months }, headers: authHeaders() })
      .then(res => res.data?.success
        ? { key, data: res.data.data as BedRiskData, error: null }
        : { key, data: null, error: String(res.data?.message ?? 'ดึงข้อมูลไม่สำเร็จ') })
      .catch(e => ({ key, data: null, error: axios.isAxiosError(e) && e.response?.status === 403 ? 'ไม่มีสิทธิ์ดูข้อมูลงาน IC' : 'ดึงข้อมูลจาก HIS ไม่สำเร็จ ลองใหม่อีกครั้ง' }))
      .then(r => { if (alive) setRisk(r); });
    return () => { alive = false; };
  }, [mode, wardCode, months]);
  const riskData = risk?.key === riskKey ? risk.data : null;
  const riskResult = useMemo(() => (riskData ? analyzeBedRisk(riskData, layout) : null), [riskData, layout]);

  const zones = useMemo(() => computeZones(layout, assign, byKey), [layout, assign, byKey]);
  const baseline = useMemo(() => computeZones(layout, layout.initial, byKey), [layout, byKey]);
  const slotOfKey = useMemo(() => new Map([...assign].map(([s, k]) => [k, s])), [assign]);
  const moves = useMemo(() => {
    const out: { key: string; from: string; to: string }[] = [];
    for (const [slot, key] of layout.initial) {
      const now = slotOfKey.get(key);
      if (now && now !== slot) out.push({ key, from: slotById.get(slot)!.label, to: slotById.get(now)!.label });
    }
    return out;
  }, [layout, slotOfKey, slotById]);

  const placed = useMemo(() => [...assign.values()].map(k => byKey.get(k)!).filter(Boolean), [assign, byKey]);
  const mdrPatients = placed.filter(isMdr).sort((a, b) => Number(isCritical(b)) - Number(isCritical(a)));
  const mdrUnplaced = layout.unplaced.filter(isMdr);

  /* ───── ย้าย/สลับเตียง (จำลอง) ───── */
  const moveTo = useCallback((key: string, target: string) => {
    setAssign(prev => {
      const next = new Map(prev);
      const from = [...prev].find(([, k]) => k === key)?.[0];
      const other = prev.get(target);
      if (!from || from === target) return prev;
      next.delete(from);
      if (other) next.set(from, other);
      next.set(target, key);
      return next;
    });
  }, []);

  const onSlot = useCallback((slot: string) => {
    if (mode === 'risk') { setRiskSel(s => (s === slot ? null : slot)); return; }
    const occupant = assign.get(slot) ?? null;
    if (!selected) { if (occupant) setSelected(occupant); return; }
    if (occupant === selected) { setSelected(null); return; }
    moveTo(selected, slot);
    setSelected(null);
  }, [assign, selected, moveTo, mode]);

  /* ───── three.js: ฉากคงที่ (พื้น ผนัง เตียง) สร้างใหม่เมื่อผังหรือธีมเปลี่ยน ───── */
  const hostRef = useRef<HTMLDivElement>(null);
  const three = useRef<{
    camera: THREE.PerspectiveCamera; controls: OrbitControls; dynamic: THREE.Group;
    mattress: Map<string, THREE.MeshStandardMaterial>; pulse: THREE.MeshBasicMaterial[]; bob: THREE.Object3D[];
    pickables: THREE.Object3D[];
  } | null>(null);
  const onSlotRef = useRef(onSlot);
  useEffect(() => { onSlotRef.current = onSlot; }, [onSlot]);

  const cx = extentX(layout).mid;
  /* กล้องเล็งกลางฉาก รวมเคาน์เตอร์พยาบาลด้วย · ห้องกระจกลึกกว่าห้องรวม จึงถอยกล้องตามความลึก */
  const camPose = useCallback((v: 'tilt' | 'top') => {
    const { mid, span: sx } = extentX(layout);
    const [zMin, zMax] = layout.zRange;
    const depth = zMax - zMin, zc = (zMin + zMax) / 2;
    /* มุมบน: กล้อง fov 40° เห็นกว้าง ≈ 0.73 × ความสูง × สัดส่วนจอ — ต้องสูง ≈ 1.4 × ความลึก และ ≈ 1.1 × ความกว้าง (จอกว้าง ~1.25:1) */
    const topY = Math.max(sx * 1.1, depth * 1.45, 10) + 2;
    const span = Math.max(sx, depth * 0.9, 10);
    return v === 'top'
      ? { pos: new THREE.Vector3(mid, topY, zc + 0.01), target: new THREE.Vector3(mid, 0, zc) }
      : { pos: new THREE.Vector3(mid - span * 0.12, span * 0.62 + 5, zMax + span * 0.6 + 4), target: new THREE.Vector3(mid, 0, zc + 0.6) };
  }, [layout]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const w = host.clientWidth || 800, h = host.clientHeight || 500;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);

    const labels = new CSS2DRenderer();
    labels.setSize(w, h);
    Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(C.bg);
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 500);
    const pose = camPose('tilt');
    camera.position.copy(pose.pos);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(pose.target);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 4;
    controls.maxDistance = Math.max(layout.width, 10) * 3;

    scene.add(new THREE.HemisphereLight(0xffffff, resolved === 'dark' ? 0x223044 : 0xcbd5e1, resolved === 'dark' ? 1.4 : 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, resolved === 'dark' ? 1.1 : 1.4);
    sun.position.set(cx - 6, 14, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -layout.width; sc.right = layout.width; sc.top = 12; sc.bottom = -12;
    sun.target.position.set(cx, 0, 0);
    scene.add(sun, sun.target);

    const stat = new THREE.Group();
    scene.add(stat);
    const { mattress, pickables } = buildStatic(stat, layout, C);

    const dynamic = new THREE.Group();
    scene.add(dynamic);
    three.current = { camera, controls, dynamic, mattress, pulse: [], bob: [], pickables };

    /* คลิก = เลือกผู้ป่วย / เลือกเตียงปลายทาง · ลากเพื่อหมุนกล้องไม่นับเป็นคลิก */
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const cur = three.current;
      const hits = ray.intersectObjects([...(cur?.pickables ?? []), ...(cur?.dynamic.children ?? [])], true);
      const hit = hits.find(h => h.object.userData.slot);
      return (hit?.object.userData.slot as string | undefined) ?? null;
    };
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const s = pick(e);
      if (s) onSlotRef.current(s);
    };
    const onMove = (e: PointerEvent) => { renderer.domElement.style.cursor = pick(e) ? 'pointer' : 'grab'; };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMove);

    const ro = new ResizeObserver(() => {
      const W = host.clientWidth, H = host.clientHeight;
      if (!W || !H) return;
      renderer.setSize(W, H);
      labels.setSize(W, H);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    });
    ro.observe(host);

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      const cur = three.current;
      if (cur && !reduce) {
        for (const m of cur.pulse) m.opacity = (m.userData.base as number) * (0.65 + 0.35 * Math.sin(t * 2.4));
        for (const o of cur.bob) o.position.y = (o.userData.y as number) + 0.08 + 0.05 * Math.sin(t * 4);
      }
      controls.update();
      renderer.render(scene, camera);
      labels.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      controls.dispose();
      disposeTree(scene);
      renderer.dispose();
      host.removeChild(renderer.domElement);
      host.removeChild(labels.domElement);
      three.current = null;
    };
  }, [layout, resolved, C, camPose, cx]);

  /* กล้อง: มุมเอียง / มุมบน */
  useEffect(() => {
    const cur = three.current;
    if (!cur) return;
    const pose = camPose(view);
    cur.camera.position.copy(pose.pos);
    cur.controls.target.copy(pose.target);
  }, [view, camPose, layout, resolved]);

  /* ───── ฉากที่เปลี่ยนตามการจัดเตียง: ผู้ป่วย โซน ป้ายชื่อ ───── */
  useEffect(() => {
    const cur = three.current;
    if (!cur) return;
    const g = cur.dynamic;
    /* ถอด CSS2DObject ทีละตัว — ตัวมันลบ <div> ออกจาก DOM เองเมื่อถูก remove */
    for (const child of [...g.children]) g.remove(child);
    disposeTree(g);
    cur.pulse = [];
    cur.bob = [];

    const disc = (x: number, z: number, r: number, color: string, base: number) => {
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: base, depthWrite: false });
      m.userData.base = base;
      const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48), m);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, 0.02, z);
      g.add(d);
      cur.pulse.push(m);
    };

    /* ───── โหมดวิเคราะห์ย้อนหลัง: ห้องย้อมสีตามความเสี่ยง + แท่งที่ปลายเตียง (สูง = อัตราได้รับเชื้อ) ───── */
    if (mode === 'risk') {
      for (const m of cur.mattress.values()) m.color.set(C.mattress);
      if (!riskResult) return;
      const rateMax = Math.max(20, ...riskResult.beds.map(b => b.rate ?? 0));
      for (const room of layout.rooms) {
        const st = riskResult.rooms.find(r => r.key === room.id);
        if (!st) continue;
        const col = riskColor(st.smoothRR);
        const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false });
        const p = new THREE.Mesh(new THREE.PlaneGeometry(room.x1 - room.x0 - 0.16, room.z1 - room.z0 - 0.16), m);
        p.rotation.x = -Math.PI / 2;
        p.position.set((room.x0 + room.x1) / 2, 0.015, (room.z0 + room.z1) / 2);
        g.add(p);
        if (st.vsRest.signif) {
          const edge = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.PlaneGeometry(room.x1 - room.x0 - 0.16, room.z1 - room.z0 - 0.16)),
            new THREE.LineBasicMaterial({ color: st.vsRest.signif === 'high' ? '#dc2626' : '#0d9488' }),
          );
          edge.rotation.x = -Math.PI / 2;
          edge.position.copy(p.position).setY(0.03);
          g.add(edge);
        }
        const rl = label(`×${st.smoothRR === null ? '–' : st.smoothRR.toFixed(2)} ของหอ${st.vsRest.signif === 'high' ? ' · สูงกว่าหอ*' : st.vsRest.signif === 'low' ? ' · ต่ำกว่าหอ*' : ''}`,
          `px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap shadow ${st.vsRest.signif === 'high' ? 'bg-red-600 text-white' : 'bg-white text-slate-800'}`);
        rl.position.set((room.x0 + room.x1) / 2, 0.2, room.side === 0 ? room.z1 + 0.35 : room.z0 - 0.35);
        g.add(rl);
      }
      for (const b of layout.beds) {
        const st = riskResult.beds.find(x => x.slotId === b.id);
        if (!st) continue;
        const col = riskColor(st.smoothRR);
        const h = 0.12 + ((st.rate ?? 0) / rateMax) * 2.4;
        const fx = b.x - b.head.x * (GEO.BED_L / 2 + 0.45), fz = b.z - b.head.z * (GEO.BED_L / 2 + 0.45);
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, emissive: col, emissiveIntensity: st.vsRest.signif === 'high' ? 0.35 : 0.08 });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, h, 0.42), mat);
        bar.position.set(fx, h / 2, fz);
        bar.castShadow = true;
        bar.userData.slot = b.id;
        g.add(bar);
        if (riskSel === b.id) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40), new THREE.MeshBasicMaterial({ color: C.selected, side: THREE.DoubleSide }));
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(b.x, 0.03, b.z);
          g.add(ring);
        }
        const bl = label(`${esc(b.label)} · ${st.rate === null ? 'ไม่มีข้อมูล' : `${st.rate.toFixed(0)}/1,000`} · ${st.acq} ราย${st.vsRest.signif === 'high' ? ' ★' : ''}`,
          `px-1.5 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap shadow ${riskSel === b.id ? 'bg-blue-600 text-white' : st.vsRest.signif === 'high' ? 'bg-red-600 text-white' : 'bg-white text-slate-800'}`);
        bl.position.set(fx, h + 0.35, fz);
        g.add(bl);
      }
      return;
    }

    /* โซน cohort: ห้องกระจกที่มีแต่ผู้ป่วยเชื้อดื้อยา = ทั้งห้อง · นอกนั้นกรอบพื้นครอบเตียงที่อยู่ด้วยกัน */
    for (const co of zones.cohorts) {
      const sl = co.slots.map(s => slotById.get(s)!);
      const room = roomById.get(co.roomId)!;
      const inset = 0.08;
      const [x0, x1, z0, z1] = co.wholeRoom
        ? [room.x0 + inset, room.x1 - inset, room.z0 + inset, room.z1 - inset]
        : [
          Math.min(...sl.map(s => s.x - footprint(s, 0.3).hx)), Math.max(...sl.map(s => s.x + footprint(s, 0.3).hx)),
          Math.min(...sl.map(s => s.z - footprint(s, 0.3).hz)), Math.max(...sl.map(s => s.z + footprint(s, 0.3).hz)),
        ];
      const m = new THREE.MeshBasicMaterial({ color: C.cohort, transparent: true, opacity: 0.12, depthWrite: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m);
      p.rotation.x = -Math.PI / 2;
      p.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2);
      g.add(p);
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(x1 - x0, z1 - z0)),
        new THREE.LineBasicMaterial({ color: C.cohort }),
      );
      edge.rotation.x = -Math.PI / 2;
      edge.position.copy(p.position).setY(0.03);
      g.add(edge);
      const cl = label(co.wholeRoom ? `ห้อง cohort · ${co.slots.length} คน` : `โซน cohort · ${co.slots.length} เตียง`,
        'px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap bg-red-600 text-white');
      /* ป้ายไว้ฝั่งทางเดิน จะไม่ทับผนังหลัง */
      const towardCorridor = sl.every(s => s.row === 1) ? z0 - 0.2 : sl.every(s => s.row === 0) ? z1 + 0.2 : z1 + 0.2;
      cl.position.set((x0 + x1) / 2, 0.2, towardCorridor);
      g.add(cl);
    }

    /* สีฟูก: เตียงว่างติดผู้ป่วยเชื้อดื้อยา = ควรเว้นว่าง · เตียงผู้ป่วยเสี่ยงสัมผัส = เหลือง */
    for (const [id, m] of cur.mattress) {
      const k = assign.get(id);
      m.color.set(zones.bufferSlots.has(id) ? C.buffer : k && zones.exposedPatients.has(k) ? C.exposedBed : C.mattress);
    }

    for (const [slot, key] of assign) {
      const b = slotById.get(slot);
      const p = byKey.get(key);
      if (!b || !p) continue;
      const mdr = isMdr(p), crit = isCritical(p), exposed = zones.exposedPatients.has(key), sel = selected === key;
      const color = sel ? C.selected : crit ? C.critical : mdr ? C.mdr : exposed ? C.exposed : C.patient;
      if (mdr) disc(b.x, b.z, crit ? 1.35 : 1.15, crit ? C.critical : C.mdr, crit ? 0.3 : 0.22);

      /* ผู้ป่วยนอนบนเตียง: ลำตัว (แคปซูล) + ศีรษะทางหัวเตียง (พิกัดของเตียง หัวทาง -z แล้วหมุนตามเตียง) */
      const body = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: sel ? C.selected : '#000000', emissiveIntensity: sel ? 0.35 : 0 });
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.9, 6, 16), mat);
      torso.rotation.x = Math.PI / 2;
      torso.position.set(0, 0, 0.15);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), mat);
      head.position.set(0, 0.02, -0.68);
      for (const o of [torso, head]) { o.castShadow = true; o.userData.slot = slot; body.add(o); }
      body.position.set(b.x, 0.78, b.z);
      body.rotation.y = headAngle(b);
      body.userData.y = 0.78;
      g.add(body);
      if (sel) cur.bob.push(body);

      const tags = mdr
        ? labelsOf(p).map(gr => `<span class="rounded px-1 ${crit ? 'bg-red-600' : 'bg-orange-500'} text-white">${esc(gr)} ${esc(sourcesOf(p, gr).join(','))}</span>`).join('')
        : exposed ? `<span class="rounded px-1 bg-yellow-400 text-yellow-950">${T.exposedTag}</span>` : '';
      if (showNames || mdr || exposed || sel) {
        /* ชื่อ-สกุลบรรทัดแรก ป้ายเชื้อ/เสี่ยงบรรทัดสอง — ป้ายแคบลง ไม่ทับเตียงข้าง ๆ */
        const [first, ...rest] = displayName(p.name).split(' ');
        const nameHtml = showNames || sel
          ? `<div>${esc(first)}</div>${rest.length ? `<div class="font-normal">${esc(rest.join(' '))}</div>` : ''}`
          : '';
        const tagHtml = tags ? `<div class="mt-0.5 flex justify-center gap-1">${tags}</div>` : '';
        const nl = label(`${nameHtml}${tagHtml}`,
          `px-1.5 py-0.5 rounded-md text-[11px] leading-tight font-semibold whitespace-nowrap text-center shadow ${sel ? 'bg-blue-600 text-white' : 'bg-white text-slate-800'}`);
        /* เตียงเลขคู่/คี่สลับความสูงป้าย ชื่อ-สกุลยาวจะได้ไม่ทับป้ายเตียงข้าง ๆ */
        nl.position.set(b.x, 1.55 + (b.col % 2 ? 0.6 : 0), b.z);
        g.add(nl);
      }
    }

    /* เป้าหมายที่ย้ายได้: เมื่อเลือกผู้ป่วยแล้ว แสดงกรอบฟ้าบนพื้นทุกเตียงอื่น */
    if (selected) {
      for (const b of layout.beds) {
        if (assign.get(b.id) === selected) continue;
        const m = new THREE.MeshBasicMaterial({ color: C.selected, transparent: true, opacity: 0.16, depthWrite: false });
        const f = footprint(b, 0.15);
        const p = new THREE.Mesh(new THREE.PlaneGeometry(GEO.BED_W + 0.3, GEO.BED_L + 0.3), m);
        p.rotation.set(-Math.PI / 2, 0, f.hx > f.hz ? Math.PI / 2 : 0);
        p.position.set(b.x, 0.025, b.z);
        g.add(p);
      }
    }
  }, [assign, zones, selected, showNames, byKey, slotById, roomById, layout, C, resolved, T, mode, riskResult, riskSel]);

  /* Esc = ยกเลิกการเลือก */
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const selP = selected ? byKey.get(selected) : null;
  const selSlot = selected ? slotOfKey.get(selected) : undefined;
  const bedLabel = (slot?: string) => (slot ? slotById.get(slot)?.label ?? '-' : '-');
  const delta = zones.exposedPatients.size - baseline.exposedPatients.size;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row">
      {/* ฉาก 3D */}
      <div className="relative min-h-[55vh] flex-1 overflow-hidden rounded-xl border border-gray-200 lg:min-h-0">
        <div ref={hostRef} className="absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <span className="pointer-events-auto"><Segmented size="small" value={mode} onChange={v => { setMode(v as 'now' | 'risk'); setSelected(null); setRiskSel(null); }}
            options={[{ label: 'ผังปัจจุบัน', value: 'now' }, { label: 'วิเคราะห์ย้อนหลัง', value: 'risk', disabled: !wardCode }]} /></span>
          <span className="pointer-events-auto"><Segmented size="small" value={view} onChange={v => setView(v as 'tilt' | 'top')}
            options={[{ label: 'มุมเอียง', value: 'tilt' }, { label: 'มุมบน', value: 'top' }]} /></span>
          {mode === 'now' && (
            <span className="pointer-events-auto flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-xs text-gray-700 shadow-sm">
              <Switch size="small" checked={showNames} onChange={setShowNames} aria-label="แสดงชื่อผู้ป่วย" /> ชื่อผู้ป่วย
            </span>
          )}
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white px-3 py-2 text-[11px] text-gray-700 shadow-sm">
          {mode === 'risk' ? (
            <>
              <span className="font-semibold">อัตราได้รับเชื้อเทียบค่าเฉลี่ยหอ (×, ปรับให้นิ่ง):</span>
              {RISK_STEPS.map(st => <span key={st.label} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-4 rounded-sm" style={{ background: st.color }} />{st.label}</span>)}
              <span>· แท่งสูง = อัตราต่อ 1,000 วัน · ★/* = สูงกว่าหออย่างมีนัยสำคัญ</span>
            </>
          ) : [
            [C.critical, 'เชื้อดื้อยากลุ่มต้องแยก (CRE/CRAB/CRPA/VRE)'], [C.mdr, 'เชื้อดื้อยากลุ่มอื่น'], [C.exposed, T.legendExposed],
            [C.patient, 'ผู้ป่วยอื่น'], [C.buffer, T.buffer], [C.selected, 'เลือกอยู่'],
          ].map(([c, t]) => <span key={t} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />{t}</span>)}
        </div>
        {mode === 'now' && selP && selSlot && (
          <div className="absolute right-3 top-3 max-w-xs rounded-lg bg-blue-600 px-3 py-2 text-xs text-white shadow-lg" role="status">
            <b>{selP.name}</b> เตียง {bedLabel(selSlot)} — แตะเตียงปลายทางเพื่อย้าย (มีคนอยู่ = สลับ) · Esc ยกเลิก
          </div>
        )}
      </div>

      {/* แผงข้อมูล + ควบคุมการจำลอง */}
      <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto lg:w-96" aria-label={`สรุปผังเชื้อดื้อยา ${wardName}`}>
        {mode === 'risk' ? (
          <BedRiskPanel loading={riskLoading} error={risk?.key === riskKey ? risk.error : null} data={riskData} result={riskResult}
            months={months} onMonths={m => { setMonths(m); setRiskSel(null); }} layout={layout} selSlot={riskSel} onSelect={setRiskSel} />
        ) : (<>
        {selP && (
          <PatientMdrCard p={selP} bed={selSlot ? bedLabel(selSlot) : `${selP.bedno || 'ว่าง'} (นอกผัง)`}
            room={(() => { const r = selSlot ? roomById.get(slotById.get(selSlot)?.roomId ?? '') : undefined; return r && r.kind !== 'bay' ? r.label.replace(/\s*\(.*\)$/, '') : undefined; })()}
            contacts={zones.exposures.filter(e => e.mdrSlot === selSlot).map(e => ({ name: byKey.get(e.patientKey)?.name ?? '-', bed: bedLabel(e.slot) }))}
            exposedBy={zones.exposures.filter(e => e.patientKey === selP.key).map(e => {
              const q = byKey.get(assign.get(e.mdrSlot) ?? '');
              return { name: q?.name ?? '-', bed: bedLabel(e.mdrSlot), labels: labelsOf(q) };
            })}
            onClose={() => setSelected(null)} />
        )}
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <b>โหมดจำลอง</b> — ย้ายเตียงในหน้านี้ไม่บันทึกลงระบบ ใช้วางแผนร่วมกับทีม IC
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Metric value={mdrPatients.length + mdrUnplaced.length} label={`ผู้ป่วยเชื้อดื้อยา (ต้องแยก ${mdrPatients.filter(isCritical).length + mdrUnplaced.filter(isCritical).length})`} tone="text-red-600" />
          <Metric value={zones.exposedPatients.size} base={baseline.exposedPatients.size} label={T.exposedMetric} tone={zones.exposedPatients.size ? 'text-yellow-600' : 'text-emerald-600'} />
          <Metric value={zones.criticalShared.length} base={baseline.criticalShared.length} label={T.criticalMetric} tone={zones.criticalShared.length ? 'text-red-600' : 'text-emerald-600'} />
          <Metric value={zones.freeIsolation.length} label={T.freeMetric} tone="text-blue-600" />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button icon={<PiMagicWandBold />} disabled={!mdrPatients.length}
            onClick={() => { setAssign(suggestCohort(layout, assign, byKey)); setSelected(null); }}>จัด cohort ให้ดู</Button>
          <Button icon={<PiArrowCounterClockwiseBold />} disabled={!moves.length}
            onClick={() => { setAssign(new Map(layout.initial)); setSelected(null); }}>คืนตำแหน่งจริง</Button>
        </div>

        {moves.length > 0 && (
          <section className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
            <div className="mb-1 font-semibold text-blue-900">
              ย้ายจำลอง {moves.length} คน · {T.moveSummary} {baseline.exposedPatients.size} → {zones.exposedPatients.size}
              {delta < 0 && <span className="ml-1 text-emerald-700">(ลดลง {-delta})</span>}
              {delta > 0 && <span className="ml-1 text-red-600">(เพิ่มขึ้น {delta})</span>}
            </div>
            <ul className="m-0 list-none space-y-0.5 p-0 text-blue-900">
              {moves.map(m => <li key={m.key}>{byKey.get(m.key)?.name} · {m.from} → <b>{m.to}</b></li>)}
            </ul>
          </section>
        )}

        <section>
          <h3 className="m-0 mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-gray-900"><PiVirusBold className="text-red-600" aria-hidden /> ผู้ป่วยเชื้อดื้อยา</h3>
          {mdrPatients.length + mdrUnplaced.length === 0 && <div className="text-xs text-gray-500">ไม่มีผู้ป่วยที่พบเชื้อดื้อยาใน 90 วัน</div>}
          <ul className="m-0 list-none space-y-1.5 p-0">
            {mdrPatients.map(p => {
              const slot = slotOfKey.get(p.key)!;
              const near = zones.exposures.filter(e => e.mdrSlot === slot).map(e => byKey.get(e.patientKey));
              const room = roomById.get(slotById.get(slot)!.roomId);
              return (
                <li key={p.key}>
                  <button type="button" onClick={() => setSelected(s => (s === p.key ? null : p.key))} aria-pressed={selected === p.key}
                    className={`w-full cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${selected === p.key ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-red-300'}`}>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 font-bold tabular-nums text-slate-700">{bedLabel(slot)}</span>
                      <b className="truncate text-gray-900">{p.name}</b>
                      {room?.kind === 'isolation' && <Tag color="blue" className="m-0! ml-auto! text-[10px]!"><PiDoorOpenBold className="inline" /> ห้องแยก</Tag>}
                      {room?.kind === 'glass' && <Tag color={zones.cohorts.some(c => c.roomId === room.id && c.wholeRoom) ? 'red' : 'cyan'} className="m-0! ml-auto! text-[10px]!">{room.label.replace(/\s*\(.*\)$/, '')}</Tag>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {labelsOf(p).map(gr => <Tag key={gr} color={colorOfResistance(gr)} className="m-0! text-[10px]!">{gr} · {sourcesOf(p, gr).join(', ')}</Tag>)}
                    </div>
                    {near.length > 0 && (
                      <div className="mt-1 flex items-center gap-1 text-yellow-700">
                        <PiWarningBold aria-hidden /> {T.contact}: {near.map(q => `${q!.name} (${bedLabel(slotOfKey.get(q!.key))})`).join(', ')}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
            {mdrUnplaced.map(p => (
              <li key={p.key}>
                <button type="button" onClick={() => setSelected(s => (s === p.key ? null : p.key))} aria-pressed={selected === p.key}
                  className={`w-full cursor-pointer rounded-lg border border-dashed px-2.5 py-1.5 text-left text-xs text-gray-600 ${selected === p.key ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-white hover:border-red-300'}`}>
                  <b className="text-gray-900">{p.name}</b> · ไม่มีเลขเตียงที่วางในผังได้ ({p.bedno || 'ว่าง'}) · {labelsOf(p).join(' · ')}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* ย้ายจากรายการ (ใช้แทนการแตะในฉาก เช่น คีย์บอร์ด/โปรแกรมอ่านหน้าจอ) */}
        {selP && selSlot && (
          <section className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
            <label className="mb-1 block font-semibold text-gray-700" htmlFor="mdr-move-target">ย้าย {selP.name} ไปเตียง</label>
            <Select id="mdr-move-target" className="w-full!" showSearch placeholder="เลือกเตียงปลายทาง" optionFilterProp="label"
              onChange={(v: string) => { moveTo(selP.key, v); setSelected(null); }}
              options={layout.beds.filter(b => b.id !== selSlot).map(b => {
                const occ = byKey.get(assign.get(b.id) ?? '');
                const room = roomById.get(b.roomId);
                const where = room?.kind === 'isolation' ? ' (ห้องแยก)' : room?.kind === 'glass' ? ` (${room.label.replace(/\s*\(.*\)$/, '')})` : '';
                return { value: b.id, label: `${b.label}${where} — ${occ ? `สลับกับ ${occ.name}` : 'ว่าง'}` };
              })} />
          </section>
        )}

        <div className="flex gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
          <PiInfoBold className="mt-0.5 shrink-0" aria-hidden />
          {glassMode ? (
            <span>
              ผังห้องกระจก ห้องละ {preset?.bedsPerRoom ?? 4} เตียง ล้อมเคาน์เตอร์ central monitor (เรียงเลขเตียงเข้าห้องตามลำดับ)
              · ห้องกระจกใช้อากาศ พื้นที่ และพยาบาลร่วมกัน จึงนับผู้ป่วยทุกคนในห้องเดียวกับผู้ป่วยเชื้อดื้อยาเป็น &quot;เสี่ยงร่วมห้อง&quot;
              · ข้อมูลเชื้อจากผลเพาะเชื้อใน HIS 90 วัน · ลากเพื่อหมุนมุมมอง เลื่อนล้อเพื่อซูม
            </span>
          ) : (
            <span>
              ผังเตียงจัดอัตโนมัติจากเลขเตียง (ชื่อนำหน้าเดียวกัน = ห้องเดียวกัน · ห้อง 1–2 เตียง = ห้องแยก) อาจไม่ตรงผังจริงของหอ
              · &quot;เสี่ยงสัมผัส&quot; = นอนเตียงข้างกันในแถวเดียวกัน · ข้อมูลเชื้อจากผลเพาะเชื้อใน HIS 90 วัน
              · ลากเพื่อหมุนมุมมอง เลื่อนล้อเพื่อซูม
            </span>
          )}
        </div>
        </>)}
      </aside>
    </div>
  );
}
