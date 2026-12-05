'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { App, Card, Table, Tag, Select, Input, Button } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import 'dayjs/locale/th';
import Navbar from '../../components/Navbar';
import { PiVirusBold, PiShieldWarningBold, PiClockCountdownBold, PiHospitalBold, PiUsersThreeBold } from 'react-icons/pi';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import { LabResultModal } from '@/app/components/ic/LabResult';
import { colorOfResistance } from '@/app/components/ic/resistance';
import { sourceOf, specimenTone } from '@/app/components/ic/specimen';
import {
  CRITICAL, GroupChips, MDR_TABLE_CLASS, SpecimenTags, StatTiles, beShort, countBy, countGroups, countOptionRender,
  countSpecimens, groupRank, hitMatches, parseResult, specimenOptionRender, type Group, type MdrHitBase, type StatTileDef,
} from '@/app/components/ic/mdrList';

dayjs.locale('th');

/** แถวจาก /ic/ipd-patient-history-daily: ผู้ป่วยในปัจจุบัน + ผลเพาะเชื้อล่าสุดต่อกลุ่ม (ค้นด้วยคำใน ResultValue) */
interface InfectionPatient {
  an: string;
  hn: string;
  ptname: string;
  bedno: string;
  incdoctor: string;
  wname: string;
  ds: number;
  /** วันรับเข้า (backend ใหม่) — ไม่มีคิดจาก ds */
  regdate?: string | null;
  cre: string | null; cre_date: string | null; cre_labno: string | null;
  vre: string | null; vre_date: string | null; vre_labno: string | null;
  mrsa: string | null; mrsa_date: string | null; mrsa_labno: string | null;
  escr: string | null; escr_date: string | null; escr_labno: string | null;
  mdr: string | null; mdr_date: string | null; mdr_labno: string | null;
  /** วันเก็บสิ่งส่งตรวจ (วันสั่งตรวจใน lab_head) ต่อคอลัมน์ เช่น cre_spec_date */
  [k: `${string}_spec_date`]: string | null | undefined;
  /** สิ่งส่งตรวจตามที่แล็บรายงาน ต่อคอลัมน์ เช่น cre_specimen = "Blood II" (backend ใหม่) */
  [s: `${string}_specimen`]: string | null | undefined;
}

const COLS = ['cre', 'vre', 'mrsa', 'escr', 'mdr'] as const;

/** วันนอนที่ 4 ขึ้นไป = พบหลังรับเข้า (นิยาม hospital-onset ของ NHSN LabID วันรับเข้า = วันที่ 1) */
const HO_DAY = 4;

interface Hit extends MdrHitBase {
  /** วันนอนที่เก็บสิ่งส่งตรวจ (วันรับเข้า = 1) · null = ก่อนรับเข้าหรือไม่มีวันที่ */
  hospDay: number | null;
  /** false = ไม่มีวันเก็บ ใช้วันยืนยันผลแทน (ช้ากว่าจริง 2-3 วัน) */
  bySpec: boolean;
}

interface Row extends InfectionPatient {
  hits: Hit[];
  critical: boolean;
  latest: string | null;
  latestAgo: number | null;
  ho: boolean;
}

/**
 * จำนวนวันนับจากวันนี้ย้อนกลับไปถึงวันที่กำหนด
 * ตัดเวลาออกทั้งสองฝั่งก่อนลบ ไม่งั้นผลที่ออกเมื่อวานตอนเย็นจะเป็น 0 วันตอนเช้าแล้วเป็น 1 วันตอนบ่าย
 */
const daysAgo = (date: string | null): number | null => {
  if (!date) return null;
  const d = dayjs(date);
  if (!d.isValid()) return null;
  return dayjs().startOf('day').diff(d.startOf('day'), 'day');
};

const agoLabel = (n: number | null): string => {
  if (n === null) return '-';
  if (n < 0) return `อีก ${Math.abs(n)} วัน`;   // วันที่ล่วงหน้า = ข้อมูลผิด ต้องเห็นว่าผิด
  if (n === 0) return 'วันนี้';
  if (n === 1) return 'เมื่อวาน';
  return `${n} วันที่แล้ว`;
};

/**
 * รวมผลจากทุกคอลัมน์เป็นรายการเดียว
 * ผลเดียวกันอาจถูกค้นเจอหลายคอลัมน์ (เช่น "(CRE,ESCR)" ตรงทั้ง %cre% และ %escr%) จึงตัดซ้ำด้วยเลขแล็บ + ข้อความผล
 */
const toRow = (p: InfectionPatient): Row => {
  const reg = p.regdate ? dayjs(p.regdate) : null;
  const admit = reg?.isValid() ? reg.startOf('day') : dayjs().startOf('day').subtract(Math.max(0, (p.ds ?? 1) - 1), 'day');
  const seen = new Set<string>();
  const hits: Hit[] = [];
  for (const c of COLS) {
    const raw = p[c];
    if (!raw) continue;
    const date = p[`${c}_date`];
    const labNo = p[`${c}_labno`];
    const key = `${labNo ?? ''}|${raw}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const spec = p[`${c}_spec_date`];
    const d = spec ? dayjs(spec) : date ? dayjs(date) : null;
    const hd = d?.isValid() ? d.startOf('day').diff(admit, 'day') + 1 : null;
    const specimen = String(p[`${c}_specimen`] ?? '').trim();
    hits.push({ ...parseResult(raw), date, labNo, hospDay: hd !== null && hd >= 1 ? hd : null, bySpec: !!spec, specimen, source: sourceOf(specimen) });
  }
  hits.sort((a, b) => groupRank(a.group) - groupRank(b.group) || (b.date ?? '').localeCompare(a.date ?? ''));
  const latest = hits.reduce<string | null>((acc, h) => (h.date && (!acc || dayjs(h.date).isAfter(dayjs(acc))) ? h.date : acc), null);
  return {
    ...p,
    hits,
    critical: hits.some(h => CRITICAL.includes(h.group)),
    latest,
    latestAgo: daysAgo(latest),
    ho: hits.some(h => (h.hospDay ?? 0) >= HO_DAY),
  };
};

type Quick = 'all' | 'critical' | 'recent' | 'ho';
const NO_DOCTOR = '(ไม่ระบุแพทย์)';

const InfectionControlPage = () => {
  const { message } = App.useApp();
  const [patients, setPatients] = useState<InfectionPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<dayjs.Dayjs | null>(null);
  const [tick, setTick] = useState(0);
  const [selectedWard, setSelectedWard] = useState<string | undefined>();
  const [group, setGroup] = useState<Group | 'all'>('all');
  const [selectedDoctor, setSelectedDoctor] = useState<string | undefined>();
  const [selectedSpecimen, setSelectedSpecimen] = useState<string | undefined>();
  const [quick, setQuick] = useState<Quick>('all');
  const [search, setSearch] = useState('');
  /* คุมเลขหน้าเอง เพราะคอลัมน์ลำดับต้องนับต่อจากหน้าก่อนหน้า */
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [lab, setLab] = useState<{ labNo: string; subtitle: string } | null>(null);
  const router = useRouter();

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
        const res = await axios.get('/api/v1/ic/ipd-patient-history-daily', { headers: { Authorization: `Bearer ${token}` } });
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
        } else {
          message.error('เกิดข้อผิดพลาดในการดึงข้อมูลผู้ป่วยติดเชื้อ');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [router, tick, message]);

  const rows = useMemo(() => patients.map(toRow), [patients]);

  /* ตัวกรองหอ: ใช้ชื่อจากข้อมูลชุดเดียวกับตาราง เพราะชื่อหอฝั่ง HIS กับ PG สะกดไม่ตรงกัน */
  const wardStats = useMemo(() => countBy(rows, r => r.wname), [rows]);

  /* นับตัวเลขบนการ์ด/ชิปจากผู้ป่วยในหอที่เลือก (ยังไม่กรองกลุ่มเชื้อ) */
  const inWard = useMemo(() => (selectedWard ? rows.filter(r => r.wname === selectedWard) : rows), [rows, selectedWard]);
  /* รายชื่อแพทย์จากผู้ป่วยในหอที่เลือก พร้อมจำนวนราย */
  const doctorStats = useMemo(() => countBy(inWard, r => r.incdoctor?.trim() || NO_DOCTOR, 'count'), [inWard]);
  const scoped = useMemo(
    () => (selectedDoctor ? inWard.filter(r => (r.incdoctor?.trim() || NO_DOCTOR) === selectedDoctor) : inWard),
    [inWard, selectedDoctor],
  );
  const counts = useMemo(() => {
    return {
      all: scoped.length,
      critical: scoped.filter(r => r.critical).length,
      recent: scoped.filter(r => r.latestAgo !== null && r.latestAgo <= 7).length,
      ho: scoped.filter(r => r.ho).length,
      groups: countGroups(scoped),
    };
  }, [scoped]);

  /* รายการสิ่งส่งตรวจ (นับเป็นจำนวนผู้ป่วย) จากผู้ป่วยในหอ/แพทย์ที่เลือก */
  const specimenStats = useMemo(() => countSpecimens(scoped), [scoped]);

  /**
   * ผลหนึ่งรายการตรงตัวกรองกลุ่มเชื้อ + สิ่งส่งตรวจไหม — ต้องตรงทั้งคู่ในผลเดียวกัน
   * เช่น กรอง MDR + Urine ต้องเป็นผล MDR ที่มาจาก Urine ไม่ใช่ MDR จาก Sputum กับ ESCR จาก Urine
   */
  const matchHit = (h: Hit) => hitMatches(h, group, selectedSpecimen);
  const hitFilterOn = group !== 'all' || !!selectedSpecimen;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter(r =>
      r.hits.some(h => hitMatches(h, group, selectedSpecimen)) &&
      (quick === 'all' || (quick === 'critical' && r.critical) || (quick === 'recent' && r.latestAgo !== null && r.latestAgo <= 7) || (quick === 'ho' && r.ho)) &&
      (!q || [r.ptname, r.an, r.hn, r.bedno, r.incdoctor].some(v => String(v ?? '').toLowerCase().includes(q))),
    );
  }, [scoped, group, quick, search, selectedSpecimen]);

  const reset = () => { setPage(1); };

  const tiles: StatTileDef<Quick>[] = [
    { key: 'all', label: 'ผู้ป่วยที่มีผลเชื้อดื้อยา', value: counts.all, icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700', hint: 'ผู้ป่วยในปัจจุบันที่มีผลเพาะเชื้อดื้อยาภายใน 90 วัน' },
    { key: 'critical', label: 'ต้องแยกผู้ป่วย', value: counts.critical, icon: <PiShieldWarningBold />, tone: counts.critical ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500', hint: 'มีเชื้อกลุ่ม CRE / CRAB / CRPA / VRE ต้องแยกห้องหรือจัดกลุ่มผู้ป่วยทันที' },
    { key: 'recent', label: 'พบใน 7 วันล่าสุด', value: counts.recent, icon: <PiClockCountdownBold />, tone: counts.recent ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500', hint: 'ผลยืนยันภายใน 7 วัน' },
    { key: 'ho', label: 'พบหลังรับเข้า (วันนอนที่ ≥4)', value: counts.ho, icon: <PiHospitalBold />, tone: counts.ho ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500', hint: 'เก็บสิ่งส่งตรวจตั้งแต่วันนอนที่ 4 ของการนอนครั้งนี้ (นิยาม hospital-onset ของ NHSN) — สงสัยได้รับเชื้อใน รพ.' },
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
          <div className="text-xs text-gray-500 tabular-nums">AN {r.an}</div>
        </div>
      ),
    },
    {
      /* endpoint นี้คืนเฉพาะทะเบียนที่ยังไม่จำหน่าย (ipt.dchtype IS NULL) ทุกแถวจึงกำลังนอนอยู่ */
      title: 'สถานะ', key: 'status', width: 104, align: 'center',
      render: () => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
          <span className="relative flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
          </span>
          กำลังนอน
        </span>
      ),
    },
    {
      title: 'หอ / เตียง', key: 'ward', width: 170,
      sorter: (a, b) => (a.wname ?? '').localeCompare(b.wname ?? '', 'th') || String(a.bedno ?? '').localeCompare(String(b.bedno ?? ''), 'th', { numeric: true }),
      render: (_, r) => (
        <div className="leading-snug">
          <div className="text-gray-800">{r.wname || '-'}</div>
          {r.bedno && <span className="text-xs text-gray-500">เตียง <b className="text-gray-700">{r.bedno}</b></span>}
        </div>
      ),
    },
    {
      title: 'วันนอน', dataIndex: 'ds', key: 'ds', width: 76, align: 'center',
      sorter: (a, b) => (a.ds ?? 0) - (b.ds ?? 0),
      render: (ds: number) => <span className={`tabular-nums ${ds >= 14 ? 'font-semibold text-orange-700' : 'text-gray-700'}`}>{ds}</span>,
    },
    {
      /* สิ่งส่งตรวจทุกชนิดของผู้ป่วยรายนี้ (ไม่ซ้ำ) — ผลแต่ละรายการในคอลัมน์ถัดไปยังมีป้ายบอกว่ามาจากสิ่งส่งตรวจไหน */
      title: 'สิ่งส่งตรวจ', key: 'specimen', width: 112,
      sorter: (a, b) => (a.hits[0]?.source ?? '').localeCompare(b.hits[0]?.source ?? ''),
      render: (_, r) => <SpecimenTags hits={r.hits} selected={selectedSpecimen} />,
    },
    {
      title: 'ผลเพาะเชื้อดื้อยา (90 วัน)', key: 'hits', width: 360,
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
                    ผลออก {beShort(h.date)} · {agoLabel(daysAgo(h.date))}
                    {h.hospDay !== null && (
                      <span className={h.hospDay >= HO_DAY ? 'font-semibold text-amber-700' : ''}
                        title={h.bySpec ? undefined : 'ไม่พบวันเก็บสิ่งส่งตรวจ ใช้วันผลออกแทน'}>
                        {' '}· {h.bySpec ? 'เก็บ' : 'ผลออก'}วันนอนที่ {h.hospDay}
                      </span>
                    )}
                    {h.hospDay === null && h.date && <span> · ก่อนรับเข้า</span>}
                  </span>
                </span>
              </>
            );
            return (
              <li key={i} className={hitFilterOn && !matchHit(h) ? 'opacity-45' : undefined}>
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
      title: 'พบล่าสุด', key: 'latest', width: 120, align: 'center', defaultSortOrder: 'ascend',
      /* รายที่เพิ่งพบขึ้นก่อน รายที่ไม่มีวันที่ไปท้ายเสมอ */
      sorter: (a, b) => {
        if (a.latestAgo === null) return 1;
        if (b.latestAgo === null) return -1;
        return a.latestAgo - b.latestAgo;
      },
      render: (_, r) => {
        const n = r.latestAgo;
        if (n === null) return <span className="text-gray-300">-</span>;
        const color = n <= 7 ? 'red' : n <= 30 ? 'orange' : 'default';
        return <Tag color={color} className="m-0! font-semibold">{agoLabel(n)}</Tag>;
      },
    },
    {
      title: 'แพทย์', dataIndex: 'incdoctor', key: 'incdoctor', width: 170,
      render: (t: string) => <span className="text-xs text-gray-600">{t || '-'}</span>,
    },
  ];

  const filterActive = group !== 'all' || quick !== 'all' || !!search.trim() || !!selectedWard || !!selectedDoctor || !!selectedSpecimen;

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
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ผู้ป่วยในที่มีผลเชื้อดื้อยา (ย้อนหลัง 90 วัน)</h1>
              <div className="text-white/80 text-sm">
                เฉพาะผู้ป่วยที่ยังนอนอยู่ · {loadedAt ? `ข้อมูล ณ ${loadedAt.format('HH:mm')} น.` : 'กำลังโหลด…'}
              </div>
            </div>
          </div>
          <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading} aria-label="โหลดข้อมูลใหม่">โหลดใหม่</Button>
        </div>

        {/* การ์ดสรุป — กดเพื่อกรอง กดซ้ำ = ทั้งหมด */}
        <StatTiles tiles={tiles} active={quick} pending={loading && !loadedAt}
          onToggle={k => { setQuick(cur => (cur === k ? 'all' : k)); reset(); }} />

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* แถบค้นหา/กรอง */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / AN / HN / เตียง / แพทย์"
              allowClear
              value={search}
              onChange={e => { setSearch(e.target.value); reset(); }}
              className="w-full! sm:w-72!"
              aria-label="ค้นหาผู้ป่วย"
            />
            <Select
              allowClear
              showSearch
              placeholder="ทุกหอผู้ป่วย"
              optionFilterProp="label"
              value={selectedWard}
              /* แพทย์ที่เลือกไว้อาจไม่มีผู้ป่วยในหอใหม่ ล้างทิ้งเพื่อไม่ให้ตารางว่างโดยไม่รู้สาเหตุ */
              onChange={v => { setSelectedWard(v); setSelectedDoctor(undefined); reset(); }}
              className="w-full! sm:w-72!"
              aria-label="หอผู้ป่วย"
              options={wardStats.map(([name, s]) => ({
                value: name, label: name,
                title: `${name} ${s.n} ราย`,
              }))}
              optionRender={countOptionRender(wardStats)}
            />
            <Select
              allowClear
              showSearch
              placeholder="ทุกแพทย์"
              optionFilterProp="label"
              value={selectedDoctor}
              onChange={v => { setSelectedDoctor(v); reset(); }}
              className="w-full! sm:w-64!"
              aria-label="แพทย์เจ้าของไข้"
              options={doctorStats.map(([name]) => ({ value: name, label: name }))}
              optionRender={countOptionRender(doctorStats)}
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
            {filterActive && (
              <Button type="link" size="small" onClick={() => { setGroup('all'); setQuick('all'); setSearch(''); setSelectedWard(undefined); setSelectedDoctor(undefined); setSelectedSpecimen(undefined); reset(); }}>
                ล้างตัวกรอง
              </Button>
            )}
            <span className="ml-auto text-xs text-gray-500" aria-live="polite">แสดง {filtered.length} จาก {rows.length} ราย</span>
          </div>

          {/* ชิปกลุ่มเชื้อ */}
          <GroupChips total={counts.all} groups={counts.groups} value={group} onChange={g => { setGroup(g); reset(); }} />

          <Table
            columns={columns}
            dataSource={filtered}
            rowKey="an"
            {...tableLoading(loading, filtered)}
            rowClassName={r => (r.critical ? 'ic-crit' : '')}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              showTotal: (total, range) => `${range[0]}-${range[1]} จาก ${total} ราย`,
              onChange: (p, size) => { setPage(p); setPageSize(size); },
            }}
            locale={{ emptyText: filterActive ? 'ไม่พบผู้ป่วยตามตัวกรอง' : 'ไม่มีผู้ป่วยในที่มีผลเชื้อดื้อยาใน 90 วัน' }}
            size="small"
            scroll={{ x: 'max-content' }}
            className={MDR_TABLE_CLASS}
          />
          <p className="mt-2 mb-0 flex items-center gap-1.5 text-[11px] text-gray-500">
            <i className="inline-block h-3 w-0.75 rounded-sm bg-red-600" aria-hidden /> แถบแดง = มีเชื้อกลุ่มที่ต้องแยกผู้ป่วย (CRE/CRAB/CRPA/VRE)
            · เก็บวันนอนที่ ≥4 (สีส้ม) = พบหลังรับเข้า สงสัยได้รับเชื้อใน รพ. · กดที่ผลเพื่อดูรายงานแล็บ
          </p>
        </Card>
      </div>
      <LabResultModal labNo={lab?.labNo ?? null} subtitle={lab?.subtitle} onClose={() => setLab(null)} />
    </div>
  );
};

export default InfectionControlPage;
