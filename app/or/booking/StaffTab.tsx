'use client';

import React, { useState } from 'react';
import { Button, DatePicker, Form, Drawer, Input, Popconfirm, Select, Table, Tag, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import { PiPencilSimpleBold, PiPlusBold, PiTrashBold } from 'react-icons/pi';
import { ROLES, STEP, busyWith, headers, roleName, tm, type Booking, type Setup, type Staff, type Team } from './orLogic';

const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const beDate = (d: string) => { const x = dayjs(d); return `${x.format('DD/MM/')}${x.year() + 543}`; };
const timeOpts = Array.from({ length: 1440 / STEP + 1 }, (_, k) => ({ value: k * STEP, label: tm(k * STEP) }));

export async function saveSetting(kind: string, body: object) {
    await axios.post(`/api/v1/or/settings/${kind}`, body, { headers: headers() });
}
export async function removeSetting(kind: string, id: number) {
    await axios.delete(`/api/v1/or/settings/${kind}/${id}`, { headers: headers() });
}

export default function StaffTab({ st, date, day, canManage, reload }: { st: Setup; date: string; day: Booking[]; canManage: boolean; reload: () => void }) {
    const [role, setRole] = useState<string | undefined>();
    const [editStaff, setEditStaff] = useState<Partial<Staff> | null>(null);
    const [editTeam, setEditTeam] = useState<Partial<Team> | null>(null);
    const [leaveOf, setLeaveOf] = useState<Staff | null>(null);
    const floors = [...new Set(st.rooms.map(r => r.floor).filter(Boolean))] as string[];

    const remove = async (kind: string, id: number) => {
        try { await removeSetting(kind, id); message.success('ปิดใช้งานแล้ว'); reload(); } catch (e) { message.error(errMsg(e)); }
    };

    const rows = st.staff.filter(x => !role || x.role === role);
    const columns: ColumnsType<Staff> = [
        { title: 'ลำดับ', key: 'no', width: 60, align: 'center', render: (_v, r) => <span className="text-gray-500 tabular-nums">{rows.indexOf(r) + 1}</span> },
        { title: 'ชื่อ', dataIndex: 'name', key: 'name', render: (v, r) => <><b>{v}</b>{r.username && <div className="text-xs text-gray-400">{r.username}</div>}</> },
        { title: 'ตำแหน่ง', dataIndex: 'role', key: 'role', width: 220, render: v => roleName(v) },
        { title: 'ชั้น', dataIndex: 'floor', key: 'floor', width: 90, render: v => v ?? <span className="text-gray-400">ทุกชั้น</span> },
        { title: 'เวลาเวร', key: 'shift', width: 120, render: (_v, r) => `${tm(r.shift_start)}–${tm(r.shift_end)}` },
        {
            title: `สถานะ ${beDate(date)}`, key: 'today', width: 170,
            render: (_v, r) => {
                if (r.leave.includes(date)) return <Tag color="orange">ลา</Tag>;
                const mine = day.filter(b => b.staff_ids.includes(r.id));
                return mine.length ? <Tag color="blue">{mine.length} เคส · {mine.map(b => `${tm(b.start_min)}–${tm(b.end_min)}`).join(', ')}</Tag> : <Tag color="green">ว่าง</Tag>;
            },
        },
        {
            title: 'วันลา', key: 'leave', width: 150,
            render: (_v, r) => <Button size="small" onClick={() => setLeaveOf(r)} disabled={!canManage}>{r.leave.filter(d => d >= dayjs().format('YYYY-MM-DD')).length} วันข้างหน้า</Button>,
        },
        ...(canManage ? [{
            title: '', key: 'act', width: 90, align: 'center' as const,
            render: (_v: unknown, r: Staff) => (
                <span className="flex justify-center gap-1">
                    <Button size="small" type="text" aria-label="แก้ไข" icon={<PiPencilSimpleBold />} onClick={() => setEditStaff(r)} />
                    <Popconfirm title={`ปิดใช้งาน ${r.name}?`} okText="ปิดใช้งาน" cancelText="ไม่" onConfirm={() => remove('staff', r.id)}>
                        <Button size="small" type="text" danger aria-label="ปิดใช้งาน" icon={<PiTrashBold />} />
                    </Popconfirm>
                </span>
            ),
        }] : []),
    ];

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-gray-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-[15px] font-bold">บุคลากรห้องผ่าตัด ({rows.length})</h3>
                    <Select allowClear placeholder="ทุกตำแหน่ง" value={role} onChange={setRole} style={{ width: 240 }} options={ROLES.map(r => ({ value: r.id, label: r.name }))} />
                    {canManage && <Button type="primary" icon={<PiPlusBold />} className="ml-auto" onClick={() => setEditStaff({ role: 'scrub', shift_start: 480, shift_end: 960 })}>เพิ่มบุคลากร</Button>}
                </div>
                <Table rowKey="id" size="small" columns={columns} dataSource={rows} pagination={{ pageSize: 20, hideOnSinglePage: true }} scroll={{ x: 900 }}
                    locale={{ emptyText: canManage ? 'ยังไม่มีบุคลากร — กด “เพิ่มบุคลากร”' : 'ยังไม่มีบุคลากร' }} />
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-[15px] font-bold">ทีมผ่าตัดสำเร็จรูป ({st.teams.length})</h3>
                    <span className="text-xs text-gray-500">เลือกทีมตอนจอง ระบบใส่สมาชิกที่ว่างให้ และเติมคนแทนสมาชิกที่ไม่ว่าง</span>
                    {canManage && <Button icon={<PiPlusBold />} className="ml-auto" onClick={() => setEditTeam({ member_ids: [] })}>เพิ่มทีม</Button>}
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-2">
                    {st.teams.map(t => (
                        <div key={t.id} className="rounded-lg border border-gray-200 p-3">
                            <div className="flex items-start gap-2">
                                <div className="min-w-0 flex-1"><b>{t.name}</b>{t.note && <div className="text-xs text-gray-500">{t.note}</div>}</div>
                                {canManage && <>
                                    <Button size="small" type="text" aria-label="แก้ไขทีม" icon={<PiPencilSimpleBold />} onClick={() => setEditTeam(t)} />
                                    <Popconfirm title={`ปิดใช้งานทีม ${t.name}?`} okText="ปิดใช้งาน" cancelText="ไม่" onConfirm={() => remove('teams', t.id)}>
                                        <Button size="small" type="text" danger aria-label="ปิดใช้งานทีม" icon={<PiTrashBold />} />
                                    </Popconfirm>
                                </>}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1">
                                {t.member_ids.map(id => st.staff.find(x => x.id === id)).filter(Boolean).map(sf => {
                                    const off = sf!.leave.includes(date) ? 'ลา' : busyWith(day, sf!.id, 0, 1440) ? 'มีเคส' : '';
                                    return <Tag key={sf!.id} color={off === 'ลา' ? 'orange' : undefined} className="m-0! text-[11px]!" title={roleName(sf!.role)}>{sf!.name}{off ? ` · ${off}` : ''}</Tag>;
                                })}
                            </div>
                        </div>
                    ))}
                    {!st.teams.length && <div className="text-sm text-gray-400">ยังไม่มีทีม</div>}
                </div>
            </div>

            <StaffDrawer value={editStaff} floors={floors} onClose={() => setEditStaff(null)} onSaved={() => { setEditStaff(null); reload(); }} />
            <TeamDrawer value={editTeam} staff={st.staff} onClose={() => setEditTeam(null)} onSaved={() => { setEditTeam(null); reload(); }} />
            <LeaveDrawer staff={leaveOf} onClose={() => setLeaveOf(null)} onChanged={reload} />
        </div>
    );
}

function StaffDrawer({ value, floors, onClose, onSaved }: { value: Partial<Staff> | null; floors: string[]; onClose: () => void; onSaved: () => void }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const submit = async () => {
        const v = await form.validateFields();
        setSaving(true);
        try { await saveSetting('staff', { ...v, id: value?.id, floor: v.floor || null }); message.success('บันทึกแล้ว'); onSaved(); }
        catch (e) { message.error(errMsg(e)); } finally { setSaving(false); }
    };
    return (
        <Drawer focusable={{ trap: false }} open={!!value} title={value?.id ? 'แก้ไขบุคลากร' : 'เพิ่มบุคลากร'} onClose={onClose} destroyOnHidden size="min(560px, 100vw)"
            footer={<div className="flex justify-end gap-2"><Button onClick={onClose}>ยกเลิก</Button><Button type="primary" loading={saving} onClick={submit}>บันทึก</Button></div>}
            afterOpenChange={o => { if (o) form.setFieldsValue({ name: '', username: '', floor: undefined, ...value }); }}>
            <Form form={form} layout="vertical" className="mt-3">
                <Form.Item name="name" label="ชื่อ-นามสกุล" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุชื่อ' }]}><Input maxLength={200} /></Form.Item>
                <Form.Item name="role" label="ตำแหน่ง" rules={[{ required: true }]}><Select options={ROLES.map(r => ({ value: r.id, label: r.name }))} /></Form.Item>
                <Form.Item name="floor" label="ชั้นที่ประจำ" extra="ไม่ระบุ = ทุกชั้น · ระบบเลือกคนชั้นเดียวกับห้องก่อน">
                    <Select allowClear placeholder="ทุกชั้น" options={floors.map(f => ({ value: f, label: f }))} />
                </Form.Item>
                <div className="grid grid-cols-2 gap-3">
                    <Form.Item name="shift_start" label="เวรเริ่ม" rules={[{ required: true }]}><Select options={timeOpts} /></Form.Item>
                    <Form.Item name="shift_end" label="เวรสิ้นสุด" dependencies={['shift_start']}
                        rules={[{ required: true }, ({ getFieldValue }) => ({ validator: (_r, v) => v > getFieldValue('shift_start') ? Promise.resolve() : Promise.reject(new Error('ต้องหลังเวลาเริ่ม')) })]}>
                        <Select options={timeOpts} />
                    </Form.Item>
                </div>
                <Form.Item name="username" label="ผูกบัญชีผู้ใช้ (ไม่บังคับ)"><Input maxLength={100} placeholder="username ที่ใช้เข้าระบบ" /></Form.Item>
            </Form>
        </Drawer>
    );
}

function TeamDrawer({ value, staff, onClose, onSaved }: { value: Partial<Team> | null; staff: Staff[]; onClose: () => void; onSaved: () => void }) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const submit = async () => {
        const v = await form.validateFields();
        setSaving(true);
        try { await saveSetting('teams', { ...v, id: value?.id }); message.success('บันทึกแล้ว'); onSaved(); }
        catch (e) { message.error(errMsg(e)); } finally { setSaving(false); }
    };
    return (
        <Drawer focusable={{ trap: false }} open={!!value} title={value?.id ? 'แก้ไขทีม' : 'เพิ่มทีม'} onClose={onClose} destroyOnHidden size="min(620px, 100vw)"
            footer={<div className="flex justify-end gap-2"><Button onClick={onClose}>ยกเลิก</Button><Button type="primary" loading={saving} onClick={submit}>บันทึก</Button></div>}
            afterOpenChange={o => { if (o) form.setFieldsValue({ name: '', note: '', member_ids: [], ...value }); }}>
            <Form form={form} layout="vertical" className="mt-3">
                <Form.Item name="name" label="ชื่อทีม" rules={[{ required: true, whitespace: true, message: 'กรุณาระบุชื่อทีม' }]}><Input maxLength={200} /></Form.Item>
                <Form.Item name="note" label="หมายเหตุ"><Input maxLength={300} /></Form.Item>
                <Form.Item name="member_ids" label="สมาชิก">
                    <Select mode="multiple" optionFilterProp="label" placeholder="เลือกบุคลากร"
                        options={ROLES.map(r => ({ label: r.name, options: staff.filter(x => x.role === r.id).map(x => ({ value: x.id, label: x.name })) })).filter(g => g.options.length)} />
                </Form.Item>
            </Form>
        </Drawer>
    );
}

function LeaveDrawer({ staff, onClose, onChanged }: { staff: Staff | null; onClose: () => void; onChanged: () => void }) {
    const [busy, setBusy] = useState(false);
    const [dates, setDates] = useState<string[]>([]);
    const set = async (date: string, on: boolean) => {
        if (!staff) return;
        setBusy(true);
        try {
            await axios.post(`/api/v1/or/staff/${staff.id}/leave`, { date, on }, { headers: headers() });
            setDates(d => (on ? [...new Set([...d, date])].sort() : d.filter(x => x !== date)));
            onChanged();
        } catch (e) { message.error(errMsg(e)); } finally { setBusy(false); }
    };
    return (
        <Drawer focusable={{ trap: false }} open={!!staff} title={`วันลา · ${staff?.name ?? ''}`} onClose={onClose} destroyOnHidden size="min(480px, 100vw)"
            afterOpenChange={o => { if (o && staff) setDates(staff.leave); }}>
            <div className="mt-3 flex items-center gap-2">
                <DatePicker format="DD/MM/YYYY" placeholder="เลือกวันที่ลา" onChange={d => d && set(d.format('YYYY-MM-DD'), true)} disabled={busy} />
                <span className="text-xs text-gray-500">วันที่ลา ระบบจะไม่จัดคนนี้เข้าเคส</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
                {dates.map(d => <Tag key={d} color="orange" closable onClose={ev => { ev.preventDefault(); set(d, false); }}>{beDate(d)}</Tag>)}
                {!dates.length && <span className="text-sm text-gray-400">ยังไม่มีวันลา</span>}
            </div>
        </Drawer>
    );
}
