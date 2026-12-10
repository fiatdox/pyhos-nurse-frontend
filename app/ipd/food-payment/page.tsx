'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { Card, Button, DatePicker, Typography, Alert, Tabs, Modal, Segmented, Tag } from 'antd';
import dynamic from 'next/dynamic';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import Navbar from '../../components/Navbar';
import { formatMoney } from '../../lib/money';
import { PiReceiptBold, PiFileXlsBold, PiMagnifyingGlassBold, PiPrinterBold } from 'react-icons/pi';
import { getUserProfile } from '../../lib/auth';
import type { PaymentReportPDFProps } from './PaymentReportPDF';
import {
    ContractBillTable, DailyBillTable, MonthlyBillTable, WardMealsTable, BILLING_RULE, BILLING_EXAMPLE,
    contractSheetRows, dailySheetRows, monthlySheetRows, wardSheetRows,
    SnackBillTable, snackSheetRows,
    type BillContractRow, type DayBill, type MonthBill, type WardMealRow, type SnackBundle,
} from '../../components/nutrition/FoodBillingTables';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

/** หอ × ประเภท — จำนวนมื้ออย่างเดียว (เงินคิดรายวัน × ประเภท รวมทุกหอ จึงไม่แยกเงินรายหอ) */
interface PaymentRow {
    ward: string;
    ward_name: string;
    food_type_id: number | null;
    food_type_name: string;
    meals: number;
    /** สั่งแล้วแต่งานโภชนาการยังไม่กดรับ ยังไม่เข้ายอดเงิน */
    pending_meals: number;
    billable: boolean;
    first_date: string;
    last_date: string;
}

interface Summary {
    wards: number;
    meals: number;
    full_days: number;
    remainder_meals: number;
    amount: number;
    npo_meals: number;
    pending_meals: number;
    npo_pending_meals: number;
    unpriced_meals: number;
    unpriced_groups: number;
    /** ค่าของว่างผู้บริจาคโลหิต (ชุด) · grand_amount = ค่าอาหาร + ค่าของว่าง */
    snack_quantity?: number;
    snack_amount?: number;
    snack_unpriced_quantity?: number;
    grand_amount?: number;
}


const PaymentPDFViewer = dynamic(() => import('./PaymentPDFClient').then(m => m.PaymentPDFViewer), {
    ssr: false, loading: () => <div className="flex h-full items-center justify-center text-gray-500">กำลังสร้าง PDF…</div>,
});
const WardPDFModal = dynamic(() => import('../../components/nutrition/WardPDFModal'), { ssr: false });
const PaymentPDFDownloadBtn = dynamic(() => import('./PaymentPDFClient').then(m => m.PaymentPDFDownloadBtn), { ssr: false });
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function FoodPaymentPage() {
    const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([
        dayjs().startOf('month'),
        dayjs().endOf('month'),
    ]);
    const [rows, setRows] = useState<PaymentRow[]>([]);
    const [contracts, setContracts] = useState<BillContractRow[]>([]);
    const [days, setDays] = useState<DayBill[]>([]);
    const [months, setMonths] = useState<MonthBill[]>([]);
    const [view, setView] = useState('สัญญา');
    /** ใบสรุปเบิกจ่าย: เปิดกล่อง PDF + บริษัทที่เลือก (หนึ่งฉบับต่อหนึ่งบริษัท) */
    const [printing, setPrinting] = useState(false);
    const [printVendor, setPrintVendor] = useState<number | null>(null);
    /** รายงานตามตึก (PDF): ยอดมื้อรายตึก × วัน × ประเภท */
    const [wardDays, setWardDays] = useState<WardMealRow[]>([]);
    const [printingWard, setPrintingWard] = useState(false);
    /** ค่าของว่างผู้บริจาคโลหิต (งานบริจาคโลหิตบันทึกจำนวนชุดรายวัน) */
    const [snacks, setSnacks] = useState<SnackBundle | null>(null);
    const [byType, setByType] = useState<{ name: string; meals: number; pending_meals: number; amount: number; has_price: boolean }[]>([]);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [loading, setLoading] = useState(false);
    const [searched, setSearched] = useState(false);

    const authHeaders = useCallback((): Record<string, string> => {
        const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
        return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
    }, []);

    const fetchReport = useCallback(async () => {
        setLoading(true);
        try {
            const res = await axios.post('/api/v1/nutrition/food-payment', {
                date1: range[0].format('YYYY-MM-DD'),
                date2: range[1].format('YYYY-MM-DD'),
            }, { headers: authHeaders() });

            if (res.data?.success) {
                setRows(res.data.data.rows ?? []);
                setContracts(res.data.data.by_contract ?? []);
                setDays(res.data.data.days ?? []);
                setMonths(res.data.data.months ?? []);
                setWardDays(res.data.data.ward_days ?? []);
                setSnacks(res.data.data.snacks ?? null);
                setByType(res.data.data.by_type ?? []);
                setSummary(res.data.data.summary ?? null);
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
    }, [range, authHeaders]);

    const exportExcel = () => {
        if (contracts.length === 0 && rows.length === 0) {
            Swal.fire({ icon: 'warning', title: 'ไม่มีข้อมูลให้ส่งออก', timer: 2000, showConfirmButton: false });
            return;
        }
        const header = (title: string) => [
            [title],
            [`ช่วงวันที่ ${range[0].format('DD/MM/BBBB')} - ${range[1].format('DD/MM/BBBB')}`],
            [`เกณฑ์: นับเฉพาะมื้อที่งานโภชนาการรับแล้ว · ${BILLING_RULE}`],
            [`ออกรายงานเมื่อ ${dayjs().format('DD/MM/BBBB HH:mm')} น.`],
            [],
        ];
        const sheet = (aoa: (string | number)[][], widths: number[]) => {
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            ws['!cols'] = widths.map(wch => ({ wch }));
            return ws;
        };
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, sheet([
            ...header('ยอดเงินค่าอาหารที่ต้องจ่ายบริษัทผู้รับจ้าง — แยกตามประเภทและสัญญา'),
            ...contractSheetRows(contracts),
            [],
            ['รวมทั้งสิ้น', '', '', summary?.meals ?? 0, summary?.pending_meals ?? 0, summary?.full_days ?? 0, '', '', summary?.remainder_meals ?? 0, '', '', summary?.amount ?? 0],
        ], [16, 24, 20, 13, 9, 9, 11, 17, 9, 11, 17, 15]), 'ตามสัญญา');
        XLSX.utils.book_append_sheet(wb, sheet([...header('สรุปรวมรายวัน'), ...dailySheetRows(days)], [14]), 'รายวัน');
        XLSX.utils.book_append_sheet(wb, sheet([...header('สรุปรายเดือน'), ...monthlySheetRows(months)], [18]), 'รายเดือน');
        XLSX.utils.book_append_sheet(wb, sheet([...header('สรุปตามตึก (จำนวนมื้อ ไม่มียอดเงินรายตึก)'), ...wardSheetRows(rows)], [26]), 'ตามตึก');
        if ((snacks?.by_contract.length ?? 0) > 0) {
            XLSX.utils.book_append_sheet(wb, sheet([...header('ค่าของว่างผู้บริจาคโลหิต (จำนวนชุด × ราคาต่อชุดตามสัญญา)'), ...snackSheetRows(snacks)], [24, 24, 20, 12, 12, 14]), 'ของว่างบริจาคโลหิต');
        }
        XLSX.writeFile(wb, `ยอดจ่ายค่าอาหาร_${range[0].format('YYYY-MM-DD')}_ถึง_${range[1].format('YYYY-MM-DD')}.xlsx`);
    };

    const wardTable = (
        <WardMealsTable rows={rows} loading={loading} note={(
            <Text type="secondary" className="block mt-2 text-xs">
                จำนวนมื้อที่รับแล้วของแต่ละตึก แยกประเภท (ตัวเลขสีส้ม = ยังรอรับ) · งดอาหารแสดงไว้แต่ไม่คิดเงิน ·
                เงินคิดรายวันแยกประเภทรวมทุกตึก ถ้าแยกคิดรายตึก เศษมื้อของแต่ละตึกจะถูกปัดแยกกันแล้วผลรวมไม่เท่ายอดที่จ่ายจริง
            </Text>
        )} />
    );

    /* บริษัทที่มีสัญญาในช่วงนี้ — ใบเบิกแยกฉบับละบริษัท */
    const vendors = useMemo(() => [...new Map([...contracts, ...(snacks?.by_contract ?? [])].filter(c => c.has_price && c.vendor_id != null)
        .map(c => [c.vendor_id as number, c.vendor_name ?? `บริษัท #${c.vendor_id}`])).entries()], [contracts, snacks]);
    const pdfVendor = printVendor ?? vendors[0]?.[0] ?? null;
    const pdfProps: PaymentReportPDFProps | null = useMemo(() => {
        if (pdfVendor == null) return null;
        const vc = contracts.filter(c => c.vendor_id === pdfVendor && c.has_price);
        const vdays = days.map(d => {
            const types = d.types.filter(t => t.vendor_id === pdfVendor);
            const amount = r2(types.reduce((a, t) => a + (t.amount ?? 0), 0));
            return { ...d, types, total: { ...d.total, meals: types.reduce((a, t) => a + t.meals, 0), amount } };
        }).filter(d => d.types.length > 0);
        return {
            vendorName: vendors.find(v => v[0] === pdfVendor)?.[1] ?? '',
            periodLabel: `${range[0].format('D MMMM BBBB')} – ${range[1].format('D MMMM BBBB')}`,
            contracts: vc,
            days: vdays,
            total: {
                meals: vc.reduce((a, c) => a + c.meals, 0),
                full_days: vc.reduce((a, c) => a + c.full_days, 0),
                remainder_meals: vc.reduce((a, c) => a + c.remainder_meals, 0),
                day_amount: r2(vc.reduce((a, c) => a + (c.day_amount ?? 0), 0)),
                remainder_amount: r2(vc.reduce((a, c) => a + (c.remainder_amount ?? 0), 0)),
                amount: r2(vc.reduce((a, c) => a + (c.amount ?? 0), 0)),
            },
            pendingMeals: vc.reduce((a, c) => a + c.pending_meals, 0),
            unpricedMeals: summary?.unpriced_meals ?? 0,
            printedBy: getUserProfile()?.fullname || getUserProfile()?.name || '-',
            printedAt: dayjs().format('DD/MM/BBBB HH:mm น.'),
            rule: BILLING_RULE,
            snacks: (snacks?.by_contract ?? []).filter(c => c.vendor_id === pdfVendor),
            snackDays: (snacks?.days ?? []).filter(d => d.vendor_id === pdfVendor),
        };
    }, [pdfVendor, contracts, days, vendors, range, summary, snacks]);

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-6 max-w-full mx-auto">
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-[#006b5f] p-2.5 rounded-xl shadow-md">
                                <PiReceiptBold className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <Title level={4} className="m-0!">ยอดเงินค่าอาหารที่ต้องจ่ายบริษัท</Title>
                                <Text type="secondary" className="text-sm">
                                    คิดตามราคาในสัญญาที่มีผล ณ วันที่สั่งอาหาร
                                </Text>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-gray-500 mb-1">ช่วงวันที่</label>
                                <RangePicker
                                    value={range}
                                    onChange={d => d?.[0] && d?.[1] && setRange([d[0], d[1]])}
                                    format="DD/MM/BBBB"
                                    allowClear={false}
                                    presets={[
                                        { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                                        { label: 'เดือนที่แล้ว', value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
                                        { label: '3 เดือนล่าสุด', value: [dayjs().subtract(2, 'month').startOf('month'), dayjs().endOf('month')] },
                                    ]}
                                />
                            </div>
                            <Button
                                type="primary"
                                icon={<PiMagnifyingGlassBold />}
                                loading={loading}
                                onClick={fetchReport}
                                className="bg-[#006b5f] hover:bg-[#005a50] border-none shadow-md"
                            >
                                คำนวณ
                            </Button>
                            <Button icon={<PiPrinterBold />} onClick={() => setPrinting(true)} disabled={vendors.length === 0}>
                                พิมพ์ใบสรุปเบิกจ่าย
                            </Button>
                            <Button icon={<PiPrinterBold />} onClick={() => setPrintingWard(true)} disabled={wardDays.length === 0}>
                                พิมพ์รายงานตามตึก
                            </Button>
                            <Button icon={<PiFileXlsBold />} onClick={exportExcel} disabled={contracts.length === 0 && rows.length === 0}>
                                ส่งออก Excel
                            </Button>
                        </div>
                    </div>

                    {/*
                      เขียนสูตรไว้บนหน้าจอ เพราะใบนี้เอาไปใช้เบิกจ่ายจริง
                      ถ้าบริษัททักว่ายอดไม่ตรง ต้องชี้ได้ทันทีว่าคิดด้วยเกณฑ์อะไร
                    */}
                    <Alert
                        type="info"
                        showIcon
                        className="mb-4"
                        title={`เกณฑ์การคิดเงิน: นับเฉพาะมื้อที่งานโภชนาการกดรับแล้ว · ${BILLING_RULE}`}
                        description={`${BILLING_EXAMPLE} · มื้อที่หอผู้ป่วยสั่งแต่ยังไม่มีใครกดรับ ยังไม่เข้ายอดเงิน · งดอาหาร (NPO) แสดงไว้ให้เห็นว่ามีการสั่ง แต่ไม่คิดเงิน`}
                    />

                    {summary && searched && (
                        <>
                            {/*
                              มื้อที่ยังไม่มีใครกดรับต้องเตือนก่อนใบเบิก ไม่ใช่ให้ไปสังเกตเอาเองในตาราง
                              ถ้ายังไม่รับเลยสักมื้อ ยอดจะเป็นศูนย์ซึ่งดูเหมือนระบบพัง
                              จึงต้องบอกตรงๆ ว่าต้องไปกดรับที่หน้าไหน
                            */}
                            {summary.pending_meals > 0 && (
                                <Alert
                                    type={summary.meals === 0 ? 'error' : 'warning'}
                                    showIcon
                                    className="mb-4"
                                    title={summary.meals === 0
                                        ? `ยังไม่มีการรับยอดเลยในช่วงนี้ — ทั้ง ${summary.pending_meals.toLocaleString('th-TH')} มื้อยังรอรับ ยอดที่ต้องจ่ายจึงเป็น 0 บาท`
                                        : `มี ${summary.pending_meals.toLocaleString('th-TH')} มื้อที่สั่งแล้วแต่งานโภชนาการยังไม่กดรับ`}
                                    description="โรงพยาบาลจ่ายเงินตามมื้อที่รับมอบแล้วเท่านั้น มื้อที่รอรับยังไม่เข้ายอดด้านล่าง — ให้งานโภชนาการกดรับที่หน้ารับยอดอาหารให้ครบก่อนนำใบนี้ไปเบิก"
                                />
                            )}

                            {summary.unpriced_groups > 0 && (
                                <Alert
                                    type="error"
                                    showIcon
                                    className="mb-4"
                                    title={`มี ${summary.unpriced_meals.toLocaleString('th-TH')} มื้อที่คิดเงินไม่ได้ (${summary.unpriced_groups} รายการ)`}
                                    description="วันดังกล่าวไม่มีสัญญาราคาของประเภทนั้นครอบคลุม — ยอดรวมยังไม่รวมส่วนนี้ บันทึกสัญญาที่หน้าราคาอาหารให้ครบก่อนนำไปเบิก"
                                />
                            )}

                            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
                                <StatBox label={(summary.snack_amount ?? 0) > 0 ? `ยอดที่ต้องจ่าย (อาหาร ${formatMoney(summary.amount)} + ของว่าง ${formatMoney(summary.snack_amount ?? 0)})` : 'ยอดที่ต้องจ่าย'}
                                    value={formatMoney(summary.grand_amount ?? summary.amount)} unit="บาท" tone="teal" big />
                                <StatBox label="มื้อที่รับแล้ว (คิดเงิน)" value={summary.meals.toLocaleString('th-TH')} unit="มื้อ" tone="blue" />
                                <StatBox label="รอรับ (ยังไม่คิดเงิน)" value={summary.pending_meals.toLocaleString('th-TH')} unit="มื้อ" tone="orange" />
                                <StatBox label="วันเต็ม" value={summary.full_days.toLocaleString('th-TH')} unit="วัน" tone="violet" />
                                {/* งดอาหารแสดงไว้ให้เห็นว่ามีการสั่ง แต่ไม่เข้ายอดเงิน */}
                                <StatBox
                                    label={summary.npo_meals > 0 ? 'งดอาหาร (ไม่คิดเงิน)' : 'หอผู้ป่วย'}
                                    value={summary.npo_meals > 0 ? summary.npo_meals.toLocaleString('th-TH') : summary.wards.toLocaleString('th-TH')}
                                    unit={summary.npo_meals > 0 ? 'มื้อ' : 'หอ'}
                                    tone="slate"
                                />
                            </div>

                            {byType.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-4">
                                    {byType.map(t => (
                                        <div key={t.name} className="border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2">
                                            <div className="text-xs text-gray-500">{t.name}</div>
                                            <div className="font-bold text-[#006b5f]">
                                                {formatMoney(t.amount)} <span className="text-xs font-normal text-gray-400">บาท</span>
                                            </div>
                                            <div className="text-[11px] text-gray-400">
                                                {t.meals.toLocaleString('th-TH')} มื้อ
                                                {t.pending_meals > 0 && (
                                                    <span className="text-orange-500"> · รอรับ {t.pending_meals.toLocaleString('th-TH')}</span>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    )}

                    <Tabs
                        activeKey={view}
                        onChange={setView}
                        items={[
                            {
                                key: 'สัญญา', label: 'ตามประเภท/สัญญา',
                                children: <ContractBillTable rows={contracts} loading={loading} total={summary}
                                    emptyText={searched ? 'ช่วงที่เลือกไม่มีการสั่งอาหาร' : 'เลือกช่วงวันที่แล้วกดคำนวณ'} />,
                            },
                            { key: 'รายวัน', label: 'สรุปรวมรายวัน', children: <DailyBillTable days={days} loading={loading} /> },
                            { key: 'รายเดือน', label: 'สรุปรายเดือน', children: <MonthlyBillTable months={months} loading={loading} /> },
                            { key: 'หอ', label: 'ตามตึก (จำนวนมื้อ)', children: wardTable },
                            {
                                key: 'ของว่าง',
                                label: <span className="flex items-center gap-2">ค่าของว่างผู้บริจาคโลหิต{(snacks?.total.quantity ?? 0) > 0 && <Tag color="magenta" className="m-0!">{snacks!.total.quantity.toLocaleString('th-TH')} ชุด</Tag>}</span>,
                                children: <SnackBillTable snacks={snacks} loading={loading} />,
                            },
                        ]}
                    />
                </Card>
            </div>

            {/* ใบสรุปเบิกจ่าย (PDF) ส่งงานพัสดุ / การเงิน · destroyOnHidden ไม่ให้ blob ค้างกินหน่วยความจำ */}
            <Modal
                open={printing}
                onCancel={() => setPrinting(false)}
                width="90%"
                style={{ top: 24 }}
                styles={{ body: { height: 'calc(100vh - 220px)', padding: 0 } }}
                destroyOnHidden
                title={(
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="font-semibold">ใบสรุปค่าอาหารเพื่อเบิกจ่ายตามสัญญา</span>
                        {vendors.length > 1 && (
                            <Segmented size="small" value={pdfVendor ?? undefined} onChange={v => setPrintVendor(Number(v))}
                                options={vendors.map(([id, name]) => ({ value: id, label: name }))} />
                        )}
                    </div>
                )}
                footer={[
                    <Button key="close" onClick={() => setPrinting(false)}>ปิด</Button>,
                    ...(pdfProps ? [<PaymentPDFDownloadBtn key="dl" {...pdfProps}
                        fileName={`ใบสรุปเบิกค่าอาหาร_${pdfProps.vendorName}_${range[0].format('YYYY-MM-DD')}_${range[1].format('YYYY-MM-DD')}.pdf`} />] : []),
                ]}
            >
                {printing && pdfProps && <PaymentPDFViewer {...pdfProps} />}
            </Modal>

            <WardPDFModal open={printingWard} onClose={() => setPrintingWard(false)} rows={wardDays} range={range} contracts={contracts} snacks={snacks?.by_contract ?? []}
                issuer="งานโภชนาการ" printedBy={getUserProfile()?.fullname || getUserProfile()?.name || '-'} />
        </div>
    );
}

const TONE: Record<string, string> = {
    teal: 'from-teal-500 to-emerald-600',
    blue: 'from-blue-500 to-indigo-600',
    violet: 'from-violet-500 to-purple-600',
    orange: 'from-amber-500 to-orange-600',
    slate: 'from-slate-500 to-slate-700',
};

function StatBox({ label, value, unit, tone, big }: {
    label: string; value: string; unit: string; tone: string; big?: boolean;
}) {
    return (
        <div className={`bg-linear-to-br ${TONE[tone]} rounded-xl p-3 text-white shadow-md`}>
            <p className="text-white/75 text-[11px] font-medium mb-1 leading-tight">{label}</p>
            <p className={`m-0 font-bold leading-none ${big ? 'text-2xl' : 'text-xl'}`}>
                {value}
                <span className="text-xs font-normal ml-1">{unit}</span>
            </p>
        </div>
    );
}
