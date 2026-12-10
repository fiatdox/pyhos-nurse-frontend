'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
    Card, Button, DatePicker, Typography, Alert, Table, Tag, InputNumber, Select, Input, AutoComplete, Modal, Form, Tooltip, Switch, Empty,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import Navbar from '../../components/Navbar';
import { formatMoney } from '../../lib/money';
import { PiDropBold, PiPlusBold, PiPencilSimpleBold, PiProhibitBold, PiCookieBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

/**
 * เบิกค่าของว่างผู้บริจาคโลหิต — นักเทคนิคการแพทย์งานบริจาคโลหิตลงจำนวนชุดที่ใช้แต่ละวัน
 * ยอดเข้าใบเบิกค่าอาหารตามสัญญา (จำนวนชุด × ราคาต่อชุด) ที่งานโภชนาการพิมพ์ส่งพัสดุ/การเงิน
 * ไม่เกี่ยวกับการสั่งอาหารของหอผู้ป่วย · ไม่มีข้อมูลผู้บริจาครายคน มีแต่จำนวนชุด
 */

interface SnackType {
    food_type_id: number; food_type_name: string; is_active: boolean;
    price_per_set: number | null; vendor_name: string | null; contract_note: string | null;
    effective_from: string | null; effective_to: string | null;
}
interface UsageRow {
    usage_id: number; use_date: string; food_type_id: number; food_type_name: string; quantity: number;
    place: string | null; note: string | null; created_by_name: string | null; created_at: string;
    updated_by_name: string | null; updated_at: string | null;
    cancelled_at: string | null; cancelled_by_name: string | null; cancel_reason: string | null;
    price_per_set: number | null; amount: number | null;
}
interface ListData { can_record: boolean; is_admin: boolean; backdate_days: number; types: SnackType[]; rows: UsageRow[] }

const PLACES = ['ในโรงพยาบาล (ห้องรับบริจาคโลหิต)', 'ออกหน่วยรับบริจาคโลหิตนอกสถานที่'];

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const thDate = (iso: string) => dayjs(iso).format('dd DD/MM/BBBB');

interface FormValues { use_date: dayjs.Dayjs; food_type_id: number; quantity: number; place?: string; note?: string }

export default function BloodSnackPage() {
    const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf('month'), dayjs().endOf('month')]);
    const [reload, setReload] = useState(0);
    const reqKey = `${range[0].format('YYYY-MM-DD')}|${range[1].format('YYYY-MM-DD')}|${reload}`;
    const [loaded, setLoaded] = useState<{ key: string; data: ListData | null; error: string | null }>({ key: '', data: null, error: null });
    const loading = loaded.key !== reqKey;
    const data = loaded.data;

    const [showCancelled, setShowCancelled] = useState(false);
    const [editing, setEditing] = useState<UsageRow | null>(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm<FormValues>();
    const [editForm] = Form.useForm<FormValues>();

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/blood-snack/usage', {
            params: { date1: range[0].format('YYYY-MM-DD'), date2: range[1].format('YYYY-MM-DD') },
            headers: authHeaders(),
        }).then(res => {
            if (alive) setLoaded({ key: reqKey, data: res.data?.data ?? null, error: null });
        }).catch(e => {
            if (alive) setLoaded({ key: reqKey, data: null, error: errMsg(e) });
        });
        return () => { alive = false; };
    }, [reqKey, range]);

    const types = useMemo(() => (data?.types ?? []).filter(t => t.is_active), [data]);
    const canRecord = !!data?.can_record;
    const backdate = data?.is_admin ? 3650 : (data?.backdate_days ?? 62);
    const disabledDate = (d: dayjs.Dayjs) => d.isAfter(dayjs(), 'day') || d.isBefore(dayjs().subtract(backdate, 'day'), 'day');
    const active = (data?.rows ?? []).filter(r => !r.cancelled_at);
    const rows = showCancelled ? (data?.rows ?? []) : active;
    const totalQty = active.reduce((a, r) => a + r.quantity, 0);
    const totalAmt = Math.round(active.reduce((a, r) => a + (r.amount ?? 0), 0) * 100) / 100;
    const unpriced = active.filter(r => r.price_per_set === null).reduce((a, r) => a + r.quantity, 0);
    const todayQty = active.filter(r => r.use_date === dayjs().format('YYYY-MM-DD')).reduce((a, r) => a + r.quantity, 0);

    const save = async (values: FormValues, usageId: number | null) => {
        setSaving(true);
        try {
            const res = await axios.put('/api/v1/blood-snack/usage', {
                usage_id: usageId,
                food_type_id: values.food_type_id,
                use_date: values.use_date.format('YYYY-MM-DD'),
                quantity: values.quantity,
                place: values.place?.trim() || null,
                note: values.note?.trim() || null,
            }, { headers: authHeaders() });
            Swal.fire({ icon: 'success', title: res.data?.message ?? 'บันทึกแล้ว', timer: 1500, showConfirmButton: false });
            setReload(x => x + 1);
            return true;
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: errMsg(e) });
            return false;
        } finally {
            setSaving(false);
        }
    };

    const onAdd = async () => {
        let v: FormValues;
        try { v = await form.validateFields(); } catch { return; }
        if (await save(v, null)) form.setFieldsValue({ quantity: undefined, note: undefined });
    };

    const onEdit = async () => {
        if (!editing) return;
        let v: FormValues;
        try { v = await editForm.validateFields(); } catch { return; }
        if (await save(v, editing.usage_id)) setEditing(null);
    };

    const onCancel = async (r: UsageRow) => {
        const { value: reason, isConfirmed } = await Swal.fire({
            title: `ยกเลิกรายการ ${thDate(r.use_date)} · ${r.quantity.toLocaleString('th-TH')} ชุด`,
            input: 'text', inputLabel: 'เหตุผลที่ยกเลิก (บันทึกไว้ในประวัติ)', inputPlaceholder: 'เช่น ลงซ้ำ / ลงจำนวนผิด',
            showCancelButton: true, confirmButtonText: 'ยกเลิกรายการ', cancelButtonText: 'ปิด', confirmButtonColor: '#dc2626',
            inputValidator: v => (v?.trim() ? null : 'กรุณาระบุเหตุผล'),
        });
        if (!isConfirmed) return;
        try {
            await axios.post('/api/v1/blood-snack/usage/cancel', { usage_id: r.usage_id, reason }, { headers: authHeaders() });
            setReload(x => x + 1);
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'ยกเลิกไม่สำเร็จ', text: errMsg(e) });
        }
    };

    const editable = (r: UsageRow) => canRecord && !r.cancelled_at && !disabledDate(dayjs(r.use_date));

    const columns: ColumnsType<UsageRow> = [
        {
            title: 'วันที่ใช้', dataIndex: 'use_date', key: 'd', width: 150,
            render: (v: string, r) => <span className={`tabular-nums ${r.cancelled_at ? 'line-through text-gray-400' : ''}`}>{thDate(v)}</span>,
        },
        ...(types.length > 1 ? [{ title: 'รายการ', dataIndex: 'food_type_name', key: 't' }] : []),
        {
            title: 'จำนวน', dataIndex: 'quantity', key: 'q', align: 'right', width: 100,
            render: (v: number, r) => <b className={r.cancelled_at ? 'line-through text-gray-400' : ''}>{v.toLocaleString('th-TH')} ชุด</b>,
        },
        {
            title: 'จำนวน × ราคา = ยอดเงิน', key: 'calc', align: 'right', width: 200,
            render: (_, r) => r.price_per_set === null
                ? <Tooltip title="วันที่นี้ไม่มีสัญญาราคาครอบคลุม แจ้งผู้ดูแลระบบให้บันทึกสัญญา"><span className="text-rose-600">ยังไม่มีราคาในสัญญา</span></Tooltip>
                : <span className={`tabular-nums ${r.cancelled_at ? 'text-gray-400' : ''}`}>{r.quantity.toLocaleString('th-TH')} × {formatMoney(r.price_per_set)} = <b>{formatMoney(r.amount)}</b></span>,
        },
        { title: 'สถานที่', dataIndex: 'place', key: 'p', width: 190, render: (v: string | null) => v ? <span className="whitespace-normal">{v}</span> : <span className="text-gray-300">-</span> },
        {
            title: 'หมายเหตุ', dataIndex: 'note', key: 'n',
            render: (v: string | null, r) => r.cancelled_at
                ? <Tag color="red" className="whitespace-normal">ยกเลิก: {r.cancel_reason} ({r.cancelled_by_name})</Tag>
                : (v || <span className="text-gray-300">-</span>),
        },
        {
            title: 'ผู้บันทึก', key: 'by', width: 200,
            render: (_, r) => (
                <div className="text-xs leading-tight whitespace-normal">
                    <div>{r.created_by_name || '-'}</div>
                    <div className="text-gray-400">{r.created_at}</div>
                    {r.updated_at && <div className="text-gray-400">แก้ไข {r.updated_at} · {r.updated_by_name}</div>}
                </div>
            ),
        },
        ...(canRecord ? [{
            title: '', key: 'act', width: 90, align: 'center' as const, fixed: 'right' as const,
            render: (_: unknown, r: UsageRow) => editable(r) ? (
                <div className="flex justify-center gap-1">
                    <Tooltip title="แก้ไข"><Button size="small" aria-label="แก้ไข" icon={<PiPencilSimpleBold />} onClick={() => setEditing(r)} /></Tooltip>
                    <Tooltip title="ยกเลิกรายการ"><Button size="small" aria-label="ยกเลิกรายการ" danger type="text" icon={<PiProhibitBold />} onClick={() => onCancel(r)} /></Tooltip>
                </div>
            ) : null,
        }] : []),
    ];

    const fields = (f: typeof form) => (
        <>
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-3 ${types.length > 1 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
                <Form.Item label="วันที่ใช้" name="use_date" rules={[{ required: true, message: 'เลือกวันที่' }]}>
                    <DatePicker className="w-full" format="DD/MM/BBBB" allowClear={false} disabledDate={disabledDate} />
                </Form.Item>
                <Form.Item label="รายการ" name="food_type_id" rules={[{ required: true, message: 'เลือกรายการ' }]} hidden={types.length <= 1}>
                    <Select options={types.map(t => ({ value: t.food_type_id, label: t.food_type_name }))} />
                </Form.Item>
                <Form.Item label="จำนวนที่ใช้" name="quantity" rules={[{ required: true, message: 'กรอกจำนวนชุด' }]}>
                    <InputNumber className="w-full!" min={1} max={5000} precision={0} suffix="ชุด" placeholder="0" onPressEnter={() => f === form && onAdd()} />
                </Form.Item>
                <Form.Item label="สถานที่" name="place">
                    <AutoComplete options={PLACES.map(p => ({ value: p }))} placeholder="ในโรงพยาบาล / ออกหน่วย…" allowClear />
                </Form.Item>
            </div>
            <Form.Item label="หมายเหตุ" name="note" className="mb-2!">
                <Input maxLength={200} placeholder="เช่น ชื่อหน่วยงาน/สถานที่ที่ออกหน่วย" />
            </Form.Item>
        </>
    );

    const defaultType = types[0]?.food_type_id;

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-rose-600 p-2.5 rounded-xl shadow-md"><PiDropBold className="w-6 h-6 text-white" /></div>
                            <div>
                                <Title level={4} className="m-0!">เบิกค่าของว่างผู้บริจาคโลหิต</Title>
                                <Text type="secondary" className="text-sm">ลงจำนวนชุดที่ใช้แต่ละวัน · ยอดเงิน = จำนวนชุด × ราคาต่อชุดตามสัญญา (เข้าใบเบิกค่าอาหารของงานโภชนาการ)</Text>
                            </div>
                        </div>
                    </div>

                    {loaded.error && !loading && <Alert type="error" showIcon className="mb-4" title="โหลดข้อมูลไม่สำเร็จ" description={loaded.error} />}

                    {data && types.length === 0 && (
                        <Alert type="warning" showIcon className="mb-4" title="ยังไม่มีรายการของว่างผู้บริจาคโลหิตในระบบ"
                            description="ผู้ดูแลระบบต้องรัน SQL ค่าของว่างผู้บริจาคโลหิต แล้วเพิ่มสัญญาค่าของว่าง (ราคาต่อชุด) ที่หน้าสัญญาราคาอาหารก่อน" />
                    )}

                    {/* ราคาตามสัญญาวันนี้ */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                        {types.map(t => (
                            <div key={t.food_type_id} className="rounded-xl border border-rose-100 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20 p-3 col-span-2">
                                <div className="flex items-center gap-2 text-xs text-gray-500"><PiCookieBold /> ราคาตามสัญญาวันนี้ · {t.food_type_name}</div>
                                {t.price_per_set === null
                                    ? <div className="text-rose-600 font-medium mt-1">ยังไม่มีสัญญาราคาที่ใช้ได้ — แจ้งผู้ดูแลระบบ</div>
                                    : <>
                                        <div className="text-2xl font-bold text-rose-600 mt-1">{formatMoney(t.price_per_set)} <span className="text-xs font-normal text-gray-500">บาท/ชุด</span></div>
                                        <div className="text-[11px] text-gray-500 mt-0.5">{[t.vendor_name, t.contract_note].filter(Boolean).join(' · ')}</div>
                                    </>}
                            </div>
                        ))}
                        <Stat label="วันนี้ใช้ไป" value={todayQty.toLocaleString('th-TH')} unit="ชุด" />
                        <Stat label="ในช่วงที่เลือก" value={totalQty.toLocaleString('th-TH')} unit="ชุด" />
                    </div>

                    {canRecord ? (
                        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
                            <div className="font-semibold mb-3 flex items-center gap-2"><PiPlusBold /> บันทึกจำนวนที่ใช้</div>
                            <Form form={form} layout="vertical" initialValues={{ use_date: dayjs(), food_type_id: defaultType, place: PLACES[0] }}
                                key={defaultType ?? 'none'} disabled={types.length === 0}>
                                {fields(form)}
                                <div className="flex justify-end">
                                    <Button type="primary" icon={<PiPlusBold />} loading={saving} onClick={onAdd} className="bg-rose-600! hover:bg-rose-700! border-none">
                                        บันทึก
                                    </Button>
                                </div>
                            </Form>
                            <Text type="secondary" className="text-xs block mt-2">
                                วันเดียวลงได้หลายรายการ (เช่น ในโรงพยาบาล + ออกหน่วย) ระบบรวมให้เอง · แก้ไข/ยกเลิกย้อนหลังได้ไม่เกิน {data?.backdate_days ?? 62} วัน
                            </Text>
                        </div>
                    ) : data && (
                        <Alert type="info" showIcon title="ดูได้อย่างเดียว — การบันทึกจำกัดเฉพาะกลุ่มงานเทคนิคการแพทย์และผู้ดูแลระบบ" />
                    )}
                </Card>

                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 mb-1">ช่วงวันที่</label>
                            <RangePicker value={range} format="DD/MM/BBBB" allowClear={false}
                                onChange={d => d?.[0] && d?.[1] && setRange([d[0], d[1]])}
                                presets={[
                                    { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                                    { label: 'เดือนที่แล้ว', value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
                                ]} />
                        </div>
                        <div className="flex items-center gap-4">
                            <div className="text-right">
                                <div className="text-xs text-gray-500">รวม {totalQty.toLocaleString('th-TH')} ชุด · คิดเป็นเงิน</div>
                                <div className="text-xl font-bold text-[#006b5f] tabular-nums">{formatMoney(totalAmt)} บาท</div>
                            </div>
                            <label className="flex items-center gap-2 text-sm text-gray-500">
                                <Switch size="small" checked={showCancelled} onChange={setShowCancelled} /> แสดงที่ยกเลิก
                            </label>
                        </div>
                    </div>
                    {unpriced > 0 && (
                        <Alert type="warning" showIcon className="mb-3" title={`${unpriced.toLocaleString('th-TH')} ชุดยังคิดเงินไม่ได้ เพราะวันที่ใช้ไม่มีสัญญาราคาครอบคลุม`} />
                    )}
                    <Table<UsageRow> rowKey="usage_id" size="small" bordered loading={loading} columns={columns} dataSource={rows}
                        scroll={{ x: 'max-content' }} pagination={rows.length > 31 ? { pageSize: 31, size: 'small' } : false}
                        rowClassName={r => (r.cancelled_at ? 'opacity-60' : '')}
                        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีการบันทึกในช่วงนี้" /> }} />
                </Card>
            </div>

            <Modal title="แก้ไขรายการ" open={!!editing} onCancel={() => setEditing(null)} onOk={onEdit} confirmLoading={saving}
                okText="บันทึกการแก้ไข" cancelText="ปิด" destroyOnHidden width={720}>
                {editing && (
                    <Form form={editForm} layout="vertical" className="mt-3" initialValues={{
                        use_date: dayjs(editing.use_date), food_type_id: editing.food_type_id, quantity: editing.quantity,
                        place: editing.place ?? undefined, note: editing.note ?? undefined,
                    }}>
                        {fields(editForm)}
                    </Form>
                )}
            </Modal>
        </div>
    );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
    return (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3">
            <div className="text-xs text-gray-500">{label}</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{value} <span className="text-xs font-normal text-gray-500">{unit}</span></div>
        </div>
    );
}
