'use client';

import React, { useState } from 'react';
import { Button, DatePicker, Form, Input, InputNumber, Drawer, Popconfirm, Select, Switch, Table, Tag, message } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import { PiPencilSimpleBold, PiPlusBold, PiTrashBold } from 'react-icons/pi';
import { ANES, DAY_END, DAY_START, ROLES, STEP, WEEKDAYS, anesShort, roleName, tm, type Block, type CaseType, type Equipment, type Room, type Setup } from './orLogic';
import { removeSetting, saveSetting } from './StaffTab';
import DisplaysPanel from './DisplaysPanel';

const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const PALETTE = ['#7c4dff', '#0a8f87', '#d9622b', '#2f6fd6', '#c2185b', '#6d8b1f', '#8d6e63', '#00838f'];

type Kind = 'rooms' | 'equipment' | 'case-types' | 'blocks';
const TITLE: Record<Kind, string> = { rooms: 'ห้องผ่าตัด', equipment: 'อุปกรณ์', 'case-types': 'ประเภทเคส', blocks: 'บล็อกห้อง' };
const timeOpts = Array.from({ length: (DAY_END - DAY_START) / STEP + 1 }, (_, i) => DAY_START + i * STEP).map(m => ({ value: m, label: tm(m) }));
/** DatePicker ↔ 'YYYY-MM-DD' ในฟอร์ม */
const dateField = { getValueProps: (v?: string | null) => ({ value: v ? dayjs(v) : null }), normalize: (d?: Dayjs | null) => (d ? d.format('YYYY-MM-DD') : null) };

export default function SettingsTab({ st, canManage, reload }: { st: Setup; canManage: boolean; reload: () => void }) {
    const [edit, setEdit] = useState<{ kind: Kind; value: Record<string, unknown> } | null>(null);
    const eqName = (id: number) => st.equipment.find(q => q.id === id)?.name ?? `#${id}`;
    const remove = async (kind: Kind, id: number) => {
        try { await removeSetting(kind, id); message.success('ปิดใช้งานแล้ว'); reload(); } catch (e) { message.error(errMsg(e)); }
    };
    const act = <T extends { id: number }>(kind: Kind, nameOf: (r: T) => string = r => (r as unknown as { name: string }).name) => canManage ? [{
        title: '', key: 'act', width: 90, align: 'center' as const,
        render: (_v: unknown, r: T) => (
            <span className="flex justify-center gap-1">
                <Button size="small" type="text" aria-label="แก้ไข" icon={<PiPencilSimpleBold />} onClick={() => setEdit({ kind, value: { ...(r as unknown as Record<string, unknown>), name: nameOf(r) } })} />
                <Popconfirm title={`ปิดใช้งาน ${nameOf(r)}?`} description="การจองเดิมยังอ้างถึงได้" okText="ปิดใช้งาน" cancelText="ไม่" onConfirm={() => remove(kind, r.id)}>
                    <Button size="small" type="text" danger aria-label="ปิดใช้งาน" icon={<PiTrashBold />} />
                </Popconfirm>
            </span>
        ),
    }] : [];

    const roomCols: ColumnsType<Room> = [
        { title: 'ห้อง', key: 'n', width: 200, render: (_v, r) => <><b>{r.name}</b>{r.floor && <span className="ml-1 text-gray-500">· {r.floor}</span>}{r.note && <div className="text-xs text-gray-500">{r.note}</div>}</> },
        { title: 'สถานะ', dataIndex: 'status', key: 's', width: 110, render: v => v === 'active' ? <Tag color="green">เปิดใช้งาน</Tag> : <Tag>ปิดปรับปรุง</Tag> },
        { title: 'เปิดรับเคสนัด', key: 'o', width: 120, render: (_v, r) => `${tm(r.open_min)}–${tm(r.close_min)}` },
        { title: 'อุปกรณ์ประจำห้อง', key: 'eq', render: (_v, r) => <span className="flex flex-wrap gap-1">{r.equipment_ids.map(id => <Tag key={id} className="m-0! text-[11px]!">{eqName(id)}</Tag>)}</span> },
        ...act<Room>('rooms'),
    ];
    const eqCols: ColumnsType<Equipment> = [
        { title: 'อุปกรณ์', dataIndex: 'name', key: 'n' },
        { title: 'ชนิด', key: 'sh', width: 140, render: (_v, r) => r.shared ? <Tag color="blue">ใช้ร่วม (ย้ายได้)</Tag> : <Tag>ประจำห้อง</Tag> },
        { title: 'จำนวน', key: 'q', width: 90, align: 'center', render: (_v, r) => r.shared ? `${r.qty} เครื่อง` : '–' },
        { title: 'พัก/ฆ่าเชื้อ', key: 't', width: 110, align: 'center', render: (_v, r) => r.shared && r.turn_min ? `${r.turn_min} นาที` : '–' },
        ...act<Equipment>('equipment'),
    ];
    const caseCols: ColumnsType<CaseType> = [
        { title: 'ประเภทเคส', key: 'n', width: 200, render: (_v, r) => <span className="flex items-center gap-2"><i className="inline-block h-3 w-3 rounded-sm" style={{ background: r.color }} /><b>{r.name}</b></span> },
        { title: 'ระงับความรู้สึก', dataIndex: 'anes_default', key: 'a', width: 120, render: v => anesShort(v) },
        { title: 'อุปกรณ์ที่ต้องใช้', key: 'eq', render: (_v, r) => <span className="flex flex-wrap gap-1">{r.required_equipment_ids.map(id => <Tag key={id} className="m-0! text-[11px]!">{eqName(id)}</Tag>)}</span> },
        { title: 'กำลังคน', key: 'st', width: 260, render: (_v, r) => <span className="text-xs">{Object.entries(r.staff_req).filter(([, n]) => n).map(([k, n]) => `${roleName(k)} ${n}`).join(' · ') || '–'}</span> },
        ...act<CaseType>('case-types'),
    ];
    const blockCols: ColumnsType<Block> = [
        { title: 'เจ้าของบล็อก', dataIndex: 'owner_name', key: 'o', width: 180, render: v => <b>{v}</b> },
        { title: 'ห้อง', key: 'r', width: 110, render: (_v, b) => st.rooms.find(r => r.id === b.room_id)?.name ?? `#${b.room_id}` },
        { title: 'ทุกวัน', key: 'w', width: 140, render: (_v, b) => <>{WEEKDAYS[b.weekday]} {tm(b.start_min)}–{tm(b.end_min)}</> },
        {
            title: 'นับเป็นของเจ้าของเมื่อ', key: 'f', render: (_v, b) => (
                <span className="flex flex-wrap gap-1">
                    {b.case_type_ids.map(id => <Tag key={`c${id}`} className="m-0! text-[11px]!">{st.case_types.find(c => c.id === id)?.name ?? `#${id}`}</Tag>)}
                    {b.surgeon_ids.map(id => <Tag key={`s${id}`} color="blue" className="m-0! text-[11px]!">{st.staff.find(x => x.id === id)?.name ?? `#${id}`}</Tag>)}
                </span>
            ),
        },
        { title: 'ปล่อยคืน', key: 'rel', width: 130, render: (_v, b) => `ก่อนผ่าตัด ${b.release_days} วัน` },
        { title: 'ใช้ช่วง', key: 'v', width: 170, render: (_v, b) => b.valid_from || b.valid_to ? `${b.valid_from ? dayjs(b.valid_from).format('DD/MM/BBBB') : '…'} – ${b.valid_to ? dayjs(b.valid_to).format('DD/MM/BBBB') : '…'}` : 'ตลอด' },
        ...act<Block>('blocks', b => b.owner_name),
    ];

    const section = (kind: Kind, extra: string, table: React.ReactNode, init: Record<string, unknown>) => (
        <div className="rounded-xl border border-gray-200 bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="m-0 text-[15px] font-bold">{TITLE[kind]}</h3>
                <span className="text-xs text-gray-500">{extra}</span>
                {canManage && <Button icon={<PiPlusBold />} className="ml-auto" onClick={() => setEdit({ kind, value: init })}>เพิ่ม{TITLE[kind]}</Button>}
            </div>
            {table}
        </div>
    );

    return (
        <div className="space-y-4">
            {!canManage && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">ดูได้อย่างเดียว — แก้ไขได้เฉพาะผู้ดูแลห้องผ่าตัดหรือแอดมิน</div>}
            {section('rooms', 'ห้องที่ปิดปรับปรุงจะแสดงบนตารางแต่จองไม่ได้',
                <Table rowKey="id" size="small" columns={roomCols} dataSource={st.rooms} pagination={false} scroll={{ x: 700 }} locale={{ emptyText: 'ยังไม่มีห้อง' }} />,
                { status: 'active', equipment_ids: [], sort_order: (st.rooms.length + 1) * 10, open_min: 480, close_min: 960 })}
            {section('equipment', 'ประจำห้อง = ติดตั้งในห้อง · ใช้ร่วม = ย้ายเข้าห้องไหนก็ได้แต่มีจำนวนจำกัด',
                <Table rowKey="id" size="small" columns={eqCols} dataSource={st.equipment} pagination={false} scroll={{ x: 600 }} locale={{ emptyText: 'ยังไม่มีอุปกรณ์' }} />,
                { shared: false, qty: 1, turn_min: 0 })}
            {section('case-types', 'กำหนดอุปกรณ์และจำนวนคนที่เคสนี้ต้องใช้ ระบบตรวจก่อนจองทุกครั้ง',
                <Table rowKey="id" size="small" columns={caseCols} dataSource={st.case_types} pagination={false} scroll={{ x: 900 }} locale={{ emptyText: 'ยังไม่มีประเภทเคส' }} />,
                { color: PALETTE[st.case_types.length % PALETTE.length], anes_default: 'ga', required_equipment_ids: [], staff_req: { surg: 1, anes: 1, scrub: 1, circ: 1, anrn: 1 } })}
            {section('blocks', 'กันช่วงเวลาประจำสัปดาห์ให้แผนก/แพทย์ วางแผนเคสล่วงหน้าได้ — ถ้าไม่มีเคสจนถึงวันปล่อยคืน ช่วงนั้นจะเปิดให้ทุกคนจองเอง (ปล่อยก่อนได้ที่แท็บ “แผนล่วงหน้า”)',
                <Table rowKey="id" size="small" columns={blockCols} dataSource={st.blocks} pagination={false} scroll={{ x: 1000 }} locale={{ emptyText: 'ยังไม่มีบล็อก — ทุกช่วงเวลาจองได้ทุกคน' }} />,
                { room_id: st.rooms[0]?.id, weekday: 1, start_min: 480, end_min: 720, release_days: 3, case_type_ids: [], surgeon_ids: [] })}
            {canManage && <DisplaysPanel />}
            <EditDrawer st={st} edit={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />
        </div>
    );
}

function EditDrawer({ st, edit, onClose, onSaved }: { st: Setup; edit: { kind: Kind; value: Record<string, unknown> } | null; onClose: () => void; onSaved: () => void }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const shared = Form.useWatch('shared', form);
    const kind = edit?.kind;
    const submit = async () => {
        if (!edit) return;
        const v = await form.validateFields();
        setSaving(true);
        try { await saveSetting(edit.kind, { ...v, id: edit.value.id }); message.success('บันทึกแล้ว'); onSaved(); }
        catch (e) { message.error(errMsg(e)); } finally { setSaving(false); }
    };
    const eqOpts = (sharedToo: boolean) => st.equipment.filter(q => sharedToo || !q.shared).map(q => ({ value: q.id, label: `${q.name}${q.shared ? ' (ใช้ร่วม)' : ''}` }));
    return (
        <Drawer focusable={{ trap: false }} open={!!edit} title={`${edit?.value.id ? 'แก้ไข' : 'เพิ่ม'}${kind ? TITLE[kind] : ''}`} onClose={onClose} destroyOnHidden size={kind === 'case-types' ? 'min(680px, 100vw)' : 'min(560px, 100vw)'}
            footer={<div className="flex justify-end gap-2"><Button onClick={onClose}>ยกเลิก</Button><Button type="primary" loading={saving} onClick={submit}>บันทึก</Button></div>}
            afterOpenChange={o => { if (o && edit) { form.resetFields(); form.setFieldsValue({ name: '', ...edit.value }); } }}>
            <Form form={form} layout="vertical" className="mt-3">
                <Form.Item name="name" label={kind === 'blocks' ? 'เจ้าของบล็อก (แผนก/แพทย์)' : 'ชื่อ'} rules={[{ required: true, whitespace: true, message: 'กรุณาระบุชื่อ' }]}>
                    <Input maxLength={200} placeholder={kind === 'blocks' ? 'เช่น ศัลยกรรมกระดูก · เข่า/สะโพก' : undefined} />
                </Form.Item>
                {kind === 'rooms' && <>
                    <div className="grid grid-cols-2 gap-3">
                        <Form.Item name="floor" label="ชั้น"><Input maxLength={50} placeholder="เช่น ชั้น 2" /></Form.Item>
                        <Form.Item name="status" label="สถานะ"><Select options={[{ value: 'active', label: 'เปิดใช้งาน' }, { value: 'maint', label: 'ปิดปรับปรุง' }]} /></Form.Item>
                    </div>
                    <Form.Item name="note" label="หมายเหตุ"><Input maxLength={300} placeholder="เช่น ห้องประสาทศัลยศาสตร์ / เหตุที่ปิด" /></Form.Item>
                    <Form.Item name="equipment_ids" label="อุปกรณ์ประจำห้อง" extra="อุปกรณ์ใช้ร่วมไม่ต้องเลือก — ระบบนับจากจำนวนเครื่องกลาง">
                        <Select mode="multiple" optionFilterProp="label" options={eqOpts(false)} />
                    </Form.Item>
                    <div className="grid grid-cols-3 gap-3">
                        <Form.Item name="open_min" label="เปิดรับเคสนัด"><Select options={timeOpts} /></Form.Item>
                        <Form.Item name="close_min" label="ถึง" dependencies={['open_min']} rules={[({ getFieldValue }) => ({ validator: (_r, v) => v > getFieldValue('open_min') ? Promise.resolve() : Promise.reject(new Error('ต้องหลังเวลาเปิด')) })]}><Select options={timeOpts} /></Form.Item>
                        <Form.Item name="sort_order" label="ลำดับแสดง"><InputNumber min={0} max={9999} className="w-full!" /></Form.Item>
                    </div>
                    <div className="-mt-2 mb-3 text-xs text-gray-500">เวลาเปิดรับเคสนัดใช้คิด % การใช้ห้อง และเป็นช่วงที่ระบบแนะนำเวลาจอง (นอกช่วงนี้ยังจองเองได้ เช่น เคสฉุกเฉิน)</div>
                </>}
                {kind === 'equipment' && <>
                    <Form.Item name="shared" label="ใช้ร่วมระหว่างห้อง" valuePropName="checked" extra="เปิด = เคลื่อนย้ายได้ มีจำนวนจำกัด · ปิด = ติดตั้งประจำห้อง"><Switch /></Form.Item>
                    {shared && <div className="grid grid-cols-2 gap-3">
                        <Form.Item name="qty" label="จำนวนเครื่อง" rules={[{ required: true }]}><InputNumber min={0} max={99} className="w-full!" /></Form.Item>
                        <Form.Item name="turn_min" label="พัก/ฆ่าเชื้อหลังใช้ (นาที)"><InputNumber min={0} max={480} step={15} className="w-full!" /></Form.Item>
                    </div>}
                </>}
                {kind === 'case-types' && <>
                    <div className="grid grid-cols-2 gap-3">
                        <Form.Item name="color" label="สีบนตาราง"><Input type="color" className="h-9! w-24! p-1!" /></Form.Item>
                        <Form.Item name="anes_default" label="การระงับความรู้สึก (ค่าเริ่มต้น)"><Select options={ANES.map(a => ({ value: a.id, label: a.name }))} /></Form.Item>
                    </div>
                    <Form.Item name="required_equipment_ids" label="อุปกรณ์ที่ต้องใช้"><Select mode="multiple" optionFilterProp="label" options={eqOpts(true)} /></Form.Item>
                    <div className="mb-1 text-sm">จำนวนคนต่อตำแหน่ง</div>
                    <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
                        {ROLES.map(r => (
                            <Form.Item key={r.id} name={['staff_req', r.id]} label={<span className="text-xs">{r.name}</span>} className="mb-2!">
                                <InputNumber min={0} max={9} className="w-full!" />
                            </Form.Item>
                        ))}
                    </div>
                    <div className="text-xs text-gray-500">GA บังคับมีวิสัญญีแพทย์และวิสัญญีพยาบาลอย่างน้อยอย่างละ 1 · “ไม่ใช้วิสัญญี” ไม่นับสองตำแหน่งนี้</div>
                </>}
                {kind === 'blocks' && <>
                    <div className="grid grid-cols-2 gap-3">
                        <Form.Item name="room_id" label="ห้อง" rules={[{ required: true, message: 'เลือกห้อง' }]}><Select options={st.rooms.map(r => ({ value: r.id, label: `${r.name}${r.floor ? ` · ${r.floor}` : ''}` }))} /></Form.Item>
                        <Form.Item name="weekday" label="ทุกวัน" rules={[{ required: true }]}><Select options={WEEKDAYS.map((w, i) => ({ value: i, label: w }))} /></Form.Item>
                        <Form.Item name="start_min" label="ตั้งแต่" rules={[{ required: true }]}><Select options={timeOpts} /></Form.Item>
                        <Form.Item name="end_min" label="ถึง" dependencies={['start_min']} rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_r, v) => v > getFieldValue('start_min') ? Promise.resolve() : Promise.reject(new Error('ต้องหลังเวลาเริ่ม')) })]}><Select options={timeOpts} /></Form.Item>
                    </div>
                    <Form.Item name="case_type_ids" label="นับเป็นเคสของเจ้าของ เมื่อประเภทเคสเป็น"><Select mode="multiple" optionFilterProp="label" options={st.case_types.map(c => ({ value: c.id, label: c.name }))} /></Form.Item>
                    <Form.Item name="surgeon_ids" label="หรือมีศัลยแพทย์คนนี้ในทีม" dependencies={['case_type_ids']}
                        rules={[({ getFieldValue }) => ({ validator: (_r, v) => (v?.length || getFieldValue('case_type_ids')?.length) ? Promise.resolve() : Promise.reject(new Error('ระบุประเภทเคสหรือศัลยแพทย์อย่างน้อย 1 รายการ')) })]}>
                        <Select mode="multiple" optionFilterProp="label" options={st.staff.filter(x => x.role === 'surg').map(x => ({ value: x.id, label: x.name }))} />
                    </Form.Item>
                    <div className="grid grid-cols-3 gap-3">
                        <Form.Item name="release_days" label="ปล่อยคืนก่อนผ่าตัด (วัน)" extra="0 = กันไว้ถึงวันผ่าตัด"><InputNumber min={0} max={60} className="w-full!" /></Form.Item>
                        <Form.Item name="valid_from" label="เริ่มใช้" {...dateField}><DatePicker format="DD/MM/BBBB" className="w-full!" /></Form.Item>
                        <Form.Item name="valid_to" label="ถึง (ว่าง = ตลอด)" {...dateField}><DatePicker format="DD/MM/BBBB" className="w-full!" /></Form.Item>
                    </div>
                    <div className="text-xs text-gray-500">ก่อนถึงวันปล่อยคืน ช่วงนี้จองได้เฉพาะเคสของเจ้าของบล็อก (เซิร์ฟเวอร์ตรวจทุกครั้ง) · หลังจากนั้นทุกคนจองได้ ห้องจึงไม่ว่างเปล่าเพราะถูกกันไว้</div>
                </>}
            </Form>
        </Drawer>
    );
}
