'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '../../components/Navbar';
import { App, Button, Card, DatePicker, Input, Segmented, Select, Table, Tag, Tooltip } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import * as XLSX from 'xlsx';
import { PiBowlFoodBold, PiUsersThreeBold, PiWarningCircleBold, PiTrendDownBold, PiClipboardTextBold } from 'react-icons/pi';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import { MDR_TABLE_CLASS, StatTiles, beShort, type StatTileDef } from '@/app/components/ic/mdrList';
import { RANGE_PRESETS } from '@/app/lib/icPeriod';

dayjs.extend(buddhistEra);
dayjs.locale('th');

/**
 * รายงานการคัดกรองและประเมินโภชนาการ
 * ผู้ป่วยในที่มีรหัส ICD-10 E40–E46 ใน HIS (POST /nutrition/malnutrition-report) แยกตามหอผู้ป่วย
 * พร้อมผลคัดกรองแรกรับของพยาบาล (ช่อง Nutrition ในบันทึกรับผู้ป่วย) ถ้ามี
 */

interface Dx { code: string; diagtype: string | null; name: string | null }
interface Rec {
  an: string; hn: string; ptname: string; sex: string | null;
  age_y: number | null; age_m: number | null;
  ward: string | null; ward_name: string;
  regdate: string | null; dchdate: string | null; dchstts: string | null;
  los: number | null; pdx: string | null; dx: Dx[];
  screening: string | null; screened: boolean;
  weight: number | null; height: number | null; bmi: number | null;
}

type Level = 'severe' | 'moderate' | 'mild' | 'other';
interface Row extends Rec { level: Level }

/** ระดับความรุนแรงตามรหัส: E40–E43 รุนแรง · E44.0 ปานกลาง · E44.1 เล็กน้อย · E44 ไม่มีหลักที่ 4 / E45 / E46 = ไม่ระบุระดับ */
const levelOf = (code: string): Level => {
  const c = code.toUpperCase().replace('.', '');
  if (/^E4[0-3]/.test(c)) return 'severe';
  if (c === 'E440') return 'moderate';
  if (c === 'E441') return 'mild';
  return 'other';
};
/** รหัสมาตรฐานที่แสดงเป็นชิปเสมอ (HOSxP เก็บไม่มีจุด) */
const CODE_LIST = ['E40', 'E41', 'E42', 'E43', 'E440', 'E441', 'E45', 'E46'];
const LEVEL_RANK: Record<Level, number> = { severe: 0, moderate: 1, mild: 2, other: 3 };
const LEVEL: Record<Level, { label: string; color: string }> = {
  severe: { label: 'รุนแรง', color: 'red' },
  moderate: { label: 'ปานกลาง', color: 'orange' },
  mild: { label: 'เล็กน้อย', color: 'gold' },
  other: { label: 'ไม่ระบุระดับ', color: 'default' },
};
/** ชื่อไทยของหมวดรหัส (ชื่อภาษาอังกฤษมาจาก icd101 ของ HIS) */
const ICD_TH: Record<string, string> = {
  E40: 'Kwashiorkor', E41: 'Marasmus', E42: 'Marasmic kwashiorkor',
  E43: 'ขาดโปรตีนและพลังงานรุนแรง', E440: 'ขาดโปรตีนและพลังงานระดับปานกลาง', E441: 'ขาดโปรตีนและพลังงานระดับเล็กน้อย',
  E44: 'ขาดโปรตีนและพลังงานระดับปานกลาง/เล็กน้อย', E45: 'พัฒนาการล่าช้าจากการขาดโปรตีนและพลังงาน', E46: 'ขาดโปรตีนและพลังงาน ไม่ระบุ',
};
const thName = (code: string) => ICD_TH[code] ?? ICD_TH[code.slice(0, 3)] ?? '';
/** แสดงรหัสแบบมีจุด E440 → E44.0 */
const dotted = (code: string) => (code.length > 3 ? `${code.slice(0, 3)}.${code.slice(3)}` : code);
/** ประเภทการวินิจฉัยของ HOSxP */
const DIAGTYPE: Record<string, string> = { '1': 'วินิจฉัยหลัก', '2': 'โรคร่วม', '3': 'โรคแทรก', '4': 'อื่น ๆ', '5': 'สาเหตุภายนอก' };
/** ผลคัดกรองแรกรับ ต้องตรงกับ NUTRITION_LEVELS ในบันทึกรับผู้ป่วย */
const SCREEN: Record<string, { label: string; color: string }> = {
  normal: { label: 'ปกติ', color: 'green' },
  risk: { label: 'เสี่ยง', color: 'orange' },
  malnutrition: { label: 'ขาดสารอาหาร', color: 'red' },
};

const ageText = (y: number | null, m: number | null) =>
  y === null ? '-' : y >= 5 ? `${y} ปี` : `${y} ปี${m ? ` ${m} ด.` : ''}`;
const sexText = (s: string | null) => (s === '1' ? 'ชาย' : s === '2' ? 'หญิง' : '');

type Quick = 'all' | 'severe' | 'e44' | 'unscreened';
type Basis = 'dch' | 'reg';

const MalnutritionReportPage = () => {
  const { message } = App.useApp();
  const router = useRouter();
  const [data, setData] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Dayjs | null>(null);
  const [basis, setBasis] = useState<Basis>('dch');
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().subtract(3, 'month').add(1, 'day'), dayjs()]);
  const [tick, setTick] = useState(0);
  /** ว่าง = ทุกตึก / ทุกรหัส */
  const [wardSel, setWardSel] = useState<string[]>([]);
  const [codeSel, setCodeSel] = useState<string[]>([]);
  const [quick, setQuick] = useState<Quick>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const date1 = range[0].format('YYYY-MM-DD');
  const date2 = range[1].format('YYYY-MM-DD');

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
        const res = await axios.post('/api/v1/nutrition/malnutrition-report', { date1, date2, basis }, { headers: { Authorization: `Bearer ${token}` } });
        if (res.data?.success && Array.isArray(res.data.data)) {
          setData(res.data.data);
          setLoadedAt(dayjs());
        } else {
          message.error(res.data?.message ?? 'ไม่สามารถดึงข้อมูลได้');
          setData([]);
        }
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          message.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
          router.push('/');
        } else {
          console.error('Error fetching malnutrition report:', error);
          message.error(axios.isAxiosError(error) ? error.response?.data?.message ?? 'เกิดข้อผิดพลาดในการดึงข้อมูล' : 'เกิดข้อผิดพลาดในการดึงข้อมูล');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [router, message, date1, date2, basis, tick]);

  const rows = useMemo<Row[]>(() => data.map(r => ({
    ...r,
    level: r.dx.map(d => levelOf(d.code)).sort((a, b) => LEVEL_RANK[a] - LEVEL_RANK[b])[0] ?? 'other',
  })), [data]);

  /*
    ตัวกรองตึกกับรหัสใช้ร่วมกัน (AND) · เลือกหลายตึก/หลายรหัส = ตรงอย่างใดอย่างหนึ่ง (OR)
    แถบรายตึกนับตามรหัสที่เลือก ชิปรหัสนับตามตึกที่เลือก ตัวเลขจะได้ตรงกับตารางเสมอ
  */
  const wardOk = useCallback((r: Row) => !wardSel.length || wardSel.includes(r.ward ?? '-'), [wardSel]);
  const codeOk = useCallback((r: Row) => !codeSel.length || r.dx.some(d => codeSel.includes(d.code)), [codeSel]);

  /* รายชื่อตึกทั้งหมดในช่วงนี้ (ใช้ในช่องเลือก ไม่ขึ้นกับรหัสที่เลือก) */
  const wardOptions = useMemo(() => {
    const m = new Map<string, { key: string; name: string; n: number }>();
    for (const r of rows) {
      const key = r.ward ?? '-';
      const w = m.get(key) ?? { key, name: r.ward_name, n: 0 };
      w.n++; m.set(key, w);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }, [rows]);

  /* ชิปรหัส: รหัสมาตรฐาน E40–E46 ทุกตัว + รหัสอื่นที่พบจริง (เช่น E44.8) นับตามตึกที่เลือก */
  const codeStats = useMemo(() => {
    const inW = rows.filter(wardOk);
    const all = [...new Set([...CODE_LIST, ...rows.flatMap(r => r.dx.map(d => d.code))])].sort();
    return all.map(code => ({ code, n: inW.filter(r => r.dx.some(d => d.code === code)).length }));
  }, [rows, wardOk]);

  /* สรุปรายหอ ตามรหัสที่เลือก */
  const wards = useMemo(() => {
    const m = new Map<string, { key: string; name: string; n: number; severe: number; moderate: number; mild: number; other: number; screened: number }>();
    for (const r of rows.filter(codeOk)) {
      const key = r.ward ?? '-';
      const w = m.get(key) ?? { key, name: r.ward_name, n: 0, severe: 0, moderate: 0, mild: 0, other: 0, screened: 0 };
      w.n++; w[r.level]++; if (r.screened) w.screened++;
      m.set(key, w);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'th'));
  }, [rows, codeOk]);

  const inWard = useMemo(() => rows.filter(r => wardOk(r) && codeOk(r)), [rows, wardOk, codeOk]);

  const counts = useMemo(() => ({
    all: inWard.length,
    severe: inWard.filter(r => r.level === 'severe').length,
    moderate: inWard.filter(r => r.level === 'moderate').length,
    mild: inWard.filter(r => r.level === 'mild').length,
    other: inWard.filter(r => r.level === 'other').length,
    unscreened: inWard.filter(r => !r.screened).length,
  }), [inWard]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inWard.filter(r =>
      (quick === 'all' || (quick === 'unscreened' ? !r.screened : quick === 'e44' ? r.level === 'moderate' || r.level === 'mild' : r.level === quick)) &&
      (!q || [r.ptname, r.hn, r.an, r.pdx, ...r.dx.map(d => d.code)].some(v => String(v ?? '').toLowerCase().includes(q))),
    );
  }, [inWard, quick, search]);

  const reset = () => setPage(1);
  const wardName = wardSel.length === 0 ? null
    : wardSel.length === 1 ? wardOptions.find(w => w.key === wardSel[0])?.name ?? wardSel[0] : `${wardSel.length} ตึก`;
  const codeName = codeSel.length === 0 ? null : codeSel.map(dotted).join(', ');
  const toggleWard = (k: string) => { setWardSel(cur => (cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k])); reset(); };
  const toggleCode = (c: string) => { setCodeSel(cur => (cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c])); reset(); };

  const tiles: StatTileDef<Quick>[] = [
    { key: 'all', label: [codeName ?? 'ผู้ป่วย E40–E46', wardName].filter(Boolean).join(' · '), value: counts.all, icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700', hint: 'ผู้ป่วยใน 1 คนต่อ 1 AN ที่มีรหัสภาวะขาดโปรตีนและพลังงานอย่างน้อย 1 รหัส' },
    { key: 'severe', label: 'รุนแรง (E40–E43)', value: counts.severe, icon: <PiWarningCircleBold />, tone: counts.severe ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500', hint: 'Kwashiorkor / Marasmus / ขาดโปรตีนและพลังงานรุนแรง' },
    { key: 'e44', label: 'ปานกลาง/เล็กน้อย (E44)', value: counts.moderate + counts.mild, icon: <PiTrendDownBold />, tone: counts.moderate + counts.mild ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500', hint: `ปานกลาง ${counts.moderate} · เล็กน้อย ${counts.mild} · ไม่ระบุระดับ (E44/E45/E46) ${counts.other}` },
    { key: 'unscreened', label: 'ยังไม่มีผลคัดกรองแรกรับ', value: counts.unscreened, icon: <PiClipboardTextBold />, tone: counts.unscreened ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500', hint: 'ไม่มีบันทึกรับผู้ป่วย หรือไม่ได้ลงช่อง Nutrition ในบันทึกรับผู้ป่วย' },
  ];

  const columns: ColumnsType<Row> = [
    {
      title: '#', key: 'seq', width: 48, align: 'center', fixed: 'left',
      render: (_, __, index) => <span className="text-gray-400 tabular-nums">{(page - 1) * pageSize + index + 1}</span>,
    },
    {
      title: 'ผู้ป่วย', key: 'pt', width: 210, fixed: 'left',
      sorter: (a, b) => a.ptname.localeCompare(b.ptname, 'th'),
      render: (_, r) => (
        <div className="min-w-0">
          <div className="font-semibold text-gray-900 leading-snug">{r.ptname || '-'}</div>
          <div className="text-xs text-gray-500 tabular-nums">HN {r.hn} · AN {r.an}</div>
          <div className="text-xs text-gray-500">{[sexText(r.sex), ageText(r.age_y, r.age_m)].filter(Boolean).join(' · ')}</div>
        </div>
      ),
    },
    {
      title: 'หอผู้ป่วย', dataIndex: 'ward_name', key: 'ward', width: 160,
      sorter: (a, b) => a.ward_name.localeCompare(b.ward_name, 'th'),
      render: (v: string) => <span className="text-gray-800">{v}</span>,
    },
    {
      title: 'รับไว้ – จำหน่าย', key: 'stay', width: 150,
      sorter: (a, b) => String(basis === 'dch' ? a.dchdate : a.regdate).localeCompare(String(basis === 'dch' ? b.dchdate : b.regdate)),
      defaultSortOrder: 'descend',
      render: (_, r) => (
        <div className="leading-snug tabular-nums">
          <div>{beShort(r.regdate)} – {r.dchdate ? beShort(r.dchdate) : <Tag color="blue" className="m-0!">ยังนอนอยู่</Tag>}</div>
          <div className="text-xs text-gray-500">{r.los ?? '-'} วัน</div>
        </div>
      ),
    },
    {
      title: 'การประเมิน (ICD-10 E40–E46)', key: 'dx', width: 300,
      sorter: (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level],
      render: (_, r) => (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {r.dx.map(d => {
            const lv = LEVEL[levelOf(d.code)];
            return (
              <li key={d.code} className="flex items-start gap-2">
                <Tooltip title={d.name ?? undefined}><Tag color={lv.color} className="m-0! w-14 shrink-0 text-center font-semibold">{dotted(d.code)}</Tag></Tooltip>
                <span className="min-w-0 text-xs leading-snug">
                  <span className="block text-gray-800">{thName(d.code) || d.name}</span>
                  <span className="text-gray-500">{lv.label}{d.diagtype && DIAGTYPE[d.diagtype] ? ` · ${DIAGTYPE[d.diagtype]}` : ''}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      title: 'วินิจฉัยหลัก', dataIndex: 'pdx', key: 'pdx', width: 90,
      render: (v: string | null) => (v ? <span className="tabular-nums">{dotted(v)}</span> : <span className="text-gray-300">-</span>),
    },
    {
      title: 'คัดกรองแรกรับ (พยาบาล)', key: 'screen', width: 170,
      render: (_, r) => {
        if (!r.screened) return <span className="text-xs text-gray-400">ไม่มีบันทึกรับผู้ป่วย</span>;
        const s = r.screening ? SCREEN[r.screening] : null;
        const body = [r.weight ? `${r.weight} กก.` : null, r.height ? `${r.height} ซม.` : null, r.bmi ? `BMI ${r.bmi}` : null].filter(Boolean).join(' · ');
        return (
          <div className="leading-snug">
            {s ? <Tag color={s.color} className="m-0!">{s.label}</Tag> : <span className="text-xs text-amber-700">ไม่ได้ลงช่อง Nutrition</span>}
            {body && <div className="mt-0.5 text-xs text-gray-500 tabular-nums">{body}</div>}
          </div>
        );
      },
    },
  ];

  const exportXlsx = () => {
    const sheet = XLSX.utils.json_to_sheet(filtered.map((r, i) => ({
      'ลำดับ': i + 1, HN: r.hn, AN: r.an, 'ชื่อ-สกุล': r.ptname, 'เพศ': sexText(r.sex), 'อายุ': ageText(r.age_y, r.age_m),
      'หอผู้ป่วย': r.ward_name, 'วันที่รับไว้': r.regdate ?? '', 'วันที่จำหน่าย': r.dchdate ?? 'ยังนอนอยู่', 'วันนอน': r.los ?? '',
      'ระดับ': LEVEL[r.level].label,
      'รหัส E40–E46': r.dx.map(d => `${dotted(d.code)}${d.diagtype && DIAGTYPE[d.diagtype] ? ` (${DIAGTYPE[d.diagtype]})` : ''}`).join(', '),
      'วินิจฉัยหลัก': r.pdx ? dotted(r.pdx) : '',
      'คัดกรองแรกรับ': !r.screened ? 'ไม่มีบันทึกรับผู้ป่วย' : r.screening ? SCREEN[r.screening]?.label ?? r.screening : 'ไม่ได้ลงช่อง Nutrition',
      'น้ำหนัก (กก.)': r.weight ?? '', 'ส่วนสูง (ซม.)': r.height ?? '', BMI: r.bmi ?? '',
    })));
    const summary = XLSX.utils.json_to_sheet(wards.map(w => ({
      'หอผู้ป่วย': w.name, 'ผู้ป่วย': w.n, 'รุนแรง': w.severe, 'ปานกลาง': w.moderate, 'เล็กน้อย': w.mild, 'ไม่ระบุระดับ': w.other, 'มีผลคัดกรองแรกรับ': w.screened,
    })));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, summary, 'สรุปรายหอ');
    XLSX.utils.book_append_sheet(book, sheet, 'รายชื่อ');
    XLSX.writeFile(book, `malnutrition_${basis}_${date1}_${date2}${wardSel.length ? `_ward${wardSel.join('-')}` : ''}${codeSel.length ? `_${codeSel.join('-')}` : ''}.xlsx`);
  };

  const filterActive = quick !== 'all' || wardSel.length > 0 || codeSel.length > 0 || !!search.trim();
  const clearAll = () => { setQuick('all'); setWardSel([]); setCodeSel([]); setSearch(''); reset(); };
  const maxWard = Math.max(1, ...wards.map(w => w.n));

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-400 mx-auto">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiBowlFoodBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">รายงานการคัดกรองและประเมินโภชนาการ</h1>
              <div className="text-white/80 text-sm">
                ผู้ป่วยในที่มีรหัส ICD-10 E40–E46 (ภาวะขาดโปรตีนและพลังงาน) จาก HIS
                {loadedAt ? ` · ข้อมูล ณ ${loadedAt.format('HH:mm')} น.` : ''}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Basis>
              value={basis}
              onChange={v => { setBasis(v); reset(); }}
              options={[{ label: 'จำหน่ายในช่วง', value: 'dch' }, { label: 'รับไว้ในช่วง', value: 'reg' }]}
              disabled={loading}
              aria-label="นับตามวันที่"
            />
            <DatePicker.RangePicker
              value={range}
              onChange={v => { if (v?.[0] && v[1]) { setRange([v[0], v[1]]); reset(); } }}
              format="DD/MM/BBBB"
              allowClear={false}
              maxDate={dayjs()}
              presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.range() as [Dayjs, Dayjs] }))}
              disabled={loading}
              aria-label={basis === 'dch' ? 'ช่วงวันที่จำหน่าย' : 'ช่วงวันที่รับไว้'}
            />
            <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading} aria-label="โหลดข้อมูลใหม่">โหลดใหม่</Button>
          </div>
        </div>

        {/* ตัวกรองตึก + รหัส E4x */}
        <Card className="shadow-sm rounded-xl border border-gray-100 mb-4" styles={{ body: { padding: 12 } }}>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500">ตึก / หอผู้ป่วย</div>
              <Select
                mode="multiple"
                allowClear
                value={wardSel}
                onChange={v => { setWardSel(v); reset(); }}
                placeholder={`ทุกตึก (${wardOptions.length} ตึก)`}
                className="w-full!"
                maxTagCount="responsive"
                optionFilterProp="label"
                options={wardOptions.map(w => ({ value: w.key, label: `${w.name} (${w.n})` }))}
                aria-label="กรองตามตึก"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">รหัส ICD-10 (เลือกได้หลายรหัส · จำนวนตามตึกที่เลือก)</span>
                {codeSel.length > 0 && <Button type="link" size="small" className="p-0! h-auto!" onClick={() => { setCodeSel([]); reset(); }}>ทุกรหัส</Button>}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="กรองตามรหัส ICD-10">
                {codeStats.map(({ code, n }) => {
                  const on = codeSel.includes(code);
                  const lv = levelOf(code);
                  const dot = lv === 'severe' ? 'bg-red-500' : lv === 'moderate' ? 'bg-orange-400' : lv === 'mild' ? 'bg-amber-300' : 'bg-slate-300';
                  return (
                    <Tooltip key={code} title={`${thName(code) || code} · ${LEVEL[lv].label}`}>
                      <button type="button" aria-pressed={on} disabled={n === 0 && !on} onClick={() => toggleCode(code)}
                        className={`flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors ${on ? 'cursor-pointer border-teal-600 bg-teal-50 ring-1 ring-teal-600' : n === 0 ? 'cursor-not-allowed border-gray-100 bg-gray-50 text-gray-300' : 'cursor-pointer border-gray-200 bg-white hover:border-teal-300'}`}>
                        <i className={`inline-block h-2 w-2 rounded-full ${n === 0 && !on ? 'bg-gray-200' : dot}`} aria-hidden />
                        <span className="font-semibold">{dotted(code)}</span>
                        <span className={`tabular-nums ${n === 0 ? '' : 'text-gray-500'}`}>{n}</span>
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>

        <StatTiles tiles={tiles} active={quick} pending={loading && !loadedAt}
          onToggle={k => { setQuick(cur => (cur === k ? 'all' : k)); reset(); }} />

        {/* สรุปรายหอ — กดเพื่อกรอง */}
        <Card className="shadow-sm rounded-xl border border-gray-100 mb-4" styles={{ body: { padding: 12 } }}>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <div className="text-xs font-semibold text-slate-500">แยกตามหอผู้ป่วย (กดเพื่อกรอง · หอที่จำหน่าย/หอที่นอนอยู่)</div>
            <div className="text-[11px] text-gray-500 flex flex-wrap gap-x-3">
              <span><i className="inline-block h-2 w-2 rounded-sm bg-red-500 mr-1" />รุนแรง</span>
              <span><i className="inline-block h-2 w-2 rounded-sm bg-orange-400 mr-1" />ปานกลาง</span>
              <span><i className="inline-block h-2 w-2 rounded-sm bg-amber-300 mr-1" />เล็กน้อย</span>
              <span><i className="inline-block h-2 w-2 rounded-sm bg-slate-300 mr-1" />ไม่ระบุระดับ</span>
            </div>
          </div>
          {wards.length === 0 ? (
            <div className="py-4 text-center text-sm text-gray-400">{loading ? 'กำลังโหลด…' : 'ไม่มีผู้ป่วยรหัส E40–E46 ในช่วงนี้'}</div>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="กรองตามหอผู้ป่วย">
              {wards.map(w => {
                const on = wardSel.includes(w.key);
                const seg = (n: number, cls: string, label: string) => n > 0 && (
                  <div className={`h-full ${cls}`} style={{ width: `${(n / maxWard) * 100}%` }} title={`${label} ${n}`} />
                );
                return (
                  <button key={w.key} type="button" aria-pressed={on} onClick={() => toggleWard(w.key)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-left transition-colors ${on ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-gray-200 bg-white hover:border-teal-300'}`}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate text-gray-700">{w.name}</span>
                      <span className="shrink-0 tabular-nums text-gray-500">
                        <b className="text-gray-900">{w.n}</b> คน · คัดกรอง {w.screened}
                      </span>
                    </div>
                    <div className="mt-1 flex h-1.5 gap-px overflow-hidden rounded-full bg-gray-100">
                      {seg(w.severe, 'bg-red-500', 'รุนแรง')}
                      {seg(w.moderate, 'bg-orange-400', 'ปานกลาง')}
                      {seg(w.mild, 'bg-amber-300', 'เล็กน้อย')}
                      {seg(w.other, 'bg-slate-300', 'ไม่ระบุระดับ')}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / HN / AN / รหัสโรค"
              allowClear
              value={search}
              onChange={e => { setSearch(e.target.value); reset(); }}
              className="w-full! sm:w-72!"
              aria-label="ค้นหา"
            />
            {filterActive && (
              <Button type="link" size="small" onClick={clearAll}>ล้างตัวกรอง</Button>
            )}
            <span className="ml-auto flex items-center gap-2">
              <span className="text-xs text-gray-500" aria-live="polite">แสดง {filtered.length} จาก {rows.length} คน</span>
              <Button size="small" onClick={exportXlsx} disabled={!filtered.length}>ส่งออก Excel</Button>
            </span>
          </div>

          <Table
            columns={columns}
            dataSource={filtered}
            rowKey="an"
            {...tableLoading(loading, filtered)}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              showTotal: (total, r) => `${r[0]}-${r[1]} จาก ${total} คน`,
              onChange: (p, size) => { setPage(p); setPageSize(size); },
            }}
            rowClassName={r => (r.level === 'severe' ? 'ic-crit' : '')}
            locale={{ emptyText: filterActive ? 'ไม่พบรายการตามตัวกรอง' : 'ไม่มีผู้ป่วยรหัส E40–E46 ในช่วงนี้' }}
            size="small"
            scroll={{ x: 'max-content' }}
            className={MDR_TABLE_CLASS}
          />
          <p className="mt-2 mb-0 text-[11px] text-gray-500">
            นับ 1 แถวต่อ 1 AN ที่มีรหัส E40–E46 อย่างน้อย 1 รหัสใน HIS (ทุกประเภทการวินิจฉัย) · ระดับของแถว = รหัสที่รุนแรงที่สุด ·
            หอผู้ป่วย = หอที่จำหน่ายหรือหอที่นอนอยู่ตอนนี้ ไม่ใช่หอแรกรับ ·
            รหัสมักลงหลังจำหน่าย “รับไว้ในช่วง” จึงอาจยังไม่ครบสำหรับผู้ป่วยที่ยังนอนอยู่ ·
            ผลคัดกรองแรกรับมาจากช่อง Nutrition ในบันทึกรับผู้ป่วยของพยาบาล (บันทึกล่าสุดต่อ AN)
          </p>
        </Card>
      </div>
    </div>
  );
};

export default MalnutritionReportPage;
