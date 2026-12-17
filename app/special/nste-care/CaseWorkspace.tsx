'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Button, Tag, Typography, Alert, Drawer, Form, Select, DatePicker, InputNumber, Input, Checkbox, Switch, Radio, Skeleton, Tooltip,
} from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import {
    STEP_CODES, STEPS, STATUS, STATUS_DOT, FIELDS, DELAY_CODES, MED_CLASS, optionList, labelOf,
    type StepCode, type StepStatus, type FieldSpec,
} from './steps';
import { Section, KV, TropTable, VitalValue, VitalLegend, type Trop } from './his-ui';
import ConsultRecord, { type ConsultRow } from './ConsultRecord';
import {
    PiHeartbeatBold, PiHandGrabbingBold, PiCheckCircleBold, PiProhibitBold, PiArrowCounterClockwiseBold, PiFloppyDiskBold,
    PiGaugeBold, PiCaretLeftBold, PiCaretRightBold, PiStethoscopeBold,
} from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Text } = Typography;

/* ---------- ชนิดข้อมูลจากเซิร์ฟเวอร์ ---------- */

interface StepRow {
    step_code: StepCode; status: StepStatus; started_at: string | null; finished_at: string | null;
    responsible_name: string | null; delay_code: string | null; delay_note: string | null;
    data: Record<string, unknown>; version: number; updated_by_name: string | null; updated_at: string | null;
}
interface Med { first_at: string | null; names: string[]; at_discharge: boolean; orders: number }
interface His {
    patient: { name: string; sex: string | null; age_y: number | null; pttype: string | null };
    visit: { an: string | null; clinic: string | null; arrive_at: string | null; er: boolean };
    vitals: Record<string, number | string | null>;
    renal: { creatinine: { value: string | null; date: string | null } | null; egfr: { value: string | null; date: string | null } | null };
    troponin: Trop[];
    diagnoses: { opd: { icd10: string; type: string | null; name: string | null }[]; ipd: { icd10: string; type: string | null; name: string | null }[] };
    meds: Record<string, Med>;
    echo: { requested_at: string | null; done_date: string | null; report_date: string | null; wait_days: number | null }[];
    admission: { an: string; admit_at: string | null; ward: string | null; discharge_at: string | null; dchstts: string | null; dchtype: string | null; los_days: number | null } | null;
    refers: { refer_at: string | null; hospital: string | null; cause: string | null }[];
    appointments: { date: string | null; time: string | null; clinic: string | null; cause: string | null }[];
    follow_up: {
        window: { from: string; to: string; complete: boolean };
        visits: { date: string | null; clinic: string | null; er: boolean; appointed: boolean; icd10: string[] }[];
        readmits: { date: string | null; ward: string | null; icd10: string[] }[];
        death: { date: string | null; icd10: string | null; within_30d: boolean } | null;
    };
}
interface Kpi { value: number | null; target: number | null; missing: string | null }
interface CaseData {
    case: {
        case_id: number; hn: string; vn: string; an: string | null; visit_date: string; arrive_at: string | null; entry_point: string;
        initial_icd10: string | null; trigger_source: string; status: 'open' | 'closed' | 'cancelled';
        opened_by_name: string | null; opened_at: string; ack_by_name: string | null; ack_at: string | null;
        closed_by_name: string | null; closed_at: string | null; close_note: string | null;
    };
    steps: Record<string, StepRow>;
    his: His | null; his_error: string | null;
    /** แบบบันทึกการให้คำปรึกษา-ผลการทำหัตถการ · consult_ready = ติดตั้งตารางแล้ว */
    consult: ConsultRow | null; consult_ready: boolean;
    kpis: {
        door_to_ecg_min: Kpi; door_to_trop_min: Kpi; alert_to_ack_min: Kpi; echo_wait_days: Kpi; dx_to_cag_hours: Kpi; los_days: Kpi;
        adherence: { troponin_serial: boolean; dapt: boolean; cag_on_time: boolean | null };
    };
    can: { nurse: boolean; cm: boolean; consult?: boolean; steps: Record<string, boolean> };
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const thDT = (s: string | null | undefined) => (s ? dayjs(s).format(s.length > 10 ? 'DD/MM/BB HH:mm' : 'DD/MM/BBBB') : '-');
const icd = (c: string | null) => (c ? (c.length > 3 ? `${c.slice(0, 3)}.${c.slice(3)}` : c) : '-');
const toDj = (s: unknown) => (typeof s === 'string' && s ? dayjs(s) : null);

const CASE_STATUS = { open: { label: 'ติดตามอยู่', color: 'blue' }, closed: { label: 'ปิดเคส', color: 'green' }, cancelled: { label: 'ยกเลิก', color: 'default' } };

type NavKey = 'overview' | 'consult' | StepCode;

/**
 * Workspace ของเคส NSTE-CARE — แบบเดียวกับ Workspace รับผู้ป่วย / แบบประเมิน
 *
 *   หัว    ผู้ป่วย HN/VN/AN จุดรับ เวลามาถึง สถานะเคส + ปุ่มรับเคส/ปิด/ยกเลิก
 *   ซ้าย  ภาพรวม (ตัวชี้วัด) + F1–F12 พร้อมสถานะ รหัสล่าช้า ผู้รับผิดชอบ — กดสลับขั้น (มือถือเป็นแถบชิปด้านบน)
 *   ขวา   ขั้นที่เลือก: ข้อมูลจาก HIS (อ่านอย่างเดียว) คู่กับแบบบันทึก 5 องค์ประกอบ
 *
 * เปิดหลังกด "เปิดเคส" ทันที และจากรายการเคส · หน้า /special/nste-care/[id] ก็เปิดตัวนี้
 */
export default function CaseWorkspace({ open, caseId, onClose, onChanged }: {
    open: boolean;
    caseId: number | null;
    onClose: () => void;
    /** เคสเปลี่ยน (บันทึกขั้น / รับเคส / ปิด) — ให้หน้ารายการโหลดใหม่ */
    onChanged?: () => void;
}) {
    const [reload, setReload] = useState(0);
    const reqKey = `${caseId}|${reload}`;
    const [loaded, setLoaded] = useState<{ key: string; data: CaseData | null; error: string | null; status: number | null }>({ key: '', data: null, error: null, status: null });
    const loading = loaded.key !== reqKey;
    const d = loaded.key.startsWith(`${caseId}|`) ? loaded.data : null;
    const [picked, setPicked] = useState<{ caseId: number | null; key: NavKey } | null>(null);
    const chipsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!caseId) return;
        let alive = true;
        axios.get(`/api/v1/nste/cases/${caseId}`, { headers: authHeaders() })
            .then(res => { if (alive) setLoaded({ key: reqKey, data: res.data?.data ?? null, error: null, status: null }); })
            .catch(e => { if (alive) setLoaded({ key: reqKey, data: null, error: errMsg(e), status: axios.isAxiosError(e) ? e.response?.status ?? null : null }); });
        return () => { alive = false; };
    }, [reqKey, caseId]);

    /* เริ่มที่ขั้นแรกที่ยังไม่เสร็จ (เคสใหม่ = F2 ประเมินแรกรับ) · ครบทุกขั้นแล้วเริ่มที่ภาพรวม */
    const defaultKey = useMemo<NavKey>(() => {
        if (!d) return 'overview';
        return STEP_CODES.find(c => d.steps[c]?.status !== 'done' && d.steps[c]?.status !== 'cancelled') ?? 'overview';
    }, [d]);
    const active: NavKey = picked && picked.caseId === caseId ? picked.key : defaultKey;
    const setActive = (key: NavKey) => setPicked({ caseId, key });

    /* มือถือ: เลื่อนแถบชิปให้เห็นขั้นที่เลือก */
    useEffect(() => {
        const box = chipsRef.current;
        const el = box?.querySelector<HTMLElement>(`[data-chip="${active}"]`);
        if (!box || !el || box.scrollWidth <= box.clientWidth) return;
        const left = el.offsetLeft - 12, right = el.offsetLeft + el.offsetWidth - box.clientWidth + 12;
        if (box.scrollLeft > left) box.scrollLeft = left;
        else if (box.scrollLeft < right) box.scrollLeft = right;
    }, [active]);

    const changed = () => { setReload(x => x + 1); onChanged?.(); };

    const caseAction = async (action: 'ack' | 'close' | 'cancel' | 'reopen') => {
        if (!d) return;
        let note: string | undefined;
        if (action !== 'ack') {
            const titles = { close: 'ปิดเคส', cancel: 'ยกเลิกเคส', reopen: 'เปิดเคสอีกครั้ง' } as const;
            const r = await Swal.fire({
                title: titles[action], input: 'text',
                inputLabel: action === 'cancel' ? 'เหตุผลที่ยกเลิก (จำเป็น)' : 'หมายเหตุ (ถ้ามี)',
                inputPlaceholder: action === 'cancel' ? 'เช่น ไม่ใช่ผู้ป่วยกลุ่มเป้าหมาย / เปิดซ้ำ' : '',
                showCancelButton: true, confirmButtonText: titles[action], cancelButtonText: 'ปิด',
                confirmButtonColor: action === 'cancel' ? '#dc2626' : '#b45309',
                inputValidator: v => (action === 'cancel' && !v?.trim() ? 'กรุณาระบุเหตุผล' : null),
            });
            if (!r.isConfirmed) return;
            note = r.value?.trim() || undefined;
        }
        try {
            const url = action === 'ack' ? `/api/v1/nste/cases/${d.case.case_id}/ack` : `/api/v1/nste/cases/${d.case.case_id}/status`;
            const res = await axios.post(url, action === 'ack' ? {} : { action, note }, { headers: authHeaders() });
            Swal.fire({ icon: 'success', title: res.data?.message ?? 'บันทึกแล้ว', timer: 1500, showConfirmButton: false });
            changed();
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'ไม่สำเร็จ', text: errMsg(e) });
        }
    };

    const c = d?.case, h = d?.his;
    const isOpen = c?.status === 'open';
    const doneCount = d ? STEP_CODES.filter(k => d.steps[k]?.status === 'done').length : 0;

    const title = (
        <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white"><PiHeartbeatBold className="h-6 w-6" /></div>
            <div className="min-w-0">
                <div className="text-[11px] font-normal text-white/70">NSTE-CARE{c ? ` · เคส #${c.case_id}` : ''}</div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-bold leading-snug text-white">{h?.patient.name || (c ? `HN ${c.hn}` : 'กำลังโหลด…')}</span>
                    {c && <Tag color={CASE_STATUS[c.status].color} className="m-0!">{CASE_STATUS[c.status].label}</Tag>}
                </div>
                {c && (
                    <div className="flex flex-wrap gap-x-3 text-xs font-normal text-white/80 tabular-nums">
                        <span>HN {c.hn}</span>
                        <span className="hidden sm:inline">VN {c.vn}</span>
                        {(c.an ?? h?.visit.an) && <span>AN {c.an ?? h?.visit.an}</span>}
                        {h && <span>{[h.patient.sex, h.patient.age_y !== null ? `${h.patient.age_y} ปี` : null].filter(Boolean).join(' ')}</span>}
                        <span>{c.entry_point} มาถึง {thDT(c.arrive_at)}</span>
                        {c.initial_icd10 && <span className="hidden sm:inline">ICD-10 {icd(c.initial_icd10)}</span>}
                    </div>
                )}
            </div>
        </div>
    );

    /* ปุ่มของ Case Manager: จอกว้างอยู่ขวาของหัว · มือถืออยู่บนสุดของเนื้อหา (หัวแคบเกินจะบีบชื่อผู้ป่วย) */
    const actions = d?.can.cm && c ? (
        <>
            {isOpen && !c.ack_at && (
                <Button type="primary" icon={<PiHandGrabbingBold />} onClick={() => caseAction('ack')} className="bg-amber-500! hover:bg-amber-400! border-none text-amber-950!">รับเคส</Button>
            )}
            {isOpen && <Button icon={<PiCheckCircleBold />} onClick={() => caseAction('close')}>ปิดเคส</Button>}
            {isOpen && <Button danger icon={<PiProhibitBold />} onClick={() => caseAction('cancel')}>ยกเลิก</Button>}
            {!isOpen && <Button icon={<PiArrowCounterClockwiseBold />} onClick={() => caseAction('reopen')}>เปิดเคสอีกครั้ง</Button>}
        </>
    ) : null;
    const extra = actions ? <div className="hidden flex-wrap justify-end gap-2 sm:flex">{actions}</div> : null;

    const navItem = (key: NavKey) => {
        const on = key === active;
        if (key === 'overview') {
            return (
                <button key={key} type="button" onClick={() => setActive(key)} aria-current={on ? 'true' : undefined}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? 'bg-white shadow-sm ring-1 ring-amber-300' : 'hover:bg-white/70'}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-base text-amber-700" aria-hidden><PiGaugeBold /></span>
                    <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${on ? 'font-bold text-amber-800' : 'font-semibold text-gray-800'}`}>ภาพรวมเคส · ตัวชี้วัด</span>
                        <span className="block text-[11px] text-gray-500">เสร็จ {doneCount}/12 ขั้น</span>
                    </span>
                </button>
            );
        }
        if (key === 'consult') {
            const r = d?.consult;
            return (
                <button key={key} type="button" onClick={() => setActive(key)} aria-current={on ? 'true' : undefined}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? 'bg-white shadow-sm ring-1 ring-amber-300' : 'hover:bg-white/70'}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base ${r ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`} aria-hidden><PiStethoscopeBold /></span>
                    <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${on ? 'font-bold text-amber-800' : 'font-semibold text-gray-800'}`}>ให้คำปรึกษา · ผลหัตถการ</span>
                        <span className="block truncate text-[11px] text-gray-500">{r ? `บันทึกแล้ว · ${r.updated_by_name ?? ''} ${thDT(r.updated_at)}` : 'ยังไม่บันทึก · Case Manager'}</span>
                    </span>
                </button>
            );
        }
        const s = d?.steps[key];
        const st = s?.status ?? 'pending';
        return (
            <button key={key} type="button" onClick={() => setActive(key)} aria-current={on ? 'true' : undefined}
                className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? 'bg-white shadow-sm ring-1 ring-amber-300' : 'hover:bg-white/70'}`}>
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                    style={{ background: STATUS_DOT[st] === '#cbd5e1' ? '#94a3b8' : STATUS_DOT[st] }} aria-hidden>{key}</span>
                <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${on ? 'font-bold text-amber-800' : 'font-semibold text-gray-800'}`}>{STEPS[key].title}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px]">
                        <Tag color={STATUS[st].color} className="m-0! px-1.5! text-[11px]! leading-4.5!">{STATUS[st].label}</Tag>
                        {s?.delay_code && <Tag color="orange" className="m-0! px-1.5! text-[11px]! leading-4.5!">{s.delay_code}</Tag>}
                        <span className="truncate text-gray-500">
                            {st === 'pending' ? STEPS[key].who : `${s?.responsible_name ?? ''}${s?.finished_at ? ` · ${thDT(s.finished_at)}` : s?.started_at ? ` · ${thDT(s.started_at)}` : ''}`}
                        </span>
                    </span>
                </span>
            </button>
        );
    };

    const NAV: NavKey[] = ['overview', 'consult', ...STEP_CODES];

    return (
        <Drawer focusable={{ trap: false }}
            title={title}
            extra={extra}
            placement="right"
            size="100vw"
            open={open}
            onClose={onClose}
            destroyOnHidden
            className="[&_.ant-drawer-header]:bg-[#7c2d12]! [&_.ant-drawer-header]:py-2.5! [&_.ant-drawer-close]:text-white! [&_.ant-drawer-close:hover]:bg-white/15!"
            styles={{ body: { padding: 0, display: 'flex', overflow: 'hidden' } }}
        >
            {!d ? (
                <div className="flex-1 p-6">
                    {loading ? <Skeleton active paragraph={{ rows: 10 }} />
                        : <Alert type={loaded.status === 503 ? 'warning' : 'error'} showIcon title="เปิดเคสไม่ได้" description={loaded.error} />}
                </div>
            ) : (
                <>
                    {/* เมนูขั้นตอน */}
                    <aside className="hidden w-80 shrink-0 flex-col border-r border-gray-200 bg-gray-50 lg:flex" aria-label="ขั้นตอน NSTE-CARE">
                        <div className="border-b border-gray-200 px-4 py-3">
                            <div className="flex items-center justify-between text-xs text-gray-500">
                                <span>ความคืบหน้า</span><span className="tabular-nums">{doneCount}/12</span>
                            </div>
                            <div className="mt-1.5 flex gap-0.5" aria-hidden>
                                {STEP_CODES.map(k => <span key={k} className="h-1.5 flex-1 rounded-full" style={{ background: STATUS_DOT[d.steps[k]?.status ?? 'pending'] }} />)}
                            </div>
                            <div className={`mt-2 text-xs ${c!.ack_at ? 'text-gray-500' : 'font-semibold text-red-600'}`}>
                                {c!.ack_at ? `Case Manager: ${c!.ack_by_name} · รับ ${thDT(c!.ack_at)}` : 'รอ Case Manager รับเคส'}
                            </div>
                        </div>
                        <nav className="flex-1 overflow-y-auto p-3">
                            <div className="flex flex-col gap-1">{NAV.map(navItem)}</div>
                        </nav>
                    </aside>

                    <div className="min-w-0 flex-1 overflow-y-auto">
                        {/* มือถือ/แท็บเล็ต: แถบชิป */}
                        <div ref={chipsRef} className="sticky top-0 z-20 flex gap-1.5 overflow-x-auto border-b border-gray-200 bg-white px-3 py-2 lg:hidden" aria-label="ขั้นตอน NSTE-CARE">
                            {NAV.map(k => {
                                const st = k === 'overview' || k === 'consult' ? null : d.steps[k]?.status ?? 'pending';
                                return (
                                    <button key={k} type="button" data-chip={k} onClick={() => setActive(k)}
                                        className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${k === active ? 'border-amber-600 bg-amber-50 font-semibold text-amber-800' : 'border-gray-200 text-gray-600'}`}>
                                        {st && <span className="inline-block h-2 w-2 rounded-full" style={{ background: STATUS_DOT[st] }} aria-hidden />}
                                        {k === 'overview' ? 'ภาพรวม' : k === 'consult' ? 'ให้คำปรึกษา' : k}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mx-auto max-w-7xl p-4 sm:p-6">
                            {actions && <div className="mb-3 flex flex-wrap gap-2 sm:hidden">{actions}</div>}
                            {d.his_error && <Alert type="warning" showIcon className="mb-4" title={d.his_error} />}
                            {c!.status !== 'open' && (
                                <Alert type={c!.status === 'closed' ? 'success' : 'warning'} showIcon className="mb-4"
                                    title={`${CASE_STATUS[c!.status].label} ${thDT(c!.closed_at)} · ${c!.closed_by_name ?? ''}${c!.close_note ? ` · ${c!.close_note}` : ''}`} />
                            )}
                            {active === 'overview' ? (
                                <Overview d={d} onPick={setActive} />
                            ) : active === 'consult' ? (
                                <ConsultRecord key={`consult-${d.consult?.version ?? 0}`} caseId={c!.case_id} row={d.consult} ready={d.consult_ready !== false}
                                    canWrite={!!(d.can.consult ?? d.can.cm) && isOpen} closed={!isOpen} onSaved={changed}
                                    suggest={{
                                        admit_date: h?.admission?.admit_at ?? null,
                                        consult_date: typeof d.steps.F6?.data.sent_at === 'string' ? d.steps.F6.data.sent_at : null,
                                        echo_date: (typeof d.steps.F7?.data.done_date === 'string' ? d.steps.F7.data.done_date : null) ?? h?.echo.find(e => e.done_date)?.done_date ?? null,
                                        refer_at: h?.refers[0]?.refer_at ?? null,
                                        opd_date: h?.appointments[0]?.date ?? null,
                                    }} />
                            ) : (
                                <>
                                    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <span className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-700 text-sm font-bold text-white" aria-hidden>{active}</span>
                                        <div className="min-w-0 flex-1">
                                            <h2 className="m-0 text-lg font-bold leading-tight">{STEPS[active].title} <span className="text-sm font-normal text-gray-500">· {STEPS[active].en}</span></h2>
                                            <div className="text-xs text-gray-500">ผู้บันทึก: {STEPS[active].who}</div>
                                        </div>
                                        <StepNav active={active} onPick={setActive} />
                                    </div>
                                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
                                        <div className="min-w-0 xl:col-span-2"><HisBlock code={active} d={d} /></div>
                                        <div className="min-w-0 xl:col-span-3">
                                            {d.steps[active] ? (
                                                <StepForm key={`${active}-${d.steps[active].version}`} caseId={c!.case_id} code={active} s={d.steps[active]}
                                                    canWrite={!!d.can.steps[active] && isOpen} closed={!isOpen} onSaved={changed} />
                                            ) : <Alert type="warning" showIcon title="ไม่พบข้อมูลขั้นนี้" />}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </>
            )}
        </Drawer>
    );
}

/** ปุ่มขั้นก่อน/ถัดไป */
function StepNav({ active, onPick }: { active: StepCode; onPick: (k: NavKey) => void }) {
    const i = STEP_CODES.indexOf(active);
    return (
        <div className="flex gap-1">
            <Button size="small" icon={<PiCaretLeftBold />} disabled={i <= 0} onClick={() => onPick(STEP_CODES[i - 1])} aria-label="ขั้นก่อนหน้า" />
            <Button size="small" icon={<PiCaretRightBold />} disabled={i >= STEP_CODES.length - 1} onClick={() => onPick(STEP_CODES[i + 1])} aria-label="ขั้นถัดไป" />
        </div>
    );
}

/** ภาพรวม: ตัวชี้วัด + ตารางสถานะทุกขั้น */
function Overview({ d, onPick }: { d: CaseData; onPick: (k: NavKey) => void }) {
    const c = d.case;
    return (
        <div className="space-y-4">
            <div>
                <h2 className="m-0 mb-3 text-lg font-bold">ภาพรวมเคส · ตัวชี้วัด</h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                    <KpiBox label="Door-to-ECG" unit="นาที" k={d.kpis.door_to_ecg_min} cmp="≤" />
                    <KpiBox label="Door-to-Trop result" unit="นาที" k={d.kpis.door_to_trop_min} cmp="≤" />
                    <KpiBox label="Alert-to-Acknowledge" unit="นาที" k={d.kpis.alert_to_ack_min} cmp="≤" />
                    <KpiBox label="รอ Echo" unit="วัน" k={d.kpis.echo_wait_days} cmp="≤" />
                    <KpiBox label="Dx-to-CAG" unit="ชม." k={d.kpis.dx_to_cag_hours} cmp="≤" />
                    <KpiBox label="วันนอน (LOS)" unit="วัน" k={d.kpis.los_days} cmp="≤" />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-gray-500">Adherence:</span>
                    <Adh ok={d.kpis.adherence.troponin_serial} label="Troponin ครบ (≥ 2 ครั้ง)" />
                    <Adh ok={d.kpis.adherence.dapt} label="ได้ DAPT" />
                    <Adh ok={d.kpis.adherence.cag_on_time} label="CAG ตามกำหนด" />
                </div>
            </div>
            <Section title="เส้นทางของเคส">
                <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                    <KV k="มาถึง" v={`${c.entry_point} · ${thDT(c.arrive_at)}`} />
                    <KV k="เปิดเคส (แจ้งเตือน)" v={`${thDT(c.opened_at)} · ${c.opened_by_name ?? ''}`} />
                    <KV k="Case Manager รับเคส" v={c.ack_at ? `${thDT(c.ack_at)} · ${c.ack_by_name ?? ''}` : 'ยังไม่รับ'} />
                    <KV k="ICD-10 แรกรับ" v={icd(c.initial_icd10)} />
                </div>
            </Section>
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
                <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-left text-xs text-gray-500 dark:bg-[#141414]">
                        <tr><th className="px-3 py-2">ขั้น</th><th className="px-3 py-2">สถานะ</th><th className="px-3 py-2">เริ่ม</th><th className="px-3 py-2">เสร็จ</th><th className="px-3 py-2">ผู้รับผิดชอบ</th><th className="px-3 py-2">รหัสล่าช้า</th></tr>
                    </thead>
                    <tbody>
                        {STEP_CODES.map(k => {
                            const s = d.steps[k];
                            const st = s?.status ?? 'pending';
                            return (
                                <tr key={k} onClick={() => onPick(k)} className="cursor-pointer border-t border-gray-100 hover:bg-amber-50/60 dark:border-gray-800">
                                    <td className="px-3 py-2"><b>{k}</b> {STEPS[k].title}</td>
                                    <td className="px-3 py-2"><Tag color={STATUS[st].color} className="m-0!">{STATUS[st].label}</Tag></td>
                                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{thDT(s?.started_at)}</td>
                                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{thDT(s?.finished_at)}</td>
                                    <td className="px-3 py-2">{st === 'pending' ? <span className="text-gray-400">{STEPS[k].who}</span> : s?.responsible_name}</td>
                                    <td className="px-3 py-2">{s?.delay_code ? <Tooltip title={`${DELAY_CODES[s.delay_code] ?? ''}${s.delay_note ? ` · ${s.delay_note}` : ''}`}><Tag color="orange" className="m-0!">{s.delay_code}</Tag></Tooltip> : '-'}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/* ---------- ส่วนประกอบ ---------- */

function KpiBox({ label, unit, k, cmp }: { label: string; unit: string; k: Kpi; cmp: string }) {
    const over = k.value !== null && k.target !== null && k.value > k.target;
    const ok = k.value !== null && k.target !== null && k.value <= k.target;
    return (
        <div className={`rounded-xl border p-3 ${over ? 'border-red-200 bg-red-50' : ok ? 'border-green-200 bg-green-50' : 'border-gray-200'}`}>
            <div className="text-xs text-gray-500">{label}</div>
            {k.value === null
                ? <div className="text-xs text-gray-400 mt-1 leading-snug">{k.missing ?? '-'}</div>
                : <div className={`text-xl font-bold tabular-nums mt-0.5 ${over ? 'text-red-600' : ok ? 'text-green-700' : ''}`}>
                    {k.value.toLocaleString('th-TH')} <span className="text-xs font-normal text-gray-500">{unit}</span>
                </div>}
            {k.target !== null && <div className="text-[11px] text-gray-400">เป้าหมาย {cmp} {k.target} {unit}</div>}
        </div>
    );
}

function Adh({ ok, label }: { ok: boolean | null; label: string }) {
    if (ok === null) return <Tag className="m-0!">{label}: ยังประเมินไม่ได้</Tag>;
    return <Tag color={ok ? 'green' : 'red'} className="m-0!">{ok ? '✓' : '✗'} {label}</Tag>;
}

const Empty = ({ text }: { text: string }) => <div className="text-sm text-gray-400">{text}</div>;

/** ข้อมูลจาก HIS ของแต่ละขั้น (อ่านอย่างเดียว) */
function HisBlock({ code, d }: { code: StepCode; d: CaseData }) {
    const h = d.his;
    if (!h) return <Section title="ข้อมูลจาก HIS"><Empty text={d.his_error ?? 'ไม่มีข้อมูลจาก HIS'} /></Section>;
    const f2 = d.steps.F2?.data ?? {};
    switch (code) {
        case 'F1':
            return (
                <Section title="ลงทะเบียนอัตโนมัติจาก HIS">
                    <KV k="จุดรับ" v={`${d.case.entry_point}${h.visit.clinic ? ` · ${h.visit.clinic}` : ''}`} />
                    <KV k="เวลามาถึง" v={thDT(h.visit.arrive_at)} />
                    <KV k="สิทธิการรักษา" v={h.patient.pttype} />
                    <KV k="เหตุที่เปิดเคส" v={{ troponin: 'สั่ง hs Troponin I', icd: 'รหัส ICD-10', manual: 'เปิดเอง' }[d.case.trigger_source] ?? d.case.trigger_source} />
                    <KV k="เวลาแจ้งเตือน (เปิดเคส)" v={thDT(d.case.opened_at)} />
                </Section>
            );
        case 'F2': {
            const v = h.vitals;
            return (
                <Section title="สัญญาณชีพแรกรับ (OPD screen) · ไต">
                    <KV k="BP" v={v.bps ? <VitalValue kind="sbp" value={v.bps} dbp={v.bpd} text={`${v.bps}/${v.bpd ?? '-'} mmHg`} /> : null} />
                    <KV k="HR" v={v.pulse ? <VitalValue kind="hr" value={v.pulse} text={`${v.pulse} /นาที`} /> : null} />
                    <KV k="RR" v={v.rr ? <VitalValue kind="rr" value={v.rr} text={`${v.rr} /นาที`} /> : null} />
                    <KV k="SpO₂" v={v.o2sat ? <VitalValue kind="spo2" value={v.o2sat} text={`${v.o2sat}%`} /> : null} />
                    <KV k="อุณหภูมิ" v={v.temperature ? <VitalValue kind="temp" value={v.temperature} text={`${v.temperature} °C`} /> : null} />
                    <KV k="Creatinine" v={h.renal.creatinine ? `${h.renal.creatinine.value} (${thDT(h.renal.creatinine.date)})` : null} />
                    <KV k="eGFR" v={h.renal.egfr ? <VitalValue kind="egfr" value={h.renal.egfr.value} text={`${h.renal.egfr.value} (${thDT(h.renal.egfr.date)})`} /> : null} />
                    {v.cc && <div className="text-sm mt-2"><span className="text-gray-500">CC:</span> {v.cc}</div>}
                    <div className="mt-2"><VitalLegend /></div>
                    <div className="text-[11px] text-gray-400 mt-1">HIS ไม่มีเวลาทำ ECG จริงและผลอ่าน ECG — กรอกในแบบบันทึก</div>
                </Section>
            );
        }
        case 'F3':
            return (
                <Section title="hs Troponin I จาก HIS (ตั้งแต่วันมาถึงจำหน่าย)">
                    {h.troponin.length === 0 ? <Empty text="ยังไม่มีการสั่ง Troponin" /> : <TropTable rows={h.troponin} />}
                </Section>
            );
        case 'F4':
            return (
                <Section title="ยาที่สั่งใน HIS (เวลาสั่งครั้งแรก)">
                    {(['aspirin', 'p2y12', 'anticoag'] as const).map(k => {
                        const m = h.meds[k];
                        return (
                            <div key={k} className="py-1 border-b border-gray-100 dark:border-gray-800 last:border-0">
                                <div className="flex justify-between gap-2 text-sm">
                                    <span className="font-medium">{MED_CLASS[k]}</span>
                                    {m?.first_at ? <span className="text-green-700 tabular-nums">{thDT(m.first_at)}</span> : <span className="text-red-600">ไม่พบการสั่ง</span>}
                                </div>
                                {m?.names.length ? <div className="text-xs text-gray-500">{m.names.join(', ')}</div> : null}
                            </div>
                        );
                    })}
                    <div className="text-[11px] text-gray-400 mt-2">เป็นเวลาสั่งยา ไม่ใช่เวลาให้ยา · ไม่ได้ให้ ระบุเหตุผลในแบบบันทึก</div>
                </Section>
            );
        case 'F5':
            return (
                <Section title="ข้อมูลประกอบ GRACE / HEART">
                    <KV k="อายุ" v={h.patient.age_y !== null ? `${h.patient.age_y} ปี` : null} />
                    <KV k="HR" v={<VitalValue kind="hr" value={h.vitals.pulse} />} />
                    <KV k="SBP" v={<VitalValue kind="sbp" value={h.vitals.bps} />} />
                    <KV k="Creatinine" v={h.renal.creatinine?.value} />
                    <KV k="Killip (F2)" v={labelOf('killip', f2.killip) || null} />
                    <KV k="ECG (F2)" v={labelOf('ecg_result', f2.ecg_result) || null} />
                    <KV k="Cardiac arrest (F2)" v={f2.cardiac_arrest === true ? 'มี' : f2.cardiac_arrest === false ? 'ไม่มี' : null} />
                    <KV k="Troponin สูงสุด" v={h.troponin.reduce<number | null>((m, t) => (t.value_num !== null && (m === null || t.value_num > m) ? t.value_num : m), null)} />
                </Section>
            );
        case 'F7':
            return (
                <Section title="Echo จาก HIS (Echo-Transthoracic)">
                    {h.echo.length === 0 ? <Empty text="ไม่พบการสั่ง Echo ใน HIS — ถ้าทำที่อื่นให้กรอกวันที่ในแบบบันทึก" /> : h.echo.map((e, i) => (
                        <div key={i} className="text-sm py-1">
                            <div>ส่ง {thDT(e.requested_at)} → ตรวจ {thDT(e.done_date)}</div>
                            {e.wait_days !== null && <Tag color={e.wait_days > 5 ? 'red' : 'green'}>รอ {e.wait_days} วัน (เกณฑ์ ≤ 5)</Tag>}
                        </div>
                    ))}
                    <div className="text-[11px] text-gray-400 mt-2">LVEF / RWMA เป็นข้อความในรายงาน — กรอกในแบบบันทึก</div>
                </Section>
            );
        case 'F9':
            return <Section title="CAG"><Empty text="HIS ไม่มีข้อมูล CAG (ทำที่โรงพยาบาลอื่น) — กรอกในแบบบันทึก" /></Section>;
        case 'F10':
            return (
                <Section title="การนอนโรงพยาบาล / Refer จาก HIS">
                    {h.admission ? <>
                        <KV k="Admit" v={`${thDT(h.admission.admit_at)}${h.admission.ward ? ` · ${h.admission.ward}` : ''}`} />
                        <KV k="จำหน่าย" v={h.admission.discharge_at ? thDT(h.admission.discharge_at) : 'ยังไม่จำหน่าย'} />
                        <KV k="สถานะ / วิธีจำหน่าย" v={[h.admission.dchstts, h.admission.dchtype].filter(Boolean).join(' · ') || null} />
                        <KV k="LOS" v={h.admission.los_days !== null ? `${h.admission.los_days} วัน` : null} />
                    </> : <Empty text="ไม่ได้นอนโรงพยาบาล" />}
                    {h.refers.map((r, i) => (
                        <div key={i} className="text-sm mt-2 border-t border-gray-100 dark:border-gray-800 pt-2">
                            <b>Refer</b> {thDT(r.refer_at)} → {r.hospital ?? '-'}{r.cause ? <span className="text-gray-500"> · {r.cause}</span> : null}
                        </div>
                    ))}
                </Section>
            );
        case 'F11':
            return (
                <Section title="ยากลับบ้าน (สั่งในวันจำหน่าย) · นัดหมาย">
                    {(['aspirin', 'p2y12', 'statin', 'beta_blocker', 'acei_arb'] as const).map(k => (
                        <div key={k} className="flex justify-between text-sm py-0.5">
                            <span>{MED_CLASS[k]}</span>
                            {h.meds[k]?.at_discharge ? <span className="text-green-700">✓ ได้รับ</span> : <span className="text-gray-400">ไม่พบ</span>}
                        </div>
                    ))}
                    <div className="text-xs font-semibold text-gray-500 mt-3 mb-1">นัดหมาย</div>
                    {h.appointments.length === 0 ? <Empty text="ไม่พบนัดหมาย" /> : h.appointments.map((a, i) => (
                        <div key={i} className="text-sm">{thDT(a.date)}{a.time ? ` ${a.time}` : ''} · {a.clinic ?? '-'}{a.cause ? <span className="text-gray-500"> · {a.cause}</span> : null}</div>
                    ))}
                </Section>
            );
        case 'F12': {
            const f = h.follow_up;
            return (
                <Section title={`ติดตาม 30 วัน (${thDT(f.window.from)} – ${thDT(f.window.to)})${f.window.complete ? '' : ' · ยังไม่ครบ 30 วัน'}`}>
                    <KV k="มาโรงพยาบาล" v={`${f.visits.length} ครั้ง (ER ${f.visits.filter(v => v.er).length} · ตามนัด ${f.visits.filter(v => v.appointed).length})`} />
                    <KV k="Readmit" v={f.readmits.length ? f.readmits.map(r => `${thDT(r.date)} ${r.ward ?? ''}`).join(', ') : 'ไม่มี'} />
                    <KV k="เสียชีวิต" v={f.death ? `${thDT(f.death.date)}${f.death.within_30d ? ' (ภายใน 30 วัน)' : ''}` : 'ไม่มีข้อมูล'} />
                    {f.visits.length > 0 && (
                        <div className="mt-2 text-xs text-gray-500 space-y-0.5">
                            {f.visits.map((v, i) => <div key={i}>{thDT(v.date)} · {v.clinic ?? '-'}{v.er ? ' · ER' : ''}{v.icd10.length ? ` · ${v.icd10.map(icd).join(', ')}` : ''}</div>)}
                        </div>
                    )}
                    <div className="text-xs font-semibold text-gray-500 mt-3 mb-1">วินิจฉัยใน HIS (ใช้ยืนยัน Final Dx)</div>
                    {[...h.diagnoses.opd, ...h.diagnoses.ipd].length === 0 ? <Empty text="ยังไม่ลงรหัส" /> : (
                        [...h.diagnoses.ipd.map(x => ({ ...x, src: 'IPD' })), ...h.diagnoses.opd.map(x => ({ ...x, src: 'OPD' }))].map((x, i) => (
                            <div key={i} className="text-sm"><Tag className="m-0! mr-1!">{x.src}</Tag><b>{icd(x.icd10)}</b> <span className="text-gray-500">{x.name}</span></div>
                        ))
                    )}
                </Section>
            );
        }
        default:
            return <Section title="ข้อมูลจาก HIS"><Empty text="ขั้นนี้บันทึกโดย Case Manager (ไม่มีข้อมูลใน HIS)" /></Section>;
    }
}

/** แบบบันทึกของขั้น: 5 องค์ประกอบร่วม + ช่องเฉพาะขั้น */
function StepForm({ caseId, code, s, canWrite, closed, onSaved }: {
    caseId: number; code: StepCode; s: StepRow; canWrite: boolean; closed: boolean; onSaved: () => void;
}) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const delay = Form.useWatch('delay_code', form);

    const initial = useMemo(() => {
        const data: Record<string, unknown> = {};
        for (const f of FIELDS[code]) {
            const v = s.data[f.key];
            data[f.key] = (f.type === 'datetime' || f.type === 'date') ? toDj(v) : v;
        }
        return { status: s.status, started_at: toDj(s.started_at), finished_at: toDj(s.finished_at), delay_code: s.delay_code ?? undefined, delay_note: s.delay_note ?? '', data };
    }, [code, s]);

    const save = async () => {
        let v;
        try { v = await form.validateFields(); } catch { return; }
        const data: Record<string, unknown> = {};
        for (const f of FIELDS[code]) {
            const x = v.data?.[f.key];
            if (x === undefined || x === null || x === '') continue;
            if (f.type === 'datetime') data[f.key] = (x as dayjs.Dayjs).format('YYYY-MM-DD HH:mm');
            else if (f.type === 'date') data[f.key] = (x as dayjs.Dayjs).format('YYYY-MM-DD');
            else if (f.type === 'multi' && Array.isArray(x) && x.length === 0) continue;
            else data[f.key] = x;
        }
        setSaving(true);
        try {
            const res = await axios.put(`/api/v1/nste/cases/${caseId}/steps/${code}`, {
                status: v.status,
                started_at: v.started_at ? v.started_at.format('YYYY-MM-DD HH:mm') : null,
                finished_at: v.finished_at ? v.finished_at.format('YYYY-MM-DD HH:mm') : null,
                delay_code: v.delay_code ?? null,
                delay_note: v.delay_note?.trim() || null,
                data, version: s.version,
            }, { headers: authHeaders() });
            Swal.fire({ icon: 'success', title: res.data?.message ?? 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
            onSaved();
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: errMsg(e) });
        } finally {
            setSaving(false);
        }
    };

    const future = (x: dayjs.Dayjs) => x.isAfter(dayjs());

    return (
        <Form form={form} layout="vertical" initialValues={initial} disabled={!canWrite} size="middle">
            {!canWrite && (
                <Alert type="info" showIcon className="mb-3"
                    title={closed ? 'เคสปิดแล้ว — Case Manager เปิดเคสอีกครั้งก่อนแก้ไข' : 'ขั้นนี้บันทึกโดย Case Manager · ดูได้อย่างเดียว'} />
            )}
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 mb-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-3">
                    <Form.Item label="สถานะ" name="status" className="md:col-span-3 mb-3!">
                        <Radio.Group optionType="button" buttonStyle="solid"
                            options={(Object.keys(STATUS) as StepStatus[]).map(k => ({ value: k, label: STATUS[k].label }))} />
                    </Form.Item>
                    <Form.Item label="เวลาเริ่ม" name="started_at" className="mb-3!" extra="ว่างไว้ = ใช้เวลาที่กดกำลังทำ">
                        <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" placeholder="เลือกวันเวลา" className="w-full" disabledDate={future} />
                    </Form.Item>
                    <Form.Item label="เวลาเสร็จ" name="finished_at" className="mb-3!" extra="ว่างไว้ = ใช้เวลาที่กดเสร็จ">
                        <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" placeholder="เลือกวันเวลา" className="w-full" disabledDate={future} />
                    </Form.Item>
                    <Form.Item label="รหัสสาเหตุความล่าช้า" name="delay_code" className="mb-3!">
                        <Select allowClear placeholder="ไม่ล่าช้า" options={Object.entries(DELAY_CODES).map(([k, t]) => ({ value: k, label: `${k} ${t}` }))} />
                    </Form.Item>
                    <Form.Item label="รายละเอียดความล่าช้า / เหตุผลที่ยกเลิก" name="delay_note" className="md:col-span-3 mb-0!"
                        rules={[{ validator: (_, x) => (delay === 'D99' && !String(x ?? '').trim() ? Promise.reject(new Error('D99 ต้องระบุสาเหตุ')) : Promise.resolve()) }]}>
                        <Input maxLength={300} placeholder={delay ? 'ระบุรายละเอียด' : 'ถ้ามี'} />
                    </Form.Item>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3">
                {FIELDS[code].map(f => <FieldInput key={f.key} f={f} />)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                <Text type="secondary" className="text-xs">
                    {s.updated_at && s.status !== 'pending' ? `แก้ไขล่าสุด ${thDT(s.updated_at)} · ${s.updated_by_name ?? ''}` : ''}
                </Text>
                {canWrite && (
                    <Button type="primary" icon={<PiFloppyDiskBold />} loading={saving} onClick={save} className="bg-amber-700! hover:bg-amber-800! border-none">
                        บันทึก {code}
                    </Button>
                )}
            </div>
        </Form>
    );
}

function FieldInput({ f }: { f: FieldSpec }) {
    const name = ['data', f.key];
    const wide = ('wide' in f && f.wide) ? 'md:col-span-2' : '';
    const hint = 'hint' in f ? f.hint : undefined;
    switch (f.type) {
        case 'enum':
            return (
                <Form.Item label={f.label} name={name} className={wide}>
                    <Select allowClear placeholder="เลือก" options={optionList(f.opt ?? f.key)} />
                </Form.Item>
            );
        case 'multi':
            return (
                <Form.Item label={f.label} name={name} className={wide}>
                    <Checkbox.Group options={optionList(f.opt ?? f.key)} className="flex flex-wrap gap-y-1" />
                </Form.Item>
            );
        case 'int':
            return (
                <Form.Item label={f.label} name={name}>
                    <InputNumber min={f.min} max={f.max} precision={0} className="w-full!" suffix={f.suffix} />
                </Form.Item>
            );
        case 'datetime':
            return (
                <Form.Item label={f.label} name={name} extra={hint}>
                    <DatePicker showTime={{ format: 'HH:mm' }} format="DD/MM/BBBB HH:mm" placeholder="เลือกวันเวลา" className="w-full" disabledDate={x => x.isAfter(dayjs())} />
                </Form.Item>
            );
        case 'date':
            return (
                <Form.Item label={f.label} name={name} extra={hint}>
                    <DatePicker format="DD/MM/BBBB" placeholder="เลือกวันที่" className="w-full" />
                </Form.Item>
            );
        case 'text':
            return <Form.Item label={f.label} name={name} className={wide}><Input maxLength={f.max} /></Form.Item>;
        case 'textarea':
            return <Form.Item label={f.label} name={name} className={wide}><Input.TextArea maxLength={f.max} autoSize={{ minRows: 2, maxRows: 6 }} showCount /></Form.Item>;
        case 'bool':
            return <Form.Item label={f.label} name={name} valuePropName="checked"><Switch checkedChildren="มี" unCheckedChildren="ไม่มี" /></Form.Item>;
    }
}
