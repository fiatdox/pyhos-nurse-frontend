'use client';

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { Card, Button, Table, DatePicker, Typography, Empty, Segmented } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { TableColumnsType } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import Navbar from '../../components/Navbar';
import { PiBowlFoodBold, PiMagnifyingGlassBold, PiFileXlsBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;

interface SummaryRow {
    ward: string;
    ward_name: string;
    meal: number;
    meal_name: string;
    normal: number;
    special: number;
    vip: number;
    /** สายยาง — มีเมื่อเพิ่มประเภทแล้ว (แสดงคอลัมน์เมื่อมียอด) */
    tube?: number;
    npo: number;
    unspecified: number;
    total: number;
}

interface Totals {
    wards: number;
    normal: number;
    special: number;
    vip: number;
    /** สายยาง — มีเมื่อเพิ่มประเภทแล้ว (แสดงคอลัมน์เมื่อมียอด) */
    tube?: number;
    npo: number;
    unspecified: number;
    total: number;
}

/* สีเดียวกับแดชบอร์ดยอดอาหารตามประเภท คนใช้จะได้อ่านสองหน้าด้วยความเข้าใจชุดเดียวกัน */
const TYPE_COLOR: Record<string, string> = {
    normal: 'text-emerald-600',
    special: 'text-blue-600',
    vip: 'text-amber-600',
    tube: 'text-violet-600',
};

const num = (v: number, cls?: string) => v > 0
    ? <span className={`font-semibold ${cls ?? ''}`}>{v.toLocaleString('th-TH')}</span>
    : <span className="text-gray-300">-</span>;

export default function NutritionWardSummaryPage() {
    const [date, setDate] = useState<dayjs.Dayjs>(dayjs());
    const [rows, setRows] = useState<SummaryRow[]>([]);
    const [totals, setTotals] = useState<Totals | null>(null);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);
    /** รวมทั้งวัน = หอละแถว (ใบสรุปประจำวัน) · แยกมื้อ = หอ × เช้า/กลางวัน/เย็น */
    const [view, setView] = useState<'รวมทั้งวัน' | 'แยกมื้อ'>('รวมทั้งวัน');

    const authHeaders = useCallback((): Record<string, string> => {
        const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
        return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
    }, []);

    const fetchSummary = useCallback(async () => {
        setLoading(true);
        try {
            const res = await axios.post('/api/v1/nutrition/daily-type-summary',
                { date: date.format('YYYY-MM-DD') }, { headers: authHeaders() });
            if (res.data?.success) {
                setRows(res.data.data.rows ?? []);
                setTotals(res.data.data.summary ?? null);
                setSearched(true);
            }
        } catch (error) {
            const message = axios.isAxiosError(error)
                ? error.response?.data?.message ?? 'กรุณาลองใหม่อีกครั้ง'
                : 'กรุณาลองใหม่อีกครั้ง';
            Swal.fire({ icon: 'error', title: 'ดึงข้อมูลไม่สำเร็จ', text: message, timer: 3000, showConfirmButton: false });
        } finally {
            setLoading(false);
        }
    }, [date, authHeaders]);

    useEffect(() => { fetchSummary(); }, [fetchSummary]);

    /*
      สองช่องนี้โผล่เฉพาะตอนมีข้อมูลจริง
      ปกติจะไม่มี แต่ถ้ามีแล้วไม่แสดง ผลรวมสามช่องจะไม่เท่ายอดจริง
      แล้วครัวจะเตรียมของขาดโดยไม่มีอะไรบอกว่าขาดตรงไหน
    */
    const showNpo = rows.some(r => r.npo > 0);
    const showUnspecified = rows.some(r => r.unspecified > 0);

    /* รวมทั้งวัน: บวกทุกมื้อของหอเดียวกันเป็นแถวเดียว */
    const dayRows = useMemo(() => {
        const m = new Map<string, SummaryRow>();
        for (const r of rows) {
            const cur = m.get(r.ward) ?? { ...r, meal: 0, meal_name: 'ทั้งวัน', normal: 0, special: 0, vip: 0, tube: 0, npo: 0, unspecified: 0, total: 0 };
            cur.normal += r.normal; cur.special += r.special; cur.vip += r.vip; cur.tube = (cur.tube ?? 0) + (r.tube ?? 0);
            cur.npo += r.npo; cur.unspecified += r.unspecified; cur.total += r.total;
            m.set(r.ward, cur);
        }
        return [...m.values()];
    }, [rows]);
    const shown = view === 'รวมทั้งวัน' ? dayRows : rows;

    // หาว่าแต่ละหอเริ่มที่แถวไหน เพื่อรวมช่องชื่อหอเป็นช่องเดียวสูงสามมื้อ
    const wardSpan = useMemo(() => {
        const first = new Map<string, number>();
        const count = new Map<string, number>();
        rows.forEach((r, i) => {
            if (!first.has(r.ward)) first.set(r.ward, i);
            count.set(r.ward, (count.get(r.ward) ?? 0) + 1);
        });
        return { first, count };
    }, [rows]);

    const columns: TableColumnsType<SummaryRow> = [
        {
            title: 'หอผู้ป่วย', dataIndex: 'ward_name', key: 'ward_name', width: 220,
            onCell: (r, index) => (view === 'รวมทั้งวัน' ? {} : {
                rowSpan: wardSpan.first.get(r.ward) === index ? (wardSpan.count.get(r.ward) ?? 1) : 0,
            }),
            render: (v: string) => <span className="font-semibold">{v}</span>,
        },
        ...(view === 'แยกมื้อ' ? [{ title: 'มื้อ', dataIndex: 'meal_name', key: 'meal_name', width: 110, align: 'center' as const }] : []),
        {
            title: 'สามัญ', dataIndex: 'normal', key: 'normal', width: 110, align: 'right',
            render: (v: number) => num(v, TYPE_COLOR.normal),
        },
        {
            title: 'พิเศษ', dataIndex: 'special', key: 'special', width: 110, align: 'right',
            render: (v: number) => num(v, TYPE_COLOR.special),
        },
        {
            title: 'VIP', dataIndex: 'vip', key: 'vip', width: 110, align: 'right',
            render: (v: number) => num(v, TYPE_COLOR.vip),
        },
        /* สายยางแสดงเสมอ ครบสี่ประเภทตามสัญญา (สามัญ พิเศษ VIP สายยาง) */
        {
            title: 'สายยาง', dataIndex: 'tube', key: 'tube', width: 110, align: 'right' as const,
            render: (v: number) => num(v ?? 0, TYPE_COLOR.tube),
        },
        ...(showNpo ? [{
            title: 'งดอาหาร', dataIndex: 'npo', key: 'npo', width: 110, align: 'right' as const,
            render: (v: number) => num(v, 'text-gray-500'),
        }] : []),
        ...(showUnspecified ? [{
            title: 'ไม่ระบุประเภท', dataIndex: 'unspecified', key: 'unspecified', width: 130, align: 'right' as const,
            render: (v: number) => num(v, 'text-rose-600'),
        }] : []),
        {
            title: 'รวม', dataIndex: 'total', key: 'total', width: 110, align: 'right',
            render: (v: number) => v > 0
                ? <span className="font-bold text-[#006b5f]">{v.toLocaleString('th-TH')}</span>
                : <span className="text-gray-300">-</span>,
        },
    ];

    const exportExcel = () => {
        const head = ['หอผู้ป่วย', ...(view === 'แยกมื้อ' ? ['มื้อ'] : []), 'สามัญ', 'พิเศษ', 'VIP', 'สายยาง',
            ...(showNpo ? ['งดอาหาร'] : []), ...(showUnspecified ? ['ไม่ระบุประเภท'] : []), 'รวม'];
        const line = (r: SummaryRow) => [r.ward_name, ...(view === 'แยกมื้อ' ? [r.meal_name] : []), r.normal, r.special, r.vip, r.tube ?? 0,
            ...(showNpo ? [r.npo] : []), ...(showUnspecified ? [r.unspecified] : []), r.total];
        const t = totals;
        const ws = XLSX.utils.aoa_to_sheet([
            [`สรุปยอดการสั่งอาหารรายหอผู้ป่วย (${view}) ประจำวันที่ ${date.format('DD/MM/BBBB')}`],
            [`ออกรายงานเมื่อ ${dayjs().format('DD/MM/BBBB HH:mm')} น.`],
            [],
            head,
            ...shown.map(line),
            ...(t ? [[`รวมทุกหอผู้ป่วย (${t.wards} หอ)`, ...(view === 'แยกมื้อ' ? [''] : []), t.normal, t.special, t.vip, t.tube ?? 0,
                ...(showNpo ? [t.npo] : []), ...(showUnspecified ? [t.unspecified] : []), t.total]] : []),
        ]);
        ws['!cols'] = head.map((_, i) => ({ wch: i === 0 ? 26 : 12 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'ยอดตามหอ');
        XLSX.writeFile(wb, `ยอดอาหารตามหอ_${date.format('YYYY-MM-DD')}.xlsx`);
    };

    const cell = (v: number, cls?: string) => (
        <Table.Summary.Cell index={0} align="right">
            <span className={`font-bold ${cls ?? ''}`}>{v.toLocaleString('th-TH')}</span>
        </Table.Summary.Cell>
    );

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-6 max-w-full mx-auto">
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-[#006b5f] p-2.5 rounded-xl shadow-md">
                                <PiBowlFoodBold className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <Title level={4} className="m-0!">สรุปยอดการสั่งอาหารรายหอผู้ป่วย</Title>
                                <Text type="secondary" className="text-sm">
                                    รายวัน แยกประเภท สามัญ · พิเศษ · VIP · สายยาง — ดูรวมทั้งวันหรือแยกมื้อ สำหรับคิดต้นทุนและจัดสรรวัตถุดิบ
                                </Text>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">วันที่</label>
                                <DatePicker
                                    value={date}
                                    onChange={d => d && setDate(d)}
                                    format="DD/MM/BBBB"
                                    allowClear={false}
                                    presets={[
                                        { label: 'วันนี้', value: dayjs() },
                                        { label: 'เมื่อวาน', value: dayjs().subtract(1, 'day') },
                                        { label: 'พรุ่งนี้', value: dayjs().add(1, 'day') },
                                    ]}
                                />
                            </div>
                            <Button
                                type="primary"
                                icon={<PiMagnifyingGlassBold />}
                                loading={loading}
                                onClick={fetchSummary}
                                className="bg-[#006b5f] hover:bg-[#005a50] border-none shadow-md"
                            >
                                แสดงข้อมูล
                            </Button>
                            <Segmented value={view} onChange={v => setView(v as typeof view)} options={['รวมทั้งวัน', 'แยกมื้อ']} aria-label="มุมมอง" />
                            <Button icon={<PiFileXlsBold />} onClick={exportExcel} disabled={rows.length === 0}>ส่งออก Excel</Button>
                        </div>
                    </div>

                    <Table
                        rowKey={r => `${r.ward}-${r.meal}`}
                        columns={columns}
                        dataSource={shown}
                        {...tableLoading(loading, rows, (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={searched ? 'วันที่เลือกยังไม่มีการสั่งอาหาร' : 'เลือกวันที่แล้วกดแสดงข้อมูล'}
                            />
                        ))}
                        size="small"
                        bordered
                        pagination={false}
                        scroll={{ x: 'max-content' }}
                        summary={() => totals && rows.length > 0 ? (
                            <Table.Summary fixed>
                                <Table.Summary.Row className="bg-teal-50 dark:bg-[#113536]">
                                    <Table.Summary.Cell index={0} colSpan={view === 'แยกมื้อ' ? 2 : 1}>
                                        <span className="font-bold">รวมทุกหอผู้ป่วย ({totals.wards} หอ)</span>
                                    </Table.Summary.Cell>
                                    {cell(totals.normal, TYPE_COLOR.normal)}
                                    {cell(totals.special, TYPE_COLOR.special)}
                                    {cell(totals.vip, TYPE_COLOR.vip)}
                                    {cell(totals.tube ?? 0, TYPE_COLOR.tube)}
                                    {showNpo && cell(totals.npo, 'text-gray-500')}
                                    {showUnspecified && cell(totals.unspecified, 'text-rose-600')}
                                    {cell(totals.total, 'text-[#006b5f]')}
                                </Table.Summary.Row>
                            </Table.Summary>
                        ) : null}
                    />

                    {showUnspecified && (
                        <Text type="secondary" className="block mt-3 text-xs">
                            มีรายการที่เมนูยังไม่ได้ระบุประเภทห้อง ตั้งประเภทได้ที่หน้า จัดการรายการเมนูอาหาร
                        </Text>
                    )}
                </Card>
            </div>
        </div>
    );
}
