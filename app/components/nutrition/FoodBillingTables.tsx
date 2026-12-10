'use client';

/**
 * ตารางยอดเงินค่าอาหาร — ใช้ร่วมกันระหว่างหน้าคิดเงินของโรงพยาบาล (/ipd/food-payment)
 * และรายงานของบริษัท (/vendor/report) ให้สองฝั่งเห็นตัวเลขและสูตรชุดเดียวกัน
 *
 * ตัวเลขทั้งหมดคำนวณที่ server (src/utils/foodBilling.ts) หน้านี้แสดงอย่างเดียว ไม่คิดเงินเอง
 * กติกา: รายวัน × ประเภท รวมทุกหอ — มื้อที่รับแล้ว ÷ 3 = วันเต็ม × ราคาวันตามสัญญา · เศษ × (ราคาวัน ÷ 3)
 */

import React from 'react';
import { Empty, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { formatMoney } from '../../lib/money';

export interface BillContractRow {
    food_type_id: number;
    food_type_name: string;
    contract_note: string | null;
    effective_from: string | null;
    effective_to: string | null;
    first_date: string | null;
    last_date: string | null;
    meals: number;
    pending_meals: number;
    price_per_day: number | null;
    meals_per_day: number | null;
    price_per_meal: number | null;
    full_days: number;
    remainder_meals: number;
    day_amount: number | null;
    remainder_amount: number | null;
    amount: number | null;
    has_price: boolean;
    days?: number;
    /** บริษัทคู่สัญญา (ใบสรุปเบิกจ่ายแยกตามบริษัท) */
    vendor_id?: number | null;
    vendor_name?: string | null;
}
export interface BillTotal {
    meals: number; pending_meals: number; full_days: number; remainder_meals: number;
    day_amount: number; remainder_amount: number; amount: number; unpriced_meals: number; days: number;
}
export interface DayTypeBill {
    order_date: string; food_type_id: number; food_type_name: string; meals: number; pending_meals: number;
    price_per_day: number | null; price_per_meal: number | null; full_days: number; remainder_meals: number;
    day_amount: number | null; remainder_amount: number | null; amount: number | null; has_price: boolean;
    vendor_id?: number | null;
}
export interface DayBill { order_date: string; types: DayTypeBill[]; total: BillTotal }
export interface MonthBill {
    month: string;
    types: (BillTotal & { food_type_id: number; food_type_name: string })[];
    total: BillTotal;
}

/** ข้อความกติกา — ใช้ทั้งบนจอและหัวไฟล์ Excel ของทั้งสองฝั่ง */
export const BILLING_RULE = 'คิดรายวัน แยกประเภท (รวมทุกหอ): มื้อที่รับแล้ว ÷ 3 = วันเต็ม จ่ายราคาต่อวันตามสัญญา · เศษ 1–2 มื้อ คิดมื้อละ ราคาต่อวัน ÷ 3 · ยอดรายเดือน = ผลรวมยอดรายวัน';
export const BILLING_EXAMPLE = 'ตัวอย่าง: วันหนึ่งรับสามัญ 31 มื้อ ราคา 142 บาท/วัน = 10 วัน × 142 + 1 มื้อ × 47.34 = 1,467.34 บาท (ปัดเศษขึ้นทศนิยม 2 ตำแหน่ง)';

const thDate = (iso: string | null) => (iso ? dayjs(iso).format('DD/MM/BBBB') : '-');
const thShort = (iso: string) => dayjs(iso).format('dd DD/MM/BB');
const thMonth = (ym: string) => dayjs(`${ym}-01`).format('MMMM BBBB');
export const periodText = (r: { effective_from: string | null; effective_to: string | null }) =>
    !r.effective_from ? 'ไม่มีสัญญา' : `${thDate(r.effective_from)} – ${r.effective_to ? thDate(r.effective_to) : 'ไม่กำหนด'}`;

export const TYPE_TAG: Record<string, string> = { 'สามัญ': 'green', 'พิเศษ': 'blue', 'VIP': 'gold', 'สายยาง': 'purple', 'ของว่างผู้บริจาคโลหิต': 'magenta' };
const money = (v: number | null | undefined) => <span className="font-semibold tabular-nums">{formatMoney(v ?? 0)}</span>;
const empty = (text: string) => <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />;
/** วันเต็ม + เศษมื้อ แบบสั้น เช่น "10 วัน + 1 มื้อ" */
const splitText = (full: number, rem: number) => [full > 0 ? `${full.toLocaleString('th-TH')} วัน` : '', rem > 0 ? `${rem} มื้อ` : ''].filter(Boolean).join(' + ') || '-';

/* ---------- แยกตามประเภท × สัญญา ---------- */
export function ContractBillTable({ rows, total, loading, emptyText = 'ช่วงที่เลือกไม่มีรายการอาหาร' }: {
    rows: BillContractRow[]; total?: { meals: number; pending_meals: number; amount: number } | null; loading?: boolean; emptyText?: string;
}) {
    const columns: ColumnsType<BillContractRow> = [
        {
            title: 'ประเภทอาหาร', dataIndex: 'food_type_name', key: 'type', width: 160, fixed: 'left',
            render: (v: string, r) => (
                <div className="leading-tight">
                    <Tag color={TYPE_TAG[v] ?? 'default'} className="m-0!">{v}</Tag>
                    {r.contract_note && <div className="mt-0.5 text-[11px] text-gray-400">{r.contract_note}</div>}
                </div>
            ),
        },
        {
            title: 'ช่วงสัญญา', key: 'period', width: 200,
            render: (_, r) => r.has_price ? <span className="text-xs">{periodText(r)}</span> : <Tag color="red">ไม่มีสัญญาครอบคลุม</Tag>,
        },
        {
            title: 'มื้อที่รับแล้ว', dataIndex: 'meals', key: 'meals', width: 110, align: 'right',
            render: (v: number, r) => (
                <div className="leading-tight">
                    <div className="font-semibold">{v.toLocaleString('th-TH')}</div>
                    {r.pending_meals > 0 && <div className="text-xs text-orange-500">รอรับ {r.pending_meals.toLocaleString('th-TH')}</div>}
                </div>
            ),
        },
        {
            title: 'วันเต็ม × ราคา/วัน', key: 'full', width: 190, align: 'right',
            render: (_, r) => !r.has_price ? <span className="text-gray-300">-</span> : (
                <span className="text-xs">{r.full_days.toLocaleString('th-TH')} × {formatMoney(r.price_per_day)} = <span className="text-sm font-semibold">{formatMoney(r.day_amount)}</span></span>
            ),
        },
        {
            title: 'เศษมื้อ × ราคา/มื้อ', key: 'rem', width: 190, align: 'right',
            render: (_, r) => !r.has_price || r.remainder_meals === 0 ? <span className="text-gray-300">-</span> : (
                <Tooltip title="ผลรวมเศษมื้อของแต่ละวัน (วันละไม่เกิน 2 มื้อต่อประเภท)">
                    <span className="text-xs">{r.remainder_meals.toLocaleString('th-TH')} × {formatMoney(r.price_per_meal)} = <span className="text-sm font-semibold text-amber-700">{formatMoney(r.remainder_amount)}</span></span>
                </Tooltip>
            ),
        },
        {
            title: 'รวมเป็นเงิน', dataIndex: 'amount', key: 'amount', width: 140, align: 'right', fixed: 'right',
            render: (v: number | null, r) => !r.has_price
                ? <Tooltip title="วันดังกล่าวไม่มีสัญญาราคาครอบคลุม"><Tag color="red">คิดไม่ได้</Tag></Tooltip>
                : <span className="text-base font-bold text-[#006b5f] dark:text-teal-300">{formatMoney(v)}</span>,
        },
    ];
    return (
        <Table rowKey={r => `${r.food_type_id}-${r.effective_from ?? 'none'}`} columns={columns} dataSource={rows} loading={loading}
            size="small" bordered pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: empty(emptyText) }}
            summary={() => !total || rows.length === 0 ? null : (
                <Table.Summary fixed>
                    <Table.Summary.Row className="bg-teal-50 dark:bg-[#113536]">
                        <Table.Summary.Cell index={0} colSpan={2}><span className="font-bold">รวมทั้งสิ้น</span></Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">
                            <div className="leading-tight">
                                <div className="font-bold">{total.meals.toLocaleString('th-TH')}</div>
                                {total.pending_meals > 0 && <div className="text-xs text-orange-500">รอรับ {total.pending_meals.toLocaleString('th-TH')}</div>}
                            </div>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={3} colSpan={2} />
                        <Table.Summary.Cell index={5} align="right">
                            <span className="text-lg font-bold text-[#006b5f] dark:text-teal-300">{formatMoney(total.amount)}</span>
                        </Table.Summary.Cell>
                    </Table.Summary.Row>
                </Table.Summary>
            )} />
    );
}

/** ประเภทที่มีในข้อมูล เรียงตามเลขประเภท (คอลัมน์ของตารางรายวัน/รายเดือน) */
const typesOf = (list: { food_type_id: number; food_type_name: string }[]) =>
    [...new Map(list.map(t => [t.food_type_id, t.food_type_name])).entries()].sort((a, b) => a[0] - b[0]);

/* ---------- สรุปรวมรายวัน (มีเงินรายวัน รวมแล้วเท่ายอดทั้งช่วง) ---------- */
export function DailyBillTable({ days, loading }: { days: DayBill[]; loading?: boolean }) {
    const types = typesOf(days.flatMap(d => d.types));
    type Row = DayBill & { key: string };
    const columns: ColumnsType<Row> = [
        { title: 'วันที่', dataIndex: 'order_date', key: 'd', width: 130, fixed: 'left', render: (v: string) => <span className="whitespace-nowrap tabular-nums">{thShort(v)}</span> },
        ...types.map(([id, name]) => ({
            title: <Tag color={TYPE_TAG[name] ?? 'default'} className="m-0!">{name}</Tag>, key: `t${id}`, width: 150, align: 'right' as const,
            render: (_: unknown, r: Row) => {
                const t = r.types.find(x => x.food_type_id === id);
                if (!t || (t.meals === 0 && t.pending_meals === 0)) return <span className="text-gray-300">-</span>;
                return (
                    <div className="leading-tight">
                        <div className="text-xs text-gray-500">{t.meals.toLocaleString('th-TH')} มื้อ · {splitText(t.full_days, t.remainder_meals)}</div>
                        {t.has_price ? money(t.amount) : <Tag color="red" className="m-0!">คิดไม่ได้</Tag>}
                        {t.pending_meals > 0 && <div className="text-[11px] text-orange-500">รอรับ {t.pending_meals}</div>}
                    </div>
                );
            },
        })),
        {
            title: 'รวมวันนี้', key: 'sum', width: 130, align: 'right', fixed: 'right',
            render: (_, r) => (
                <div className="leading-tight">
                    <div className="text-xs text-gray-500">{r.total.meals.toLocaleString('th-TH')} มื้อ</div>
                    <span className="font-bold text-[#006b5f] dark:text-teal-300">{formatMoney(r.total.amount)}</span>
                </div>
            ),
        },
    ];
    const sum = days.reduce((a, d) => ({ meals: a.meals + d.total.meals, amount: a.amount + d.total.amount }), { meals: 0, amount: 0 });
    return (
        <Table<Row> rowKey="key" columns={columns} dataSource={days.map(d => ({ ...d, key: d.order_date }))} loading={loading}
            size="small" bordered pagination={days.length > 31 ? { pageSize: 31, size: 'small' } : false} scroll={{ x: 'max-content' }}
            locale={{ emptyText: empty('ไม่มีข้อมูลในช่วงที่เลือก') }}
            summary={() => days.length === 0 ? null : (
                <Table.Summary fixed>
                    <Table.Summary.Row className="bg-teal-50 dark:bg-[#113536]">
                        <Table.Summary.Cell index={0}><span className="font-bold">รวม {days.length} วัน</span></Table.Summary.Cell>
                        {types.map(([id], i) => {
                            const meals = days.reduce((s, d) => s + (d.types.find(x => x.food_type_id === id)?.meals ?? 0), 0);
                            const amt = days.reduce((s, d) => s + (d.types.find(x => x.food_type_id === id)?.amount ?? 0), 0);
                            return (
                                <Table.Summary.Cell key={id} index={i + 1} align="right">
                                    <div className="text-xs text-gray-500">{meals.toLocaleString('th-TH')} มื้อ</div>
                                    <span className="font-semibold">{formatMoney(Math.round(amt * 100) / 100)}</span>
                                </Table.Summary.Cell>
                            );
                        })}
                        <Table.Summary.Cell index={types.length + 1} align="right">
                            <div className="text-xs text-gray-500">{sum.meals.toLocaleString('th-TH')} มื้อ</div>
                            <span className="text-base font-bold text-[#006b5f] dark:text-teal-300">{formatMoney(Math.round(sum.amount * 100) / 100)}</span>
                        </Table.Summary.Cell>
                    </Table.Summary.Row>
                </Table.Summary>
            )} />
    );
}

/* ---------- สรุปรายเดือน ---------- */
export function MonthlyBillTable({ months, loading }: { months: MonthBill[]; loading?: boolean }) {
    const types = typesOf(months.flatMap(m => m.types));
    type Row = MonthBill & { key: string };
    const columns: ColumnsType<Row> = [
        { title: 'เดือน', dataIndex: 'month', key: 'm', width: 150, fixed: 'left', render: (v: string, r) => <div className="leading-tight"><div className="font-semibold">{thMonth(v)}</div><div className="text-[11px] text-gray-400">{r.total.days} วันที่มีรายการ</div></div> },
        ...types.map(([id, name]) => ({
            title: <Tag color={TYPE_TAG[name] ?? 'default'} className="m-0!">{name}</Tag>, key: `t${id}`, width: 170, align: 'right' as const,
            render: (_: unknown, r: Row) => {
                const t = r.types.find(x => x.food_type_id === id);
                if (!t) return <span className="text-gray-300">-</span>;
                return (
                    <div className="leading-tight">
                        <div className="text-xs text-gray-500">{t.meals.toLocaleString('th-TH')} มื้อ · {splitText(t.full_days, t.remainder_meals)}</div>
                        {money(t.amount)}
                        {t.unpriced_meals > 0 && <div className="text-[11px] text-red-600">คิดไม่ได้ {t.unpriced_meals} มื้อ</div>}
                        {t.pending_meals > 0 && <div className="text-[11px] text-orange-500">รอรับ {t.pending_meals}</div>}
                    </div>
                );
            },
        })),
        {
            title: 'รวมเดือน', key: 'sum', width: 140, align: 'right', fixed: 'right',
            render: (_, r) => (
                <div className="leading-tight">
                    <div className="text-xs text-gray-500">{r.total.meals.toLocaleString('th-TH')} มื้อ</div>
                    <span className="text-base font-bold text-[#006b5f] dark:text-teal-300">{formatMoney(r.total.amount)}</span>
                </div>
            ),
        },
    ];
    return (
        <Table<Row> rowKey="key" columns={columns} dataSource={months.map(m => ({ ...m, key: m.month }))} loading={loading}
            size="small" bordered pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: empty('ไม่มีข้อมูลในช่วงที่เลือก') }} />
    );
}

/** แผ่นงาน Excel ของตารางรายวัน/รายเดือน (หัวตาราง + แถว) */
export const dailySheetRows = (days: DayBill[]) => {
    const types = typesOf(days.flatMap(d => d.types));
    const head = ['วันที่', ...types.flatMap(([, n]) => [`${n} (มื้อ)`, `${n} (วันเต็ม)`, `${n} (เศษมื้อ)`, `${n} (บาท)`]), 'รวมมื้อ', 'รวม (บาท)'];
    const body = days.map(d => [
        dayjs(d.order_date).format('DD/MM/BBBB'),
        ...types.flatMap(([id]) => {
            const t = d.types.find(x => x.food_type_id === id);
            return t ? [t.meals, t.full_days, t.remainder_meals, t.has_price ? t.amount ?? 0 : 'คิดไม่ได้'] : [0, 0, 0, 0];
        }),
        d.total.meals, d.total.amount,
    ]);
    return [head, ...body];
};
export const monthlySheetRows = (months: MonthBill[]) => {
    const types = typesOf(months.flatMap(m => m.types));
    const head = ['เดือน', ...types.flatMap(([, n]) => [`${n} (มื้อ)`, `${n} (วันเต็ม)`, `${n} (เศษมื้อ)`, `${n} (บาท)`]), 'รวมมื้อ', 'รวม (บาท)'];
    const body = months.map(m => [
        thMonth(m.month),
        ...types.flatMap(([id]) => {
            const t = m.types.find(x => x.food_type_id === id);
            return t ? [t.meals, t.full_days, t.remainder_meals, t.amount] : [0, 0, 0, 0];
        }),
        m.total.meals, m.total.amount,
    ]);
    return [head, ...body];
};
export const contractSheetRows = (rows: BillContractRow[]) => [
    ['ประเภทอาหาร', 'ช่วงสัญญา', 'อ้างอิงสัญญา', 'มื้อที่รับแล้ว', 'รอรับ', 'วันเต็ม', 'ราคา/วัน', 'เป็นเงิน (วันเต็ม)', 'เศษมื้อ', 'ราคา/มื้อ', 'เป็นเงิน (เศษมื้อ)', 'รวมเป็นเงิน'],
    ...rows.map(r => [
        r.food_type_name, r.has_price ? periodText(r) : 'ไม่มีสัญญาครอบคลุม', r.contract_note ?? '',
        r.meals, r.pending_meals, r.full_days, r.price_per_day ?? '', r.day_amount ?? '',
        r.remainder_meals, r.price_per_meal ?? '', r.remainder_amount ?? '', r.has_price ? r.amount ?? '' : 'คิดไม่ได้',
    ]),
];

/* ---------- สรุปตามตึก (จำนวนมื้อ) ---------- */
/** ค่าของว่างผู้บริจาคโลหิต รวมตามประเภท × สัญญา: จำนวนชุด × ราคาต่อชุด = ยอดเงิน */
export interface SnackContractRow {
    food_type_id: number; food_type_name: string; quantity: number; price_per_set: number | null; amount: number | null; has_price: boolean;
    food_type_price_id: number | null; contract_note: string | null; vendor_id: number | null; vendor_name: string | null;
    effective_from: string | null; effective_to: string | null; days: number;
}
export interface SnackDayRow { use_date: string; food_type_id: number; food_type_name: string; quantity: number; price_per_set: number | null; amount: number | null; has_price: boolean; vendor_id: number | null }
export interface SnackBundle { by_contract: SnackContractRow[]; days: SnackDayRow[]; total: { quantity: number; amount: number; unpriced_quantity: number } }

/**
 * ค่าของว่างผู้บริจาคโลหิต: ตามสัญญา (จำนวน × ราคาต่อชุด = ยอดเงิน) + แจกแจงรายวัน
 * จำนวนชุดมาจากที่นักเทคนิคการแพทย์งานบริจาคโลหิตบันทึก ไม่ใช่การสั่งอาหารของหอผู้ป่วย
 */
export function SnackBillTable({ snacks, loading }: { snacks: SnackBundle | null; loading?: boolean }) {
    const rows = snacks?.by_contract ?? [];
    const days = snacks?.days ?? [];
    const total = snacks?.total;
    return (
        <div className="space-y-4">
            <Table<SnackContractRow & { key: string }> size="small" bordered loading={loading} pagination={false} scroll={{ x: 'max-content' }}
                dataSource={rows.map((r, i) => ({ ...r, key: `${r.food_type_id}-${r.food_type_price_id ?? i}` }))}
                locale={{ emptyText: empty('ช่วงที่เลือกไม่มีการบันทึกค่าของว่าง') }}
                columns={[
                    {
                        title: 'รายการ / สัญญา', key: 'n', render: (_, r) => (
                            <div>
                                <Tag color="magenta" className="m-0!">{r.food_type_name}</Tag>
                                <div className="text-xs text-gray-500 mt-1">{[r.vendor_name, r.contract_note, periodText(r)].filter(Boolean).join(' · ')}</div>
                            </div>
                        ),
                    },
                    { title: 'วันที่มีการใช้', dataIndex: 'days', key: 'd', align: 'right', width: 110, render: (v: number) => `${v} วัน` },
                    {
                        title: 'จำนวน × ราคาตามสัญญา = ยอดเงิน', key: 'calc', align: 'right', render: (_, r) => r.has_price
                            ? <span className="tabular-nums">{r.quantity.toLocaleString('th-TH')} ชุด × {formatMoney(r.price_per_set)} = <b className="text-[#006b5f]">{formatMoney(r.amount)}</b></span>
                            : <span className="text-rose-600">{r.quantity.toLocaleString('th-TH')} ชุด · ไม่มีสัญญาราคาครอบคลุม</span>,
                    },
                    { title: 'ยอดเงิน (บาท)', key: 'a', align: 'right', width: 140, render: (_, r) => r.has_price ? <b className="tabular-nums">{formatMoney(r.amount)}</b> : '-' },
                ]}
                summary={() => rows.length === 0 || !total ? null : (
                    <Table.Summary.Row className="bg-teal-50 dark:bg-teal-950/30 font-bold">
                        <Table.Summary.Cell index={0}>รวมค่าของว่าง</Table.Summary.Cell>
                        <Table.Summary.Cell index={1} align="right">{new Set(days.map(d => d.use_date)).size} วัน</Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">{total.quantity.toLocaleString('th-TH')} ชุด</Table.Summary.Cell>
                        <Table.Summary.Cell index={3} align="right">{formatMoney(total.amount)}</Table.Summary.Cell>
                    </Table.Summary.Row>
                )}
            />
            {days.length > 0 && (
                <Table<SnackDayRow & { key: string }> size="small" bordered pagination={days.length > 31 ? { pageSize: 31, size: 'small' } : false}
                    dataSource={days.map(d => ({ ...d, key: `${d.use_date}-${d.food_type_id}` }))}
                    title={() => <span className="font-semibold">แจกแจงรายวัน</span>}
                    columns={[
                        { title: 'วันที่', dataIndex: 'use_date', key: 'd', width: 140, render: (v: string) => <span className="tabular-nums">{thShort(v)}</span> },
                        { title: 'รายการ', dataIndex: 'food_type_name', key: 't' },
                        { title: 'จำนวน', dataIndex: 'quantity', key: 'q', align: 'right', width: 100, render: (v: number) => `${v.toLocaleString('th-TH')} ชุด` },
                        { title: 'ราคาต่อชุด', dataIndex: 'price_per_set', key: 'p', align: 'right', width: 110, render: (v: number | null) => v === null ? '-' : formatMoney(v) },
                        { title: 'ยอดเงิน', dataIndex: 'amount', key: 'a', align: 'right', width: 120, render: (v: number | null) => v === null ? <span className="text-rose-600">คิดไม่ได้</span> : formatMoney(v) },
                    ]}
                />
            )}
        </div>
    );
}

export const snackSheetRows = (snacks: SnackBundle | null) => [
    ['รายการ', 'บริษัท', 'เลขที่สัญญา', 'จำนวน (ชุด)', 'ราคาต่อชุด', 'ยอดเงิน'],
    ...(snacks?.by_contract ?? []).map(r => [r.food_type_name, r.vendor_name ?? '', r.contract_note ?? '', r.quantity, r.price_per_set ?? '', r.has_price ? r.amount ?? 0 : 'คิดไม่ได้']),
    ['รวม', '', '', snacks?.total.quantity ?? 0, '', snacks?.total.amount ?? 0],
    [],
    ['วันที่', 'รายการ', 'จำนวน (ชุด)', 'ราคาต่อชุด', 'ยอดเงิน'],
    ...(snacks?.days ?? []).map(d => [dayjs(d.use_date).format('DD/MM/BBBB'), d.food_type_name, d.quantity, d.price_per_set ?? '', d.amount ?? 'คิดไม่ได้']),
];

export interface WardMealRow { ward: string; ward_name: string; order_date?: string; food_type_id: number | null; food_type_name: string; meals: number; pending_meals: number }

/** ตึกละแถว × ประเภท — คอลัมน์ตามประเภทที่มีในข้อมูล เรียงตามเลขประเภท */
const pivotWards = (rows: WardMealRow[]) => {
    const types = typesOf(rows.map(r => ({ food_type_id: r.food_type_id ?? 0, food_type_name: r.food_type_name })));
    const m = new Map<string, { ward: string; ward_name: string; cells: Map<number, { meals: number; pending: number }>; meals: number; pending: number }>();
    for (const r of rows) {
        const cur = m.get(r.ward) ?? { ward: r.ward, ward_name: r.ward_name, cells: new Map(), meals: 0, pending: 0 };
        const id = r.food_type_id ?? 0;
        const c = cur.cells.get(id) ?? { meals: 0, pending: 0 };
        c.meals += r.meals; c.pending += r.pending_meals;
        cur.cells.set(id, c);
        cur.meals += r.meals; cur.pending += r.pending_meals;
        m.set(r.ward, cur);
    }
    const wards = [...m.values()].sort((a, b) => a.ward_name.localeCompare(b.ward_name, 'th'));
    return { types, wards };
};

export function WardMealsTable({ rows, loading, note }: { rows: WardMealRow[]; loading?: boolean; note?: React.ReactNode }) {
    const { types, wards } = pivotWards(rows);
    type Row = (typeof wards)[number] & { key: string };
    const cell = (meals: number, pending: number, strong = false) => (meals === 0 && pending === 0)
        ? <span className="text-gray-300">0</span>
        : (
            <div className="leading-tight tabular-nums">
                <span className={strong ? 'font-bold text-[#006b5f] dark:text-teal-300' : 'font-semibold'}>{meals.toLocaleString('th-TH')}</span>
                {pending > 0 && <div className="text-[11px] text-orange-500">รอรับ {pending.toLocaleString('th-TH')}</div>}
            </div>
        );
    const columns: ColumnsType<Row> = [
        { title: 'ตึก / หอผู้ป่วย', dataIndex: 'ward_name', key: 'w', width: 220, fixed: 'left', render: (v: string) => <span className="font-semibold">{v}</span> },
        ...types.map(([id, name]) => ({
            title: <Tag color={TYPE_TAG[name] ?? 'default'} className="m-0!">{name}</Tag>, key: `t${id}`, width: 120, align: 'right' as const,
            render: (_: unknown, r: Row) => { const c = r.cells.get(id); return cell(c?.meals ?? 0, c?.pending ?? 0); },
        })),
        { title: 'รวม', key: 'sum', width: 120, align: 'right', fixed: 'right', render: (_, r) => cell(r.meals, r.pending, true) },
    ];
    const tot = (id?: number) => wards.reduce((a, w) => {
        const c = id === undefined ? { meals: w.meals, pending: w.pending } : w.cells.get(id) ?? { meals: 0, pending: 0 };
        return { meals: a.meals + c.meals, pending: a.pending + c.pending };
    }, { meals: 0, pending: 0 });
    return (
        <>
            <Table<Row> rowKey="key" columns={columns} dataSource={wards.map(w => ({ ...w, key: w.ward }))} loading={loading}
                size="small" bordered pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: empty('ไม่มีข้อมูลในช่วงที่เลือก') }}
                summary={() => wards.length === 0 ? null : (
                    <Table.Summary fixed>
                        <Table.Summary.Row className="bg-teal-50 dark:bg-[#113536]">
                            <Table.Summary.Cell index={0}><span className="font-bold">รวม {wards.length} ตึก</span></Table.Summary.Cell>
                            {types.map(([id], i) => { const t = tot(id); return <Table.Summary.Cell key={id} index={i + 1} align="right">{cell(t.meals, t.pending)}</Table.Summary.Cell>; })}
                            <Table.Summary.Cell index={types.length + 1} align="right">{(() => { const t = tot(); return cell(t.meals, t.pending, true); })()}</Table.Summary.Cell>
                        </Table.Summary.Row>
                    </Table.Summary>
                )} />
            {note}
        </>
    );
}

/** แผ่นงาน Excel ตามตึก: มื้อที่รับแล้ว (และรอรับ) แยกประเภท */
export const wardSheetRows = (rows: WardMealRow[]) => {
    const { types, wards } = pivotWards(rows);
    const head = ['ตึก / หอผู้ป่วย', ...types.flatMap(([, n]) => [`${n} (รับแล้ว)`, `${n} (รอรับ)`]), 'รวมรับแล้ว', 'รวมรอรับ'];
    const body = wards.map(w => [w.ward_name, ...types.flatMap(([id]) => { const c = w.cells.get(id); return [c?.meals ?? 0, c?.pending ?? 0]; }), w.meals, w.pending]);
    const total = ['รวม', ...types.flatMap(([id]) => [wards.reduce((a, w) => a + (w.cells.get(id)?.meals ?? 0), 0), wards.reduce((a, w) => a + (w.cells.get(id)?.pending ?? 0), 0)]),
        wards.reduce((a, w) => a + w.meals, 0), wards.reduce((a, w) => a + w.pending, 0)];
    return [head, ...body, total];
};
