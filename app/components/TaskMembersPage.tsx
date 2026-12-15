'use client';

import React, { useEffect, useState } from 'react';
import { Card, Button, Table, Tag, Typography, Alert, Select, Empty, Tooltip, Switch } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import Link from 'next/link';
import Navbar from './Navbar';
import { PiUserGearBold, PiPlusBold, PiUserMinusBold, PiArrowLeftBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
const { Title, Text } = Typography;
const thDT = (v: string | null) => (v ? dayjs(v).format('DD/MM/BBBB HH:mm') : '');

/**
 * ตั้งค่าผู้รับผิดชอบงานเฉพาะกิจ (special_task_members) — เฉพาะผู้ดูแลระบบ
 * ใช้ร่วม: Case Manager ของ NSTE-CARE · ผู้ดูแลห้องผ่าตัด (จองห้องผ่าตัด)
 * เลือกคนจากทะเบียนบุคลากร · เอาออก = ปิดใช้งาน (เก็บประวัติว่าใครเคยรับผิดชอบช่วงไหน)
 */

export interface TaskMembersConfig {
    /** task_key ใน special_task_members (ต้องมีใน TASKS ฝั่งเซิร์ฟเวอร์) */
    task: string;
    /** ชื่อบทบาท เช่น 'Case Manager' */
    role: string;
    title: string;
    description: string;
    backHref: string;
    backLabel: string;
    /** ข้อความเมื่อเซิร์ฟเวอร์ตอบ 503 (ยังไม่ได้รัน SQL) */
    notReady: string;
}

interface Member {
    member_id: number; username: string; fullname: string | null; position_name: string | null; major_name: string | null;
    is_active: boolean; added_by_name: string | null; added_at: string | null; removed_by_name: string | null; removed_at: string | null;
}
interface Staff { username: string; fullname: string | null; position_name: string | null; major_name: string | null }

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';

export default function TaskMembersPage({ task: TASK, role, title, description, backHref, backLabel, notReady }: TaskMembersConfig) {
    const [reload, setReload] = useState(0);
    const [loaded, setLoaded] = useState<{ key: number; members: Member[] | null; error: string | null; status: number | null }>({ key: -1, members: null, error: null, status: null });
    const loading = loaded.key !== reload;
    const [showRemoved, setShowRemoved] = useState(false);

    const [q, setQ] = useState('');
    const [options, setOptions] = useState<Staff[]>([]);
    const [searching, setSearching] = useState(false);
    const [picked, setPicked] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/special-tasks/members', { params: { task: TASK }, headers: authHeaders() })
            .then(res => { if (alive) setLoaded({ key: reload, members: res.data?.data?.members ?? [], error: null, status: null }); })
            .catch(e => { if (alive) setLoaded({ key: reload, members: null, error: errMsg(e), status: axios.isAxiosError(e) ? e.response?.status ?? null : null }); });
        return () => { alive = false; };
    }, [reload, TASK]);

    /* ค้นหลังหยุดพิมพ์ 350 ms กันยิงทุกตัวอักษร */
    useEffect(() => {
        if (q.trim().length < 2) return;
        let alive = true;
        const t = setTimeout(() => {
            setSearching(true);
            axios.get('/api/v1/special-tasks/staff-search', { params: { q: q.trim() }, headers: authHeaders() })
                .then(res => { if (alive) setOptions(res.data?.data ?? []); })
                .catch(() => { if (alive) setOptions([]); })
                .finally(() => { if (alive) setSearching(false); });
        }, 350);
        return () => { alive = false; clearTimeout(t); };
    }, [q]);

    const add = async () => {
        if (!picked) return;
        setSaving(true);
        try {
            const res = await axios.post('/api/v1/special-tasks/members', { task: TASK, username: picked }, { headers: authHeaders() });
            Swal.fire({ icon: 'success', title: res.data?.message ?? 'เพิ่มแล้ว', timer: 1800, showConfirmButton: false });
            setPicked(null); setQ(''); setOptions([]);
            setReload(x => x + 1);
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'เพิ่มไม่สำเร็จ', text: errMsg(e) });
        } finally {
            setSaving(false);
        }
    };

    const remove = async (m: Member) => {
        const ok = await Swal.fire({
            icon: 'warning', title: `เอา ${m.fullname ?? m.username} ออกจาก ${role}?`,
            text: 'จะบันทึกและแก้ขั้น F4–F12 ไม่ได้อีก (ประวัติที่เคยบันทึกยังอยู่)',
            showCancelButton: true, confirmButtonText: 'เอาออก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626',
        });
        if (!ok.isConfirmed) return;
        try {
            await axios.post('/api/v1/special-tasks/members/remove', { member_id: m.member_id }, { headers: authHeaders() });
            setReload(x => x + 1);
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'เอาออกไม่สำเร็จ', text: errMsg(e) });
        }
    };

    const all = loaded.members ?? [];
    const rows = showRemoved ? all : all.filter(m => m.is_active);
    const columns: ColumnsType<Member> = [
        {
            title: 'ชื่อ', key: 'n',
            render: (_, m) => (
                <div className={m.is_active ? '' : 'text-gray-400'}>
                    <div className="font-semibold">{m.fullname ?? m.username}</div>
                    <div className="text-xs text-gray-500">{[m.position_name, m.major_name].filter(Boolean).join(' · ')}</div>
                </div>
            ),
        },
        {
            title: 'สถานะ', key: 's', width: 110, align: 'center',
            render: (_, m) => m.is_active ? <Tag color="green">ใช้งาน</Tag> : <Tag>เอาออกแล้ว</Tag>,
        },
        {
            title: 'เพิ่มโดย', key: 'a', width: 220,
            render: (_, m) => (
                <div className="text-xs leading-tight">
                    <div>{m.added_by_name ?? '-'}</div><div className="text-gray-400">{thDT(m.added_at)}</div>
                    {m.removed_at && <div className="text-gray-400">เอาออก {thDT(m.removed_at)} · {m.removed_by_name}</div>}
                </div>
            ),
        },
        {
            title: '', key: 'x', width: 70, align: 'center',
            render: (_, m) => m.is_active ? (
                <Tooltip title="เอาออก">
                    <Button size="small" danger type="text" aria-label="เอาออก" icon={<PiUserMinusBold />} onClick={() => remove(m)} />
                </Tooltip>
            ) : null,
        },
    ];

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
                <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-(--brand-text)">
                    <PiArrowLeftBold /> {backLabel}
                </Link>
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="bg-amber-700 p-2.5 rounded-xl shadow-md"><PiUserGearBold className="w-6 h-6 text-white" /></div>
                        <div>
                            <Title level={4} className="m-0!">{title}</Title>
                            <Text type="secondary" className="text-sm">
                                {description}
                            </Text>
                        </div>
                    </div>

                    {loaded.status === 403 ? (
                        <Alert type="warning" showIcon title="หน้านี้สำหรับผู้ดูแลระบบเท่านั้น" />
                    ) : loaded.status === 503 ? (
                        <Alert type="warning" showIcon title={notReady} description={loaded.error} />
                    ) : (
                        <>
                            {loaded.error && !loading && <Alert type="error" showIcon className="mb-4" title="โหลดข้อมูลไม่สำเร็จ" description={loaded.error} />}
                            <div className="flex flex-col sm:flex-row gap-2 mb-4">
                                <Select
                                    showSearch className="flex-1" placeholder="พิมพ์ชื่อ นามสกุล หรือ username อย่างน้อย 2 ตัวอักษร"
                                    value={picked} onChange={setPicked} onSearch={setQ} filterOption={false} loading={searching}
                                    notFoundContent={q.trim().length < 2 ? null : searching ? 'กำลังค้นหา…' : 'ไม่พบบุคลากร'}
                                    options={(q.trim().length < 2 ? [] : options).map(o => ({
                                        value: o.username,
                                        label: <span>{o.fullname ?? o.username} <span className="text-xs text-gray-400">{[o.position_name, o.major_name].filter(Boolean).join(' · ')}</span></span>,
                                    }))}
                                />
                                <Button type="primary" icon={<PiPlusBold />} onClick={add} loading={saving} disabled={!picked}
                                    className={picked ? 'bg-amber-700! hover:bg-amber-800! border-none' : ''}>
                                    เพิ่ม {role}
                                </Button>
                            </div>
                            <div className="flex justify-end mb-2">
                                <label className="flex items-center gap-2 text-sm text-gray-500">
                                    <Switch size="small" checked={showRemoved} onChange={setShowRemoved} /> แสดงที่เอาออกแล้ว
                                </label>
                            </div>
                            <Table<Member> rowKey="member_id" size="small" bordered loading={loading} columns={columns} dataSource={rows}
                                pagination={false} scroll={{ x: 'max-content' }}
                                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`ยังไม่มี ${role}`} /> }} />
                        </>
                    )}
                </Card>
            </div>
        </div>
    );
}
