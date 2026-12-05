'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '../../components/Navbar';
import { App, Button, Card, DatePicker, Input, Table, Tag, Tooltip } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import { PiFirstAidKitBold, PiUsersThreeBold, PiWarningCircleBold, PiBedBold, PiClockCountdownBold } from 'react-icons/pi';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import { MDR_TABLE_CLASS, StatTiles, beShort, type StatTileDef } from '@/app/components/ic/mdrList';
import { RANGE_PRESETS } from '@/app/lib/icPeriod';

dayjs.extend(buddhistEra);
dayjs.locale('th');

/** แถวจาก POST /ic/operation-followup: ใบตรวจที่วินิจฉัย T81.4/A49.9 ภายใน 45 วันหลังผ่าตัด (OPD/IPD) */
interface FollowUpRecord {
  vn: string;
  hn: string;
  ptname: string;
  icd10: string;
  diagtype: string;
  cc: string | null;
  vstdate: string;
  /** การผ่าตัดผู้ป่วยนอกครั้งล่าสุดก่อนวันมาตรวจ (ภายใน 45 วัน) */
  opd_operation: string | null;
  opd_operation_name: string | null;
  /** วันหลังผ่าตัดผู้ป่วยนอก */
  dd: number | null;
  ipd_operation: string | null;
  ipd_operation_name: string | null;
  dd1: number | null;
}

interface Op { kind: 'OPD' | 'IPD'; date: string; name: string; days: number }
interface Row extends FollowUpRecord { key: string; ops: Op[]; days: number }

/** ช่วงเฝ้าระวังหลังผ่าตัด ต้องตรงกับ SSI_WINDOW_DAYS ฝั่งเซิร์ฟเวอร์ */
const WINDOW_DAYS = 45;

const ICD: Record<string, { code: string; label: string; color: string }> = {
  T814: { code: 'T81.4', label: 'ติดเชื้อหลังหัตถการ', color: 'red' },
  A499: { code: 'A49.9', label: 'ติดเชื้อแบคทีเรีย ไม่ระบุ', color: 'orange' },
};
/** ประเภทการวินิจฉัยของ HOSxP */
const DIAGTYPE: Record<string, string> = { '1': 'วินิจฉัยหลัก', '2': 'โรคร่วม', '3': 'โรคแทรก', '4': 'อื่น ๆ', '5': 'สาเหตุภายนอก' };

/** ช่วงวันหลังผ่าตัด — 0 วัน = มาตรวจวันเดียวกับที่ผ่าตัด มักเป็นหัตถการรักษาการติดเชื้อเอง ไม่ใช่แผลติดเชื้อ ควรทบทวน */
const BUCKETS = [
  { key: 'd0', label: 'วันเดียวกัน', min: 0, max: 0 },
  { key: 'd7', label: '1–7 วัน', min: 1, max: 7 },
  { key: 'd14', label: '8–14 วัน', min: 8, max: 14 },
  { key: 'd30', label: '15–30 วัน', min: 15, max: 30 },
  { key: 'd45', label: `31–${WINDOW_DAYS} วัน`, min: 31, max: WINDOW_DAYS },
] as const;
type BucketKey = (typeof BUCKETS)[number]['key'];

const toRow = (r: FollowUpRecord): Row => {
  const ops: Op[] = [];
  if (r.opd_operation && r.dd !== null) ops.push({ kind: 'OPD', date: r.opd_operation, name: r.opd_operation_name || 'ไม่ระบุชื่อหัตถการ', days: Number(r.dd) });
  if (r.ipd_operation && r.dd1 !== null) ops.push({ kind: 'IPD', date: r.ipd_operation, name: r.ipd_operation_name || 'ไม่ระบุชื่อหัตถการ', days: Number(r.dd1) });
  ops.sort((a, b) => a.days - b.days);
  /*
    วันหลังผ่าตัดของแถว = การผ่าตัดล่าสุดที่ "ก่อน" วันมาตรวจ (≥ 1 วัน)
    หัตถการวันเดียวกับวันมาตรวจมักเป็นการรักษาการติดเชื้อเอง ถ้ามีการผ่าตัดอื่นก่อนหน้า
    ตัวนั้นคือต้นเหตุที่ต้องทบทวน — ไม่มีเลยจึงนับเป็น "วันเดียวกัน"
  */
  const before = ops.filter(o => o.days > 0);
  return { ...r, key: `${r.vn}|${r.icd10}`, ops, days: before[0]?.days ?? ops[0]?.days ?? WINDOW_DAYS + 1 };
};

const daysTone = (d: number) => (d === 0 ? 'default' : d <= 7 ? 'red' : d <= 30 ? 'orange' : 'gold');
const daysLabel = (d: number) => (d === 0 ? 'วันเดียวกับผ่าตัด' : `${d} วันหลังผ่าตัด`);

type Quick = 'all' | 'T814' | 'IPD' | 'd7';

const FollowUpPage = () => {
  const { message } = App.useApp();
  const router = useRouter();
  const [data, setData] = useState<FollowUpRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Dayjs | null>(null);
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().subtract(30, 'day'), dayjs()]);
  const [tick, setTick] = useState(0);
  const [quick, setQuick] = useState<Quick>('all');
  const [bucket, setBucket] = useState<BucketKey | null>(null);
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
        const res = await axios.post('/api/v1/ic/operation-followup', { date1, date2 }, { headers: { Authorization: `Bearer ${token}` } });
        if (res.data?.success && Array.isArray(res.data.data)) {
          setData(res.data.data);
          setLoadedAt(dayjs());
        } else {
          message.error('ไม่สามารถดึงข้อมูลได้');
          setData([]);
        }
      } catch (error) {
        console.error('Error fetching followup data:', error);
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          message.error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
          router.push('/');
        } else {
          message.error('เกิดข้อผิดพลาดในการดึงข้อมูล');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [router, message, date1, date2, tick]);

  const rows = useMemo(() => data.map(toRow), [data]);

  const counts = useMemo(() => ({
    all: rows.length,
    patients: new Set(rows.map(r => r.hn)).size,
    T814: rows.filter(r => r.icd10?.toUpperCase() === 'T814').length,
    IPD: rows.filter(r => r.ops.some(o => o.kind === 'IPD')).length,
    d7: rows.filter(r => r.days >= 1 && r.days <= 7).length,
    buckets: BUCKETS.map(b => ({ ...b, n: rows.filter(r => r.days >= b.min && r.days <= b.max).length })),
  }), [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const b = BUCKETS.find(x => x.key === bucket);
    return rows.filter(r =>
      (quick === 'all' || (quick === 'T814' && r.icd10?.toUpperCase() === 'T814') || (quick === 'IPD' && r.ops.some(o => o.kind === 'IPD')) || (quick === 'd7' && r.days >= 1 && r.days <= 7)) &&
      (!b || (r.days >= b.min && r.days <= b.max)) &&
      (!q || [r.ptname, r.hn, r.cc, r.opd_operation_name, r.ipd_operation_name].some(v => String(v ?? '').toLowerCase().includes(q))),
    );
  }, [rows, quick, bucket, search]);

  const reset = () => setPage(1);
  const bucketMax = Math.max(1, ...counts.buckets.map(b => b.n));

  const tiles: StatTileDef<Quick>[] = [
    { key: 'all', label: `ใบตรวจ (${counts.patients} คน)`, value: counts.all, icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700', hint: `มาตรวจด้วย T81.4 หรือ A49.9 ภายใน ${WINDOW_DAYS} วันหลังผ่าตัด` },
    { key: 'T814', label: 'T81.4 ติดเชื้อหลังหัตถการ', value: counts.T814, icon: <PiWarningCircleBold />, tone: counts.T814 ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500', hint: 'รหัสที่บ่งว่าติดเชื้อจากหัตถการโดยตรง — ควรทบทวนเป็นแผลผ่าตัดติดเชื้อ (SSI) ก่อน' },
    { key: 'IPD', label: 'หลังผ่าตัดผู้ป่วยใน', value: counts.IPD, icon: <PiBedBold />, tone: counts.IPD ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500', hint: `เคยผ่าตัดขณะนอนโรงพยาบาลภายใน ${WINDOW_DAYS} วันก่อนมาตรวจ` },
    { key: 'd7', label: 'ภายใน 7 วันหลังผ่าตัด', value: counts.d7, icon: <PiClockCountdownBold />, tone: counts.d7 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500', hint: '1–7 วันหลังผ่าตัด (ไม่นับวันเดียวกับผ่าตัด)' },
  ];

  const columns: ColumnsType<Row> = [
    {
      title: '#', key: 'seq', width: 48, align: 'center', fixed: 'left',
      render: (_, __, index) => <span className="text-gray-400 tabular-nums">{(page - 1) * pageSize + index + 1}</span>,
    },
    {
      title: 'ผู้ป่วย', key: 'pt', width: 210, fixed: 'left',
      sorter: (a, b) => (a.ptname ?? '').localeCompare(b.ptname ?? '', 'th'),
      render: (_, r) => (
        <div className="min-w-0">
          <div className="font-semibold text-gray-900 leading-snug">{r.ptname || '-'}</div>
          <div className="text-xs text-gray-500 tabular-nums">HN {r.hn}</div>
        </div>
      ),
    },
    {
      title: 'วันที่มาตรวจ', dataIndex: 'vstdate', key: 'vstdate', width: 100,
      sorter: (a, b) => a.vstdate.localeCompare(b.vstdate), defaultSortOrder: 'descend',
      render: (v: string) => <span className="tabular-nums">{beShort(v)}</span>,
    },
    {
      title: 'วินิจฉัย', key: 'dx', width: 170,
      render: (_, r) => {
        const icd = ICD[r.icd10?.toUpperCase()] ?? { code: r.icd10, label: '', color: 'default' };
        return (
          <div className="leading-snug">
            <Tooltip title={icd.label}><Tag color={icd.color} className="m-0! font-semibold">{icd.code}</Tag></Tooltip>
            <div className="mt-0.5 text-xs text-gray-500">{icd.label}{DIAGTYPE[r.diagtype] ? ` · ${DIAGTYPE[r.diagtype]}` : ''}</div>
          </div>
        );
      },
    },
    {
      title: 'อาการสำคัญ (CC)', dataIndex: 'cc', key: 'cc', width: 260,
      render: (v: string | null) => v
        ? <Tooltip title={v} placement="topLeft"><span className="line-clamp-2 text-xs text-gray-700">{v}</span></Tooltip>
        : <span className="text-gray-300">-</span>,
    },
    {
      title: `การผ่าตัดก่อนมาตรวจ (≤ ${WINDOW_DAYS} วัน)`, key: 'ops', width: 360,
      render: (_, r) => (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {r.ops.map(o => (
            <li key={o.kind} className="flex items-start gap-2">
              <Tag color={o.kind === 'IPD' ? 'purple' : 'blue'} className="m-0! w-11 shrink-0 text-center">{o.kind}</Tag>
              <span className="min-w-0">
                <span className="line-clamp-2 text-xs text-gray-800">{o.name}</span>
                <span className="block text-[11px] text-gray-500 tabular-nums">ผ่าตัด {beShort(o.date)} · {daysLabel(o.days)}</span>
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: 'หลังผ่าตัด', key: 'days', width: 130, align: 'center',
      sorter: (a, b) => a.days - b.days,
      render: (_, r) => <Tag color={daysTone(r.days)} className="m-0! font-semibold">{r.days === 0 ? 'วันเดียวกัน' : `${r.days} วัน`}</Tag>,
    },
  ];

  const filterActive = quick !== 'all' || !!bucket || !!search.trim();

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-400 mx-auto">
        {/* หัวหน้า */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiFirstAidKitBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">เฝ้าระวังการติดเชื้อหลังผ่าตัด</h1>
              <div className="text-white/80 text-sm">
                มาตรวจด้วย T81.4 / A49.9 ภายใน {WINDOW_DAYS} วันหลังผ่าตัด (OPD/IPD)
                {loadedAt ? ` · ข้อมูล ณ ${loadedAt.format('HH:mm')} น.` : ''}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DatePicker.RangePicker
              value={range}
              onChange={v => { if (v?.[0] && v[1]) { setRange([v[0], v[1]]); reset(); } }}
              format="DD/MM/BBBB"
              allowClear={false}
              maxDate={dayjs()}
              presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.range() as [Dayjs, Dayjs] }))}
              disabled={loading}
              aria-label="ช่วงวันที่มาตรวจ"
            />
            <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading} aria-label="โหลดข้อมูลใหม่">โหลดใหม่</Button>
          </div>
        </div>

        <StatTiles tiles={tiles} active={quick} pending={loading && !loadedAt}
          onToggle={k => { setQuick(cur => (cur === k ? 'all' : k)); reset(); }} />

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* ระยะห่างจากผ่าตัดถึงวันมาตรวจ — กดเพื่อกรอง */}
          <div className="mb-3">
            <div className="mb-1.5 text-xs font-semibold text-slate-500">ระยะจากผ่าตัดถึงวันมาตรวจ (กดเพื่อกรอง)</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" role="group" aria-label="กรองตามวันหลังผ่าตัด">
              {counts.buckets.map(b => {
                const on = bucket === b.key;
                return (
                  <button key={b.key} type="button" aria-pressed={on} onClick={() => { setBucket(cur => (cur === b.key ? null : b.key)); reset(); }}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-left transition-colors ${on ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-gray-200 bg-white hover:border-teal-300'}`}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-gray-700">{b.label}</span>
                      <b className="tabular-nums text-gray-900">{b.n}</b>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                      <div className={`h-full rounded-full ${b.key === 'd0' ? 'bg-slate-400' : b.key === 'd7' ? 'bg-red-500' : b.key === 'd45' ? 'bg-amber-400' : 'bg-orange-400'}`}
                        style={{ width: `${(b.n / bucketMax) * 100}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* แถบค้นหา */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / HN / อาการ / ชื่อการผ่าตัด"
              allowClear
              value={search}
              onChange={e => { setSearch(e.target.value); reset(); }}
              className="w-full! sm:w-80!"
              aria-label="ค้นหา"
            />
            {filterActive && (
              <Button type="link" size="small" onClick={() => { setQuick('all'); setBucket(null); setSearch(''); reset(); }}>ล้างตัวกรอง</Button>
            )}
            <span className="ml-auto text-xs text-gray-500" aria-live="polite">แสดง {filtered.length} จาก {rows.length} ใบตรวจ</span>
          </div>

          <Table
            columns={columns}
            dataSource={filtered}
            rowKey="key"
            {...tableLoading(loading, filtered)}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              showTotal: (total, r) => `${r[0]}-${r[1]} จาก ${total} ใบตรวจ`,
              onChange: (p, size) => { setPage(p); setPageSize(size); },
            }}
            locale={{ emptyText: filterActive ? 'ไม่พบรายการตามตัวกรอง' : `ไม่มีผู้มาตรวจด้วย T81.4/A49.9 ภายใน ${WINDOW_DAYS} วันหลังผ่าตัด ในช่วงนี้` }}
            size="small"
            scroll={{ x: 'max-content' }}
            className={MDR_TABLE_CLASS}
          />
          <p className="mt-2 mb-0 text-[11px] text-gray-500">
            นับการผ่าตัดครั้งล่าสุดก่อนหรือวันเดียวกับวันมาตรวจ ภายใน {WINDOW_DAYS} วัน แยกผู้ป่วยนอก/ผู้ป่วยใน ·
            “วันเดียวกัน” มักเป็นหัตถการรักษาการติดเชื้อเอง (เช่น ผ่าระบายหนอง) ไม่ใช่แผลผ่าตัดติดเชื้อ ควรทบทวนก่อนนับเป็น SSI ·
            ใบตรวจที่มีทั้ง T81.4 และ A49.9 แสดงสองแถว
          </p>
        </Card>
      </div>
    </div>
  );
};

export default FollowUpPage;
