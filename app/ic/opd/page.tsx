'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { App, Card, Table, Tag, Select, Input, Button, DatePicker, Segmented, Tooltip } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Navbar from '../../components/Navbar';
import { PiVirusBold, PiShieldWarningBold, PiClockCountdownBold, PiCalendarCheckBold, PiUsersThreeBold } from 'react-icons/pi';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import { LabResultModal } from '@/app/components/ic/LabResult';
import { colorOfResistance } from '@/app/components/ic/resistance';
import { sourceOf, specimenTone } from '@/app/components/ic/specimen';
import {
  CRITICAL, GroupChips, MDR_TABLE_CLASS, SpecimenTags, StatTiles, beShort, countBy, countGroups, countOptionRender,
  countSpecimens, groupRank, hitMatches, parseResult, specimenOptionRender, type Group, type MdrHitBase, type StatTileDef,
} from '@/app/components/ic/mdrList';

dayjs.extend(buddhistEra);
dayjs.locale('th');

/** แถวจาก /ic/opd-patient-history-daily: การมารับบริการหนึ่งครั้ง (vn) ในช่วงที่เลือก + ผลเพาะเชื้อล่าสุดต่อกลุ่มใน 90 วันก่อนมา */
interface OpdInfectionPatient {
  vn: string;
  hn: string;
  vstdate: string;
  ptname: string;
  department: string;
  spcname: string;
  cre: string | null; cre_date: string | null; labno_cre: string | null;
  vre: string | null; vre_date: string | null; labno_vre: string | null;
  mrsa: string | null; mrsa_date: string | null; labno_mrsa: string | null;
  escr: string | null; escr_date: string | null; labno_escr: string | null;
  mdr: string | null; mdr_date: string | null; labno_mdr: string | null;
  /** สิ่งส่งตรวจตามที่แล็บรายงาน ต่อคอลัมน์ เช่น cre_specimen = "Urine" (backend ใหม่) */
  [s: `${string}_specimen`]: string | null | undefined;
}

const COLS = ['cre', 'vre', 'mrsa', 'escr', 'mdr'] as const;

interface Hit extends MdrHitBase {
  /** พบก่อนวันมาตรวจกี่วัน */
  before: number | null;
}

interface Row extends OpdInfectionPatient {
  hits: Hit[];
  critical: boolean;
  latest: string | null;
  /** ผลล่าสุดก่อนวันมาตรวจกี่วัน */
  latestBefore: number | null;
  /** โหมดรายคน: ทุกครั้งที่มาในช่วงที่เลือก ใหม่สุดก่อน (แถวนี้คือครั้งล่าสุด) */
  visits?: { vn: string; vstdate: string; department: string }[];
}

/** ช่วงที่เลือกได้ยาวสุด ต้องตรงกับ OPD_RANGE_MAX_DAYS ฝั่งเซิร์ฟเวอร์ */
const MAX_DAYS = 31;

const RANGE_PRESETS: { label: string; value: () => [Dayjs, Dayjs] }[] = [
  { label: 'วันนี้', value: () => [dayjs(), dayjs()] },
  { label: 'เมื่อวาน', value: () => [dayjs().subtract(1, 'day'), dayjs().subtract(1, 'day')] },
  { label: '7 วัน', value: () => [dayjs().subtract(6, 'day'), dayjs()] },
  { label: '14 วัน', value: () => [dayjs().subtract(13, 'day'), dayjs()] },
  { label: '30 วัน', value: () => [dayjs().subtract(29, 'day'), dayjs()] },
  { label: 'เดือนนี้', value: () => [dayjs().startOf('month'), dayjs()] },
];

/**
 * รวมเป็นรายคน: เก็บครั้งที่มาล่าสุดเป็นแถวหลัก (ผล 90 วันนับจากครั้งนั้น ซึ่งใหม่ที่สุด)
 * แล้วแนบรายการทุกครั้งที่มาไว้ดู — คนที่มาบ่อยไม่ต้องกินหลายแถว
 */
const byPatient = (rows: Row[]): Row[] => {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const cur = m.get(r.hn);
    const v = { vn: r.vn, vstdate: r.vstdate, department: r.department };
    if (!cur) m.set(r.hn, { ...r, visits: [v] });
    else {
      const visits = [...(cur.visits ?? []), v].sort((a, b) => b.vstdate.localeCompare(a.vstdate) || b.vn.localeCompare(a.vn));
      m.set(r.hn, r.vstdate > cur.vstdate || (r.vstdate === cur.vstdate && r.vn > cur.vn) ? { ...r, visits } : { ...cur, visits });
    }
  }
  return [...m.values()];
};

/**
 * จำนวนวันจากวันที่พบเชื้อ ถึงวันที่ผู้ป่วยมารับบริการ
 * นับเทียบกับวันมาตรวจ ไม่ใช่วันนี้ เพราะหน้านี้ย้อนดูวันอื่นได้ และตรงกับเกณฑ์ดึงข้อมูล (90 วันก่อนมา)
 * ตัดเวลาออกทั้งสองฝั่งก่อนลบ ไม่งั้นผลที่ออกตอนเย็นจะนับขาดไปหนึ่งวัน
 */
const daysBefore = (date: string | null, ref: string | null): number | null => {
  if (!date || !ref) return null;
  const d = dayjs(date);
  const r = dayjs(ref);
  if (!d.isValid() || !r.isValid()) return null;
  return r.startOf('day').diff(d.startOf('day'), 'day');
};

const beforeLabel = (n: number | null): string => {
  if (n === null) return '-';
  if (n < 0) return `หลังมาตรวจ ${Math.abs(n)} วัน`;  // ผลออกหลังวันมาตรวจ ต้องเห็นว่าผิดปกติ
  if (n === 0) return 'วันที่มาตรวจ';
  return `ก่อนมา ${n} วัน`;
};

/** รวมผลจากทุกคอลัมน์เป็นรายการเดียว ตัดซ้ำด้วยเลขแล็บ + ข้อความผล ("(CRE,ESCR)" ตรงทั้ง %cre% และ %escr%) */
const toRow = (p: OpdInfectionPatient): Row => {
  const seen = new Set<string>();
  const hits: Hit[] = [];
  for (const c of COLS) {
    const raw = p[c];
    if (!raw) continue;
    const date = p[`${c}_date`];
    const labNo = p[`labno_${c}`];
    const key = `${labNo ?? ''}|${raw}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const specimen = String(p[`${c}_specimen`] ?? '').trim();
    hits.push({ ...parseResult(raw), date, labNo, specimen, source: sourceOf(specimen), before: daysBefore(date, p.vstdate) });
  }
  hits.sort((a, b) => groupRank(a.group) - groupRank(b.group) || (b.date ?? '').localeCompare(a.date ?? ''));
  const latest = hits.reduce<string | null>((acc, h) => (h.date && (!acc || dayjs(h.date).isAfter(dayjs(acc))) ? h.date : acc), null);
  return { ...p, hits, critical: hits.some(h => CRITICAL.includes(h.group)), latest, latestBefore: daysBefore(latest, p.vstdate) };
};

type Quick = 'all' | 'critical' | 'd7' | 'd30';
type View = 'visit' | 'patient';
const NO_DEPT = '(ไม่ระบุแผนก)';

const OpdInfectionPage = () => {
  const { message } = App.useApp();
  const [patients, setPatients] = useState<OpdInfectionPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<dayjs.Dayjs | null>(null);
  /* ค่าเริ่มต้นคือวันนี้ตามเครื่องผู้ใช้ (ช่วงวันเดียว) */
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs(), dayjs()]);
  /* หลายวัน คนเดิมมาซ้ำได้หลายครั้ง: ดูทีละครั้งที่มา หรือรวมเป็นรายคน */
  const [view, setView] = useState<View>('visit');
  const [tick, setTick] = useState(0);
  const [selectedDept, setSelectedDept] = useState<string | undefined>();
  const [selectedSpclty, setSelectedSpclty] = useState<string | undefined>();
  const [selectedSpecimen, setSelectedSpecimen] = useState<string | undefined>();
  const [group, setGroup] = useState<Group | 'all'>('all');
  const [quick, setQuick] = useState<Quick>('all');
  const [search, setSearch] = useState('');
  /* คุมเลขหน้าเอง เพราะคอลัมน์ลำดับต้องนับต่อจากหน้าก่อนหน้า */
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [lab, setLab] = useState<{ labNo: string; subtitle: string } | null>(null);
  const router = useRouter();
  const fromKey = range[0].format('YYYY-MM-DD');
  const toKey = range[1].format('YYYY-MM-DD');
  const singleDay = fromKey === toKey;

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        if (!token) {
          message.error('ไม่พบ Token สำหรับการยืนยันตัวตน');
          router.push('/');
          return;
        }
        const res = await axios.get('/api/v1/ic/opd-patient-history-daily', {
          headers: { Authorization: `Bearer ${token}` },
          params: { from: fromKey, to: toKey },
        });
        if (res.data.success && Array.isArray(res.data.data)) {
          setPatients(res.data.data);
          setLoadedAt(dayjs());
        } else {
          message.error('รูปแบบข้อมูลผู้ป่วยไม่ถูกต้อง หรือดึงข้อมูลล้มเหลว');
          setPatients([]);
        }
      } catch (error) {
        console.error('Error fetching infection data:', error);
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          message.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
          router.push('/');
        } else if (axios.isAxiosError(error) && error.response?.status === 400) {
          message.error(error.response.data?.message ?? 'ช่วงวันที่ไม่ถูกต้อง');
          setPatients([]);
        } else {
          message.error('เกิดข้อผิดพลาดในการดึงข้อมูลผู้ป่วยติดเชื้อ');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [router, fromKey, toKey, tick, message]);

  const visitRows = useMemo(() => patients.map(toRow), [patients]);
  const personCount = useMemo(() => new Set(patients.map(p => p.hn)).size, [patients]);
  /* วันเดียวแทบไม่มีคนมาซ้ำ โหมดรายคนมีผลจริงเมื่อเลือกหลายวัน */
  const perPatient = view === 'patient' && !singleDay;
  const rows = useMemo(() => (perPatient ? byPatient(visitRows) : visitRows), [visitRows, perPatient]);
  const unit = perPatient ? 'คน' : 'ครั้ง';

  const deptStats = useMemo(() => countBy(rows, r => r.department?.trim() || NO_DEPT, 'count'), [rows]);
  const inDept = useMemo(() => (selectedDept ? rows.filter(r => (r.department?.trim() || NO_DEPT) === selectedDept) : rows), [rows, selectedDept]);
  const spcltyStats = useMemo(() => countBy(inDept, r => r.spcname?.trim() || NO_DEPT, 'count'), [inDept]);
  const scoped = useMemo(
    () => (selectedSpclty ? inDept.filter(r => (r.spcname?.trim() || NO_DEPT) === selectedSpclty) : inDept),
    [inDept, selectedSpclty],
  );

  const counts = useMemo(() => ({
    all: scoped.length,
    critical: scoped.filter(r => r.critical).length,
    d7: scoped.filter(r => r.latestBefore !== null && r.latestBefore >= 0 && r.latestBefore <= 7).length,
    d30: scoped.filter(r => r.latestBefore !== null && r.latestBefore >= 0 && r.latestBefore <= 30).length,
    groups: countGroups(scoped),
  }), [scoped]);
  const specimenStats = useMemo(() => countSpecimens(scoped), [scoped]);

  const hitFilterOn = group !== 'all' || !!selectedSpecimen;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const inWin = (r: Row, n: number) => r.latestBefore !== null && r.latestBefore >= 0 && r.latestBefore <= n;
    return scoped.filter(r =>
      r.hits.some(h => hitMatches(h, group, selectedSpecimen)) &&
      (quick === 'all' || (quick === 'critical' && r.critical) || (quick === 'd7' && inWin(r, 7)) || (quick === 'd30' && inWin(r, 30))) &&
      (!q || [r.ptname, r.hn, r.vn, r.department, r.spcname].some(v => String(v ?? '').toLowerCase().includes(q))),
    );
  }, [scoped, group, quick, search, selectedSpecimen]);

  const reset = () => { setPage(1); };
  const isToday = singleDay && range[0].isSame(dayjs(), 'day');
  const dayTotal = range[1].startOf('day').diff(range[0].startOf('day'), 'day') + 1;
  const rangeLabel = singleDay
    ? `วันที่ ${range[0].format('D MMMM BBBB')}`
    : `ระหว่าง ${range[0].format('D MMM BBBB')} – ${range[1].format('D MMM BBBB')} (${dayTotal} วัน)`;

  const tiles: StatTileDef<Quick>[] = [
    {
      key: 'all',
      label: singleDay ? 'ผู้มารับบริการที่มีผลเชื้อดื้อยา' : perPatient ? `ผู้ป่วยที่มีผลเชื้อดื้อยา` : `ครั้งที่มารับบริการ (${personCount} คน)`,
      value: counts.all, icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700',
      hint: singleDay
        ? 'ผู้มารับบริการในวันที่เลือก ที่มีผลเพาะเชื้อดื้อยาภายใน 90 วันก่อนมา'
        : perPatient ? 'นับรายคน ใช้ครั้งที่มาล่าสุดในช่วงที่เลือก' : 'นับทุกครั้งที่มา คนเดิมมาหลายครั้งนับหลายครั้ง — สลับเป็น "รายคน" เพื่อนับคน',
    },
    { key: 'critical', label: 'ต้องแยกผู้ป่วย', value: counts.critical, icon: <PiShieldWarningBold />, tone: counts.critical ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500', hint: 'มีเชื้อกลุ่ม CRE / CRAB / CRPA / VRE — ใช้ contact precaution แยกจุดรอตรวจ/ห้องตรวจ' },
    { key: 'd7', label: 'พบภายใน 7 วันก่อนมา', value: counts.d7, icon: <PiClockCountdownBold />, tone: counts.d7 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500', hint: 'ผลยืนยันไม่เกิน 7 วันก่อนวันมารับบริการ' },
    { key: 'd30', label: 'พบภายใน 30 วันก่อนมา', value: counts.d30, icon: <PiCalendarCheckBold />, tone: counts.d30 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500', hint: 'ผลยืนยันไม่เกิน 30 วันก่อนวันมารับบริการ' },
  ];

  const openLab = (r: Row, h: Hit) => {
    if (!h.labNo) return;
    const subtitle = [r.ptname, `${h.organism} (${h.label})`, h.date && `ผลวันที่ ${beShort(h.date)}`].filter(Boolean).join(' · ');
    setLab({ labNo: h.labNo, subtitle });
  };

  const columns: ColumnsType<Row> = [
    {
      title: '#', key: 'seq', width: 48, align: 'center', fixed: 'left',
      render: (_, __, index) => <span className="text-gray-400 tabular-nums">{(page - 1) * pageSize + index + 1}</span>,
    },
    {
      title: 'ผู้ป่วย', key: 'pt', width: 220, fixed: 'left',
      sorter: (a, b) => (a.ptname ?? '').localeCompare(b.ptname ?? '', 'th'),
      render: (_, r) => (
        <div className="min-w-0">
          <div className="font-semibold text-gray-900 leading-snug">{r.ptname}</div>
          <div className="text-xs text-gray-500 tabular-nums">HN {r.hn}</div>
        </div>
      ),
    },
    ...(singleDay ? [] : [{
      title: 'วันที่มา', key: 'vstdate', width: 118,
      sorter: (a: Row, b: Row) => a.vstdate.localeCompare(b.vstdate),
      render: (_: unknown, r: Row) => (
        <div className="leading-snug tabular-nums">
          <div className="text-gray-800">{beShort(r.vstdate)}</div>
          {r.visits && r.visits.length > 1 && (
            <Tooltip title={<ul className="m-0 list-none p-0">{r.visits.map(v => <li key={v.vn}>{beShort(v.vstdate)} · {v.department || '-'}</li>)}</ul>}>
              <span className="cursor-help text-xs text-teal-700 underline decoration-dotted">มา {r.visits.length} ครั้ง</span>
            </Tooltip>
          )}
        </div>
      ),
    }]),
    {
      title: 'จุดบริการ / แผนก', key: 'dept', width: 200,
      sorter: (a, b) => (a.department ?? '').localeCompare(b.department ?? '', 'th'),
      render: (_, r) => (
        <div className="leading-snug">
          <div className="text-gray-800">{r.department || '-'}</div>
          {r.spcname && <span className="text-xs text-gray-500">{r.spcname}</span>}
        </div>
      ),
    },
    {
      title: 'สิ่งส่งตรวจ', key: 'specimen', width: 112,
      sorter: (a, b) => (a.hits[0]?.source ?? '').localeCompare(b.hits[0]?.source ?? ''),
      render: (_, r) => <SpecimenTags hits={r.hits} selected={selectedSpecimen} />,
    },
    {
      title: 'ผลเพาะเชื้อดื้อยา (90 วันก่อนมา)', key: 'hits', width: 380,
      render: (_, r) => (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {r.hits.map((h, i) => {
            const body = (
              <>
                <Tag color={colorOfResistance(h.label)} className="m-0! min-w-21 shrink-0 text-center font-semibold">{h.label}</Tag>
                <span className="min-w-0">
                  <i className="text-gray-800">{h.organism}</i>
                  {h.specimen && <span className={`ml-1.5 rounded border px-1.5 py-px text-[11px] ${specimenTone(h.specimen).tone}`}>{h.specimen}</span>}
                  <span className="block text-[11px] text-gray-500 tabular-nums">
                    ผลออก {beShort(h.date)} · <span className={h.before !== null && h.before >= 0 && h.before <= 7 ? 'font-semibold text-orange-700' : ''}>{beforeLabel(h.before)}</span>
                  </span>
                </span>
              </>
            );
            return (
              <li key={i} className={hitFilterOn && !hitMatches(h, group, selectedSpecimen) ? 'opacity-45' : undefined}>
                {h.labNo ? (
                  <button type="button" onClick={() => openLab(r, h)} aria-label={`ดูผลแล็บ ${h.organism} (${h.label})`}
                    className="flex w-full cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 text-left hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-teal-600">
                    {body}
                  </button>
                ) : <div className="flex items-start gap-2 px-1 py-0.5">{body}</div>}
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      title: 'พบล่าสุด', key: 'latest', width: 130, align: 'center', defaultSortOrder: 'ascend',
      /* รายที่พบใกล้วันมาตรวจขึ้นก่อน รายที่ไม่มีวันที่ไปท้ายเสมอ */
      sorter: (a, b) => {
        if (a.latestBefore === null) return 1;
        if (b.latestBefore === null) return -1;
        return a.latestBefore - b.latestBefore;
      },
      render: (_, r) => {
        const n = r.latestBefore;
        if (n === null) return <span className="text-gray-300">-</span>;
        const color = n <= 7 ? 'red' : n <= 30 ? 'orange' : 'default';
        return <Tag color={color} className="m-0! font-semibold">{beforeLabel(n)}</Tag>;
      },
    },
  ];

  const filterActive = group !== 'all' || quick !== 'all' || !!search.trim() || !!selectedDept || !!selectedSpclty || !!selectedSpecimen;
  const clearFilters = () => {
    setGroup('all'); setQuick('all'); setSearch('');
    setSelectedDept(undefined); setSelectedSpclty(undefined); setSelectedSpecimen(undefined);
    reset();
  };
  /* เปลี่ยนช่วง = รายชื่อชุดใหม่ ตัวกรองแผนก/สาขาเดิมอาจไม่มีในช่วงใหม่ จึงล้างทิ้งด้วย */
  const changeRange = (r: [Dayjs, Dayjs]) => {
    setRange(r);
    setSelectedDept(undefined); setSelectedSpclty(undefined); setSelectedSpecimen(undefined);
    reset();
  };

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-400 mx-auto">
        {/* หัวหน้า */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiVirusBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              {/* 90 วัน = ช่วงที่ย้อนหาผลเพาะเชื้อ นับจากวันที่มาแต่ละครั้ง ไม่ใช่ช่วงที่มารับบริการ */}
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ผู้ป่วยนอกที่มีผลเชื้อดื้อยา</h1>
              <div className="text-white/80 text-sm">
                ผู้มารับบริการ{rangeLabel} ที่มีผลเพาะเชื้อดื้อยาใน 90 วันก่อนมา
                {loadedAt ? ` · ข้อมูล ณ ${loadedAt.format('HH:mm')} น.` : ''}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DatePicker.RangePicker
              value={range}
              onChange={v => { if (v?.[0] && v[1]) changeRange([v[0], v[1]]); }}
              format="DD/MM/BBBB"
              allowClear={false}
              presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.value() }))}
              /* กันวันในอนาคต (ยังไม่มีใครมา) และช่วงยาวเกิน 31 วัน (เซิร์ฟเวอร์ปฏิเสธ — ช่วงยาวคิวรีช้ามาก) */
              maxDate={dayjs()}
              disabledDate={(d, info) => {
                if (d.isAfter(dayjs(), 'day')) return true;
                const from = info?.from;
                return !!from && Math.abs(d.startOf('day').diff(from.startOf('day'), 'day')) >= MAX_DAYS;
              }}
              disabled={loading}
              className="w-full! sm:w-auto!"
              aria-label="ช่วงวันที่มารับบริการ"
            />
            {!isToday && <Button onClick={() => changeRange([dayjs(), dayjs()])} disabled={loading}>วันนี้</Button>}
            <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading} aria-label="โหลดข้อมูลใหม่">โหลดใหม่</Button>
          </div>
        </div>

        {/* การ์ดสรุป — กดเพื่อกรอง กดซ้ำ = ทั้งหมด */}
        <StatTiles tiles={tiles} active={quick} pending={loading && !loadedAt}
          onToggle={k => { setQuick(cur => (cur === k ? 'all' : k)); reset(); }} />

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* แถบค้นหา/กรอง */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / HN / แผนก"
              allowClear
              value={search}
              onChange={e => { setSearch(e.target.value); reset(); }}
              className="w-full! sm:w-64!"
              aria-label="ค้นหาผู้ป่วย"
            />
            <Select
              allowClear
              showSearch
              placeholder="ทุกจุดบริการ"
              optionFilterProp="label"
              value={selectedDept}
              /* สาขาที่เลือกไว้อาจไม่มีในจุดบริการใหม่ ล้างทิ้งเพื่อไม่ให้ตารางว่างโดยไม่รู้สาเหตุ */
              onChange={v => { setSelectedDept(v); setSelectedSpclty(undefined); reset(); }}
              className="w-full! sm:w-64!"
              aria-label="จุดบริการ"
              options={deptStats.map(([name]) => ({ value: name, label: name }))}
              optionRender={countOptionRender(deptStats)}
            />
            <Select
              allowClear
              showSearch
              placeholder="ทุกแผนกที่ตรวจ"
              optionFilterProp="label"
              value={selectedSpclty}
              onChange={v => { setSelectedSpclty(v); reset(); }}
              className="w-full! sm:w-56!"
              aria-label="แผนกที่ตรวจ"
              options={spcltyStats.map(([name]) => ({ value: name, label: name }))}
              optionRender={countOptionRender(spcltyStats)}
            />
            <Select
              allowClear
              showSearch
              placeholder="ทุกสิ่งส่งตรวจ"
              optionFilterProp="label"
              value={selectedSpecimen}
              onChange={v => { setSelectedSpecimen(v); reset(); }}
              className="w-full! sm:w-48!"
              aria-label="สิ่งส่งตรวจ (Specimen)"
              options={specimenStats.map(([name]) => ({ value: name, label: name }))}
              optionRender={specimenOptionRender(specimenStats)}
            />
            {!singleDay && (
              <Segmented<View>
                value={view}
                onChange={v => { setView(v); reset(); }}
                options={[{ value: 'visit', label: 'ทุกครั้งที่มา' }, { value: 'patient', label: 'รายคน' }]}
                aria-label="นับรายครั้งหรือรายคน"
              />
            )}
            {filterActive && <Button type="link" size="small" onClick={clearFilters}>ล้างตัวกรอง</Button>}
            <span className="ml-auto text-xs text-gray-500" aria-live="polite">แสดง {filtered.length} จาก {rows.length} {unit}</span>
          </div>

          {/* ชิปกลุ่มเชื้อ */}
          <GroupChips total={counts.all} groups={counts.groups} value={group} onChange={g => { setGroup(g); reset(); }} />

          <Table
            columns={columns}
            dataSource={filtered}
            rowKey={perPatient ? 'hn' : 'vn'}
            {...tableLoading(loading, filtered)}
            rowClassName={r => (r.critical ? 'ic-crit' : '')}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              showTotal: (total, r) => `${r[0]}-${r[1]} จาก ${total} ${unit}`,
              onChange: (p, size) => { setPage(p); setPageSize(size); },
            }}
            locale={{ emptyText: filterActive ? 'ไม่พบผู้ป่วยตามตัวกรอง' : `ไม่มีผู้มารับบริการ${rangeLabel} ที่มีผลเชื้อดื้อยาใน 90 วันก่อนมา` }}
            size="small"
            scroll={{ x: 'max-content' }}
            className={MDR_TABLE_CLASS}
          />
          <p className="mt-2 mb-0 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
            <i className="inline-block h-3 w-0.75 rounded-sm bg-red-600" aria-hidden /> แถบแดง = มีเชื้อกลุ่มที่ต้องแยกผู้ป่วย (CRE/CRAB/CRPA/VRE)
            · “ก่อนมา N วัน” นับจากวันที่ผลออกถึงวันมารับบริการ · กดที่ผลเพื่อดูรายงานแล็บ
          </p>
        </Card>
      </div>
      <LabResultModal labNo={lab?.labNo ?? null} subtitle={lab?.subtitle} onClose={() => setLab(null)} />
    </div>
  );
};

export default OpdInfectionPage;
