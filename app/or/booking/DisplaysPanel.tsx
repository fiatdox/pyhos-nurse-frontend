'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Drawer, Form, Input, Popconfirm, Radio, Table, Tag, Typography, message } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import { PiMonitorBold, PiPlusBold, PiProhibitBold } from 'react-icons/pi';
import { headers } from './orLogic';

interface Display {
    id: number; name: string; show_patient: 'masked' | 'none'; is_active: boolean;
    last_seen_at: string | null; created_at: string; created_by: string | null; revoked_at: string | null;
}
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const fmt = (v: string | null) => (v ? dayjs(v).format('DD/MM/') + (dayjs(v).year() + 543) + dayjs(v).format(' HH:mm') : '–');

/**
 * จอทีวีหน้าห้องผ่าตัด: สร้างรหัสจอ (เห็นครั้งเดียว) · ดูว่าจอยังเปิดอยู่ไหม · ยกเลิกรหัส
 * เฉพาะผู้ดูแลห้องผ่าตัด/แอดมิน (เซิร์ฟเวอร์ตรวจซ้ำ)
 */
export default function DisplaysPanel() {
    const [rows, setRows] = useState<Display[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [made, setMade] = useState<{ name: string; url: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();

    const load = useCallback(() => {
        axios.get('/api/v1/or/displays', { headers: headers() })
            .then(r => { setRows(r.data.data ?? []); setError(null); })
            .catch(e => setError(errMsg(e)));
    }, []);
    useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

    const create = async () => {
        const v = await form.validateFields();
        setSaving(true);
        try {
            const r = await axios.post('/api/v1/or/displays', { name: v.name, show_patient: v.show_patient }, { headers: headers() });
            setMade({ name: v.name, url: `${window.location.origin}/display/or#k=${r.data.data.key}${v.view === 'list' ? '&v=list' : ''}` });
            form.resetFields(); load();
        } catch (e) { message.error(errMsg(e)); } finally { setSaving(false); }
    };
    const revoke = async (id: number) => {
        try { await axios.post(`/api/v1/or/displays/${id}/revoke`, {}, { headers: headers() }); message.success('ยกเลิกรหัสจอแล้ว'); load(); }
        catch (e) { message.error(errMsg(e)); }
    };
    /** จอที่ดึงข้อมูลภายใน 3 นาทีถือว่ายังเปิดอยู่ (จอดึงซ้ำทุก 1 นาที) */
    const online = (d: Display) => d.is_active && !!d.last_seen_at && dayjs().diff(dayjs(d.last_seen_at), 'minute') < 3;

    return (
        <div className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="m-0 text-[15px] font-bold">จอทีวีหน้าห้องผ่าตัด</h3>
                <span className="text-xs text-gray-500">จอแสดงสถานะทุกห้องแบบทันที ใช้รหัสจอแทนการล็อกอิน (ไม่หมดอายุ ยกเลิกได้) · ไม่แสดง HN ชื่อผู้ป่วยเป็นชื่อย่อ</span>
                <a href="/display/or" target="_blank" rel="noreferrer" className="ml-auto"><Button icon={<PiMonitorBold />}>ดูตัวอย่างจอ</Button></a>
                <Button type="primary" icon={<PiPlusBold />} onClick={() => { setMade(null); setOpen(true); }}>เพิ่มจอ</Button>
            </div>
            {error ? <Alert type="warning" showIcon title={error} /> : (
                <Table<Display> rowKey="id" size="small" loading={!rows} dataSource={rows ?? []} pagination={false} scroll={{ x: 760 }}
                    locale={{ emptyText: 'ยังไม่มีจอ — กด “เพิ่มจอ” เพื่อสร้างลิงก์สำหรับเปิดบนทีวี' }}
                    columns={[
                        { title: 'ชื่อจอ', dataIndex: 'name', key: 'n', render: (v, d) => <b className={d.is_active ? '' : 'text-gray-400 line-through'}>{v}</b> },
                        { title: 'ผู้ป่วยบนจอ', key: 'p', width: 140, render: (_v, d) => d.show_patient === 'none' ? 'ไม่แสดง' : 'ชื่อย่อ (ส*** ก***)' },
                        { title: 'สถานะ', key: 's', width: 130, render: (_v, d) => !d.is_active ? <Tag>ยกเลิกแล้ว</Tag> : online(d) ? <Tag color="green">กำลังเปิดอยู่</Tag> : <Tag color="orange">ไม่ได้เปิด</Tag> },
                        { title: 'เห็นล่าสุด', key: 'l', width: 150, render: (_v, d) => fmt(d.last_seen_at) },
                        { title: 'สร้างโดย', key: 'c', width: 190, render: (_v, d) => <span className="text-xs">{d.created_by ?? '–'} · {fmt(d.created_at)}</span> },
                        {
                            title: '', key: 'x', width: 110, align: 'center',
                            render: (_v, d) => d.is_active && (
                                <Popconfirm title={`ยกเลิกรหัสของ “${d.name}”?`} description="จอนั้นจะหยุดแสดงทันที ต้องสร้างลิงก์ใหม่ถ้าจะใช้ต่อ" okText="ยกเลิกรหัส" okButtonProps={{ danger: true }} cancelText="ไม่" onConfirm={() => revoke(d.id)}>
                                    <Button size="small" danger icon={<PiProhibitBold />}>ยกเลิก</Button>
                                </Popconfirm>
                            ),
                        },
                    ]} />
            )}

            <Drawer open={open} onClose={() => setOpen(false)} title="เพิ่มจอทีวี" size="min(520px, 100vw)" destroyOnHidden
                footer={made ? <Button onClick={() => setOpen(false)}>เสร็จ</Button> : <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>ยกเลิก</Button><Button type="primary" loading={saving} onClick={create}>สร้างลิงก์จอ</Button></div>}>
                {made ? (
                    <div className="space-y-3">
                        <Alert type="success" showIcon title={`สร้างจอ “${made.name}” แล้ว`} description="คัดลอกลิงก์นี้ไปเปิดบนเบราว์เซอร์ของทีวี แล้วกด F11 ให้เต็มจอ — ลิงก์นี้แสดงครั้งเดียว ระบบเก็บแค่รหัสที่เข้ารหัสแล้ว ถ้าทำหายให้สร้างใหม่แล้วยกเลิกอันเดิม · ถ้ามีมากกว่า 6 ห้อง จอจะสลับหน้าทุก 15 วินาที (เปลี่ยนได้โดยต่อท้ายลิงก์ด้วย &s=20)" />
                        <Typography.Paragraph copyable={{ text: made.url, tooltips: ['คัดลอก', 'คัดลอกแล้ว'] }} className="rounded-lg bg-gray-50 p-3 font-mono text-xs break-all">{made.url}</Typography.Paragraph>
                    </div>
                ) : (
                    <Form form={form} layout="vertical" initialValues={{ show_patient: 'masked', view: 'rooms' }}>
                        <Form.Item name="name" label="ชื่อจอ" rules={[{ required: true, whitespace: true, message: 'กรุณาตั้งชื่อจอ' }]}>
                            <Input maxLength={100} placeholder="เช่น ทีวีหน้าห้องผ่าตัด ชั้น 2" />
                        </Form.Item>
                        <Form.Item name="view" label="รูปแบบจอ" extra="ใช้รหัสเดียวกันได้ทั้งสองแบบ เปลี่ยนภายหลังได้โดยเพิ่ม/ลบ &v=list ท้ายลิงก์">
                            <Radio.Group className="flex! flex-col! gap-1" options={[
                                { value: 'rooms', label: 'การ์ดรายห้อง — เห็นทีมผ่าตัดของแต่ละห้อง (เหมาะกับ ≤ 6 ห้อง เกินนี้สลับหน้า)' },
                                { value: 'list', label: 'ตารางรายเคสแบบจอเที่ยวบิน — เรียงตามเวลานัด ญาติหาชื่อผู้ป่วยได้ง่าย รองรับห้อง/เคสจำนวนมาก' },
                            ]} />
                        </Form.Item>
                        <Form.Item name="show_patient" label="ผู้ป่วยบนจอ" extra="จอหน้าห้องเป็นที่สาธารณะ จึงไม่มีตัวเลือกชื่อเต็มหรือ HN">
                            <Radio.Group options={[{ value: 'masked', label: 'ชื่อย่อ เช่น ส*** ก*** (ให้ญาติจำได้)' }, { value: 'none', label: 'ไม่แสดงผู้ป่วย' }]} />
                        </Form.Item>
                    </Form>
                )}
            </Drawer>
        </div>
    );
}
