'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { App, Button, Card, DatePicker, Input, Select, Table, Tag, Tooltip } from 'antd';
import type { TableColumnsType } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import * as XLSX from 'xlsx';
import Navbar from '../../components/Navbar';
import { PiFileXlsBold, PiVirusBold, PiShieldWarningBold, PiBedBold, PiUsersThreeBold, PiStethoscopeBold } from 'react-icons/pi';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import { colorOfResistance } from '../../components/ic/resistance';
import { LabResultModal } from '@/app/components/ic/LabResult';
import { sourceOf, specimenTone } from '@/app/components/ic/specimen';
import {
    CRITICAL, GroupChips, MDR_TABLE_CLASS, StatTiles, beShort, countBy, countGroups, countOptionRender,
    countSpecimens, parseResult, specimenOptionRender, type Group, type MdrHitBase, type StatTileDef,
} from '@/app/components/ic/mdrList';
import { RANGE_PRESETS } from '@/app/lib/icPeriod';

dayjs.extend(buddhistEra);
dayjs.locale('th');

/** แถวจาก POST /ic/amr-patient-report — หนึ่งแถวคือหนึ่งผลเพาะเชื้อ */
interface AmrRow {
    id: number;
    confirm_date: string;
    order_date: string | null;
    lab_no: string;
    hn: string;
    ptname: string | null;
    sex: string | null;
    age: number | null;
    an: string | null;
    ward_name: string | null;
    department: string | null;
    specimen: string | null;
    organism: string;
    resistance: string;
}

/** แถวที่แตกกลุ่มดื้อยาแล้ว — hits มีตัวเดียว (ผลนี้) เพื่อใช้ชิ้นส่วนกรองร่วมกับหน้า /ic/ipd */
interface Row extends AmrRow { hits: MdrHitBase[]; critical: boolean; group: Group; tags: Group[] }

/** ช่วงยาวสุดที่เซิร์ฟเวอร์ยอม (getAmrPatientReport) */
const MAX_DAYS = 400;
const NO_WARD = 'ผู้ป่วยนอก';
const NO_DEPT = '(ไม่ระบุหน่วยงาน)';

const HEADERS = [
    'ลำดับ',
    'วันที่รายงานผล', 'วันที่ส่งตรวจ', 'เลขที่ Lab', 'HN', 'ชื่อ-สกุล', 'เพศ', 'อายุ',
    'AN', 'หอผู้ป่วย', 'หน่วยงานที่ส่งตรวจ', 'สิ่งส่งตรวจ', 'เชื้อก่อโรค', 'กลุ่มการดื้อยา',
];

const toRow = (r: AmrRow): Row => {
    const p = parseResult(`${r.organism} (${r.resistance || ''})`);
    const specimen = (r.specimen ?? '').trim();
    const hit: MdrHitBase = { ...p, organism: r.organism, date: r.confirm_date, labNo: r.lab_no, specimen, source: sourceOf(specimen) };
    return { ...r, hits: [hit], critical: CRITICAL.includes(p.group), group: p.group, tags: p.tags };
};

type Quick = 'all' | 'critical' | 'admitted' | 'opd';
const QUICK_LABEL: Record<Quick, string> = { all: '', critical: 'ต้องแยกผู้ป่วย', admitted: 'ระหว่างนอนโรงพยาบาล', opd: 'ผู้ป่วยนอก' };

export default function AmrReportPage() {
    const { message } = App.useApp();
    const router = useRouter();
    const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().startOf('month'), dayjs()]);
    const [data, setData] = useState<AmrRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadedAt, setLoadedAt] = useState<Dayjs | null>(null);
    const [tick, setTick] = useState(0);
    const [keyword, setKeyword] = useState('');
    const [group, setGroup] = useState<Group | 'all'>('all');
    const [quick, setQuick] = useState<Quick>('all');
    const [ward, setWard] = useState<string | undefined>();
    const [dept, setDept] = useState<string | undefined>();
    const [specimen, setSpecimen] = useState<string | undefined>();
    /* คุมเลขหน้าเอง เพราะคอลัมน์ลำดับต้องนับต่อจากหน้าก่อนหน้า */
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(50);
    const [lab, setLab] = useState<{ labNo: string; subtitle: string } | null>(null);
    const date1 = range[0].format('YYYY-MM-DD');
    const date2 = range[1].format('YYYY-MM-DD');

    /* เปลี่ยนช่วงวันที่แล้วดึงเอง ไม่ต้องกดปุ่ม */
    useEffect(() => {
        const fetchReport = async () => {
            setLoading(true);
            try {
                const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
                const res = await axios.post('/api/v1/ic/amr-patient-report', { date1, date2 },
                    { headers: token ? { Authorization: `Bearer ${token}` } : {} });
                if (res.data?.success) {
                    setData(res.data.data ?? []);
                    setLoadedAt(dayjs());
                } else {
                    message.error('ดึงรายงานไม่สำเร็จ');
                }
            } catch (error) {
                if (axios.isAxiosError(error) && error.response?.status === 401) { router.push('/'); return; }
                message.error(axios.isAxiosError(error) ? error.response?.data?.message ?? 'ดึงรายงานไม่สำเร็จ กรุณาลองใหม่' : 'ดึงรายงานไม่สำเร็จ กรุณาลองใหม่');
            } finally {
                setLoading(false);
            }
        };
        fetchReport();
    }, [date1, date2, tick, message, router]);

    const rows = useMemo(() => data.map(toRow), [data]);

    const wardStats = useMemo(() => countBy(rows, r => r.ward_name || NO_WARD, 'count'), [rows]);
    const inWard = useMemo(() => (ward ? rows.filter(r => (r.ward_name || NO_WARD) === ward) : rows), [rows, ward]);
    const deptStats = useMemo(() => countBy(inWard, r => r.department || NO_DEPT, 'count'), [inWard]);
    const scoped = useMemo(() => (dept ? inWard.filter(r => (r.department || NO_DEPT) === dept) : inWard), [inWard, dept]);

    const counts = useMemo(() => ({
        all: scoped.length,
        patients: new Set(scoped.map(r => r.hn)).size,
        critical: scoped.filter(r => r.critical).length,
        admitted: scoped.filter(r => r.an).length,
        opd: scoped.filter(r => !r.an).length,
        groups: countGroups(scoped),
    }), [scoped]);
    const specimenStats = useMemo(() => countSpecimens(scoped), [scoped]);

    // กรองฝั่งหน้าจอ ข้อมูลถูกดึงมาครบแล้ว พิมพ์ค้นหาจึงไม่ต้องรอเซิร์ฟเวอร์
    const filtered = useMemo(() => {
        const k = keyword.trim().toLowerCase();
        return scoped.filter(r =>
            (group === 'all' || r.tags.includes(group)) &&
            (!specimen || r.hits[0].source === specimen) &&
            (quick === 'all' || (quick === 'critical' && r.critical) || (quick === 'admitted' && !!r.an) || (quick === 'opd' && !r.an)) &&
            (!k || [r.hn, r.an, r.ptname, r.organism, r.ward_name, r.department, r.lab_no, r.specimen].some(v => String(v ?? '').toLowerCase().includes(k))),
        );
    }, [scoped, group, specimen, quick, keyword]);

    const reset = () => setPage(1);
    const filterActive = group !== 'all' || quick !== 'all' || !!keyword.trim() || !!ward || !!dept || !!specimen;
    const clearFilters = () => { setGroup('all'); setQuick('all'); setKeyword(''); setWard(undefined); setDept(undefined); setSpecimen(undefined); reset(); };

    /* ลำดับใส่ในไฟล์ด้วย ไม่งั้นเวลาประชุมแล้วอ้าง "บรรทัดที่ 12" จอกับไฟล์จะคนละบรรทัด */
    const toExcelRow = (r: AmrRow, index: number) => [
        index + 1,
        r.confirm_date, r.order_date ?? '', r.lab_no, r.hn, r.ptname ?? '', r.sex ?? '',
        r.age ?? '', r.an ?? '', r.ward_name ?? '', r.department ?? '', r.specimen ?? '',
        r.organism, r.resistance,
    ];

    const exportExcel = () => {
        if (filtered.length === 0) { message.warning('ไม่มีข้อมูลให้ส่งออก'); return; }
        const period = `${range[0].format('DD/MM/BBBB')} - ${range[1].format('DD/MM/BBBB')}`;
        const pad = (n: number) => Array(Math.max(0, HEADERS.length - n)).fill('');
        const blank = pad(0);
        const titleRows = [
            ['รายงานผู้ป่วยที่ตรวจพบเชื้อดื้อยา (AMR)', ...pad(1)],
            [`ช่วงวันที่ ${period}`, ...pad(1)],
            [`รวม ${filtered.length} ผลเพาะเชื้อ`, `ผู้ป่วย ${new Set(filtered.map(r => r.hn)).size} ราย`, ...pad(2)],
            ...(filterActive ? [[`ตัวกรอง: ${[QUICK_LABEL[quick], ward, dept, specimen, group !== 'all' ? group : '', keyword.trim() && `ค้นหา "${keyword.trim()}"`].filter(Boolean).join(' · ')}`, ...pad(1)]] : []),
            [`ออกรายงานเมื่อ ${dayjs().format('DD/MM/BBBB HH:mm')} น.`, ...pad(1)],
            blank,
        ];
        // สรุปตามกลุ่มดื้อยาต่อท้ายไว้ในชีตเดียวกัน คนรับไฟล์จะได้ไม่ต้องมานั่งทำ pivot เอง
        const groupCount = new Map<string, number>();
        for (const r of filtered) groupCount.set(r.resistance, (groupCount.get(r.resistance) ?? 0) + 1);
        const summaryRows = [
            blank,
            ['--- สรุปตามกลุ่มการดื้อยา ---', ...pad(1)],
            ...[...groupCount.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => [name, count, ...pad(2)]),
        ];
        const ws = XLSX.utils.aoa_to_sheet([...titleRows, HEADERS, ...filtered.map((r, i) => toExcelRow(r, i)), ...summaryRows]);
        ws['!cols'] = [
            { wch: 6 },
            { wch: 14 }, { wch: 13 }, { wch: 12 }, { wch: 10 }, { wch: 26 }, { wch: 6 }, { wch: 6 },
            { wch: 12 }, { wch: 18 }, { wch: 24 }, { wch: 12 }, { wch: 28 }, { wch: 14 },
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'AMR');
        XLSX.writeFile(wb, `รายงานผู้ป่วยเชื้อดื้อยา_${date1}_ถึง_${date2}.xlsx`);
    };

    const tiles: StatTileDef<Quick>[] = [
        { key: 'all', label: `ผลเพาะเชื้อดื้อยา (${counts.patients} คน)`, value: counts.all, icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700', hint: 'หนึ่งรายการคือหนึ่งผลเพาะเชื้อ ผู้ป่วยรายเดียวที่พบหลายครั้งนับหลายรายการ' },
        { key: 'critical', label: 'ต้องแยกผู้ป่วย', value: counts.critical, icon: <PiShieldWarningBold />, tone: counts.critical ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500', hint: 'เชื้อกลุ่ม CRE / CRAB / CRPA / VRE' },
        { key: 'admitted', label: 'ระหว่างนอนโรงพยาบาล', value: counts.admitted, icon: <PiBedBold />, tone: counts.admitted ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-500', hint: 'ผลที่ยืนยันระหว่างที่ผู้ป่วยมีทะเบียนนอนโรงพยาบาล (มี AN)' },
        { key: 'opd', label: 'ผู้ป่วยนอก', value: counts.opd, icon: <PiStethoscopeBold />, tone: counts.opd ? 'bg-sky-100 text-sky-700' : 'bg-gray-100 text-gray-500', hint: 'ไม่มีทะเบียนนอนโรงพยาบาลในวันที่ยืนยันผล' },
    ];

    const columns: TableColumnsType<Row> = [
        {
            title: '#', key: 'seq', width: 52, align: 'center', fixed: 'left',
            /* นับตามลำดับที่เห็นบนจอ บวกออฟเซ็ตของหน้า กรองหรือเรียงใหม่แล้วเลขก็ยังไล่ 1..n ตามที่ตาเห็น */
            render: (_, __, index) => <span className="text-gray-400 tabular-nums">{(page - 1) * pageSize + index + 1}</span>,
        },
        {
            title: 'ผู้ป่วย', key: 'pt', width: 210, fixed: 'left',
            sorter: (a, b) => (a.ptname ?? '').localeCompare(b.ptname ?? '', 'th'),
            render: (_, r) => (
                <div className="min-w-0">
                    <div className="font-semibold leading-snug text-gray-900">{r.ptname || '-'}</div>
                    <div className="text-xs text-gray-500 tabular-nums">
                        HN {r.hn}{[r.sex, r.age !== null ? `${r.age} ปี` : null].filter(Boolean).length ? ` · ${[r.sex, r.age !== null ? `${r.age} ปี` : null].filter(Boolean).join(' ')}` : ''}
                    </div>
                </div>
            ),
        },
        {
            title: 'วันที่รายงานผล', dataIndex: 'confirm_date', key: 'confirm_date', width: 110,
            sorter: (a, b) => a.confirm_date.localeCompare(b.confirm_date), defaultSortOrder: 'descend',
            render: (d: string, r) => (
                <div className="leading-snug tabular-nums">
                    <div>{beShort(d)}</div>
                    {r.order_date && <div className="text-[11px] text-gray-500">ส่งตรวจ {beShort(r.order_date)}</div>}
                </div>
            ),
        },
        {
            title: 'สถานะ / หอผู้ป่วย', key: 'ward', width: 180,
            sorter: (a, b) => (a.ward_name ?? '').localeCompare(b.ward_name ?? '', 'th'),
            render: (_, r) => r.an ? (
                <div className="leading-snug">
                    <Tag color="purple" className="m-0!">ผู้ป่วยใน</Tag>
                    <div className="mt-0.5 text-xs text-gray-800">{r.ward_name || '-'}</div>
                    <div className="text-[11px] text-gray-500 tabular-nums">AN {r.an}</div>
                </div>
            ) : <Tag color="blue" className="m-0!">ผู้ป่วยนอก</Tag>,
        },
        {
            title: 'หน่วยงานที่ส่งตรวจ', dataIndex: 'department', key: 'department', width: 170,
            render: (v: string | null) => v ? <span className="text-xs text-gray-700">{v}</span> : <span className="text-gray-300">-</span>,
        },
        {
            title: 'สิ่งส่งตรวจ', dataIndex: 'specimen', key: 'specimen', width: 110,
            sorter: (a, b) => (a.specimen ?? '').localeCompare(b.specimen ?? ''),
            render: (v: string | null) => v
                ? <span className={`rounded border px-1.5 py-px text-xs ${specimenTone(v).tone} ${specimen && sourceOf(v) === specimen ? 'font-semibold ring-2 ring-teal-600' : ''}`}>{v}</span>
                : <span className="text-gray-300">-</span>,
        },
        {
            title: 'เชื้อก่อโรค / กลุ่มดื้อยา', key: 'organism', width: 300,
            sorter: (a, b) => a.organism.localeCompare(b.organism),
            render: (_, r) => (
                <button type="button" onClick={() => setLab({ labNo: r.lab_no, subtitle: [r.ptname, `${r.organism} (${r.resistance})`, `ผลวันที่ ${beShort(r.confirm_date)}`].filter(Boolean).join(' · ') })}
                    aria-label={`ดูผลแล็บ ${r.organism} (${r.resistance})`}
                    className="flex w-full cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 text-left hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-teal-600">
                    <Tag color={colorOfResistance(r.resistance)} className="m-0! min-w-21 shrink-0 text-center font-semibold">{r.resistance || '-'}</Tag>
                    <i className="text-gray-800">{r.organism}</i>
                </button>
            ),
        },
        {
            title: 'เลขที่ Lab', dataIndex: 'lab_no', key: 'lab_no', width: 100, align: 'center',
            render: (v: string) => <span className="text-xs tabular-nums text-gray-600">{v}</span>,
        },
    ];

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
                            <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">รายงานผู้ป่วยที่ตรวจพบเชื้อดื้อยา (AMR)</h1>
                            <div className="text-white/80 text-sm">
                                หนึ่งบรรทัดคือหนึ่งผลเพาะเชื้อ · นับตามวันที่รายงานผล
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
                            // ผลเพาะเชื้อยังไม่ออกล่วงหน้า เลือกวันในอนาคตได้ก็ได้แต่ลิสต์ว่างเปล่า
                            maxDate={dayjs()}
                            presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.range() as [Dayjs, Dayjs] }))}
                            /* เซิร์ฟเวอร์รับช่วงไม่เกิน 400 วัน กันไว้ตั้งแต่ตอนเลือก */
                            disabledDate={(d, info) => {
                                if (d.isAfter(dayjs(), 'day')) return true;
                                const from = info?.from;
                                return !!from && Math.abs(d.startOf('day').diff(from.startOf('day'), 'day')) >= MAX_DAYS;
                            }}
                            disabled={loading}
                            aria-label="ช่วงวันที่รายงานผล"
                        />
                        <Button icon={<VscRefresh />} onClick={() => setTick(t => t + 1)} loading={loading} aria-label="โหลดข้อมูลใหม่">โหลดใหม่</Button>
                        <Tooltip title={filtered.length === 0 ? 'ยังไม่มีข้อมูลให้ส่งออก' : `ส่งออก ${filtered.length} บรรทัดตามที่กรองอยู่`}>
                            <Button icon={<PiFileXlsBold className="text-lg" />} onClick={exportExcel} disabled={filtered.length === 0}>ส่งออก Excel</Button>
                        </Tooltip>
                    </div>
                </div>

                <StatTiles tiles={tiles} active={quick} pending={loading && !loadedAt}
                    onToggle={k => { setQuick(cur => (cur === k ? 'all' : k)); reset(); }} />

                <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
                    {/* แถบค้นหา/กรอง */}
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                        <Input
                            prefix={<VscSearch className="text-gray-400" />}
                            placeholder="ค้นหา HN / AN / ชื่อ / เชื้อ / Lab"
                            allowClear
                            value={keyword}
                            onChange={e => { setKeyword(e.target.value); reset(); }}
                            className="w-full! sm:w-64!"
                            aria-label="ค้นหา"
                        />
                        <Select
                            allowClear showSearch placeholder="ทุกหอผู้ป่วย" optionFilterProp="label"
                            value={ward}
                            /* หน่วยงานที่เลือกไว้อาจไม่มีในหอใหม่ ล้างทิ้งเพื่อไม่ให้ตารางว่างโดยไม่รู้สาเหตุ */
                            onChange={v => { setWard(v); setDept(undefined); reset(); }}
                            className="w-full! sm:w-60!" aria-label="หอผู้ป่วย"
                            options={wardStats.map(([name]) => ({ value: name, label: name }))}
                            optionRender={countOptionRender(wardStats)}
                        />
                        <Select
                            allowClear showSearch placeholder="ทุกหน่วยงานที่ส่งตรวจ" optionFilterProp="label"
                            value={dept}
                            onChange={v => { setDept(v); reset(); }}
                            className="w-full! sm:w-60!" aria-label="หน่วยงานที่ส่งตรวจ"
                            options={deptStats.map(([name]) => ({ value: name, label: name }))}
                            optionRender={countOptionRender(deptStats)}
                        />
                        <Select
                            allowClear showSearch placeholder="ทุกสิ่งส่งตรวจ" optionFilterProp="label"
                            value={specimen}
                            onChange={v => { setSpecimen(v); reset(); }}
                            className="w-full! sm:w-44!" aria-label="สิ่งส่งตรวจ"
                            options={specimenStats.map(([name]) => ({ value: name, label: name }))}
                            optionRender={specimenOptionRender(specimenStats)}
                        />
                        {filterActive && <Button type="link" size="small" onClick={clearFilters}>ล้างตัวกรอง</Button>}
                        <span className="ml-auto text-xs text-gray-500" aria-live="polite">แสดง {filtered.length} จาก {rows.length} ผลเพาะเชื้อ</span>
                    </div>

                    {/* ชิปกลุ่มเชื้อ — ผล "CRAB,MDR" อยู่ทั้ง CRAB และ MDR */}
                    <GroupChips total={counts.all} groups={counts.groups} value={group} onChange={g => { setGroup(g); reset(); }} />

                    <Table
                        columns={columns}
                        dataSource={filtered}
                        rowKey="id"
                        {...tableLoading(loading, filtered)}
                        rowClassName={r => (r.critical ? 'ic-crit' : '')}
                        size="small"
                        scroll={{ x: 'max-content' }}
                        pagination={{
                            current: page,
                            pageSize,
                            showSizeChanger: true,
                            pageSizeOptions: [20, 50, 100, 200],
                            showTotal: (t, r) => `${r[0]}-${r[1]} จาก ${t} ผลเพาะเชื้อ`,
                            onChange: (p, size) => { setPage(p); setPageSize(size); },
                        }}
                        locale={{ emptyText: filterActive ? 'ไม่พบรายการตามตัวกรอง' : `ไม่พบผลเพาะเชื้อดื้อยาในช่วง ${range[0].format('DD/MM/BBBB')} - ${range[1].format('DD/MM/BBBB')}` }}
                        className={MDR_TABLE_CLASS}
                    />
                    <p className="mt-2 mb-0 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                        <i className="inline-block h-3 w-0.75 rounded-sm bg-red-600" aria-hidden /> แถบแดง = เชื้อกลุ่มที่ต้องแยกผู้ป่วย (CRE/CRAB/CRPA/VRE)
                        · กดที่เชื้อเพื่อดูรายงานแล็บ · ส่งออก Excel ตามตัวกรองที่เลือกอยู่
                    </p>
                </Card>
            </div>
            <LabResultModal labNo={lab?.labNo ?? null} subtitle={lab?.subtitle} onClose={() => setLab(null)} />
        </div>
    );
}
