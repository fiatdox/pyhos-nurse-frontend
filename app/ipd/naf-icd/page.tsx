'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, DatePicker, Grid, Input, Segmented, Select, Table, Tabs, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import {
  PiClipboardTextBold, PiCheckCircleBold, PiWarningOctagonBold, PiArrowRightBold, PiTargetBold, PiListChecksBold,
  PiScalesBold, PiSignOutBold, PiFileTextBold, PiMagnifyingGlassBold, PiArrowClockwiseBold,
} from 'react-icons/pi';
import Navbar from '../../components/Navbar';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { useThemeMode } from '../../lib/theme';
import { STATUS, StatusBadge, Section, useChart, baseText, grid, axisLine, nf, type Status } from '../../lib/dashboardKit';
import IcdDrawer from './IcdDrawer';
import { type Level, type CodingStatus, LEVEL_TAG, STATUS_META, StatusTag, beDT, authHeaders } from './shared';

/*
  Dashboard ผลงานโภชนาการ (ตัวชี้วัดคุณภาพ HA)
  Workflow: รับผู้ป่วย → น้ำหนัก/ส่วนสูง → ประเมิน NAF (SAPA⁷) → จำหน่าย → ลงรหัส ICD-10 ใน HIS
  ผลงานที่นับได้ = ผู้ป่วย NAF ระดับ B/C ที่มีรหัส E40–E46 · ตกหล่น = B/C จำหน่ายแล้วแต่ไม่มีรหัส
  ตัวเลขทุกตัวคิดที่เซิร์ฟเวอร์ (nafIcdController + utils/nafIcd.ts) หน้านี้แสดงอย่างเดียว ไม่บันทึกอะไร
*/

const { Title, Text } = Typography;

interface Row {
  an: string; hn: string | null; name: string | null; ward_code: string | null; ward_name: string | null;
  rounds: { round: number; at: string | null; score: number; level: Level }[]; first_at: string | null; worst: Level; has_body: boolean;
  expected: { code: string | null; label: string }; codes: string[] | null; coded_at: string | null;
  regdate: string | null; dch_at: string | null; days_since_dch: number | null; coding_days: number | null;
  status: CodingStatus;
}
/** ชุดตัวเลขเดียวกันทั้งภาพรวม รายเดือน รายหอ (tally ใน backend) */
interface Tally {
  assessed: number; assessments: number; levels: Record<Level, number>; need_code: number;
  coded: number; coded_match: number; coded_review: number; pending_admitted: number; missing_discharged: number;
  need_discharged: number; coded_discharged: number; completeness: number | null; missing_rate: number | null; his_unknown: number;
}
interface Summary extends Tally {
  not_coded: number; missing_stale: number; not_required: number; a_with_code: number; median_coding_days: number | null;
  discharged: number; with_body: number;
}
interface Data {
  params: { basis: 'naf' | 'dch'; stale_days: number; his_ok: boolean; generated_at: string };
  summary: Summary; monthly: (Tally & { month: string })[]; by_ward: (Tally & { ward_name: string; ward_code: string | null })[]; patients: Row[];
}

type Filter = 'all' | 'need' | 'coded' | CodingStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'missing_discharged', label: 'รหัสตกหล่น' },
  { key: 'coded_review', label: 'ควรทบทวน' },
  { key: 'pending_admitted', label: 'ยังนอนอยู่' },
  { key: 'coded_match', label: 'มีรหัสตรงระดับ' },
  { key: 'not_required', label: 'ระดับ A' },
];
const matchFilter = (f: Filter, p: Row) =>
  f === 'all' ? true : f === 'need' ? p.worst !== 'A' : f === 'coded' ? p.status === 'coded_match' || p.status === 'coded_review' : p.status === f;

/* เป้าความครบถ้วนการลงรหัส (%) — ปรับที่นี่ที่เดียว */
const TARGET = { good: 90, warn: 70 };
const completenessStatus = (v: number | null): Status | null =>
  v === null ? null : v >= TARGET.good ? STATUS.good : v >= TARGET.warn ? STATUS.warning : STATUS.critical;
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v}%`);

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monthLabel = (ym: string) => `${TH_MONTH[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(-2)}`;
/** ปีงบประมาณเริ่ม 1 ต.ค. */
const fiscalStart = (d: Dayjs) => (d.month() >= 9 ? d.month(9).startOf('month') : d.subtract(1, 'year').month(9).startOf('month'));

/* ผลการลงรหัสเป็น "สถานะ" ใช้ชุดสีสถานะพร้อมคำใน legend/tooltip เสมอ */
const CODING_SERIES = [
  { key: 'coded_match', label: 'มีรหัสตรงระดับ', light: '#0ca30c', dark: '#3fb950' },
  { key: 'coded_review', label: 'มีรหัส ไม่ตรงระดับ', light: '#c98500', dark: '#d29922' },
  { key: 'missing_discharged', label: 'ตกหล่น (จำหน่ายแล้ว)', light: '#d03b3b', dark: '#f85149' },
  { key: 'pending_admitted', label: 'ยังนอนอยู่', light: '#a3a29e', dark: '#5a5a5a' },
] as const;

function KpiCard({ icon, label, value, unit, sub, status, active, onClick, tone, hint }: {
  icon: React.ReactNode; label: string; value: string; unit?: string; sub: React.ReactNode; status?: Status | null;
  active?: boolean; onClick?: () => void; tone: string; hint: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone}`} aria-hidden>{icon}</span>{label}
        </span>
        {status && <StatusBadge s={status} />}
      </div>
      <div className="mt-1.5 text-3xl font-semibold leading-tight text-slate-900 tabular-nums">
        {value}{unit && <span className="ml-1 text-sm font-normal text-slate-500">{unit}</span>}
      </div>
      <div className="mt-1 text-xs text-slate-500">{sub}</div>
    </>
  );
  const cls = `flex h-full flex-col rounded-xl border bg-white p-3 text-left transition-colors ${active ? 'border-(--brand-text) ring-1 ring-(--brand-text)' : 'border-slate-200'}`;
  return onClick
    ? <button type="button" title={hint} onClick={onClick} aria-pressed={active} className={`${cls} cursor-pointer hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-(--brand-text)`}>{body}</button>
    : <div title={hint} className={cls}>{body}</div>;
}

/** ขั้นตอนงานพร้อมจำนวน: น้ำหนัก/ส่วนสูง → NAF → B/C → จำหน่าย → มีรหัส */
function Flow({ s }: { s: Summary }) {
  const steps = [
    { icon: <PiScalesBold />, label: 'น้ำหนัก/ส่วนสูงแรกรับ', value: `${s.with_body}/${s.assessed}`, hint: 'ผู้ป่วยที่ประเมิน NAF แล้ว และมีน้ำหนักหรือส่วนสูงจากหน้าลงทะเบียน' },
    { icon: <PiClipboardTextBold />, label: 'ประเมิน NAF', value: nf.format(s.assessed), hint: 'ผู้ป่วยที่มีผล NAF อย่างน้อย 1 ครั้ง' },
    { icon: <PiWarningOctagonBold />, label: 'ระดับ B/C ต้องลงรหัส', value: nf.format(s.need_code), hint: 'ระดับที่รุนแรงที่สุดใน admit เป็น B หรือ C' },
    { icon: <PiSignOutBold />, label: 'จำหน่ายแล้ว', value: `${s.need_discharged}/${s.need_code}`, hint: 'ผู้ป่วย B/C ที่จำหน่ายแล้ว (ipt.dchdate ใน HIS)' },
    { icon: <PiFileTextBold />, label: 'มีรหัส E40–E46', value: `${s.coded_discharged}/${s.need_discharged}`, hint: 'ผู้ป่วย B/C ที่จำหน่ายแล้วและมีรหัส E40–E46 ใน HIS' },
  ];
  return (
    <ol className="flex items-stretch gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2" aria-label="ขั้นตอนงาน">
      {steps.map((st, i) => (
        <li key={st.label} className="flex shrink-0 items-center gap-1">
          <Tooltip title={st.hint}>
            <div className="flex min-w-32 items-center gap-2 rounded-lg px-2 py-1.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-(--brand-text)" aria-hidden>{st.icon}</span>
              <span className="leading-tight">
                <span className="block text-[11px] text-slate-500">{i + 1}. {st.label}</span>
                <span className="block text-sm font-semibold tabular-nums">{st.value}</span>
              </span>
            </div>
          </Tooltip>
          {i < steps.length - 1 && <PiArrowRightBold className="shrink-0 text-slate-300" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

/** ผู้ป่วย B/C รายเดือน แยกผลการลงรหัส */
function MonthlyCodingChart({ rows, dark }: { rows: Data['monthly']; dark: boolean }) {
  const surface = dark ? '#1f1f1f' : '#ffffff';
  const labels = rows.map(r => monthLabel(r.month));
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 36, right: 8, top: 40, bottom: 28 },
    /* บรรทัดเดียวเสมอ (จอแคบเลื่อนดูได้) ไม่ให้ตัดสองบรรทัดแล้วทับแกน */
    legend: { type: 'scroll', top: 0, left: 0, right: 0, itemWidth: 12, itemHeight: 12, data: CODING_SERIES.map(s => s.label) },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (ps: unknown) => {
        const r = rows[(ps as { dataIndex: number }[])[0]?.dataIndex ?? 0];
        if (!r) return '';
        return `<b>${monthLabel(r.month)}</b><br/>ต้องลงรหัส (B/C) ${r.need_code} ราย<br/>`
          + CODING_SERIES.map(s => `${s.label}: ${r[s.key]}`).join('<br/>')
          + `<br/>ความครบถ้วน ${pct(r.completeness)}`;
      },
    },
    xAxis: { type: 'category', data: labels, axisTick: { show: false }, axisLine: axisLine(dark) },
    /* หน่วย (ราย) อยู่ในคำอธิบายหัวการ์ด — ชื่อแกนชนกับ legend */
    yAxis: { type: 'value', minInterval: 1, splitLine: grid(dark) },
    series: CODING_SERIES.map((s, i) => ({
      name: s.label, type: 'bar', stack: 'n', barMaxWidth: 32, data: rows.map(r => r[s.key]),
      itemStyle: { color: dark ? s.dark : s.light, borderColor: surface, borderWidth: 1, borderRadius: i === CODING_SERIES.length - 1 ? [4, 4, 0, 0] : 0 },
      emphasis: { focus: 'series' },
    })),
  }, [rows, dark]);
  return <div ref={ref} style={{ height: 260 }} />;
}

/** ความครบถ้วนการลงรหัสรายเดือน เทียบเป้า */
function CompletenessChart({ rows, dark }: { rows: Data['monthly']; dark: boolean }) {
  const color = dark ? '#3fc9b0' : '#006b5f';
  const ref = useChart({
    textStyle: baseText(dark),
    grid: { left: 44, right: 16, top: 24, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      formatter: (ps: unknown) => {
        const r = rows[(ps as { dataIndex: number }[])[0]?.dataIndex ?? 0];
        return r ? `<b>${monthLabel(r.month)}</b><br/>มีรหัส ${r.coded_discharged} จาก ${r.need_discharged} ราย (${pct(r.completeness)})<br/>ตกหล่น ${r.missing_discharged} ราย` : '';
      },
    },
    xAxis: { type: 'category', data: rows.map(r => monthLabel(r.month)), boundaryGap: rows.length < 2, axisTick: { show: false }, axisLine: axisLine(dark) },
    yAxis: { type: 'value', min: 0, max: 100, splitLine: grid(dark), axisLabel: { formatter: '{value}%' } },
    series: [{
      name: 'ความครบถ้วน', type: 'line', data: rows.map(r => r.completeness), connectNulls: false,
      symbol: 'circle', symbolSize: 8, lineStyle: { width: 2, color }, itemStyle: { color, borderColor: dark ? '#1f1f1f' : '#fff', borderWidth: 2 },
      label: { show: true, position: 'top', color: baseText(dark).color, formatter: (p: unknown) => { const v = (p as { value: number | null }).value; return v === null ? '' : `${v}%`; } },
      markLine: { symbol: 'none', silent: true, label: { formatter: `เป้า ${TARGET.good}%`, color: baseText(dark).color, position: 'insideEndTop' }, lineStyle: { color: dark ? '#5a5a5a' : '#c9c8c4', type: 'solid', width: 1 }, data: [{ yAxis: TARGET.good }] },
    }],
  }, [rows, dark]);
  return <div ref={ref} style={{ height: 260 }} />;
}

/** ตารางรายงานรายเดือน/รายหอ — คอลัมน์เดียวกัน ใช้แนบรายงาน HA */
function TallyTable<T extends Tally>({ rows, total, first, rowKey }: {
  rows: T[]; total: Tally; first: { title: string; render: (r: T) => React.ReactNode }; rowKey: (r: T) => string;
}) {
  const cols: ColumnsType<T> = [
    { title: first.title, key: 'k', fixed: 'left', render: (_, r) => first.render(r) },
    { title: 'ประเมิน (ราย)', dataIndex: 'assessed', align: 'right' },
    { title: 'ครั้ง', dataIndex: 'assessments', align: 'right' },
    { title: 'A', key: 'a', align: 'right', render: (_, r) => r.levels.A },
    { title: 'B', key: 'b', align: 'right', render: (_, r) => r.levels.B },
    { title: 'C', key: 'c', align: 'right', render: (_, r) => r.levels.C },
    { title: 'ต้องลงรหัส', dataIndex: 'need_code', align: 'right', render: (n: number) => <b>{n}</b> },
    { title: 'จำหน่ายแล้ว', dataIndex: 'need_discharged', align: 'right' },
    { title: 'มีรหัส', dataIndex: 'coded_discharged', align: 'right' },
    { title: 'ตกหล่น', dataIndex: 'missing_discharged', align: 'right', render: (n: number) => <span className={n ? 'font-semibold text-red-600' : ''}>{n}</span> },
    {
      title: 'ความครบถ้วน', dataIndex: 'completeness', align: 'right',
      render: (v: number | null) => {
        const st = completenessStatus(v);
        return <span className="inline-flex items-center gap-1 font-semibold tabular-nums">{st && <st.icon size={13} style={{ color: st.color }} aria-label={st.label} />}{pct(v)}</span>;
      },
    },
    { title: 'ยังนอนอยู่', dataIndex: 'pending_admitted', align: 'right' },
  ];
  const cell = (i: number, v: React.ReactNode) => <Table.Summary.Cell index={i} align={i === 0 ? 'left' : 'right'}><b className="tabular-nums">{v}</b></Table.Summary.Cell>;
  return (
    <Table<T> rowKey={rowKey} size="small" pagination={false} dataSource={rows} columns={cols} scroll={{ x: 'max-content' }}
      locale={{ emptyText: 'ไม่มีข้อมูล' }}
      summary={() => rows.length > 1 ? (
        <Table.Summary fixed="bottom">
          <Table.Summary.Row className="bg-slate-50">
            {cell(0, 'รวม')}{cell(1, total.assessed)}{cell(2, total.assessments)}{cell(3, total.levels.A)}{cell(4, total.levels.B)}{cell(5, total.levels.C)}
            {cell(6, total.need_code)}{cell(7, total.need_discharged)}{cell(8, total.coded_discharged)}{cell(9, total.missing_discharged)}
            {cell(10, pct(total.completeness))}{cell(11, total.pending_admitted)}
          </Table.Summary.Row>
        </Table.Summary>
      ) : null} />
  );
}

export default function NafIcdPage() {
  const { message } = App.useApp();
  const { resolved } = useThemeMode();
  const dark = resolved === 'dark';
  /* ตรึงคอลัมน์สถานะ/ปุ่มเฉพาะจอกว้าง จอมือถือแคบจนเหลือที่ให้ชื่อน้อยเกินไป (กดแถวได้อยู่แล้ว) */
  const md = Grid.useBreakpoint().md;
  const [basis, setBasis] = useState<'naf' | 'dch'>('naf');
  const [range, setRange] = useState<[Dayjs, Dayjs]>([fiscalStart(dayjs()), dayjs()]);
  const [wards, setWards] = useState<{ his_code: string; ward_name: string }[]>([]);
  const [wardSel, setWardSel] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openAn, setOpenAn] = useState<string | null>(null);

  useEffect(() => {
    axios.get('/api/v1/system/wardsV1', { headers: authHeaders() })
      .then(r => setWards(Array.isArray(r.data) ? r.data : r.data?.data ?? []))
      .catch(() => setWards([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.post('/api/v1/nutrition/naf-icd/tracking', {
        date_from: range[0].format('YYYY-MM-DD'), date_to: range[1].format('YYYY-MM-DD'), basis, wards: wardSel,
      }, { headers: authHeaders() });
      setData(res.data.data);
      setError(null);
    } catch (e) {
      setData(null);
      setError((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [range, basis, wardSel]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดใหม่เมื่อเปลี่ยนช่วงวัน เกณฑ์วันที่ หรือหอ
  useEffect(() => { load(); }, [load]);

  /* คำค้นกรองเฉพาะรายชื่อ ตัวเลขผลงานไม่เปลี่ยน */
  const searched = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return (data?.patients ?? []).filter(p => !kw || p.an.includes(kw) || (p.hn ?? '').includes(kw) || (p.name ?? '').toLowerCase().includes(kw));
  }, [data, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: searched.length };
    for (const p of searched) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [searched]);
  const rows = useMemo(() => searched.filter(p => matchFilter(filter, p)), [searched, filter]);

  const s = data?.summary;
  const stale = data?.params.stale_days ?? 3;
  const basisWord = basis === 'dch' ? 'จำหน่าย' : 'ประเมินครั้งแรก';

  const exportExcel = () => {
    if (!data || !s) return;
    const wb = XLSX.utils.book_new();
    const sheet = (name: string, list: Record<string, unknown>[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(list.length ? list : [{}]), name);
    const tallyRow = (t: Tally) => ({
      'ประเมิน NAF (ราย)': t.assessed, 'ประเมิน (ครั้ง)': t.assessments, 'A': t.levels.A, 'B': t.levels.B, 'C': t.levels.C,
      'ต้องลงรหัส (B/C)': t.need_code, 'B/C จำหน่ายแล้ว': t.need_discharged, 'มีรหัส E40–E46': t.coded_discharged,
      'ตกหล่น': t.missing_discharged, 'ความครบถ้วน %': t.completeness, 'ตกหล่น %': t.missing_rate, 'ยังนอนอยู่': t.pending_admitted,
    });
    sheet('สรุป', [{ 'ช่วงวันที่': `${range[0].format('DD/MM/YYYY')} – ${range[1].format('DD/MM/YYYY')}`, 'นับตาม': `วันที่${basisWord}`, ...tallyRow(s) }]);
    sheet('รายเดือน', data.monthly.map(m => ({ 'เดือน': monthLabel(m.month), ...tallyRow(m) })));
    sheet('รายหอ', data.by_ward.map(w => ({ 'หอ': w.ward_name, ...tallyRow(w) })));
    sheet('รายชื่อ', rows.map(p => ({
      'สถานะ': STATUS_META[p.status].label, 'AN': p.an, 'HN': p.hn, 'ชื่อ-สกุล': p.name, 'หอ': p.ward_name,
      ...Object.fromEntries([1, 2, 3].map(n => { const r = p.rounds.find(x => x.round === n); return [`NAF ครั้งที่ ${n}`, r ? `${r.level} (${r.score})` : '']; })),
      'ระดับสูงสุด': p.worst, 'รหัสที่ควรลง': p.expected.code ?? '-', 'รหัส E40–E46 ใน HIS': p.codes?.join(', ') ?? 'ตรวจไม่ได้',
      'จำหน่าย': p.dch_at ?? 'ยังนอนอยู่', 'จำหน่ายมาแล้ว (วัน)': p.days_since_dch, 'ลงรหัสหลังจำหน่าย (วัน)': p.coding_days,
    })));
    XLSX.writeFile(wb, `ผลงานโภชนาการ_NAF_ICD10_${range[0].format('YYYYMMDD')}_${range[1].format('YYYYMMDD')}.xlsx`);
    message.success('ส่งออกแล้ว');
  };

  const columns: ColumnsType<Row> = [
    { title: 'สถานะ', dataIndex: 'status', width: 128, fixed: md ? 'left' : undefined, render: (st: CodingStatus) => <StatusTag s={st} /> },
    {
      title: 'ผู้ป่วย', key: 'pt', width: 210,
      render: (_, p) => (
        <div className="leading-tight">
          <div className="font-semibold">{p.name ?? '–'}</div>
          <div className="text-xs text-gray-500 tabular-nums">HN {p.hn ?? '–'} · AN {p.an}</div>
        </div>
      ),
    },
    { title: 'หอ', dataIndex: 'ward_name', width: 150, ellipsis: true },
    {
      title: 'NAF ครั้งที่ 1 · 2 · 3', key: 'naf', width: 190,
      render: (_, p) => (
        <div className="flex gap-1">
          {[1, 2, 3].map(n => {
            const r = p.rounds.find(x => x.round === n);
            return r
              ? <Tooltip key={n} title={`ครั้งที่ ${n} · ${beDT(r.at)} · ${r.score} คะแนน`}><Tag color={LEVEL_TAG[r.level]} className="m-0 w-14 text-center tabular-nums">{r.level} {r.score}</Tag></Tooltip>
              : <span key={n} className="inline-flex w-14 items-center justify-center rounded-md border border-dashed border-gray-300 text-xs text-gray-400" aria-label={`ครั้งที่ ${n} ยังไม่ประเมิน`}>–</span>;
          })}
        </div>
      ),
    },
    { title: 'ควรลงรหัส', key: 'exp', width: 90, render: (_, p) => p.expected.code ? <b className="tabular-nums">{p.expected.code}</b> : <span className="text-gray-400">–</span> },
    {
      title: 'ICD-10 ใน HIS', key: 'codes', width: 140,
      render: (_, p) => p.codes === null ? <span className="text-xs text-gray-400">ตรวจไม่ได้</span>
        : p.codes.length === 0 ? <span className={p.worst === 'A' ? 'text-xs text-gray-400' : 'text-xs font-semibold text-red-600'}>ยังไม่มี</span>
        : <div className="flex flex-wrap gap-1">{p.codes.map(c => <Tag key={c} color={p.status === 'coded_review' ? 'orange' : 'green'} className="m-0 tabular-nums">{c}</Tag>)}</div>,
    },
    {
      title: 'จำหน่าย', key: 'dch', width: 120,
      sorter: (a, b) => (a.days_since_dch ?? -1) - (b.days_since_dch ?? -1),
      render: (_, p) => p.dch_at ? (
        <div className="leading-tight tabular-nums">
          <div>{beDT(p.dch_at, false)}</div>
          <div className={`text-xs ${p.status === 'missing_discharged' && (p.days_since_dch ?? 0) > stale ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
            {p.days_since_dch === 0 ? 'วันนี้' : `${p.days_since_dch} วันที่แล้ว`}
          </div>
        </div>
      ) : <span className="text-xs text-gray-500">ยังนอนอยู่</span>,
    },
    { title: '', key: 'go', width: 92, fixed: md ? 'right' : undefined, render: (_, p) => <Button size="small" onClick={e => { e.stopPropagation(); setOpenAn(p.an); }}>ดูประวัติ</Button> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <Navbar />
      <div className="mx-auto flex max-w-7xl flex-col gap-4 p-3 sm:p-4 md:p-6">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
          <div>
            <Title level={4} className="m-0! text-(--brand-text)!">Dashboard ผลงานโภชนาการ</Title>
            <Text type="secondary" className="text-xs">
              ประเมิน NAF และความครบถ้วนของการลงรหัส ICD-10 (E40–E46) · ตัวชี้วัดคุณภาพ HA · C → E43 · B → E44.0 · A ไม่ต้องลงรหัส
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select mode="multiple" allowClear placeholder="ทุกหอ" className="min-w-48 flex-1 sm:flex-none" maxTagCount="responsive"
              value={wardSel} onChange={setWardSel} optionFilterProp="label" aria-label="กรองหอ"
              options={wards.map(w => ({ value: w.his_code, label: w.ward_name }))} />
            <Segmented value={basis} onChange={v => setBasis(v as 'naf' | 'dch')} aria-label="นับตามวันที่"
              options={[{ value: 'naf', label: 'วันที่ประเมิน' }, { value: 'dch', label: 'วันที่จำหน่าย' }]} />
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
            <Button icon={<PiArrowClockwiseBold />} onClick={load} loading={loading} aria-label="ตรวจ HIS ใหม่">ตรวจใหม่</Button>
            <Button onClick={exportExcel} disabled={!data} style={{ backgroundColor: '#217346', borderColor: '#217346', color: '#fff' }}>ส่งออก Excel</Button>
          </div>
        </div>

        {error && <Alert type="error" showIcon title="โหลดข้อมูลไม่สำเร็จ" description={error} />}
        {data && !data.params.his_ok && <Alert type="warning" showIcon title="อ่านรหัสวินิจฉัยจาก HIS ไม่ได้ในขณะนี้" description="แสดงผล NAF ได้ตามปกติ แต่ยังบอกสถานะการลงรหัสไม่ได้ กด “ตรวจใหม่” อีกครั้งภายหลัง" />}

        {loading && !data ? <DashboardSkeleton kpis={5} charts={2} /> : data && s && (
          <>
            {/* ตัวชี้วัดผลงาน — การ์ดที่กดได้จะกรองรายชื่อด้านล่าง */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              <KpiCard icon={<PiClipboardTextBold />} tone="bg-sky-50 text-sky-700" label="ประเมิน NAF" value={nf.format(s.assessed)} unit="ราย"
                active={filter === 'all'} onClick={() => setFilter('all')} hint="ผู้ป่วยที่มีผล NAF อย่างน้อย 1 ครั้ง"
                sub={<>{nf.format(s.assessments)} ครั้ง · A {s.levels.A} · B {s.levels.B} · C {s.levels.C}</>} />
              <KpiCard icon={<PiListChecksBold />} tone="bg-amber-50 text-amber-700" label="ต้องลงรหัส (B/C)" value={nf.format(s.need_code)} unit="ราย"
                active={filter === 'need'} onClick={() => setFilter('need')} hint="ระดับ NAF ที่รุนแรงที่สุดใน admit เป็น B หรือ C"
                sub={<>จำหน่ายแล้ว {s.need_discharged} · ยังนอนอยู่ {s.pending_admitted}</>} />
              <KpiCard icon={<PiCheckCircleBold />} tone="bg-green-50 text-green-700" label="ลงรหัสแล้ว" value={nf.format(s.coded)} unit="ราย"
                active={filter === 'coded'} onClick={() => setFilter('coded')} hint="ผู้ป่วย B/C ที่มีรหัส E40–E46 ใน HIS = ผลงานที่นับได้"
                sub={<>ตรงระดับ {s.coded_match} · ไม่ตรงระดับ {s.coded_review}{s.median_coding_days !== null && <> · ลงหลังจำหน่าย ~{s.median_coding_days} วัน</>}</>} />
              <KpiCard icon={<PiWarningOctagonBold />} tone="bg-red-50 text-red-700" label="รหัสตกหล่น" value={nf.format(s.missing_discharged)} unit="ราย"
                status={s.need_discharged ? (s.missing_discharged === 0 ? STATUS.good : STATUS.critical) : null}
                active={filter === 'missing_discharged'} onClick={() => setFilter('missing_discharged')} hint="ผู้ป่วย B/C ที่จำหน่ายแล้ว แต่ไม่มีรหัส E40–E46 ใน HIS = ผลงานที่หาย"
                sub={<>{pct(s.missing_rate)} ของ B/C ที่จำหน่ายแล้ว · เกิน {stale} วัน {s.missing_stale}</>} />
              <KpiCard icon={<PiTargetBold />} tone="bg-teal-50 text-(--brand-text)" label="ความครบถ้วน (HA)" value={pct(s.completeness)}
                status={completenessStatus(s.completeness)} hint={`B/C ที่จำหน่ายแล้วมีรหัส ÷ B/C ที่จำหน่ายแล้ว · เป้า ≥ ${TARGET.good}%`}
                sub={<>{s.coded_discharged}/{s.need_discharged} ราย · เป้า ≥ {TARGET.good}%</>} />
            </div>

            <Flow s={s} />

            {/* แนวโน้ม */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Section title="ผลการลงรหัสรายเดือน" hint={`ผู้ป่วย B/C (ราย) แยกตามผลการลงรหัส · เดือนตามวันที่${basisWord}`}>
                {data.monthly.some(m => m.need_code > 0) ? <MonthlyCodingChart rows={data.monthly} dark={dark} />
                  : <div className="py-16 text-center text-sm text-gray-500">ยังไม่มีผู้ป่วย B/C ในช่วงนี้</div>}
              </Section>
              <Section title="ความครบถ้วนการลงรหัสรายเดือน" hint={`B/C ที่จำหน่ายแล้วมีรหัส ÷ B/C ที่จำหน่ายแล้ว · เป้า ${TARGET.good}%`}>
                {data.monthly.some(m => m.completeness !== null) ? <CompletenessChart rows={data.monthly} dark={dark} />
                  : <div className="py-16 text-center text-sm text-gray-500">ยังไม่มีผู้ป่วย B/C ที่จำหน่ายแล้ว</div>}
              </Section>
            </div>

            {/* ตารางรายงาน */}
            <Section title="สรุปผลงาน" hint="ใช้แนบรายงานตัวชี้วัด · ส่งออก Excel ได้ทั้งสองแบบ">
              <Tabs size="small" items={[
                {
                  key: 'm', label: 'รายเดือน',
                  children: <TallyTable rows={data.monthly} total={s} rowKey={r => r.month} first={{ title: 'เดือน', render: r => monthLabel(r.month) }} />,
                },
                {
                  key: 'w', label: 'รายหอ',
                  children: <TallyTable rows={data.by_ward} total={s} rowKey={r => r.ward_name} first={{ title: 'หอ', render: r => r.ward_name }} />,
                },
              ]} />
            </Section>

            {/* รายชื่อ */}
            <Section title="รายชื่อผู้ป่วย" hint="กดแถวเพื่อดูประวัติ NAF ทั้ง 3 ครั้ง และรหัสวินิจฉัยทั้งหมดใน HIS">
              <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <Segmented<Filter> value={filter} onChange={setFilter} aria-label="กรองตามสถานะ" className="max-w-full overflow-x-auto"
                  options={[
                    ...FILTERS.filter(f => f.key === 'all' || (counts[f.key] ?? 0) > 0 || f.key === 'missing_discharged')
                      .map(f => ({ value: f.key, label: <span className="tabular-nums">{f.label} ({counts[f.key] ?? 0})</span> })),
                    ...(filter === 'need' ? [{ value: 'need' as Filter, label: <span className="tabular-nums">ต้องลงรหัส ({searched.filter(p => p.worst !== 'A').length})</span> }] : []),
                    ...(filter === 'coded' ? [{ value: 'coded' as Filter, label: <span className="tabular-nums">ลงรหัสแล้ว ({searched.filter(p => matchFilter('coded', p)).length})</span> }] : []),
                  ]} />
                <Input allowClear prefix={<PiMagnifyingGlassBold className="text-gray-400" />} placeholder="ค้น HN / AN / ชื่อ" className="w-full! lg:w-56!"
                  value={q} onChange={e => setQ(e.target.value)} aria-label="ค้นหาผู้ป่วย" />
              </div>
              <Table<Row> rowKey="an" size="small" dataSource={rows} columns={columns} scroll={{ x: 'max-content' }}
                pagination={{ pageSize: 20, hideOnSinglePage: true, showTotal: t => `${t} ราย` }}
                locale={{ emptyText: filter === 'missing_discharged' ? 'ไม่มีรหัสตกหล่น' : 'ไม่มีผู้ป่วยในช่วงนี้' }}
                onRow={p => ({ onClick: () => setOpenAn(p.an), className: 'cursor-pointer' })}
                rowClassName={p => (p.status === 'missing_discharged' ? 'bg-red-50/40' : '')} />
              <div className="mt-2 text-xs text-gray-500">
                หอ = หอของ NAF ครั้งล่าสุด · เดือน/ช่วงวันที่ตามวันที่{basisWord} · ตรวจกับ HIS ล่าสุด {beDT(data.params.generated_at)}
              </div>
            </Section>
          </>
        )}
      </div>
      <IcdDrawer an={openAn} open={!!openAn} onClose={() => setOpenAn(null)} />
    </div>
  );
}
