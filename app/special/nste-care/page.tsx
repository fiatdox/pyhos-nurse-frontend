'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, Button, Table, Tag, Typography, Alert, DatePicker, Select, Tooltip, Empty } from 'antd';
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
const CandidatePreview = dynamic(() => import('./CandidatePreview'), { ssr: false });
import { TropValue, TropLegend, VitalValue, VitalLegend, type TropFlag } from './his-ui';
import { PiHeartbeatBold, PiPlusBold, PiUserGearBold, PiBellRingingBold, PiArrowRightBold, PiEyeBold, PiFoldersBold, PiListChecksBold, PiChartBarBold } from 'react-icons/pi';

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
    trop_first: { value: string | null; order_at: string | null; ref_upper?: number | null; flag?: TropFlag | null } | null; icd10: string[]; trigger: 'troponin' | 'icd';
    trop_series?: { count: number; max: { value: string | null; ref_upper: number | null; flag: TropFlag | null } | null; delta_pct: number | null; last_at: string | null };
    vitals?: { bps: number | null; bpd: number | null; pulse: number | null; rr: number | null; o2sat: number | null } | null;
    admit?: { ward: string | null; admit_at: string | null } | null;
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

/** นาที → ข้อความสั้น (นาที / ชม. / วัน) */
const dur = (mins: number | null) => {
    if (mins === null || !Number.isFinite(mins) || mins < 0) return null;
    if (mins < 60) return `${Math.round(mins)} นาที`;
    if (mins < 1440) { const h = Math.floor(mins / 60), m = Math.round(mins % 60); return m ? `${h} ชม. ${m} น.` : `${h} ชม.`; }
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60);
    return h ? `${d} วัน ${h} ชม.` : `${d} วัน`;
};
const minsBetween = (a: string | null | undefined, b: string | null | undefined) => (a && b ? dayjs(b).diff(dayjs(a), 'minute') : null);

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
    /** at = เวลาที่โหลด ใช้คำนวณ "ผ่านมาแล้ว" (ไม่เรียก Date.now() ระหว่าง render) */
    const [cases, setCases] = useState<{ key: string; rows: CaseRow[]; error: string | null; status: number | null; at: number }>({ key: '', rows: [], error: null, status: null, at: 0 });
    const casesLoading = cases.key !== caseKey;

    /** ช่วงวันของรายชื่อเสนอเปิดเคส — ค่าเริ่ม 7 วันล่าสุด (เดิมวันนี้วันเดียว เช้า ๆ จึงว่าง) · ไม่เกิน 31 วันเพราะดึงจาก HIS ทีละวัน */
    const [candRange, setCandRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().subtract(6, 'day'), dayjs()]);
    const candKey = `${candRange[0].format('YYYY-MM-DD')}|${candRange[1].format('YYYY-MM-DD')}|${reload}`;
    const [cands, setCands] = useState<{ key: string; rows: Candidate[]; error: string | null }>({ key: '', rows: [], error: null });
    const candLoading = cands.key !== candKey;
    const [opening, setOpening] = useState<string | null>(null);
    /** ผู้ป่วยที่กำลังดูรายละเอียดก่อนเปิดเคส (VN) */
    const [preview, setPreview] = useState<string | null>(null);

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
            .then(res => { if (alive) setCases({ key: caseKey, rows: res.data?.data ?? [], error: null, status: null, at: Date.now() }); })
            .catch(e => { if (alive) setCases({ key: caseKey, rows: [], error: errMsg(e), status: statusOf(e), at: Date.now() }); });
        return () => { alive = false; };
    }, [caseKey, range, caseStatus]);

    const canNurse = !!access?.data?.can_nurse;
    useEffect(() => {
        if (!canNurse) return;
        let alive = true;
        axios.get('/api/v1/nste/candidates', { params: { from: candRange[0].format('YYYY-MM-DD'), to: candRange[1].format('YYYY-MM-DD') }, headers: authHeaders() })
            .then(res => { if (alive) setCands({ key: candKey, rows: res.data?.data ?? [], error: null }); })
            .catch(e => { if (alive) setCands({ key: candKey, rows: [], error: errMsg(e) }); });
        return () => { alive = false; };
    }, [candKey, candRange, canNurse]);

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
            setPreview(null);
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

    const caseNo = new Map(cases.rows.map((r, i) => [r, i]));
    const caseColumns: ColumnsType<CaseRow> = [
        // ลำดับนับต่อเนื่องข้ามหน้า (index ของ antd เริ่ม 1 ใหม่ทุกหน้า)
        { title: 'ลำดับ', key: 'no', width: 64, align: 'center', render: (_, r) => <span className="tabular-nums text-gray-500">{(caseNo.get(r) ?? 0) + 1}</span> },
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
            title: 'ขั้นถัดไป', key: 'next', width: 190,
            render: (_, r) => {
                if (r.status !== 'open') return <span className="text-gray-300">-</span>;
                const c = STEP_CODES.find(k => !['done', 'cancelled'].includes(r.steps[k]?.status ?? 'pending'));
                if (!c) return <span className="text-xs text-gray-500">ครบทุกขั้น · รอปิดเคส</span>;
                const s = r.steps[c]?.status ?? 'pending';
                return (
                    <div className="leading-tight text-xs">
                        <div className="flex items-center gap-1.5">
                            <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: STATUS_DOT[s] }} />
                            <b className="text-[13px]">{c}</b> <span className="truncate max-w-35">{STEPS[c].title}</span>
                        </div>
                        <div className="text-gray-500 mt-0.5">{STATUS[s].label} · {STEPS[c].who}</div>
                    </div>
                );
            },
        },
        {
            title: 'Case Manager', key: 'ack', width: 190,
            render: (_, r) => {
                if (r.ack_at) {
                    const m = minsBetween(r.opened_at, r.ack_at);
                    return <div className="text-xs leading-tight"><div>{r.ack_by_name}</div><div className="text-gray-400">รับ {thDT(r.ack_at)}{m !== null && m >= 0 ? ` · หลังเปิด ${dur(m)}` : ''}</div></div>;
                }
                if (r.status !== 'open') return <span className="text-gray-300">-</span>;
                const wait = cases.at ? Math.round((cases.at - dayjs(r.opened_at).valueOf()) / 60000) : null;
                return (
                    <div className="flex flex-col items-start gap-0.5">
                        <Tag color="red" className="m-0!" icon={<PiBellRingingBold className="inline mr-1" />}>รอรับเคส</Tag>
                        {dur(wait) && <span className="text-[11px] text-red-600 font-semibold">รอมาแล้ว {dur(wait)}</span>}
                    </div>
                );
            },
        },
        {
            title: 'ระยะเวลา', key: 'dur', width: 120,
            render: (_, r) => {
                const start = r.arrive_at ?? r.visit_date;
                if (r.status === 'open') {
                    const m = cases.at ? Math.round((cases.at - dayjs(start).valueOf()) / 60000) : null;
                    return <div className="text-xs leading-tight"><div className="font-semibold tabular-nums">{dur(m) ?? '-'}</div><div className="text-gray-400">นับจากมาถึง</div></div>;
                }
                const m = minsBetween(start, r.closed_at);
                return <div className="text-xs leading-tight"><div className="tabular-nums">{dur(m) ?? '-'}</div><div className="text-gray-400">{r.status === 'closed' ? 'มาถึง → ปิดเคส' : 'ยกเลิก'}</div></div>;
            },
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

    const candNo = new Map(cands.rows.map((r, i) => [r, i]));
    const candColumns: ColumnsType<Candidate> = [
        // ลำดับนับต่อเนื่องข้ามหน้า (index ของ antd เริ่ม 1 ใหม่ทุกหน้า)
        { title: 'ลำดับ', key: 'no', width: 64, align: 'center', render: (_, r) => <span className="tabular-nums text-gray-500">{(candNo.get(r) ?? 0) + 1}</span> },
        { title: 'มาถึง', key: 'a', width: 120, render: (_, c) => <span className="tabular-nums whitespace-nowrap">{thDT(c.arrive_at ?? c.visit_date)}</span> },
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
            title: 'จุดรับ / Admit', key: 'e', width: 170,
            render: (_, c) => (
                <div className="flex flex-col items-start gap-1">
                    <Tag color={c.entry_point === 'ER' ? 'red' : 'blue'} className="m-0!">{c.entry_point}</Tag>
                    <span className="text-xs text-gray-500">{c.clinic}</span>
                    {c.admit
                        ? <span className="text-xs leading-tight"><b>Admit</b> {c.admit.ward ?? ''}<span className="block text-gray-400">{thDT(c.admit.admit_at)}</span></span>
                        : <span className="text-[11px] text-gray-400">ยังไม่ได้ Admit</span>}
                </div>
            ),
        },
        {
            title: 'เหตุที่เสนอ', key: 't', width: 280,
            render: (_, c) => {
                const d2t = minsBetween(c.arrive_at, c.trop_first?.order_at);
                return (
                    <div className="flex flex-col gap-1 text-xs">
                        {c.trop_first && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-gray-500">hs Troponin I ครั้งแรก</span>
                                <TropValue value={c.trop_first.value} flag={c.trop_first.flag} refUpper={c.trop_first.ref_upper} />
                            </div>
                        )}
                        {c.trop_first && (
                            <span className="text-gray-400">สั่ง {thDT(c.trop_first.order_at)}{d2t !== null && d2t >= 0 ? ` · หลังมาถึง ${dur(d2t)}` : ''}</span>
                        )}
                        {c.icd10.length > 0 && <span>ICD-10 <b>{c.icd10.map(icd).join(', ')}</b></span>}
                    </div>
                );
            },
        },
        {
            title: 'Troponin ทุกครั้ง', key: 'ts', width: 200,
            render: (_, c) => {
                const t = c.trop_series;
                if (!t || t.count === 0) return <span className="text-xs text-gray-400">ยังไม่มีผล</span>;
                const big = t.delta_pct !== null && Math.abs(t.delta_pct) >= 20;
                return (
                    <div className="flex flex-col gap-1 text-xs">
                        <div className="flex items-center gap-1.5">
                            <span className="text-gray-500">สูงสุด</span>
                            {t.max && <TropValue value={t.max.value} flag={t.max.flag} refUpper={t.max.ref_upper} compact />}
                        </div>
                        <span className="text-gray-500">
                            ตรวจ <b className="text-gray-700">{t.count}</b> ครั้ง
                            {t.delta_pct !== null && <> · Δ <b className="tabular-nums" style={big ? { color: '#dc2626' } : undefined}>{t.delta_pct > 0 ? '+' : ''}{t.delta_pct}%</b></>}
                            {t.count === 1 && <span className="text-amber-700"> · รอตรวจซ้ำ</span>}
                        </span>
                    </div>
                );
            },
        },
        {
            title: 'สัญญาณชีพแรกรับ', key: 'v', width: 210,
            render: (_, c) => {
                const v = c.vitals;
                if (!v || (v.bps === null && v.pulse === null && v.o2sat === null)) return <span className="text-xs text-gray-400">ไม่มีข้อมูล</span>;
                return (
                    <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs items-center">
                        <span className="text-gray-500">BP</span>
                        <span><VitalValue kind="sbp" value={v.bps} dbp={v.bpd} text={v.bps !== null ? `${v.bps}/${v.bpd ?? '-'}` : undefined} compact /></span>
                        <span className="text-gray-500">HR · SpO₂</span>
                        <span className="flex items-center gap-1.5">
                            <VitalValue kind="hr" value={v.pulse} compact /><span className="text-gray-300">·</span>
                            <VitalValue kind="spo2" value={v.o2sat} text={v.o2sat !== null ? `${v.o2sat}%` : undefined} compact />
                        </span>
                    </div>
                );
            },
        },
        {
            title: '', key: 'x', width: 190, align: 'center', fixed: 'right',
            render: (_, c) => (
                /* ปุ่มในแถวไม่ให้ไปเปิดหน้ารายละเอียดซ้อน (คลิกแถว = ดูรายละเอียด) */
                <div className="flex justify-center gap-1.5" onClick={e => e.stopPropagation()}>
                    <Button size="small" icon={<PiEyeBold />} onClick={() => setPreview(c.vn)}>ดู</Button>
                    {c.case_id
                        ? <Button size="small" onClick={() => setWorkspace(c.case_id)}>เคส #{c.case_id}</Button>
                        : <Button size="small" type="primary" icon={<PiPlusBold />} loading={opening === c.vn} onClick={() => openCase(c)}
                            className="bg-amber-700! hover:bg-amber-800! border-none">เปิดเคส</Button>}
                </div>
            ),
        },
    ];

    const pendingCands = cands.rows.filter(c => !c.case_id).length;
    const notReady = cases.status === 503;
    const denied = access?.data ? !access.data.can_view : access?.status === 403;

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 md:p-6 space-y-4">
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
                        <div className="flex flex-wrap gap-2">
                            <Link href="/special/nste-care/dashboard"><Button icon={<PiChartBarBold />}>Dashboard วิเคราะห์เวลา</Button></Link>
                            {access?.data?.is_admin && (
                                <Link href="/special/nste-care/case-managers"><Button icon={<PiUserGearBold />}>ตั้งค่า Case Manager</Button></Link>
                            )}
                        </div>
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
                            <TabBar value={tab} onChange={setTab} items={[
                                { key: 'cases', icon: <PiFoldersBold className="w-4.5 h-4.5" />, label: 'เคสทั้งหมด', count: casesLoading ? null : cases.rows.length },
                                ...(canNurse ? [{ key: 'candidates', icon: <PiListChecksBold className="w-4.5 h-4.5" />, label: 'รายชื่อเสนอเปิดเคส', count: candLoading ? null : pendingCands, alert: pendingCands > 0 }] : []),
                            ]} />
                            {tab === 'cases' || !canNurse ? (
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
                                                locale={{ emptyText: (
                                                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={
                                                        <div className="space-y-1">
                                                            <div>ยังไม่มีเคสที่เปิดในช่วงนี้</div>
                                                            <div className="text-xs text-gray-500">แท็บนี้แสดงเฉพาะผู้ป่วยที่กดเปิดเคสแล้ว · ผู้ป่วยที่เข้าเกณฑ์จาก HIS อยู่ในแท็บรายชื่อเสนอเปิดเคส</div>
                                                        </div>
                                                    }>
                                                        {canNurse && <Button type="primary" onClick={() => setTab('candidates')}>ไปที่รายชื่อเสนอเปิดเคส</Button>}
                                                    </Empty>
                                                ) }} />
                                        </>
                            ) : (
                                        <>
                                            <div className="flex flex-wrap items-end gap-3 mb-3">
                                                <div>
                                                    <label className="block text-xs font-semibold text-gray-500 mb-1">วันที่มา (ไม่เกิน 31 วัน)</label>
                                                    <RangePicker value={candRange} format="DD/MM/BBBB" allowClear={false}
                                                        onChange={d => d?.[0] && d?.[1] && setCandRange([d[0], d[1]])}
                                                        disabledDate={(d, info) => d.isAfter(dayjs(), 'day') || (!!info?.from && Math.abs(d.diff(info.from, 'day')) > 30)}
                                                        presets={[
                                                            { label: 'วันนี้', value: [dayjs(), dayjs()] },
                                                            { label: '7 วันล่าสุด', value: [dayjs().subtract(6, 'day'), dayjs()] },
                                                            { label: '31 วันล่าสุด', value: [dayjs().subtract(30, 'day'), dayjs()] },
                                                        ]} />
                                                </div>
                                                <div className="space-y-1">
                                                    <Text type="secondary" className="text-xs block">
                                                        เสนอจาก: สั่ง hs Troponin I ที่ ER/OPD หรือภายใน 1 วันหลังรับไว้ · หรือได้รหัส R07.4 / I20.0 / I21.4 (รหัสมักลงทีหลัง)
                                                    </Text>
                                                    <TropLegend refText="เกณฑ์ปกติตามเพศจากแล็บ (ชาย < 19.8 · หญิง < 11.6 ng/L) · กดแถวเพื่อดูรายละเอียดก่อนเปิดเคส" />
                                                    <VitalLegend />
                                                </div>
                                            </div>
                                            {cands.error && !candLoading && <Alert type="error" showIcon className="mb-3" title="โหลดรายชื่อไม่สำเร็จ" description={cands.error} />}
                                            <Table<Candidate> rowKey="vn" size="small" bordered loading={candLoading} columns={candColumns} dataSource={cands.rows}
                                                scroll={{ x: 'max-content' }} pagination={false}
                                                rowClassName={c => `cursor-pointer ${c.case_id ? 'opacity-70' : ''}`}
                                                onRow={c => ({ onClick: () => setPreview(c.vn) })}
                                                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีผู้ป่วยเข้าเกณฑ์ในช่วงวันที่เลือก" /> }} />
                                        </>
                            )}
                        </>
                    )}
                </Card>
            </div>
            {preview !== null && (
                <CandidatePreview vn={preview} opening={opening === preview} onClose={() => setPreview(null)}
                    onGoCase={id => { setPreview(null); setWorkspace(id); }}
                    onOpenCase={vn => { const c = cands.rows.find(x => x.vn === vn); if (c) openCase(c); }} />
            )}
            {workspace !== null && (
                <CaseWorkspace open caseId={workspace} onClose={() => setWorkspace(null)} onChanged={() => setReload(x => x + 1)} />
            )}
        </div>
    );
}

/**
 * แถบแท็บแบบปุ่มแคปซูล: แท็บที่เลือกพื้นสีหลักของหน้า (amber-700) ตัวขาว · แท็บอื่นพื้นเทา
 * สีที่ต้องคงที่ใช้ hex (โหมดมืดกลับสเกลสีของ Tailwind) · ไม่ซ้อน ConfigProvider เพื่อไม่ให้หลุดโหมดมืด
 */
function TabBar({ value, onChange, items }: {
    value: string; onChange: (k: string) => void;
    items: { key: string; icon: React.ReactNode; label: string; count: number | null; alert?: boolean }[];
}) {
    return (
        <div role="tablist" className="flex flex-col sm:flex-row gap-1.5 p-1.5 mb-4 rounded-xl bg-slate-100 border border-gray-200 w-full sm:w-fit">
            {items.map(it => {
                const on = it.key === value;
                return (
                    <button key={it.key} type="button" role="tab" aria-selected={on} onClick={() => onChange(it.key)}
                        className={`inline-flex items-center justify-start sm:justify-center gap-2 min-h-11 px-4 rounded-lg text-[15px] font-bold whitespace-nowrap transition-colors cursor-pointer
                            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600
                            ${on ? 'shadow-md' : 'text-gray-600 hover:bg-white hover:text-gray-900'}`}
                        style={on ? { background: '#b45309', color: '#ffffff' } : undefined}>
                        {it.icon}
                        <span className="flex-1 sm:flex-none text-left">{it.label}</span>
                        {it.count !== null && (
                            <span className="min-w-6 px-1.5 rounded-full text-xs leading-5 tabular-nums text-center"
                                style={on
                                    ? { background: 'rgba(255,255,255,.25)', color: '#ffffff' }
                                    : it.alert ? { background: '#dc2626', color: '#ffffff' } : { background: '#e2e8f0', color: '#334155' }}>
                                {it.count}
                            </span>
                        )}
                    </button>
                );
            })}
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
