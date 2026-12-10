'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, Button, Table, Tag, Typography, Alert, DatePicker, Select, Tabs, Tooltip, Empty, Badge } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Navbar from '../../components/Navbar';
import { STEP_CODES, STEPS, STATUS, STATUS_DOT, type StepStatus } from './steps';

/* Workspace ใช้ antd Drawer + ฟอร์มขนาดใหญ่ โหลดเมื่อเปิดครั้งแรก */
const CaseWorkspace = dynamic(() => import('./CaseWorkspace'), { ssr: false });
import { PiHeartbeatBold, PiPlusBold, PiUserGearBold, PiBellRingingBold, PiArrowRightBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

/**
 * NSTE-CARE — รายการเคส + รายชื่อที่ระบบเสนอให้เปิดเคส
 * เคสเปิดจาก visit ใน HIS: สั่ง hs Troponin I (ER/OPD หรือภายใน 1 วันหลังรับไว้) หรือได้รหัส R07.4 / I20.0 / I21.4
 */

interface Access { can_view: boolean; can_nurse: boolean; can_cm: boolean; is_cm: boolean; is_admin: boolean }
interface CaseRow {
    case_id: number; hn: string; vn: string; an: string | null; visit_date: string; arrive_at: string | null;
    entry_point: string; initial_icd10: string | null; trigger_source: string; status: 'open' | 'closed' | 'cancelled';
    opened_by_name: string | null; opened_at: string; ack_by_name: string | null; ack_at: string | null; closed_at: string | null;
    patient_name: string | null; sex: string | null;
    steps: Record<string, { status: StepStatus; delay: string | null }>;
}
interface Candidate {
    vn: string; hn: string; an: string | null; name: string; sex: string | null; age_y: number | null;
    visit_date: string; arrive_at: string | null; entry_point: 'ER' | 'OPD'; clinic: string | null;
    trop_first: { value: string | null; order_at: string | null } | null; icd10: string[]; trigger: 'troponin' | 'icd';
    case_id: number | null;
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const statusOf = (e: unknown) => (axios.isAxiosError(e) ? e.response?.status ?? null : null);
const thDT = (s: string | null) => (s ? dayjs(s).format('DD/MM/BB HH:mm') : '-');
const icd = (c: string | null) => (c ? `${c.slice(0, 3)}.${c.slice(3)}` : '-');

const CASE_STATUS: Record<CaseRow['status'], { label: string; color: string }> = {
    open: { label: 'ติดตามอยู่', color: 'blue' }, closed: { label: 'ปิดเคส', color: 'green' }, cancelled: { label: 'ยกเลิก', color: 'default' },
};

export default function NsteCarePage() {
    /** เคสที่เปิด Workspace อยู่ (null = ปิด) */
    const [workspace, setWorkspace] = useState<number | null>(null);
    const [access, setAccess] = useState<{ data: Access | null; error: string | null; status: number | null } | null>(null);
    const [tab, setTab] = useState('cases');

    const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().subtract(30, 'day'), dayjs()]);
    const [caseStatus, setCaseStatus] = useState<string>('all');
    const [reload, setReload] = useState(0);
    const caseKey = `${range[0].format('YYYY-MM-DD')}|${range[1].format('YYYY-MM-DD')}|${caseStatus}|${reload}`;
    const [cases, setCases] = useState<{ key: string; rows: CaseRow[]; error: string | null; status: number | null }>({ key: '', rows: [], error: null, status: null });
    const casesLoading = cases.key !== caseKey;

    const [candDate, setCandDate] = useState(dayjs());
    const candKey = `${candDate.format('YYYY-MM-DD')}|${reload}`;
    const [cands, setCands] = useState<{ key: string; rows: Candidate[]; error: string | null }>({ key: '', rows: [], error: null });
    const candLoading = cands.key !== candKey;
    const [opening, setOpening] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/nste/access', { headers: authHeaders() })
            .then(res => { if (alive) setAccess({ data: res.data?.data ?? null, error: null, status: null }); })
            .catch(e => { if (alive) setAccess({ data: null, error: errMsg(e), status: statusOf(e) }); });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/nste/cases', {
            params: { from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD'), ...(caseStatus !== 'all' ? { status: caseStatus } : {}) },
            headers: authHeaders(),
        })
            .then(res => { if (alive) setCases({ key: caseKey, rows: res.data?.data ?? [], error: null, status: null }); })
            .catch(e => { if (alive) setCases({ key: caseKey, rows: [], error: errMsg(e), status: statusOf(e) }); });
        return () => { alive = false; };
    }, [caseKey, range, caseStatus]);

    const canNurse = !!access?.data?.can_nurse;
    useEffect(() => {
        if (!canNurse) return;
        let alive = true;
        axios.get('/api/v1/nste/candidates', { params: { date: candDate.format('YYYY-MM-DD') }, headers: authHeaders() })
            .then(res => { if (alive) setCands({ key: candKey, rows: res.data?.data ?? [], error: null }); })
            .catch(e => { if (alive) setCands({ key: candKey, rows: [], error: errMsg(e) }); });
        return () => { alive = false; };
    }, [candKey, candDate, canNurse]);

    const openCase = async (c: Candidate) => {
        const ok = await Swal.fire({
            icon: 'question', title: 'เปิดเคส NSTE-CARE?',
            html: `<div style="text-align:left">HN ${c.hn} · ${c.entry_point} ${thDT(c.arrive_at)}<br/>เวลาที่กดเปิดเคส = เวลาแจ้งเตือน Case Manager</div>`,
            showCancelButton: true, confirmButtonText: 'เปิดเคส', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b45309',
        });
        if (!ok.isConfirmed) return;
        setOpening(c.vn);
        try {
            const res = await axios.post('/api/v1/nste/cases', { vn: c.vn }, { headers: authHeaders() });
            const id = Number(res.data?.data?.case_id);
            setReload(x => x + 1);
            /* ลงทะเบียนแล้วเข้า Workspace ของเคสทันที เริ่มที่ F2 ประเมินแรกรับ */
            if (id) setWorkspace(id);
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'เปิดเคสไม่สำเร็จ', text: errMsg(e) });
        } finally {
            setOpening(null);
        }
    };

    const stats = useMemo(() => ({
        open: cases.rows.filter(r => r.status === 'open').length,
        waitingAck: cases.rows.filter(r => r.status === 'open' && !r.ack_at).length,
        closed: cases.rows.filter(r => r.status === 'closed').length,
        delays: cases.rows.reduce((n, r) => n + Object.values(r.steps).filter(s => s.delay).length, 0),
    }), [cases.rows]);

    const caseColumns: ColumnsType<CaseRow> = [
        {
            title: 'มาถึง', key: 'arrive', width: 120,
            render: (_, r) => <span className="tabular-nums whitespace-nowrap">{thDT(r.arrive_at ?? r.visit_date)}</span>,
        },
        {
            title: 'ผู้ป่วย', key: 'pt', width: 220,
            render: (_, r) => (
                <div className="leading-tight">
                    <div className="font-semibold">{r.patient_name || '-'}</div>
                    <div className="text-xs text-gray-500 tabular-nums">HN {r.hn}{r.an ? ` · AN ${r.an}` : ''}</div>
                </div>
            ),
        },
        {
            title: 'จุดรับ / ICD-10', key: 'ep', width: 130,
            render: (_, r) => <div className="flex flex-col gap-1 items-start">
                <Tag color={r.entry_point === 'ER' ? 'red' : 'blue'} className="m-0!">{r.entry_point}</Tag>
                <span className="text-xs text-gray-500">{icd(r.initial_icd10)}</span>
            </div>,
        },
        {
            title: 'ความคืบหน้า F1–F12', key: 'steps', width: 260,
            render: (_, r) => {
                const done = STEP_CODES.filter(c => r.steps[c]?.status === 'done').length;
                return (
                    <div>
                        <div className="flex gap-1" aria-label={`เสร็จ ${done} จาก 12 ขั้น`}>
                            {STEP_CODES.map(c => {
                                const s = r.steps[c]?.status ?? 'pending';
                                const delay = r.steps[c]?.delay;
                                return (
                                    <Tooltip key={c} title={`${c} ${STEPS[c].title} · ${STATUS[s].label}${delay ? ` · ${delay}` : ''}`}>
                                        <span className="relative inline-block w-4 h-4 rounded-sm" style={{ background: STATUS_DOT[s] }}>
                                            {delay && <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-1 ring-white" />}
                                        </span>
                                    </Tooltip>
                                );
                            })}
                        </div>
                        <div className="text-[11px] text-gray-500 mt-1">เสร็จ {done}/12</div>
                    </div>
                );
            },
        },
        {
            title: 'Case Manager', key: 'ack', width: 170,
            render: (_, r) => r.ack_at
                ? <div className="text-xs leading-tight"><div>{r.ack_by_name}</div><div className="text-gray-400">รับ {thDT(r.ack_at)}</div></div>
                : r.status === 'open' ? <Tag color="red" icon={<PiBellRingingBold className="inline mr-1" />}>รอรับเคส</Tag> : <span className="text-gray-300">-</span>,
        },
        {
            title: 'สถานะ', key: 'st', width: 100, align: 'center',
            render: (_, r) => <Tag color={CASE_STATUS[r.status].color} className="m-0!">{CASE_STATUS[r.status].label}</Tag>,
        },
        {
            title: '', key: 'go', width: 80, align: 'center', fixed: 'right',
            render: (_, r) => <Button size="small" icon={<PiArrowRightBold />} onClick={() => setWorkspace(r.case_id)}>เปิด</Button>,
        },
    ];

    const candColumns: ColumnsType<Candidate> = [
        { title: 'มาถึง', key: 'a', width: 120, render: (_, c) => <span className="tabular-nums whitespace-nowrap">{thDT(c.arrive_at)}</span> },
        {
            title: 'ผู้ป่วย', key: 'p', width: 230,
            render: (_, c) => (
                <div className="leading-tight">
                    <div className="font-semibold">{c.name || '-'}</div>
                    <div className="text-xs text-gray-500 tabular-nums">HN {c.hn} · {[c.sex, c.age_y !== null ? `${c.age_y} ปี` : null].filter(Boolean).join(' ')}{c.an ? ` · AN ${c.an}` : ''}</div>
                </div>
            ),
        },
        {
            title: 'จุดรับ', key: 'e', width: 150,
            render: (_, c) => <div className="flex flex-col items-start gap-1"><Tag color={c.entry_point === 'ER' ? 'red' : 'blue'} className="m-0!">{c.entry_point}</Tag><span className="text-xs text-gray-500">{c.clinic}</span></div>,
        },
        {
            title: 'เหตุที่เสนอ', key: 't',
            render: (_, c) => (
                <div className="flex flex-col gap-1 text-xs">
                    {c.trop_first && <span>hs Troponin I {c.trop_first.value ?? 'รอผล'} <span className="text-gray-400">· สั่ง {thDT(c.trop_first.order_at)}</span></span>}
                    {c.icd10.length > 0 && <span>ICD-10 {c.icd10.map(icd).join(', ')}</span>}
                </div>
            ),
        },
        {
            title: '', key: 'x', width: 120, align: 'center', fixed: 'right',
            render: (_, c) => c.case_id
                ? <Button size="small" onClick={() => setWorkspace(c.case_id)}>เคส #{c.case_id}</Button>
                : <Button size="small" type="primary" icon={<PiPlusBold />} loading={opening === c.vn} onClick={() => openCase(c)}
                    className="bg-amber-700! hover:bg-amber-800! border-none">เปิดเคส</Button>,
        },
    ];

    const pendingCands = cands.rows.filter(c => !c.case_id).length;
    const notReady = cases.status === 503;
    const denied = access?.data ? !access.data.can_view : access?.status === 403;

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
                <Card className="shadow-xl rounded-2xl border-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-amber-700 p-2.5 rounded-xl shadow-md"><PiHeartbeatBold className="w-6 h-6 text-white" /></div>
                            <div>
                                <Title level={4} className="m-0!">NSTE-CARE · ติดตามผู้ป่วยเจ็บหน้าอก / NSTE-ACS</Title>
                                <Text type="secondary" className="text-sm">
                                    ทุกขั้นบันทึกเวลา สถานะ ผู้รับผิดชอบ ตัวเลือก และรหัสสาเหตุความล่าช้า (D01–D99) · ข้อมูลจาก HIS ดึงอัตโนมัติ
                                </Text>
                            </div>
                        </div>
                        {access?.data?.is_admin && (
                            <Link href="/special/nste-care/case-managers"><Button icon={<PiUserGearBold />}>ตั้งค่า Case Manager</Button></Link>
                        )}
                    </div>

                    {denied ? (
                        <Alert type="warning" showIcon title="ไม่มีสิทธิ์ใช้งาน NSTE-CARE"
                            description="ใช้ได้เฉพาะกลุ่มงานพยาบาล Case Manager และผู้ดูแลระบบ" />
                    ) : notReady ? (
                        <Alert type="warning" showIcon title="ยังไม่ได้ติดตั้งตาราง NSTE-CARE" description={cases.error} />
                    ) : (
                        <>
                            {access?.data && !access.data.is_cm && !access.data.is_admin && (
                                <Alert type="info" showIcon className="mb-4" title="คุณเปิดเคสและบันทึก F1–F3 ได้ · ขั้น F4–F12 บันทึกโดย Case Manager" />
                            )}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                                <Stat label="ติดตามอยู่" value={stats.open} />
                                <Stat label="รอ Case Manager รับเคส" value={stats.waitingAck} alert={stats.waitingAck > 0} />
                                <Stat label="ปิดเคสแล้ว" value={stats.closed} />
                                <Stat label="ขั้นที่ติดรหัสล่าช้า" value={stats.delays} />
                            </div>
                            <Tabs activeKey={tab} onChange={setTab} items={[
                                {
                                    key: 'cases', label: 'เคสทั้งหมด',
                                    children: (
                                        <>
                                            <div className="flex flex-wrap items-end gap-3 mb-3">
                                                <div>
                                                    <label className="block text-xs font-semibold text-gray-500 mb-1">วันที่มา</label>
                                                    <RangePicker value={range} format="DD/MM/BBBB" allowClear={false}
                                                        onChange={d => d?.[0] && d?.[1] && setRange([d[0], d[1]])}
                                                        presets={[
                                                            { label: '30 วันล่าสุด', value: [dayjs().subtract(30, 'day'), dayjs()] },
                                                            { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                                                            { label: 'ปีงบประมาณนี้', value: [dayjs().month() >= 9 ? dayjs().month(9).startOf('month') : dayjs().subtract(1, 'year').month(9).startOf('month'), dayjs()] },
                                                        ]} />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-gray-500 mb-1">สถานะเคส</label>
                                                    <Select value={caseStatus} onChange={setCaseStatus} className="w-40" options={[
                                                        { value: 'all', label: 'ทั้งหมด' }, { value: 'open', label: 'ติดตามอยู่' },
                                                        { value: 'closed', label: 'ปิดเคส' }, { value: 'cancelled', label: 'ยกเลิก' },
                                                    ]} />
                                                </div>
                                                <div className="flex items-center gap-3 text-xs text-gray-500 ml-auto">
                                                    {(Object.keys(STATUS) as StepStatus[]).map(s => (
                                                        <span key={s} className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: STATUS_DOT[s] }} />{STATUS[s].label}</span>
                                                    ))}
                                                    <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-amber-500" />มีรหัสล่าช้า</span>
                                                </div>
                                            </div>
                                            {cases.error && !casesLoading && <Alert type="error" showIcon className="mb-3" title="โหลดเคสไม่สำเร็จ" description={cases.error} />}
                                            <Table<CaseRow> rowKey="case_id" size="small" bordered loading={casesLoading} columns={caseColumns} dataSource={cases.rows}
                                                scroll={{ x: 'max-content' }} pagination={cases.rows.length > 30 ? { pageSize: 30, size: 'small' } : false}
                                                rowClassName={r => `cursor-pointer ${r.status === 'cancelled' ? 'opacity-60' : ''}`}
                                                onRow={r => ({ onClick: () => setWorkspace(r.case_id) })}
                                                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีเคสในช่วงนี้" /> }} />
                                        </>
                                    ),
                                },
                                ...(canNurse ? [{
                                    key: 'candidates',
                                    label: <span>รายชื่อเสนอเปิดเคส {pendingCands > 0 && <Badge count={pendingCands} size="small" className="ml-1" />}</span>,
                                    children: (
                                        <>
                                            <div className="flex flex-wrap items-end gap-3 mb-3">
                                                <div>
                                                    <label className="block text-xs font-semibold text-gray-500 mb-1">วันที่</label>
                                                    <DatePicker value={candDate} format="DD/MM/BBBB" allowClear={false} onChange={d => d && setCandDate(d)}
                                                        disabledDate={d => d.isAfter(dayjs(), 'day')} />
                                                </div>
                                                <Text type="secondary" className="text-xs">
                                                    เสนอจาก: สั่ง hs Troponin I ที่ ER/OPD หรือภายใน 1 วันหลังรับไว้ · หรือได้รหัส R07.4 / I20.0 / I21.4 (รหัสมักลงทีหลัง)
                                                </Text>
                                            </div>
                                            {cands.error && !candLoading && <Alert type="error" showIcon className="mb-3" title="โหลดรายชื่อไม่สำเร็จ" description={cands.error} />}
                                            <Table<Candidate> rowKey="vn" size="small" bordered loading={candLoading} columns={candColumns} dataSource={cands.rows}
                                                scroll={{ x: 'max-content' }} pagination={false}
                                                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีผู้ป่วยเข้าเกณฑ์ในวันนี้" /> }} />
                                        </>
                                    ),
                                }] : []),
                            ]} />
                        </>
                    )}
                </Card>
            </div>
            {workspace !== null && (
                <CaseWorkspace open caseId={workspace} onClose={() => setWorkspace(null)} onChanged={() => setReload(x => x + 1)} />
            )}
        </div>
    );
}

function Stat({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
    return (
        <div className={`rounded-xl border p-3 ${alert ? 'border-red-200 bg-red-50' : 'border-gray-200'}`}>
            <div className="text-xs text-gray-500">{label}</div>
            <div className={`text-2xl font-bold mt-1 tabular-nums ${alert ? 'text-red-600' : ''}`}>{value.toLocaleString('th-TH')}</div>
        </div>
    );
}
