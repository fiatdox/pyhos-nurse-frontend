'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { App, Alert, Button, Card, DatePicker, Grid, Input, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import * as XLSX from 'xlsx';
import { PiStethoscopeBold, PiPlusBold, PiMicrosoftExcelLogoBold } from 'react-icons/pi';
import { VscRefresh, VscSearch } from 'react-icons/vsc';
import Navbar from '../../components/Navbar';
import { tableLoading } from '@/app/components/Skeletons';
import { RANGE_PRESETS } from '@/app/lib/icPeriod';
import { UD_LIST, LAB_LIST, beDate, type OpdRecord } from '@/app/lib/nutritionOpd';
import OpdDrawer from './OpdDrawer';

dayjs.extend(buddhistEra);

/**
 * แบบบันทึก OPD งานโภชนาการ
 * ตารางตามแบบฟอร์มของงานโภชนาการ: ลำดับ วันที่ HN ชื่อ อายุ นน. ส่วนสูง BMI · U/D 8 ช่อง · Dx คลินิก · ค่าแลป 14 ช่อง · การให้คำปรึกษา
 */

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const dash = <span className="text-gray-300">–</span>;
const cell = (v: unknown) => (v === null || v === undefined || v === '' ? dash : <span className="tabular-nums">{String(v)}</span>);

export default function NutritionOpdPage() {
  const { message } = App.useApp();
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().startOf('month'), dayjs()]);
  const [rows, setRows] = useState<OpdRecord[]>([]);
  const [ready, setReady] = useState(true);
  const [tick, setTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<{ record: OpdRecord | null } | null>(null);
  /* ตรึง 7 คอลัมน์แรกตอนเลื่อนแนวนอน — จอแคบ (มือถือ) ไม่ตรึง เพราะ 7 คอลัมน์กว้างเกินจอจนเลื่อนดูส่วนอื่นไม่ได้ */
  const screens = Grid.useBreakpoint();
  const pin = screens.md ? ('left' as const) : undefined;
  const [pageSize, setPageSize] = useState(50);
  const from = range[0].format('YYYY-MM-DD'), to = range[1].format('YYYY-MM-DD');
  const key = `${from}|${to}|${tick}`;
  const loading = loadedKey !== key;

  useEffect(() => {
    let alive = true;
    axios.get('/api/v1/nutrition/opd/records', { headers: authHeaders(), params: { from, to } })
      .then(res => { if (alive) { setRows(res.data?.data ?? []); setReady(res.data?.ready !== false); } })
      .catch(e => {
        if (!alive) return;
        if (axios.isAxiosError(e) && e.response?.data?.ready === false) setReady(false);
        else message.error(axios.isAxiosError(e) ? e.response?.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ' : 'โหลดข้อมูลไม่สำเร็จ');
        setRows([]);
      })
      .finally(() => { if (alive) setLoadedKey(`${from}|${to}|${tick}`); });
    return () => { alive = false; };
  }, [from, to, tick, message]);

  /*
    ความสูงพื้นที่ข้อมูล = เต็มหน้าจอที่เหลือ (วัดจากตำแหน่งตารางจริง ไม่เดาความสูงหัวหน้า)
    ลบหัวตาราง แถบเลขหน้า (ถ้ามี) และหมายเหตุใต้ตาราง · คำนวณใหม่เมื่อย่อ/ขยายหน้าต่าง
  */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [bodyH, setBodyH] = useState(400);
  const hasPager = rows.length > pageSize;
  useLayoutEffect(() => {
    const calc = () => {
      const el = wrapRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const head = (el.querySelector('.ant-table-header') as HTMLElement | null)?.offsetHeight ?? 66;
      const note = (el.nextElementSibling as HTMLElement | null)?.offsetHeight ?? 24;
      const below = (hasPager ? 56 : 0) + note + 8 /* ระยะหมายเหตุ */ + 12 /* ขอบการ์ด */ + 16 /* ขอบหน้า */ + 4;
      setBodyH(Math.max(240, Math.floor(window.innerHeight - top - head - below)));
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, [hasPager, ready, loading, screens.md]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter(r => [r.hn, r.patient_name, r.dx, r.clinic, r.counseling].some(v => String(v ?? '').toLowerCase().includes(q))) : rows;
  }, [rows, search]);

  const columns: ColumnsType<OpdRecord> = [
    { title: 'ลำดับ', key: 'seq', width: 52, align: 'center', fixed: pin, render: (_, __, i) => <span className="tabular-nums text-gray-500">{i + 1}</span> },
    { title: 'วันที่', dataIndex: 'visit_date', key: 'date', width: 80, fixed: pin, render: (v: string) => <span className="tabular-nums">{beDate(v)}</span> },
    { title: 'HN', dataIndex: 'hn', key: 'hn', width: 92, fixed: pin, render: (v: string) => <span className="tabular-nums">{v}</span> },
    { title: 'ชื่อ-สกุล', dataIndex: 'patient_name', key: 'name', width: 170, fixed: pin, render: (v: string | null) => <span className="font-semibold">{v || '-'}</span> },
    { title: 'อายุ', dataIndex: 'age_y', key: 'age', width: 50, align: 'center', fixed: pin, render: cell },
    { title: 'นน.', dataIndex: 'weight_kg', key: 'w', width: 56, align: 'center', fixed: pin, render: cell },
    { title: 'ส่วนสูง', dataIndex: 'height_cm', key: 'h', width: 62, align: 'center', fixed: pin, render: cell },
    { title: 'BMI', dataIndex: 'bmi', key: 'bmi', width: 60, align: 'center', render: cell },
    {
      title: 'U/D', key: 'ud', align: 'center',
      children: UD_LIST.map(u => ({
        title: u.key === 'other' ? <Tooltip title={u.hint}>{u.label}</Tooltip> : u.label,
        key: `ud_${u.key}`, width: u.key === 'other' ? 130 : 52, align: 'center' as const,
        render: (_: unknown, r: OpdRecord) => {
          const on = r.underlying?.includes(u.key);
          if (u.key === 'other') return on ? <span className="text-xs">{r.underlying_other || '✓'}</span> : dash;
          return on ? <span className="font-bold text-teal-700" aria-label="มี">✓</span> : dash;
        },
      })),
    },
    {
      title: 'Dx', dataIndex: 'dx', key: 'dx', width: 200,
      render: (v: string | null) => v ? <Tooltip title={<span className="whitespace-pre-line">{v}</span>}><span className="line-clamp-2 text-xs">{v.split('\n').join(', ')}</span></Tooltip> : dash,
    },
    { title: 'คลินิก', dataIndex: 'clinic', key: 'clinic', width: 140, render: (v: string | null) => v ? <span className="text-xs">{v}</span> : dash },
    {
      title: 'ค่าแลป', key: 'labs', align: 'center',
      children: [
        { title: 'BP', key: 'bp', width: 76, align: 'center' as const, render: (_: unknown, r: OpdRecord) => (r.bp_s || r.bp_d ? <span className="tabular-nums">{r.bp_s ?? '–'}/{r.bp_d ?? '–'}</span> : dash) },
        { title: 'Puls', dataIndex: 'pulse', key: 'pulse', width: 54, align: 'center' as const, render: cell },
        ...LAB_LIST.map(l => ({
          title: l.label, key: `lab_${l.key}`, width: 60, align: 'center' as const,
          render: (_: unknown, r: OpdRecord) => {
            const v = r.labs?.[l.key];
            if (!v?.value) return dash;
            return <Tooltip title={`${v.item ?? l.label}${v.date ? ` · ${beDate(v.date)}` : ''}`}><span className="tabular-nums">{v.value}</span></Tooltip>;
          },
        })),
      ],
    },
    {
      title: 'การให้คำปรึกษา', dataIndex: 'counseling', key: 'counseling', width: 260,
      render: (v: string | null) => v ? <Tooltip title={<span className="whitespace-pre-line">{v}</span>}><span className="line-clamp-3 text-xs">{v}</span></Tooltip> : dash,
    },
  ];

  /** Excel หัวตาราง 2 แถวเหมือนแบบฟอร์ม (U/D และ ค่าแลป เป็นหัวรวม) */
  const exportXlsx = () => {
    const head1 = ['ลำดับ', 'วันที่', 'HN', 'ชื่อ-สกุล', 'อายุ', 'นน.', 'ส่วนสูง', 'BMI', 'U/D', ...Array(UD_LIST.length - 1).fill(''), 'Dx', 'คลินิค', 'ค่าแลป', ...Array(LAB_LIST.length + 1).fill(''), 'การให้คำปรึกษา'];
    const head2 = [...Array(8).fill(''), ...UD_LIST.map(u => (u.key === 'other' ? 'โรคอื่นๆ เช่น ตับ มะเร็ง สมองเสื่อม' : u.label)), '', '', 'BP', 'Puls', ...LAB_LIST.map(l => l.label), ''];
    const body = filtered.map((r, i) => [
      i + 1, beDate(r.visit_date), r.hn, r.patient_name ?? '', r.age_y ?? '', r.weight_kg ?? '', r.height_cm ?? '', r.bmi ?? '',
      ...UD_LIST.map(u => (r.underlying?.includes(u.key) ? (u.key === 'other' ? r.underlying_other || '✓' : '✓') : '')),
      (r.dx ?? '').split('\n').join(', '), r.clinic ?? '',
      r.bp_s || r.bp_d ? `${r.bp_s ?? ''}/${r.bp_d ?? ''}` : '', r.pulse ?? '',
      ...LAB_LIST.map(l => r.labs?.[l.key]?.value ?? ''),
      r.counseling ?? '',
    ]);
    const ws = XLSX.utils.aoa_to_sheet([head1, head2, ...body]);
    const udStart = 8, dxCol = udStart + UD_LIST.length, labStart = dxCol + 2, consCol = labStart + LAB_LIST.length + 2;
    ws['!merges'] = [
      ...Array.from({ length: 8 }, (_, c) => ({ s: { r: 0, c }, e: { r: 1, c } })),
      { s: { r: 0, c: udStart }, e: { r: 0, c: dxCol - 1 } },
      { s: { r: 0, c: dxCol }, e: { r: 1, c: dxCol } },
      { s: { r: 0, c: dxCol + 1 }, e: { r: 1, c: dxCol + 1 } },
      { s: { r: 0, c: labStart }, e: { r: 0, c: consCol - 1 } },
      { s: { r: 0, c: consCol }, e: { r: 1, c: consCol } },
    ];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, ws, 'OPD โภชนาการ');
    XLSX.writeFile(book, `nutrition_opd_${from}_${to}.xlsx`);
  };

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-3 sm:p-4 w-full">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiStethoscopeBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบบันทึก OPD งานโภชนาการ</h1>
              <div className="text-white/80 text-sm">เลือกวันที่ + HN → ตรวจหา visit → ดึงข้อมูลจาก HIS · 1 ใบต่อ visit</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DatePicker.RangePicker
              value={range}
              onChange={d => { if (d?.[0] && d[1]) setRange([d[0], d[1]]); }}
              format="DD/MM/BBBB"
              allowClear={false}
              maxDate={dayjs()}
              presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.range() as [Dayjs, Dayjs] }))}
              aria-label="ช่วงวันที่มารับบริการ"
            />
            <Button type="primary" size="large" icon={<PiPlusBold />} disabled={!ready} onClick={() => setDrawer({ record: null })}
              className="bg-white! text-[#006b5f]! font-semibold border-white!">
              เพิ่มบันทึก
            </Button>
          </div>
        </div>

        {!ready && (
          <Alert className="mb-4" type="warning" showIcon
            title="ฐานข้อมูลยังไม่พร้อมสำหรับแบบบันทึก OPD"
            description="ผู้ดูแลระบบต้องรัน sql/2026-12-09_nutrition_opd.sql ก่อน จึงจะบันทึกได้" />
        )}

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input prefix={<VscSearch className="text-gray-400" />} placeholder="ค้นหา HN / ชื่อ / Dx / คลินิก" allowClear
              value={search} onChange={e => setSearch(e.target.value)} className="w-full! sm:w-80!" aria-label="ค้นหา" />
            <span className="ml-auto flex items-center gap-2">
              <span className="text-xs text-gray-500" aria-live="polite">{filtered.length} รายการ</span>
              <Button icon={<PiMicrosoftExcelLogoBold />} onClick={exportXlsx} disabled={!filtered.length}>ส่งออก Excel</Button>
              <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading}>รีเฟรช</Button>
            </span>
          </div>
          <div ref={wrapRef} style={{ '--bh': `${bodyH}px` } as React.CSSProperties} className="[&_.ant-table-body]:h-(--bh)! [&_.ant-table-placeholder>td]:h-[calc(var(--bh)-2px)]!">
          <Table
            columns={columns}
            dataSource={filtered}
            rowKey="id"
            bordered
            size="small"
            scroll={{ x: 'max-content', y: bodyH }}
            pagination={{ pageSize, onShowSizeChange: (_, n) => setPageSize(n), showSizeChanger: true, pageSizeOptions: [20, 50, 100], hideOnSinglePage: true }}
            onRow={r => ({ onClick: () => setDrawer({ record: r }), className: 'cursor-pointer' })}
            {...tableLoading(loading, filtered, search ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มีบันทึกในช่วงวันที่นี้ — กด "เพิ่มบันทึก"')}
            className="[&_.ant-table-thead_.ant-table-cell]:bg-teal-50! [&_.ant-table-thead_.ant-table-cell]:text-teal-900! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs! [&_.ant-table-tbody_.ant-table-cell]:align-top!"
          />
          </div>
          <p className="mt-2 mb-0 text-[11px] text-gray-500">
            กดแถวเพื่อแก้ไข · ค่าแลปเป็นผลล่าสุดภายใน 180 วันก่อนถึงวันที่มา (ชี้ที่ค่าเพื่อดูชื่อรายการและวันที่ตรวจ) · U/D ระบบเลือกให้จากรหัสโรคใน HIS ย้อนหลัง 2 ปี
          </p>
        </Card>
      </div>

      <OpdDrawer
        open={!!drawer}
        record={drawer?.record ?? null}
        onClose={() => setDrawer(null)}
        onSaved={() => { setDrawer(null); setTick(t => t + 1); }}
      />
    </div>
  );
}
