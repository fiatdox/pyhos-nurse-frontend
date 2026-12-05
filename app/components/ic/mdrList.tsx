'use client';

/*
  ชิ้นส่วนร่วมของหน้ารายชื่อผู้ป่วยที่มีผลเชื้อดื้อยา (/ic/ipd, /ic/opd)
  ให้สองหน้าหน้าตาและความหมายตรงกัน: การแตกป้ายกลุ่มดื้อยา การ์ดสรุป ชิปกลุ่มเชื้อ ป้ายสิ่งส่งตรวจ
*/
import React from 'react';
import { Tooltip } from 'antd';
import dayjs from 'dayjs';
import { NO_SPECIMEN, sourceOf, specimenTone } from './specimen';

/** ลำดับความด่วนเดียวกับงาน IC อื่น (icAnalyticsController / resistance.ts) */
export const GROUPS = ['CRE', 'CRAB', 'CRPA', 'VRE', 'MRSA', 'ESCR', 'MDR'] as const;
export type Group = (typeof GROUPS)[number] | 'OTHER';
/** กลุ่มที่ต้องแยกผู้ป่วยทันที */
export const CRITICAL: Group[] = ['CRE', 'CRAB', 'CRPA', 'VRE'];
export const groupRank = (g: Group) => (g === 'OTHER' ? 99 : GROUPS.indexOf(g));

/** "Acinetobacter baumannii (CRAB,MDR)" → organism + ป้ายเต็ม + กลุ่มที่ด่วนที่สุด + ทุกกลุ่มในป้าย (ใช้กรอง) */
export const parseResult = (raw: string) => {
  const m = raw.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  const organism = (m ? m[1] : raw).trim() || 'ไม่ระบุเชื้อ';
  const label = m ? m[2].split(',').map(x => x.trim()).filter(Boolean).join(',') : '';
  const up = (label || raw).toUpperCase();
  const tokens = up.split(/[^A-Z]+/);
  const tags: Group[] = GROUPS.filter(g => tokens.includes(g));
  const group: Group = tags[0] ?? GROUPS.find(g => up.includes(g)) ?? 'OTHER';
  return { organism, label: label || group, group, tags: tags.length ? tags : [group] };
};

/** วันที่แบบ พ.ศ. ย่อ dd/mm/yy */
export const beShort = (date: string | null | undefined) => {
  if (!date) return '-';
  const d = dayjs(date);
  return d.isValid() ? `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)}` : '-';
};

/** ข้อมูลขั้นต่ำของผลหนึ่งรายการที่ชิ้นส่วนร่วมต้องใช้ */
export interface MdrHitBase {
  group: Group;
  tags: Group[];
  label: string;
  organism: string;
  date: string | null;
  labNo: string | null;
  specimen: string;
  source: string;
}

/** นับจำนวนผู้ป่วยต่อกลุ่มเชื้อ (ผล "CRAB,MDR" นับทั้ง CRAB และ MDR) */
export const countGroups = (rows: { hits: MdrHitBase[] }[]) => {
  const g = new Map<Group, number>();
  for (const r of rows) for (const k of new Set(r.hits.flatMap(h => h.tags))) g.set(k, (g.get(k) ?? 0) + 1);
  return [...GROUPS, 'OTHER' as const].filter(k => g.has(k)).map(k => ({ key: k, n: g.get(k)! }));
};

/** นับจำนวนผู้ป่วยต่อสิ่งส่งตรวจแบบย่อ */
export const countSpecimens = (rows: { hits: MdrHitBase[] }[]) => {
  const m = new Map<string, number>();
  for (const r of rows) for (const src of new Set(r.hits.map(h => h.source))) m.set(src, (m.get(src) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/** ผลตรงตัวกรองกลุ่มเชื้อ + สิ่งส่งตรวจในผลเดียวกัน (MDR + Urine = ผล MDR ที่มาจาก Urine) */
export const hitMatches = (h: MdrHitBase, group: Group | 'all', specimen?: string) =>
  (group === 'all' || h.tags.includes(group)) && (!specimen || h.source === specimen);

/** สถิติต่อค่าในตัวเลือก: จำนวนราย + จำนวนที่ต้องแยก */
export type CountStats = [string, { n: number; crit: number }][];
export const countBy = <T extends { critical: boolean }>(rows: T[], keyOf: (r: T) => string | null | undefined, sort: 'name' | 'count' = 'name'): CountStats => {
  const m = new Map<string, { n: number; crit: number }>();
  for (const r of rows) {
    const k = keyOf(r);
    if (!k) continue;
    const s = m.get(k) ?? { n: 0, crit: 0 };
    s.n++; if (r.critical) s.crit++;
    m.set(k, s);
  }
  return [...m.entries()].sort((a, b) => (sort === 'count' ? b[1].n - a[1].n : 0) || a[0].localeCompare(b[0], 'th'));
};

/** แถวในรายการตัวเลือก: ชื่อ + "5 ราย · ต้องแยก 2" */
export const countOptionRender = (stats: CountStats) => {
  const OptionRow = (o: { value?: string | number | null; label?: React.ReactNode }) => {
    const s = stats.find(([n]) => n === o.value)?.[1];
    return (
      <span className="flex items-center justify-between gap-2">
        <span className="truncate">{o.label}</span>
        <span className="shrink-0 text-xs text-gray-500 tabular-nums">
          {s?.n} ราย{s?.crit ? <b className="text-red-600"> · ต้องแยก {s.crit}</b> : null}
        </span>
      </span>
    );
  };
  return OptionRow;
};

/** แถวในรายการสิ่งส่งตรวจ: จุดสี + ชื่อ + จำนวนราย */
export const specimenOptionRender = (stats: [string, number][]) => {
  const SpecimenRow = (o: { value?: string | number | null; label?: React.ReactNode }) => (
    <span className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-1.5">
        <i className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${specimenTone(String(o.value)).dot}`} aria-hidden />
        <span className="truncate">{o.label}</span>
      </span>
      <span className="shrink-0 text-xs text-gray-500 tabular-nums">{stats.find(([n]) => n === o.value)?.[1]} ราย</span>
    </span>
  );
  return SpecimenRow;
};

export interface StatTileDef<K extends string> { key: K; label: string; value: number; icon: React.ReactNode; tone: string; hint: string }

/** การ์ดสรุปด้านบน กดเพื่อกรอง (กดซ้ำ = ทั้งหมด) */
export function StatTiles<K extends string>({ tiles, active, onToggle, pending }: {
  tiles: StatTileDef<K>[]; active: K; onToggle: (k: K) => void; pending?: boolean;
}) {
  return (
    <div className="mb-4 grid grid-cols-2 xl:grid-cols-4 gap-3">
      {tiles.map((t, i) => {
        const on = i > 0 && active === t.key;
        return (
          <Tooltip key={t.key} title={t.hint}>
            <button type="button" aria-pressed={on} onClick={() => onToggle(t.key)}
              className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition-colors cursor-pointer ${on ? 'border-teal-600 ring-1 ring-teal-600' : 'border-gray-200 hover:border-teal-300'}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl ${t.tone}`} aria-hidden>{t.icon}</span>
              <span className="min-w-0">
                <span className="block text-2xl font-bold leading-tight tabular-nums text-gray-900">{pending ? '–' : t.value}</span>
                <span className="line-clamp-2 text-xs leading-snug text-gray-500">{t.label}</span>
              </span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** ชิปกรองกลุ่มเชื้อ — กลุ่มที่ต้องแยกมีจุดแดง */
export function GroupChips({ total, groups, value, onChange }: {
  total: number; groups: { key: Group; n: number }[]; value: Group | 'all'; onChange: (g: Group | 'all') => void;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="กรองตามกลุ่มเชื้อดื้อยา">
      <span className="mr-1 text-xs text-gray-500">กลุ่มเชื้อ:</span>
      {[{ key: 'all' as const, n: total }, ...groups].map(g => {
        const on = value === g.key;
        const crit = g.key !== 'all' && CRITICAL.includes(g.key);
        return (
          <button key={g.key} type="button" aria-pressed={on} onClick={() => onChange(on && g.key !== 'all' ? 'all' : g.key)}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-teal-400'}`}>
            {crit && <i className={`inline-block h-2 w-2 rounded-full ${on ? 'bg-white' : 'bg-red-600'}`} aria-hidden />}
            {g.key === 'all' ? 'ทั้งหมด' : g.key}
            <span className={`tabular-nums font-normal ${on ? 'text-white/85' : 'text-gray-500'}`}>{g.n}</span>
          </button>
        );
      })}
    </div>
  );
}

/** สิ่งส่งตรวจทุกชนิดของผู้ป่วยหนึ่งราย (ไม่ซ้ำ) — ตัวที่ตรงตัวกรองมีกรอบเน้น */
export function SpecimenTags({ hits, selected }: { hits: MdrHitBase[]; selected?: string }) {
  const list = [...new Set(hits.map(h => h.specimen || NO_SPECIMEN))];
  return (
    <div className="flex flex-col items-start gap-1">
      {list.map(sp => {
        const on = !!selected && sourceOf(sp === NO_SPECIMEN ? '' : sp) === selected;
        return <span key={sp} className={`rounded border px-1.5 py-px text-xs ${specimenTone(sp).tone} ${on ? 'font-semibold ring-2 ring-teal-600' : ''}`}>{sp}</span>;
      })}
    </div>
  );
}

/** คลาสตาราง: หัวตารางเทาอ่อน เนื้อชิดบน แถวที่ต้องแยกมีแถบแดงซ้าย (rowClassName = 'ic-crit') */
export const MDR_TABLE_CLASS = '[&_.ant-table-thead_.ant-table-cell]:bg-slate-100! [&_.ant-table-thead_.ant-table-cell]:text-gray-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-tbody_.ant-table-cell]:align-top! [&_.ic-crit>td:first-child]:shadow-[inset_3px_0_0_#dc2626]';
