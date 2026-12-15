'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Card, DatePicker, Empty, Segmented, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Navbar from '../../components/Navbar';
import { tableLoading } from '@/app/components/Skeletons';
import { PiMagnifyingGlassBold, PiMoonStarsBold, PiWarningBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;

/*
  ตรวจรายการสั่งอาหารนอกเวลา (หลัง 16.00 น.) ของงานโภชนาการ

  หอผู้ป่วยสั่งตรงถึงบริษัทโดยไม่มีขั้นอนุมัติ เพราะอาหารเช้ามีผู้ป่วยรับใหม่หลังงานโภชนาการเลิกงาน
  หน้านี้ให้งานโภชนาการไล่ดูรายการที่เกิดนอกเวลาตอนเช้า เน้นตัวที่ผิดปกติ ก่อนกดตรวจรับ (ฐานการจ่ายเงิน)
  กติกาคิดที่เซิร์ฟเวอร์ (foodAuditController) หน้านี้แค่แสดง
*/

type Flag = 'late_order' | 'late_cancel' | 'duplicate' | 'no_admission' | 'other_ward' | 'discharged';
type WardFlag = 'ward_over_bed' | 'ward_spike';

interface AuditItem {
    food_order_id: number;
    action: 'order' | 'cancel';
    ward: string;
    ward_name: string;
    order_date: string;
    meal: number;
    meal_name: string;
    meal_at: string;
    food_name: string;
    an: string | null;
    bedno: string | null;
    patient_name: string | null;
    adm_ward_name: string | null;
    created_at: string;
    cancelled_at: string | null;
    cancelled_by_name: string | null;
    cancel_reason: string | null;
    same_meal_active: number;
    discharge_at: string | null;
    flags: Flag[];
}

interface AuditWard {
    ward: string;
    ward_name: string;
    meal: number;
    meal_name: string;
    qty: number;
    patients: number;
    avg7: number | null;
    bed: number | null;
    flags: WardFlag[];
}

interface AuditData {
    date: string;
    scope: 'night' | 'day';
    window: { from: string; to: string };
    rules: { meal_time: Record<string, string>; late_cancel_hours: number };
    items: AuditItem[];
    wards: AuditWard[];
}

/** สีของความผิดปกติมาพร้อมคำเสมอ ไม่ใช้สีอย่างเดียว */
const FLAG: Record<Flag | WardFlag, { label: string; color: string; hint: string }> = {
    late_order: { label: 'สั่งหลังเวลามื้อ', color: 'red', hint: 'กดสั่งหลังเวลามื้อผ่านไปแล้ว — ตรวจว่าบริษัทส่งจริงไหมก่อนตรวจรับ' },
    late_cancel: { label: 'ยกเลิกใกล้/หลังมื้อ', color: 'orange', hint: 'ยกเลิกช่วงใกล้มื้อหรือหลังมื้อ บริษัทอาจทำไปแล้ว' },
    duplicate: { label: 'สั่งซ้ำในมื้อเดียว', color: 'volcano', hint: 'ผู้ป่วยคนเดียวมีหลายรายการในมื้อเดียวกัน' },
    no_admission: { label: 'ไม่ผูกทะเบียนรับเข้า', color: 'magenta', hint: 'รายการไม่ผูกกับผู้ป่วยในทะเบียนรับเข้า' },
    other_ward: { label: 'ผู้ป่วยอยู่หออื่น', color: 'purple', hint: 'ทะเบียนรับเข้าตอนนี้อยู่คนละหอกับหอที่สั่ง (ย้ายหอแล้วหรือสั่งผิดหอ)' },
    discharged: { label: 'จำหน่ายก่อนมื้อ', color: 'red', hint: 'ผู้ป่วยจำหน่ายก่อนเวลามื้อแต่ยังมีรายการอยู่' },
    ward_over_bed: { label: 'เกินจำนวนเตียง', color: 'red', hint: 'ยอดของหอมื้อนี้มากกว่าจำนวนเตียงของหอ' },
    ward_spike: { label: 'สูงกว่าเฉลี่ย 7 วัน', color: 'orange', hint: 'ยอด ≥ 1.5 เท่าของค่าเฉลี่ย 7 วันก่อน และมากกว่าอย่างน้อย 3 ที่' },
};
const ITEM_FLAGS: Flag[] = ['late_order', 'late_cancel', 'duplicate', 'no_admission', 'other_ward', 'discharged'];

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const th = (v: string | null | undefined, f = 'DD/MM HH:mm') => (v ? dayjs(v).format(f) : '-');

export default function FoodAuditPage() {
    const [date, setDate] = useState<dayjs.Dayjs>(dayjs());
    const [scope, setScope] = useState<'night' | 'day'>('night');
    const [data, setData] = useState<AuditData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** 'flagged' = เฉพาะที่ผิดปกติ · 'all' = ทุกรายการนอกเวลา · หรือชนิดความผิดปกติชนิดเดียว */
    const [filter, setFilter] = useState<'flagged' | 'all' | Flag>('flagged');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await axios.post('/api/v1/nutrition/food-audit', { date: date.format('YYYY-MM-DD'), scope }, { headers: authHeaders() });
            setData(res.data?.success ? res.data.data : null);
            setError(res.data?.success ? null : res.data?.message ?? 'โหลดไม่สำเร็จ');
        } catch (e) {
            setData(null);
            setError(axios.isAxiosError(e) ? e.response?.data?.message ?? 'โหลดไม่สำเร็จ' : 'โหลดไม่สำเร็จ');
        } finally {
            setLoading(false);
        }
    }, [date, scope]);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดใหม่เมื่อเปลี่ยนวัน/ช่วงเวลา
    useEffect(() => { load(); }, [load]);

    const items = useMemo(() => data?.items ?? [], [data]);
    const flagged = items.filter(i => i.flags.length > 0);
    const count = (f: Flag) => items.filter(i => i.flags.includes(f)).length;
    const shown = filter === 'all' ? items : filter === 'flagged' ? flagged : items.filter(i => i.flags.includes(filter));
    const badWards = (data?.wards ?? []).filter(w => w.flags.length > 0);
    const mealTimes = data ? Object.entries(data.rules.meal_time).map(([m, t]) => `${m === '1' ? 'เช้า' : m === '2' ? 'กลางวัน' : 'เย็น'} ${t}`).join(' · ') : '';

    const chip = (key: typeof filter, label: string, n: number, color?: string) => {
        const on = filter === key;
        return (
            <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={on}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${on ? 'border-[#006b5f] bg-[#006b5f] font-semibold text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-[#006b5f]'}`}>
                {color && !on && <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />}
                {label} <span className="tabular-nums">{n}</span>
            </button>
        );
    };

    const columns: ColumnsType<AuditItem> = [
        {
            title: 'เวลาที่ทำรายการ', key: 'at', width: 120,
            render: (_, r) => (
                <div className="leading-tight">
                    <Tag color={r.action === 'cancel' ? 'default' : 'green'} className="m-0 text-[11px]">{r.action === 'cancel' ? 'ยกเลิก' : 'สั่ง'}</Tag>
                    <div className="mt-0.5 tabular-nums">{th(r.action === 'cancel' ? r.cancelled_at : r.created_at)} น.</div>
                </div>
            ),
        },
        {
            title: 'มื้อ', key: 'meal', width: 150,
            render: (_, r) => (
                <div className="leading-tight">
                    <div className="font-semibold">{r.meal_name}</div>
                    <div className="text-xs text-gray-500 tabular-nums whitespace-nowrap">{th(r.order_date, 'DD/MM/BBBB')} · {th(r.meal_at, 'HH:mm')} น.</div>
                </div>
            ),
        },
        {
            title: 'หอ / เตียง / ผู้ป่วย', key: 'pt', width: 240,
            render: (_, r) => (
                <div className="leading-tight">
                    <div>{r.ward_name} · เตียง {r.bedno || '-'}</div>
                    <div className="text-xs text-gray-500">{r.patient_name || 'ไม่ทราบชื่อ'}{r.an ? ` · AN ${r.an}` : ''}</div>
                </div>
            ),
        },
        { title: 'อาหาร', dataIndex: 'food_name', key: 'food', width: 200 },
        {
            title: 'ความผิดปกติ', key: 'flags',
            render: (_, r) => r.flags.length === 0 ? <span className="text-xs text-gray-400">ปกติ</span> : (
                <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap gap-1">
                        {r.flags.map(f => (
                            <Tooltip key={f} title={FLAG[f].hint}><Tag color={FLAG[f].color} className="m-0">{FLAG[f].label}</Tag></Tooltip>
                        ))}
                    </div>
                    <div className="text-[11px] text-gray-500 leading-snug">
                        {r.flags.includes('duplicate') && <div>มีรายการในมื้อนี้ {r.same_meal_active} รายการ</div>}
                        {r.flags.includes('other_ward') && <div>ทะเบียนรับเข้าอยู่ที่ {r.adm_ward_name || '-'}</div>}
                        {r.flags.includes('discharged') && <div>จำหน่ายเมื่อ {th(r.discharge_at)} น.</div>}
                        {r.action === 'cancel' && (r.cancelled_by_name || r.cancel_reason) && (
                            <div>ยกเลิกโดย {r.cancelled_by_name || '-'}{r.cancel_reason ? ` · ${r.cancel_reason}` : ''}</div>
                        )}
                    </div>
                </div>
            ),
        },
    ];

    return (
        <div className="min-h-screen" style={{ background: 'var(--app-bg)' }}>
            <Navbar />
            <div className="mx-auto space-y-4 p-4" style={{ maxWidth: 1600 }}>
                <Card className="rounded-2xl shadow-sm">
                    <div className="flex flex-wrap items-center gap-4">
                        <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-[#006b5f] p-2.5"><PiMoonStarsBold className="h-6 w-6 text-white" /></div>
                            <div>
                                <Title level={4} className="m-0!">ตรวจรายการสั่งอาหารนอกเวลา</Title>
                                <Text type="secondary" className="text-sm">รายการที่หอผู้ป่วยสั่งหรือยกเลิกหลังงานโภชนาการเลิกงาน (16.00 น.) — ตรวจก่อนกดตรวจรับ</Text>
                            </div>
                        </div>
                        <div className="ml-auto flex flex-wrap items-center gap-2">
                            <DatePicker value={date} onChange={d => d && setDate(d)} format="DD/MM/YYYY" allowClear={false} disabledDate={d => d.isAfter(dayjs(), 'day')} />
                            <Segmented value={scope} onChange={v => setScope(v as 'night' | 'day')}
                                options={[{ value: 'night', label: 'นอกเวลา 16:00–08:00' }, { value: 'day', label: 'วันหยุด 16:00–16:00' }]} />
                        </div>
                    </div>
                    {data && (
                        <div className="mt-3 text-xs text-gray-500">
                            ช่วงที่ตรวจ <b className="text-gray-700">{th(data.window.from, 'DD/MM/BBBB HH:mm')} – {th(data.window.to, 'DD/MM/BBBB HH:mm')} น.</b>
                            {' '}· เวลามื้อที่ใช้ตัดสิน {mealTimes} น. · ยกเลิกภายใน {data.rules.late_cancel_hours} ชม. ก่อนมื้อถือว่าช้า
                        </div>
                    )}
                </Card>

                {error && <Alert type="error" showIcon title={error} />}

                {badWards.length > 0 && (
                    <Card size="small" className="rounded-2xl shadow-sm"
                        title={<span className="flex items-center gap-2"><PiWarningBold className="text-orange-500" /> ยอดหอผู้ป่วยผิดปกติ วันที่ {date.format('DD/MM/BBBB')}</span>}>
                        <Table<AuditWard> rowKey={w => `${w.ward}-${w.meal}`} size="small" pagination={false} dataSource={badWards}
                            columns={[
                                { title: 'หอผู้ป่วย', dataIndex: 'ward_name' },
                                { title: 'มื้อ', dataIndex: 'meal_name', width: 90 },
                                { title: 'ยอดสั่ง', dataIndex: 'qty', width: 90, align: 'right', render: (n: number) => <b className="tabular-nums">{n}</b> },
                                { title: 'ผู้ป่วย', dataIndex: 'patients', width: 90, align: 'right' },
                                { title: 'เฉลี่ย 7 วัน', dataIndex: 'avg7', width: 110, align: 'right', render: (v: number | null) => v ?? '-' },
                                { title: 'เตียง', dataIndex: 'bed', width: 80, align: 'right', render: (v: number | null) => v || '-' },
                                {
                                    title: 'ความผิดปกติ', key: 'f',
                                    render: (_, w) => <div className="flex flex-wrap gap-1">{w.flags.map(f => <Tooltip key={f} title={FLAG[f].hint}><Tag color={FLAG[f].color} className="m-0">{FLAG[f].label}</Tag></Tooltip>)}</div>,
                                },
                            ]} />
                    </Card>
                )}

                <Card size="small" className="rounded-2xl shadow-sm"
                    title={<span className="flex items-center gap-2"><PiMagnifyingGlassBold /> รายการนอกเวลา</span>}>
                    <div className="mb-3 flex flex-wrap gap-1.5">
                        {chip('flagged', 'ผิดปกติ', flagged.length, '#dc2626')}
                        {ITEM_FLAGS.map(f => count(f) > 0 && chip(f, FLAG[f].label, count(f)))}
                        {chip('all', 'ทั้งหมดนอกเวลา', items.length)}
                    </div>
                    <Table<AuditItem> rowKey={r => `${r.food_order_id}-${r.action}`} size="small" columns={columns} dataSource={shown}
                        rowClassName={r => (r.flags.length ? 'bg-red-50/40' : '')} scroll={{ x: 'max-content' }}
                        pagination={{ pageSize: 50, size: 'small', hideOnSinglePage: true }}
                        {...tableLoading(loading, shown, (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={filter === 'all' ? 'ไม่มีรายการสั่ง/ยกเลิกในช่วงนี้' : 'ไม่พบรายการผิดปกติในช่วงนี้'} />
                        ))} />
                </Card>
            </div>
        </div>
    );
}
