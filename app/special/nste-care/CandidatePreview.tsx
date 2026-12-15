'use client';

import React, { useEffect, useState } from 'react';
import { Drawer, Button, Tag, Alert, Skeleton, Grid } from 'antd';
import axios from 'axios';
import { PiPlusBold, PiArrowRightBold, PiHeartbeatBold } from 'react-icons/pi';
import { MED_CLASS } from './steps';
import { Section, KV, TropTable, TropValue, VitalValue, VitalLegend, thDT, type Trop } from './his-ui';

/**
 * ดูรายละเอียดจาก HIS ของผู้ป่วยที่ระบบเสนอ "ก่อน" ตัดสินใจเปิดเคส — เต็มจอ จัดเป็นแถวหลายคอลัมน์
 * อ่านอย่างเดียว ไม่สร้างเคส — เปิดเคสจากปุ่มมุมขวาบนเมื่อดูแล้วเข้าเกณฑ์จริง
 */

interface Med { first_at: string | null; names: string[]; at_discharge: boolean; orders: number }
interface Preview {
    visit: { vn: string; hn: string; an: string | null; visit_date: string; arrive_at: string | null; entry_point: 'ER' | 'OPD'; initial_icd10: string | null; trigger: string };
    case_id: number | null;
    his: {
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
    };
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';
const icd = (c: string | null) => (c ? (c.length > 3 ? `${c.slice(0, 3)}.${c.slice(3)}` : c) : '-');
const RANK = { very_high: 3, high: 2, normal: 1 } as const;
const MED_KEYS = ['aspirin', 'p2y12', 'anticoag', 'statin', 'beta_blocker', 'acei_arb'] as const;
const TRIGGER: Record<string, string> = { troponin: 'สั่ง hs Troponin I', icd: 'รหัส ICD-10', manual: '-' };

/** การ์ดตัวเลขสรุปแถวบน */
function Tile({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
    return (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 min-w-0">
            <div className="text-xs font-bold text-gray-700 mb-1 truncate">{label}</div>
            <div className="text-lg font-bold tabular-nums leading-tight">{children}</div>
            {sub && <div className="text-[11px] text-gray-500 mt-1 truncate">{sub}</div>}
        </div>
    );
}

export default function CandidatePreview({ vn, onClose, onOpenCase, onGoCase, opening }: {
    vn: string | null;
    onClose: () => void;
    onOpenCase: (vn: string) => void;
    onGoCase: (caseId: number) => void;
    opening: boolean;
}) {
    const screens = Grid.useBreakpoint();
    const [state, setState] = useState<{ vn: string | null; data: Preview | null; error: string | null }>({ vn: null, data: null, error: null });
    const loading = !!vn && state.vn !== vn;

    useEffect(() => {
        if (!vn) return;
        let alive = true;
        axios.get(`/api/v1/nste/candidates/${encodeURIComponent(vn)}`, { headers: authHeaders() })
            .then(res => { if (alive) setState({ vn, data: res.data?.data ?? null, error: null }); })
            .catch(e => { if (alive) setState({ vn, data: null, error: errMsg(e) }); });
        return () => { alive = false; };
    }, [vn]);

    const d = state.vn === vn ? state.data : null;
    const h = d?.his;
    /* ค่าที่ผิดปกติที่สุด (ใช้สรุปด้านบน) */
    const worst = h?.troponin.reduce<Trop | null>((w, t) => {
        if (!t.flag) return w;
        if (!w?.flag) return t;
        return RANK[t.flag] > RANK[w.flag] || (RANK[t.flag] === RANK[w.flag] && (t.value_num ?? 0) > (w.value_num ?? 0)) ? t : w;
    }, null);
    const maxDelta = h?.troponin.reduce<number | null>((m, t) => (t.delta_pct !== null && (m === null || Math.abs(t.delta_pct) > Math.abs(m)) ? t.delta_pct : m), null) ?? null;
    const lastTrop = h?.troponin.length ? h.troponin[h.troponin.length - 1] : null;
    const dx = h ? [...h.diagnoses.ipd.map(x => ({ ...x, src: 'IPD' })), ...h.diagnoses.opd.map(x => ({ ...x, src: 'OPD' }))] : [];
    const medGiven = h ? MED_KEYS.filter(k => h.meds[k]?.first_at).length : 0;
    const v = h?.vitals ?? {};

    const action = d && (d.case_id
        ? <Button icon={<PiArrowRightBold />} onClick={() => onGoCase(d.case_id!)}>ไปที่เคส #{d.case_id}</Button>
        : <Button type="primary" icon={<PiPlusBold />} loading={opening} onClick={() => onOpenCase(d.visit.vn)}
            className="bg-amber-700! hover:bg-amber-800! border-none">เปิดเคส NSTE-CARE</Button>);

    return (
        <Drawer focusable={{ trap: false }}
            open={!!vn} onClose={onClose} placement="right" size="100vw"
            styles={{ body: { padding: screens.md ? 20 : 12 } }}
            title={h ? (
                <div className="flex items-center gap-3 min-w-0">
                    <div className="bg-amber-700 p-2 rounded-lg shrink-0 hidden sm:block"><PiHeartbeatBold className="w-5 h-5 text-white" /></div>
                    <div className="leading-tight min-w-0">
                        <div className="text-[11px] font-normal text-gray-500">รายละเอียดก่อนเปิดเคส · ข้อมูลจาก HIS อ่านอย่างเดียว</div>
                        <div className="font-semibold truncate">{h.patient.name || '-'}</div>
                        <div className="text-xs font-normal text-gray-500 tabular-nums">
                            {[h.patient.sex, h.patient.age_y !== null ? `${h.patient.age_y} ปี` : null, `HN ${d?.visit.hn}`, screens.md ? `VN ${d?.visit.vn}` : null, d?.visit.an ? `AN ${d.visit.an}` : null].filter(Boolean).join(' · ')}
                        </div>
                    </div>
                </div>
            ) : 'รายละเอียดก่อนเปิดเคส'}
            extra={screens.sm ? action : null}
            footer={!screens.sm && action ? <div className="flex justify-end">{action}</div> : null}
        >
            {loading ? <Skeleton active paragraph={{ rows: 12 }} /> : state.error ? (
                <Alert type="error" showIcon title="โหลดรายละเอียดไม่สำเร็จ" description={state.error} />
            ) : d && h ? (
                <div className="space-y-4">
                    {/* แถว 0: ข้อมูล visit */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <Tag color={d.visit.entry_point === 'ER' ? 'red' : 'blue'} className="m-0!">{d.visit.entry_point}</Tag>
                        <span>มาถึง <b className="tabular-nums">{thDT(h.visit.arrive_at ?? d.visit.arrive_at)}</b></span>
                        {h.visit.clinic && <span className="text-gray-500">{h.visit.clinic}</span>}
                        {h.patient.pttype && <span className="text-gray-500">สิทธิ {h.patient.pttype}</span>}
                        <span className="text-gray-500">เหตุที่เสนอ: {TRIGGER[d.visit.trigger] ?? d.visit.trigger}{d.visit.initial_icd10 ? ` · ${icd(d.visit.initial_icd10)}` : ''}</span>
                        {d.case_id && <Tag color="green" className="m-0!">เปิดเคสแล้ว #{d.case_id}</Tag>}
                    </div>

                    {/* แถว 1: ตัวเลขสรุป */}
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                        <Tile label="hs Troponin I สูงสุด" sub={worst?.ref_upper != null ? `เกณฑ์ปกติ < ${worst.ref_upper} ng/L` : undefined}>
                            {worst ? <TropValue value={worst.value} flag={worst.flag} refUpper={worst.ref_upper} compact={!screens.sm} />
                                : <span className="text-sm font-normal text-gray-400">{h.troponin.length ? 'ไม่มีเกณฑ์เทียบ' : 'ยังไม่สั่ง'}</span>}
                        </Tile>
                        <Tile label="ตรวจ Troponin" sub={lastTrop ? `ล่าสุด ${thDT(lastTrop.order_at)}` : undefined}>
                            {h.troponin.length} <span className="text-sm font-normal text-gray-500">ครั้ง</span>
                        </Tile>
                        <Tile label="Δ% สูงสุด (เทียบครั้งแรก)" sub={h.troponin.length < 2 ? 'ต้องตรวจซ้ำ ≥ 2 ครั้ง' : undefined}>
                            {maxDelta === null ? <span className="text-gray-400">-</span>
                                : <span style={Math.abs(maxDelta) >= 20 ? { color: '#b91c1c' } : undefined}>{maxDelta > 0 ? '+' : ''}{maxDelta}%</span>}
                        </Tile>
                        <Tile label="BP · HR แรกรับ" sub={v.o2sat || v.rr ? <span className="inline-flex flex-wrap gap-1 items-center">SpO₂ <VitalValue kind="spo2" value={v.o2sat} text={v.o2sat ? `${v.o2sat}%` : undefined} compact /> · RR <VitalValue kind="rr" value={v.rr} compact /></span> : undefined}>
                            <span className="inline-flex flex-wrap items-center gap-1">
                                <VitalValue kind="sbp" value={v.bps} dbp={v.bpd} text={v.bps ? `${v.bps}/${v.bpd ?? '-'}` : undefined} compact={!screens.sm} />
                                <span className="text-sm font-normal text-gray-500">·</span>
                                <span className="text-base"><VitalValue kind="hr" value={v.pulse} compact={!screens.sm} /></span>
                            </span>
                        </Tile>
                        <Tile label="eGFR · Creatinine" sub={h.renal.egfr?.date ? `ผล ${thDT(h.renal.egfr.date)}` : undefined}>
                            <VitalValue kind="egfr" value={h.renal.egfr?.value} compact={!screens.sm} /> <span className="text-sm font-normal text-gray-500">· {h.renal.creatinine?.value ?? '-'}</span>
                        </Tile>
                        <Tile label="ยาที่เกี่ยวข้องที่สั่งแล้ว" sub="Aspirin · P2Y12 · Anticoag · Statin · BB · ACEI/ARB">
                            {medGiven} <span className="text-sm font-normal text-gray-500">/ {MED_KEYS.length} กลุ่ม</span>
                        </Tile>
                    </div>

                    {/* แถว 2: Troponin (กว้าง) · สัญญาณชีพ */}
                    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
                        <div className="xl:col-span-2">
                            <Section fill title="hs Troponin I ทุกครั้ง (ตั้งแต่วันมาถึงจำหน่าย)">
                                {h.troponin.length === 0 ? <div className="text-sm text-gray-400">ยังไม่มีการสั่ง Troponin</div> : <TropTable rows={h.troponin} />}
                            </Section>
                        </div>
                        <Section fill title="สัญญาณชีพแรกรับ (OPD screen) · ไต">
                            <KV k="BP" v={v.bps ? <VitalValue kind="sbp" value={v.bps} dbp={v.bpd} text={`${v.bps}/${v.bpd ?? '-'} mmHg`} /> : null} />
                            <KV k="HR" v={v.pulse ? <VitalValue kind="hr" value={v.pulse} text={`${v.pulse} /นาที`} /> : null} />
                            <KV k="RR" v={v.rr ? <VitalValue kind="rr" value={v.rr} text={`${v.rr} /นาที`} /> : null} />
                            <KV k="SpO₂" v={v.o2sat ? <VitalValue kind="spo2" value={v.o2sat} text={`${v.o2sat}%`} /> : null} />
                            <KV k="อุณหภูมิ" v={v.temperature ? <VitalValue kind="temp" value={v.temperature} text={`${v.temperature} °C`} /> : null} />
                            <KV k="น้ำหนัก" v={v.weight ? `${v.weight} กก.` : null} />
                            <KV k="Creatinine" v={h.renal.creatinine ? `${h.renal.creatinine.value} (${thDT(h.renal.creatinine.date)})` : null} />
                            <KV k="eGFR" v={h.renal.egfr ? <VitalValue kind="egfr" value={h.renal.egfr.value} text={`${h.renal.egfr.value} (${thDT(h.renal.egfr.date)})`} /> : null} />
                            {v.cc && <div className="text-sm mt-2 pt-2 border-t border-gray-200 dark:border-gray-700"><span className="text-gray-500">CC:</span> {v.cc}</div>}
                            <div className="mt-2"><VitalLegend /></div>
                        </Section>
                    </div>

                    {/* แถว 3: ยา · วินิจฉัย · การนอน/Echo/นัด */}
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        <Section fill title="ยาที่สั่งใน HIS (เวลาสั่งครั้งแรก)">
                            {MED_KEYS.map(k => {
                                const m = h.meds[k];
                                return (
                                    <div key={k} className="py-1 border-b border-gray-200/70 dark:border-gray-800 last:border-0">
                                        <div className="flex justify-between gap-2 text-sm">
                                            <span className="font-medium">{MED_CLASS[k]}</span>
                                            {m?.first_at ? <span className="tabular-nums">{thDT(m.first_at)}</span> : <span className="text-gray-400">ไม่พบการสั่ง</span>}
                                        </div>
                                        {m?.names.length ? <div className="text-xs text-gray-500">{m.names.join(', ')}{m.orders > 1 ? ` · ${m.orders} ครั้ง` : ''}</div> : null}
                                    </div>
                                );
                            })}
                            <div className="text-[11px] text-gray-400 mt-2">เป็นเวลาสั่งยา ไม่ใช่เวลาให้ยา</div>
                        </Section>

                        <Section fill title="วินิจฉัยใน HIS">
                            {dx.length === 0 ? <div className="text-sm text-gray-400">ยังไม่ลงรหัส (มักลงทีหลัง)</div> : dx.map((x, i) => (
                                <div key={i} className="text-sm py-0.5"><Tag className="m-0! mr-1!">{x.src}</Tag><b>{icd(x.icd10)}</b> <span className="text-gray-500">{x.name}</span></div>
                            ))}
                        </Section>

                        <div className="flex flex-col gap-3 md:col-span-2 xl:col-span-1 [&>*]:flex-1">
                            <Section fill title="การนอนโรงพยาบาล / Refer">
                                {h.admission ? <>
                                    <KV k="Admit" v={`${thDT(h.admission.admit_at)}${h.admission.ward ? ` · ${h.admission.ward}` : ''}`} />
                                    <KV k="จำหน่าย" v={h.admission.discharge_at ? thDT(h.admission.discharge_at) : 'ยังไม่จำหน่าย'} />
                                    <KV k="สถานะ / วิธีจำหน่าย" v={[h.admission.dchstts, h.admission.dchtype].filter(Boolean).join(' · ') || null} />
                                    <KV k="LOS" v={h.admission.los_days !== null ? `${h.admission.los_days} วัน` : null} />
                                </> : <div className="text-sm text-gray-400">ไม่ได้นอนโรงพยาบาล</div>}
                                {h.refers.map((r, i) => (
                                    <div key={i} className="text-sm mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                                        <b>Refer</b> {thDT(r.refer_at)} → {r.hospital ?? '-'}{r.cause ? <span className="text-gray-500"> · {r.cause}</span> : null}
                                    </div>
                                ))}
                            </Section>
                            <Section fill title="Echo · นัดหมาย">
                                {h.echo.length === 0 ? <div className="text-sm text-gray-400">ไม่พบการสั่ง Echo</div> : h.echo.map((e, i) => (
                                    <div key={i} className="text-sm py-0.5">
                                        Echo ส่ง {thDT(e.requested_at)} → ตรวจ {thDT(e.done_date)}
                                        {e.wait_days !== null && <Tag color={e.wait_days > 5 ? 'red' : 'green'} className="ml-1!">รอ {e.wait_days} วัน</Tag>}
                                    </div>
                                ))}
                                <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                                    {h.appointments.length === 0 ? <div className="text-sm text-gray-400">ไม่พบนัดหมาย</div> : h.appointments.map((a, i) => (
                                        <div key={i} className="text-sm py-0.5">นัด {thDT(a.date)}{a.time ? ` ${a.time}` : ''} · {a.clinic ?? '-'}{a.cause ? <span className="text-gray-500"> · {a.cause}</span> : null}</div>
                                    ))}
                                </div>
                            </Section>
                        </div>
                    </div>
                </div>
            ) : null}
        </Drawer>
    );
}
