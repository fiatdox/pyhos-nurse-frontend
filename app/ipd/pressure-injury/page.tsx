'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Segmented, Select, Table, Tabs, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { PiArrowSquareOutBold, PiInfoBold } from 'react-icons/pi';
import Navbar from '../../components/Navbar';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { useThemeMode } from '../../lib/theme';
import { STATUS, Kpi, Section, useChart, baseText, grid, axisLine, nf, type Status } from '../../lib/dashboardKit';
import { ALERTS, ALERT_ORDER, type AlertLevel, bradenItems, BRADEN_KEYS, piStageLabel, patientTypeLabel } from '../nursing-records/components/bradenData';

/*
  Dashboard แผลกดทับ (Braden Scale) — วิเคราะห์เชิงลึก อ่านอย่างเดียว
  ตัวเลขทุกตัวคิดที่เซิร์ฟเวอร์ (POST /nursing-records/pressure-injury · pressureInjuryController) หน้านี้แค่วาด
  ระดับ Alert/สี/รอบประเมินซ้ำ ใช้ชุดเดียวกับแบบประเมิน Braden (bradenData.ts)
  แผลเกิดในโรงพยาบาล (HAPI) = พบครั้งแรกหลังรับเข้าโรงพยาบาลเกิน 24 ชม. · มีมาก่อนรับ (POA) = พบภายใน 24 ชม.
*/

const { Title, Text } = Typography;

interface Rate { done: number; due: number; pct: number | null }
interface Tally {
  stays: number; patients: number; patient_days: number; assessed: number; assessments: number;
  alerts: Record<AlertLevel, number>; at_risk: number; high: number; very_high: number;
  first24: Rate; reassess: Rate; intervention: Rate; hapi: number; poa: number; pi_patients: number;
  coverage: number | null; at_risk_rate: number | null; high_rate: number | null; hapi_per_1000: number | null; hapi_rate: number | null;
}
interface PiRow {
  an: string; ward_name: string; bedno: string | null; reg: string; first_at: string; days_to_pi: number | null;
  kind: 'hapi' | 'poa'; baseline: boolean; stage: string | null; worst_stage: string | null; progressed: boolean;
  location: string | null; score_before: number | null; admitted: boolean;
}
interface WatchRow {
  an: string; ward_name: string; bedno: string | null; last_score: number; last_at: string; alert: AlertLevel; due_days: number | null;
  hours_since: number; overdue: boolean; no_intervention: boolean; pi: boolean; stage: string | null;
}
interface Data {
  rules: { very_high: number; high: number; moderate: number; risk: number; poa_hours: number; first_assess_hours: number; granularity: 'day' | 'week' | 'month'; alert_days: Record<AlertLevel, number | null> };
  summary: Tally & { progressed: number; hapi_no_baseline: number; median_days_to_hapi: number | null; trajectory: { improved: number; stable: number; worsened: number } };
  trend: { t: string; patients: number; alerts: Record<AlertLevel, number>; at_risk: number; mean_worst: number | null; hapi: number; poa: number }[];
  subscales: { assessed: number; at_risk: number; all: Sub[]; risk: Sub[] };
  stages: { stage: string; hapi: number; poa: number }[];
  locations: { label: string; n: number; hapi: number }[];
  days_to_hapi: { key: string; n: number }[];
  by_ward: (Tally & { ward_code: string; ward_name: string })[];
  by_type: (Tally & { patient_type: string })[];
  pi_list: PiRow[];
  watch: WatchRow[];
}
interface Sub { key: string; mean: number | null; deficit: number; deficit_rate: number | null }

/* ชุดสีหมวดหมู่ (ลำดับคงที่): HAPI / POA — ไม่ใช้สีสถานะ */
const KIND = {
  hapi: { label: 'เกิดในโรงพยาบาล (HAPI)', light: '#f47230', dark: '#e76624' },
  poa: { label: 'มีมาก่อนรับ (POA)', light: '#257de0', dark: '#338ced' },
};
const SEQ = { light: '#2370cd', dark: '#338ced' };

const authHeaders = () => {
  const token = typeof document === 'undefined' ? undefined : document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
const fiscalStart = (d: Dayjs) => (d.month() >= 9 ? d.month(9).startOf('month') : d.subtract(1, 'year').month(9).startOf('month'));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v}%`);
/** ความครบถ้วน: ≥ 95% ดี · ≥ 80% ควรดู · ต่ำกว่านั้นต้องแก้ (เกณฑ์เดียวกับ Dashboard คุณภาพ) */
const compStatus = (r: Rate): Status | null => (r.pct === null ? null : r.pct >= 95 ? STATUS.good : r.pct >= 80 ? STATUS.warning : STATUS.critical);
const beDT = (s: string | null | undefined, time = true) =>
  s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${String(Number(s.slice(0, 4)) + 543).slice(-2)}${time && s.length > 10 ? ` ${s.slice(11, 16)}` : ''}` : '–';
const periodLabel = (t: string, g: Data['rules']['granularity']) => {
  const d = dayjs(t);
  if (g === 'month') return d.toDate().toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
  if (g === 'week') return `${d.format('D/M')}–${d.add(6, 'day').format('D/M')}`;
  return d.format('D/M');
};
const stageText = (s: string | null | undefined) => (s ? piStageLabel(s) || s : '–');
const alertName = (a: AlertLevel) => `${ALERTS[a].name} · ${ALERTS[a].criteria.replace(/^Braden /, '')}`;
const recordHref = (an: string) => `/ipd/nursing-records/braden/${encodeURIComponent(an)}`;

/* ───────────── กราฟ ───────────── */

/** ผู้ป่วยต่อช่วงเวลา แยกตามระดับ Alert ที่แย่ที่สุดในช่วงนั้น */
function AlertTrend({ data, dark }: { data: Data; dark: boolean }) {
  const surface = dark ? '#1f1f1f' : '#ffffff';
  const labels = data.trend.map(r => periodLabel(r.t, data.rules.granularity));
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 44, right: 12, top: 40, bottom: 36 },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, data: ALERT_ORDER.map(a => ALERTS[a].name) },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: unknown) => {
        const i = (ps as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const r = data.trend[i];
        if (!r) return '';
        return `<b>${labels[i]}</b> · ประเมิน ${r.patients} ราย<br/>`
          + ALERT_ORDER.map(a => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${ALERTS[a].hex};margin-right:6px"></span>${ALERTS[a].name}: ${r.alerts[a]}`).join('<br/>')
          + `<br/>เสี่ยง (≤ ${data.rules.risk}) ${r.at_risk} ราย${r.mean_worst !== null ? ` · คะแนนต่ำสุดเฉลี่ย ${r.mean_worst}` : ''}`;
      },
    },
    xAxis: { type: 'category', data: labels, axisTick: { show: false }, axisLine: axisLine(dark) },
    yAxis: { type: 'value', minInterval: 1, splitLine: grid(dark) },
    series: ALERT_ORDER.map((a, i) => ({
      name: ALERTS[a].name, type: 'bar' as const, stack: 'n', barMaxWidth: 28,
      data: data.trend.map(r => r.alerts[a]),
      itemStyle: { color: ALERTS[a].hex, borderColor: surface, borderWidth: 1, borderRadius: i === ALERT_ORDER.length - 1 ? [4, 4, 0, 0] : 0 },
      emphasis: { focus: 'series' as const },
    })),
  }, [data, dark]);
  return <div ref={ref} style={{ height: 300 }} />;
}

/** แผลกดทับที่พบใหม่ต่อช่วงเวลา: HAPI / POA */
function NewPiTrend({ data, dark }: { data: Data; dark: boolean }) {
  const surface = dark ? '#1f1f1f' : '#ffffff';
  const labels = data.trend.map(r => periodLabel(r.t, data.rules.granularity));
  const keys = ['hapi', 'poa'] as const;
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 44, right: 12, top: 40, bottom: 36 },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, data: keys.map(k => KIND[k].label) },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'category', data: labels, axisTick: { show: false }, axisLine: axisLine(dark) },
    yAxis: { type: 'value', minInterval: 1, splitLine: grid(dark) },
    series: keys.map((k, i) => ({
      name: KIND[k].label, type: 'bar' as const, stack: 'pi', barMaxWidth: 28,
      data: data.trend.map(r => r[k]),
      itemStyle: { color: dark ? KIND[k].dark : KIND[k].light, borderColor: surface, borderWidth: 1, borderRadius: i === keys.length - 1 ? [4, 4, 0, 0] : 0 },
    })),
  }, [data, dark]);
  return <div ref={ref} style={{ height: 300 }} />;
}

/** คะแนนรายด้าน: % ผู้ป่วยที่ด้านนั้นได้คะแนนต่ำ (ใช้ครั้งที่แย่ที่สุดของแต่ละคน) */
function SubscaleChart({ rows, dark }: { rows: Sub[]; dark: boolean }) {
  const sorted = [...rows].sort((a, b) => (a.deficit_rate ?? 0) - (b.deficit_rate ?? 0));
  const names = sorted.map(r => bradenItems[r.key as keyof typeof bradenItems]?.label ?? r.key);
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 8, right: 56, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: unknown) => {
        const i = (ps as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const r = sorted[i];
        return r ? `<b>${names[i]}</b><br/>คะแนนต่ำ ${r.deficit} ราย (${pct(r.deficit_rate)})<br/>คะแนนเฉลี่ย ${r.mean ?? '–'}` : '';
      },
    },
    xAxis: { type: 'value', max: 100, splitLine: grid(dark), axisLabel: { formatter: '{value}%' } },
    yAxis: { type: 'category', data: names, axisTick: { show: false }, axisLine: axisLine(dark) },
    series: [{
      type: 'bar', barMaxWidth: 18, data: sorted.map(r => r.deficit_rate ?? 0),
      itemStyle: { color: dark ? SEQ.dark : SEQ.light, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', formatter: (p: { dataIndex: number }) => `${pct(sorted[p.dataIndex].deficit_rate)} (${sorted[p.dataIndex].deficit})`, color: dark ? '#d9d9d9' : '#3f3f3c' },
    }],
  }, [rows, dark]);
  return <div ref={ref} style={{ height: 260 }} />;
}

/** Stage ที่แย่ที่สุดของแผลแต่ละราย แยก HAPI / POA */
function StageChart({ rows, dark }: { rows: Data['stages']; dark: boolean }) {
  const surface = dark ? '#1f1f1f' : '#ffffff';
  const order = ['1', '2', '3', '4', 'U', 'D'];
  const list = order.map(s => rows.find(r => r.stage === s) ?? { stage: s, hapi: 0, poa: 0 });
  const keys = ['hapi', 'poa'] as const;
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, data: keys.map(k => KIND[k].label) },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'value', minInterval: 1, splitLine: grid(dark) },
    yAxis: { type: 'category', inverse: true, data: list.map(r => stageText(r.stage)), axisTick: { show: false }, axisLine: axisLine(dark) },
    series: keys.map((k, i) => ({
      name: KIND[k].label, type: 'bar' as const, stack: 's', barMaxWidth: 18, data: list.map(r => r[k]),
      itemStyle: { color: dark ? KIND[k].dark : KIND[k].light, borderColor: surface, borderWidth: 1, borderRadius: i === keys.length - 1 ? [0, 4, 4, 0] : 0 },
    })),
  }, [rows, dark]);
  return <div ref={ref} style={{ height: 260 }} />;
}

/** จำนวนวันหลังรับเข้าโรงพยาบาลจนพบแผล (HAPI) */
function DaysToHapiChart({ rows, dark }: { rows: Data['days_to_hapi']; dark: boolean }) {
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 36, right: 8, top: 16, bottom: 28 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'category', data: rows.map(r => `${r.key} วัน`), axisTick: { show: false }, axisLine: axisLine(dark) },
    yAxis: { type: 'value', minInterval: 1, splitLine: grid(dark) },
    series: [{
      type: 'bar', name: 'ราย', barMaxWidth: 36, data: rows.map(r => r.n),
      itemStyle: { color: dark ? KIND.hapi.dark : KIND.hapi.light, borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', color: dark ? '#d9d9d9' : '#3f3f3c' },
    }],
  }, [rows, dark]);
  return <div ref={ref} style={{ height: 200 }} />;
}

/* ───────────── ชิ้นส่วน HTML ───────────── */

/** แถบสัดส่วนระดับ Alert พร้อมตัวเลข (ไม่ใช้สีอย่างเดียว) */
function AlertBar({ alerts, total, compact = false }: { alerts: Record<AlertLevel, number>; total: number; compact?: boolean }) {
  if (!total) return <span className="text-xs text-gray-400">–</span>;
  return (
    <div className={compact ? 'min-w-36' : ''}>
      <div className={`flex gap-0.5 overflow-hidden rounded-md ${compact ? 'h-2.5' : 'h-6'}`} role="img"
        aria-label={ALERT_ORDER.map(a => `${ALERTS[a].name} ${alerts[a]} ราย`).join(' · ')}>
        {ALERT_ORDER.filter(a => alerts[a] > 0).map(a => (
          <Tooltip key={a} title={`${ALERTS[a].name}: ${alerts[a]} ราย (${Math.round((alerts[a] / total) * 100)}%)`}>
            <div className="flex min-w-0 items-center justify-center text-[11px] font-bold text-white"
              style={{ flex: `${alerts[a]} 1 0`, background: ALERTS[a].hex }}>
              {!compact && alerts[a] / total >= 0.08 ? alerts[a] : ''}
            </div>
          </Tooltip>
        ))}
      </div>
      {!compact && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
          {ALERT_ORDER.map(a => (
            <span key={a} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ALERTS[a].hex }} aria-hidden />
              {alertName(a)} <b className="tabular-nums">{alerts[a]}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Trajectory({ t }: { t: Data['summary']['trajectory'] }) {
  const n = t.improved + t.stable + t.worsened;
  if (!n) return <div className="py-6 text-center text-sm text-gray-500">ยังไม่มีผู้ป่วยที่ประเมินตั้งแต่ 2 ครั้งขึ้นไป</div>;
  const parts = [
    { k: 'improved', label: 'ดีขึ้น (คะแนน +2 ขึ้นไป)', n: t.improved, c: '#0aac23' },
    { k: 'stable', label: 'คงที่', n: t.stable, c: '#9a9a96' },
    { k: 'worsened', label: 'แย่ลง (คะแนน −2 ขึ้นไป)', n: t.worsened, c: '#dc3c3d' },
  ];
  return (
    <div>
      <div className="flex h-6 gap-0.5 overflow-hidden rounded-md">
        {parts.filter(p => p.n > 0).map(p => (
          <div key={p.k} className="flex min-w-0 items-center justify-center text-[11px] font-bold text-white"
            style={{ flex: `${p.n} 1 0`, background: p.c }}>{p.n / n >= 0.08 ? p.n : ''}</div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {parts.map(p => (
          <div key={p.k}>
            <div className="flex items-center gap-1.5 text-gray-600"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.c }} aria-hidden />{p.label}</div>
            <div className="text-lg font-semibold tabular-nums">{p.n} <span className="text-xs font-normal text-gray-500">({Math.round((p.n / n) * 100)}%)</span></div>
          </div>
        ))}
      </div>
      <div className="mt-1 text-xs text-gray-500">เทียบคะแนนครั้งแรกกับครั้งล่าสุดในช่วงนี้ · {n} รายที่ประเมิน ≥ 2 ครั้ง</div>
    </div>
  );
}

function ShareList({ rows }: { rows: Data['locations'] }) {
  if (!rows.length) return <div className="py-6 text-center text-sm text-gray-500">ยังไม่มีแผลที่ระบุตำแหน่ง</div>;
  const max = Math.max(...rows.map(r => r.n));
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map(r => (
        <div key={r.label} className="grid grid-cols-[1fr_auto] items-center gap-2 text-xs">
          <div className="min-w-0">
            <div className="flex justify-between gap-2"><span className="truncate">{r.label}</span><span className="tabular-nums text-gray-500">HAPI {r.hapi}</span></div>
            <div className="mt-0.5 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full" style={{ width: `${(r.n / max) * 100}%`, background: SEQ.light }} /></div>
          </div>
          <span className="w-8 text-right font-semibold tabular-nums">{r.n}</span>
        </div>
      ))}
    </div>
  );
}

const RateCell = ({ r }: { r: Rate }) => {
  const s = compStatus(r);
  if (r.pct === null) return <span className="text-gray-400">–</span>;
  return (
    <Tooltip title={`${r.done} จาก ${r.due}`}>
      <span className="inline-flex items-center gap-1 tabular-nums">
        {s && <s.icon style={{ color: s.color }} aria-label={s.label} />}{r.pct}%
      </span>
    </Tooltip>
  );
};

/* ───────────── หน้า ───────────── */

export default function PressureInjuryDashboard() {
  const { resolved } = useThemeMode();
  const dark = resolved === 'dark';
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().subtract(2, 'month').startOf('month'), dayjs()]);
  const [wards, setWards] = useState<{ his_code: string; ward_name: string }[]>([]);
  const [wardSel, setWardSel] = useState<string[]>([]);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subGroup, setSubGroup] = useState<'risk' | 'all'>('risk');
  const [listTab, setListTab] = useState<'watch' | 'pi'>('watch');

  useEffect(() => {
    axios.get('/api/v1/system/wardsV1', { headers: authHeaders() })
      .then(r => setWards(Array.isArray(r.data) ? r.data : r.data?.data ?? []))
      .catch(() => setWards([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await axios.post('/api/v1/nursing-records/pressure-injury', {
        date_from: range[0].format('YYYY-MM-DD'), date_to: range[1].format('YYYY-MM-DD'), wards: wardSel,
      }, { headers: authHeaders() });
      if (res.data?.success) setData(res.data.data);
      else setError(res.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ');
    } catch (e) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally { setLoading(false); }
  }, [range, wardSel]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดใหม่เมื่อเปลี่ยนช่วงวันหรือหอ
  useEffect(() => { load(); }, [load]);

  const s = data?.summary;

  const exportExcel = () => {
    if (!data || !s) return;
    const wb = XLSX.utils.book_new();
    const tallyRow = (name: string, t: Tally): Record<string, string | number | null> => ({
      [name]: '', 'ผู้ป่วย': t.patients, 'วันนอน': t.patient_days, 'ประเมินแล้ว (ราย)': t.assessed, 'ประเมิน %': t.coverage,
      'แรกรับ 24 ชม. %': t.first24.pct, 'ประเมินซ้ำตามรอบ %': t.reassess.pct, 'มีการป้องกันเมื่อเสี่ยง %': t.intervention.pct,
      'เสี่ยง ≤18 (ราย)': t.at_risk, 'เสี่ยง %': t.at_risk_rate, 'เสี่ยงสูง ≤12 (ราย)': t.high,
      ...Object.fromEntries(ALERT_ORDER.map(a => [`Alert ${ALERTS[a].name}`, t.alerts[a]])),
      'HAPI (ราย)': t.hapi, 'HAPI ต่อ 1,000 วันนอน': t.hapi_per_1000, 'POA (ราย)': t.poa,
    });
    const named = <R extends Tally>(rows: R[], key: (r: R) => string, col: string) => rows.map(r => ({ ...tallyRow(col, r), [col]: key(r) }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ ...tallyRow('ช่วง', s), 'ช่วง': `${range[0].format('DD/MM/YYYY')}–${range[1].format('DD/MM/YYYY')}`, 'แผลลุกลาม': s.progressed, 'HAPI ไม่มี baseline': s.hapi_no_baseline, 'วันจนพบ HAPI (มัธยฐาน)': s.median_days_to_hapi }]), 'สรุป');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(named(data.by_ward, w => w.ward_name, 'หอ')), 'รายหอ');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(named(data.by_type, t => patientTypeLabel(t.patient_type) || t.patient_type, 'ประเภทผู้ป่วย')), 'รายประเภทผู้ป่วย');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.pi_list.map(p => ({
      AN: p.an, 'หอ': p.ward_name, 'เตียง': p.bedno, 'ชนิด': p.kind === 'hapi' ? 'HAPI' : 'POA', 'พบครั้งแรก': beDT(p.first_at), 'วันหลังรับเข้า': p.days_to_pi,
      'Stage แรกพบ': stageText(p.stage), 'Stage แย่สุด': stageText(p.worst_stage), 'ลุกลาม': p.progressed ? 'ใช่' : '', 'ตำแหน่ง': p.location,
      'Braden ก่อนพบ': p.score_before, 'มีประเมินก่อนพบ (baseline)': p.baseline ? 'มี' : 'ไม่มี',
    }))), 'แผลกดทับ');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.watch.map(w => ({
      AN: w.an, 'หอ': w.ward_name, 'เตียง': w.bedno, 'Alert': ALERTS[w.alert].name, 'Braden ล่าสุด': w.last_score, 'ประเมินล่าสุด': beDT(w.last_at),
      'ผ่านมา (ชม.)': w.hours_since, 'เลยรอบ': w.overdue ? 'ใช่' : '', 'ไม่มีการป้องกัน': w.no_intervention ? 'ใช่' : '', 'แผล': w.pi ? stageText(w.stage) : '',
    }))), 'ต้องติดตาม');
    XLSX.writeFile(wb, `pressure-injury_${range[0].format('YYYYMMDD')}-${range[1].format('YYYYMMDD')}.xlsx`);
  };

  const wardCols: ColumnsType<Data['by_ward'][number]> = [
    { title: 'หอผู้ป่วย', dataIndex: 'ward_name', fixed: 'left', width: 170, sorter: (a, b) => a.ward_name.localeCompare(b.ward_name, 'th') },
    { title: 'ผู้ป่วย', dataIndex: 'patients', align: 'right', width: 72, sorter: (a, b) => a.patients - b.patients },
    { title: 'ประเมิน', dataIndex: 'coverage', align: 'right', width: 84, render: (v, r) => <Tooltip title={`${r.assessed} จาก ${r.patients} ราย`}><span className="tabular-nums">{pct(v)}</span></Tooltip>, sorter: (a, b) => (a.coverage ?? -1) - (b.coverage ?? -1) },
    { title: 'แรกรับ 24 ชม.', key: 'f24', align: 'right', width: 100, render: (_, r) => <RateCell r={r.first24} />, sorter: (a, b) => (a.first24.pct ?? -1) - (b.first24.pct ?? -1) },
    { title: 'ประเมินซ้ำตามรอบ', key: 'rs', align: 'right', width: 116, render: (_, r) => <RateCell r={r.reassess} />, sorter: (a, b) => (a.reassess.pct ?? -1) - (b.reassess.pct ?? -1) },
    { title: 'ป้องกันเมื่อเสี่ยง', key: 'iv', align: 'right', width: 112, render: (_, r) => <RateCell r={r.intervention} />, sorter: (a, b) => (a.intervention.pct ?? -1) - (b.intervention.pct ?? -1) },
    { title: 'ระดับ Alert', key: 'al', width: 170, render: (_, r) => <AlertBar alerts={r.alerts} total={r.assessed} compact /> },
    { title: 'เสี่ยง ≤ 18', dataIndex: 'at_risk_rate', align: 'right', width: 90, render: (v, r) => <Tooltip title={`${r.at_risk} ราย · เสี่ยงสูง ${r.high}`}><span className="tabular-nums">{pct(v)}</span></Tooltip>, sorter: (a, b) => (a.at_risk_rate ?? -1) - (b.at_risk_rate ?? -1) },
    { title: 'HAPI', dataIndex: 'hapi', align: 'right', width: 64, render: v => <span className={`tabular-nums ${v ? 'font-bold text-orange-700' : ''}`}>{v}</span>, sorter: (a, b) => a.hapi - b.hapi },
    { title: 'HAPI/1,000 วันนอน', dataIndex: 'hapi_per_1000', align: 'right', width: 120, render: v => <span className="tabular-nums">{v ?? '–'}</span>, sorter: (a, b) => (a.hapi_per_1000 ?? -1) - (b.hapi_per_1000 ?? -1) },
    { title: 'POA', dataIndex: 'poa', align: 'right', width: 60, render: v => <span className="tabular-nums">{v}</span> },
  ];
  const typeCols: ColumnsType<Data['by_type'][number]> = [
    { title: 'ประเภทผู้ป่วย', dataIndex: 'patient_type', render: v => patientTypeLabel(v) || v },
    { title: 'ประเมิน (ราย)', dataIndex: 'assessed', align: 'right', render: v => <span className="tabular-nums">{v}</span> },
    { title: 'ระดับ Alert', key: 'al', width: 170, render: (_, r) => <AlertBar alerts={r.alerts} total={r.assessed} compact /> },
    { title: 'เสี่ยง ≤ 18', dataIndex: 'at_risk_rate', align: 'right', render: (v, r) => <span className="tabular-nums">{pct(v)} <span className="text-gray-400">({r.at_risk})</span></span> },
    { title: 'HAPI', dataIndex: 'hapi', align: 'right', render: v => <span className={`tabular-nums ${v ? 'font-bold text-orange-700' : ''}`}>{v}</span> },
    { title: 'POA', dataIndex: 'poa', align: 'right' },
  ];
  const watchCols: ColumnsType<WatchRow> = [
    { title: 'AN', dataIndex: 'an', width: 110, render: v => <a href={recordHref(v)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 tabular-nums">{v}<PiArrowSquareOutBold aria-hidden /></a> },
    { title: 'หอ / เตียง', key: 'w', render: (_, r) => <span>{r.ward_name} <span className="text-gray-500">· {r.bedno ?? '–'}</span></span> },
    { title: 'Alert', dataIndex: 'alert', width: 90, render: (a: AlertLevel) => <Tag className="m-0! font-bold" style={{ background: ALERTS[a].hex, color: '#fff', border: 'none' }}>{ALERTS[a].name}</Tag> },
    { title: 'Braden', dataIndex: 'last_score', align: 'right', width: 70 },
    { title: 'ประเมินล่าสุด', key: 'l', render: (_, r) => <span className="tabular-nums">{beDT(r.last_at)} <span className="text-gray-500">({r.hours_since >= 48 ? `${Math.floor(r.hours_since / 24)} วัน` : `${r.hours_since} ชม.`})</span></span> },
    {
      title: 'ต้องทำ', key: 'need', render: (_, r) => (
        <span className="flex flex-wrap gap-1">
          {r.overdue && <Tag color="red" className="m-0!">เลยรอบประเมินซ้ำ ({r.due_days} วัน)</Tag>}
          {r.no_intervention && <Tag color="orange" className="m-0!">ยังไม่บันทึกการป้องกัน</Tag>}
          {r.pi && <Tag className="m-0!">มีแผล {stageText(r.stage)}</Tag>}
        </span>
      ),
    },
  ];
  const piCols: ColumnsType<PiRow> = [
    { title: 'AN', dataIndex: 'an', width: 110, render: v => <a href={recordHref(v)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 tabular-nums">{v}<PiArrowSquareOutBold aria-hidden /></a> },
    { title: 'หอ / เตียง', key: 'w', render: (_, r) => <span>{r.ward_name} <span className="text-gray-500">· {r.bedno ?? '–'}</span></span> },
    {
      title: 'ชนิด', dataIndex: 'kind', width: 120, filters: [{ text: 'HAPI', value: 'hapi' }, { text: 'POA', value: 'poa' }], onFilter: (v, r) => r.kind === v,
      render: (k: 'hapi' | 'poa', r) => (
        <span className="inline-flex items-center gap-1">
          <Tag className="m-0!" style={{ background: KIND[k].light, color: '#fff', border: 'none' }}>{k === 'hapi' ? 'HAPI' : 'POA'}</Tag>
          {k === 'hapi' && !r.baseline && <Tooltip title="ไม่มีการประเมินที่ “ไม่พบแผล” ก่อนครั้งนี้ — อาจเป็นแผลเดิมที่ประเมินช้า ควรทบทวน"><PiInfoBold className="text-amber-600" aria-label="ไม่มี baseline" /></Tooltip>}
        </span>
      ),
    },
    { title: 'พบครั้งแรก', dataIndex: 'first_at', render: (v, r) => <span className="tabular-nums">{beDT(v)} {r.days_to_pi !== null && <span className="text-gray-500">(วันที่ {Math.floor(r.days_to_pi) + 1})</span>}</span> },
    { title: 'Stage', key: 'st', render: (_, r) => <span>{stageText(r.stage)}{r.progressed && <> → <b className="text-red-700">{stageText(r.worst_stage)}</b> <Tag color="red" className="m-0! ml-1!">ลุกลาม</Tag></>}</span> },
    { title: 'ตำแหน่ง', dataIndex: 'location', render: v => v ?? '–' },
    { title: 'Braden ก่อนพบ', dataIndex: 'score_before', align: 'right', render: v => v ?? '–' },
  ];

  const subRows = data ? (subGroup === 'risk' ? data.subscales.risk : data.subscales.all) : [];
  const subN = data ? (subGroup === 'risk' ? data.subscales.at_risk : data.subscales.assessed) : 0;
  const hasPi = !!data && data.pi_list.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <Navbar />
      <div className="mx-auto flex max-w-7xl flex-col gap-4 p-3 sm:p-4 md:p-6">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
          <div>
            <Title level={4} className="m-0! text-(--brand-text)!">Dashboard แผลกดทับ (Braden Scale)</Title>
            <Text type="secondary" className="text-xs">
              ความเสี่ยง · การประเมินตามรอบ Alert · แผลเกิดในโรงพยาบาล (HAPI) เทียบมีมาก่อนรับ (POA) · อ่านจากแบบประเมิน Braden อย่างเดียว ไม่เพิ่มขั้นตอนบันทึก
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select mode="multiple" allowClear placeholder="ทุกหอ" className="min-w-48 flex-1 sm:flex-none" maxTagCount="responsive"
              value={wardSel} onChange={setWardSel} optionFilterProp="label" aria-label="กรองหอ"
              options={wards.map(w => ({ value: w.his_code, label: w.ward_name }))} />
            <DatePicker.RangePicker value={range} format="DD/MM/YYYY" allowClear={false} aria-label="ช่วงวันที่"
              disabledDate={x => x.isAfter(dayjs(), 'day')}
              presets={[
                { label: 'ปีงบนี้', value: [fiscalStart(dayjs()), dayjs()] },
                { label: 'ไตรมาสนี้', value: [dayjs().month(Math.floor(dayjs().month() / 3) * 3).startOf('month'), dayjs()] },
                { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs()] },
                { label: 'เดือนก่อน', value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
                { label: '30 วัน', value: [dayjs().subtract(29, 'day'), dayjs()] },
              ]}
              onChange={r => r?.[0] && r?.[1] && setRange([r[0], r[1]])} />
            <Button onClick={exportExcel} disabled={!data} style={{ backgroundColor: '#217346', borderColor: '#217346', color: '#fff' }}>ส่งออก Excel</Button>
          </div>
        </div>

        {error && <Alert type="error" showIcon title="โหลดข้อมูลไม่สำเร็จ" description={error} />}

        {loading && !data ? <DashboardSkeleton kpis={8} charts={4} /> : data && s && (
          <>
            {/* กระบวนการ */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="ผู้ป่วยที่ได้รับการประเมิน Braden" value={pct(s.coverage)}
                sub={`${nf.format(s.assessed)} จาก ${nf.format(s.patients)} ราย · ${nf.format(s.assessments)} ครั้ง`}
                hint="ผู้ป่วยที่นอนในหอช่วงนี้ และมีการประเมิน Braden อย่างน้อย 1 ครั้งระหว่างอยู่หอ" />
              <Kpi label={`ประเมินแรกรับใน ${data.rules.first_assess_hours} ชม.`} value={pct(s.first24.pct)} status={compStatus(s.first24)}
                sub={`${s.first24.done} จาก ${s.first24.due} ราย`} hint="ผู้ป่วยที่เข้าหอในช่วงนี้ (ครบ 24 ชม. แล้ว) ได้รับการประเมินภายใน 24 ชม. แรก" />
              <Kpi label="ประเมินซ้ำตามรอบ Alert" value={pct(s.reassess.pct)} status={compStatus(s.reassess)}
                sub={`${s.reassess.done} จาก ${s.reassess.due} ครั้ง`}
                hint="หลังประเมินแต่ละครั้ง มีการประเมินครั้งถัดไปภายในรอบ: แดง 1 วัน · ส้ม 3 วัน · เหลือง 5 วัน · ฟ้า 7 วัน (ไม่นับครั้งที่ยังไม่ครบรอบหรือผู้ป่วยออกจากหอก่อน)" />
              <Kpi label="บันทึกการป้องกันเมื่อเสี่ยง" value={pct(s.intervention.pct)} status={compStatus(s.intervention)}
                sub={`${s.intervention.done} จาก ${s.intervention.due} ครั้งที่ Braden ≤ ${data.rules.risk}`} hint="ครั้งที่ประเมินแล้วเสี่ยง (≤ 18) และมีการบันทึกกิจกรรมป้องกัน" />
            </div>
            {/* ผลลัพธ์ */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label={`ผู้ป่วยเสี่ยง (Braden ≤ ${data.rules.risk})`} value={pct(s.at_risk_rate)}
                sub={`${s.at_risk} ราย · เสี่ยงสูง (≤ ${data.rules.high}) ${s.high} · สูงมาก (≤ ${data.rules.very_high}) ${s.very_high}`}
                hint="ใช้คะแนนต่ำสุดของผู้ป่วยแต่ละคนในช่วงนี้" />
              <Kpi label="แผลกดทับเกิดในโรงพยาบาล (HAPI)" value={s.hapi_per_1000 === null ? '–' : `${s.hapi_per_1000}`}
                sub={<>ต่อ 1,000 วันนอน · <b>{s.hapi}</b> ราย ({pct(s.hapi_rate)} ของผู้ที่ประเมิน)</>}
                hint={`พบแผลครั้งแรกหลังรับเข้าโรงพยาบาลเกิน ${data.rules.poa_hours} ชม. นับตามวันที่พบในช่วงนี้`} />
              <Kpi label="แผลมีมาก่อนรับ (POA)" value={nf.format(s.poa)} sub={`ราย · พบภายใน ${data.rules.poa_hours} ชม. แรก`}
                hint="ไม่นับเป็นตัวชี้วัดคุณภาพของหอ แต่ต้องดูแลไม่ให้ลุกลาม" />
              <Kpi label="แผลลุกลาม (Stage แย่ลง)" value={nf.format(s.progressed)}
                sub={s.median_days_to_hapi !== null ? `HAPI พบเฉลี่ย (มัธยฐาน) วันที่ ${Math.floor(s.median_days_to_hapi) + 1} ของการนอน` : 'Stage ที่แย่ที่สุดแย่กว่าตอนพบครั้งแรก'}
                status={s.progressed ? STATUS.critical : null} hint="Stage ที่แย่ที่สุดระหว่างอยู่หอ แย่กว่า Stage ตอนพบครั้งแรก" />
            </div>

            {s.hapi_no_baseline > 0 && (
              <Alert type="warning" showIcon
                title={`HAPI ${s.hapi_no_baseline} ราย ไม่มีการประเมินที่ “ไม่พบแผล” ก่อนพบแผล`}
                description="อาจเป็นแผลที่มีมาก่อนรับแต่ประเมินครั้งแรกช้ากว่า 24 ชม. ควรทบทวนก่อนรายงานตัวชี้วัด (ดูไอคอน ⓘ ในรายชื่อแผลกดทับ)" />
            )}

            <Section title="ระดับ Alert ของผู้ป่วย" hint="ระดับที่แย่ที่สุดของแต่ละคนในช่วงนี้ · สีและเกณฑ์ตามแบบฟอร์ม PI ของโรงพยาบาล">
              <AlertBar alerts={s.alerts} total={s.assessed} />
            </Section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Section title={`ผู้ป่วยที่ประเมินราย${{ day: 'วัน', week: 'สัปดาห์', month: 'เดือน' }[data.rules.granularity]} แยกตามระดับ Alert`} hint="แต่ละคนนับครั้งเดียวต่อช่วง ตามระดับที่แย่ที่สุดในช่วงนั้น">
                {data.trend.length ? <AlertTrend data={data} dark={dark} /> : <div className="py-16 text-center text-sm text-gray-500">ยังไม่มีการประเมินในช่วงนี้</div>}
              </Section>
              <Section title={`แผลกดทับที่พบใหม่ราย${{ day: 'วัน', week: 'สัปดาห์', month: 'เดือน' }[data.rules.granularity]}`} hint="ตามวันที่พบแผลครั้งแรก · HAPI = พบหลังรับเข้า 24 ชม. · POA = พบภายใน 24 ชม.">
                {hasPi ? <NewPiTrend data={data} dark={dark} /> : <div className="py-16 text-center text-sm text-gray-500">ไม่พบแผลกดทับใหม่ในช่วงนี้</div>}
              </Section>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Section title="ปัจจัยเสี่ยงรายด้าน (6 ด้านของ Braden)"
                hint={`% ผู้ป่วยที่ด้านนั้นได้คะแนนต่ำ (≤ 2 · แรงเสียดทาน = 1) จากครั้งที่แย่ที่สุด · ${subN} ราย`}
                extra={<Segmented size="small" value={subGroup} onChange={v => setSubGroup(v as 'risk' | 'all')}
                  options={[{ value: 'risk', label: 'เฉพาะผู้ป่วยเสี่ยง' }, { value: 'all', label: 'ทุกคน' }]} />}>
                {subN ? <SubscaleChart rows={subRows} dark={dark} /> : <div className="py-16 text-center text-sm text-gray-500">ไม่มีข้อมูล</div>}
              </Section>
              <Section title="การเปลี่ยนแปลงของคะแนน Braden" hint="ผู้ป่วยที่ประเมินตั้งแต่ 2 ครั้ง: คะแนนครั้งล่าสุดเทียบครั้งแรก (คะแนนสูงขึ้น = ความเสี่ยงลดลง)">
                <Trajectory t={s.trajectory} />
                <div className="mt-4 border-t border-gray-100 pt-3">
                  <div className="mb-2 text-sm font-semibold">ประเภทผู้ป่วย</div>
                  <Table rowKey="patient_type" size="small" dataSource={data.by_type} columns={typeCols} pagination={false} scroll={{ x: 'max-content' }} />
                </div>
              </Section>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Section title="Stage ของแผล" hint="Stage ที่แย่ที่สุดของแต่ละราย">
                {hasPi || data.stages.some(x => x.hapi + x.poa > 0) ? <StageChart rows={data.stages} dark={dark} /> : <div className="py-16 text-center text-sm text-gray-500">ยังไม่พบแผลกดทับ</div>}
              </Section>
              <Section title="ตำแหน่งที่พบแผล" hint="จากช่องตำแหน่งในแบบ Braden · 12 อันดับแรก">
                <ShareList rows={data.locations} />
              </Section>
              <Section title="พบ HAPI หลังรับเข้ากี่วัน" hint={s.median_days_to_hapi !== null ? `มัธยฐาน ${s.median_days_to_hapi} วัน` : 'ช่วงที่ควรเพิ่มการป้องกัน'}>
                {s.hapi ? <DaysToHapiChart rows={data.days_to_hapi} dark={dark} /> : <div className="py-16 text-center text-sm text-gray-500">ไม่มี HAPI ในช่วงนี้</div>}
              </Section>
            </div>

            <Section title="รายหอผู้ป่วย" hint="กดหัวคอลัมน์เพื่อเรียง · ชี้ที่ตัวเลขเพื่อดูจำนวน · เกณฑ์ ≥ 95% ดี · 80–94% ควรดู · < 80% ต้องแก้">
              <Table rowKey="ward_code" size="small" dataSource={data.by_ward} columns={wardCols} pagination={false} scroll={{ x: 'max-content' }}
                summary={() => (
                  <Table.Summary.Row className="font-semibold">
                    <Table.Summary.Cell index={0}>รวม</Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right">{nf.format(s.patients)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={2} align="right">{pct(s.coverage)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="right"><RateCell r={s.first24} /></Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="right"><RateCell r={s.reassess} /></Table.Summary.Cell>
                    <Table.Summary.Cell index={5} align="right"><RateCell r={s.intervention} /></Table.Summary.Cell>
                    <Table.Summary.Cell index={6}><AlertBar alerts={s.alerts} total={s.assessed} compact /></Table.Summary.Cell>
                    <Table.Summary.Cell index={7} align="right">{pct(s.at_risk_rate)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={8} align="right">{s.hapi}</Table.Summary.Cell>
                    <Table.Summary.Cell index={9} align="right">{s.hapi_per_1000 ?? '–'}</Table.Summary.Cell>
                    <Table.Summary.Cell index={10} align="right">{s.poa}</Table.Summary.Cell>
                  </Table.Summary.Row>
                )} />
            </Section>

            <Section title="รายชื่อผู้ป่วย" hint="แสดง AN และเตียง ไม่แสดงชื่อ · กด AN เพื่อเปิดแบบประเมิน Braden ในแท็บใหม่">
              <Tabs activeKey={listTab} onChange={k => setListTab(k as 'watch' | 'pi')} size="small" items={[
                {
                  key: 'watch', label: `ต้องติดตามตอนนี้ (${data.watch.length})`,
                  children: (
                    <>
                      <div className="mb-2 text-xs text-gray-500">ผู้ป่วยที่ยังนอนอยู่ ระดับ Alert ล่าสุดไม่ใช่เขียว และเลยรอบประเมินซ้ำ หรือครั้งล่าสุดยังไม่บันทึกการป้องกัน</div>
                      <Table rowKey="an" size="small" dataSource={data.watch} columns={watchCols} scroll={{ x: 'max-content' }}
                        pagination={{ pageSize: 15, hideOnSinglePage: true }} locale={{ emptyText: 'ไม่มีผู้ป่วยที่ต้องติดตาม' }} />
                    </>
                  ),
                },
                {
                  key: 'pi', label: `แผลกดทับที่พบ (${data.pi_list.length})`,
                  children: (
                    <Table rowKey="an" size="small" dataSource={data.pi_list} columns={piCols} scroll={{ x: 'max-content' }}
                      pagination={{ pageSize: 15, hideOnSinglePage: true }} locale={{ emptyText: 'ไม่พบแผลกดทับในช่วงนี้' }}
                      rowClassName={r => (r.kind === 'hapi' ? 'bg-orange-50/40' : '')} />
                  ),
                },
              ]} />
            </Section>

            <div className="text-xs text-gray-500">
              ประชากร = ผู้ป่วยที่นอนในหอช่วงวันที่ที่เลือก (ย้ายหอนับแยกตามหอที่ดูแลจริง) · การประเมินผูกกับการอยู่หอตามเวลาที่ประเมิน ·
              ระดับ Alert: {ALERT_ORDER.map(a => `${ALERTS[a].name} ${ALERTS[a].criteria}`).join(' · ')} ·
              ด้านของ Braden: {BRADEN_KEYS.map(k => bradenItems[k].label).join(', ')}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
