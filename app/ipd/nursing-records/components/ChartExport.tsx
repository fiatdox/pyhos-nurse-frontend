'use client';

/**
 * เวชระเบียนทางการพยาบาลทั้งชุดของหนึ่ง AN — ดูบนจอแล้วพิมพ์หรือบันทึกเป็น PDF จากหน้าต่างพิมพ์ของเบราว์เซอร์
 *
 * ข้อมูลมาจาก GET /nursing-records/chart/:an (server บันทึก audit เป็น export ทุกครั้งที่เปิดหน้านี้)
 * แสดงทุกแบบบันทึกแบบทั่วไป (ชื่อฟิลด์ → ค่า) ตารางที่เพิ่มฟิลด์ใหม่ภายหลังก็ติดมาเองโดยไม่ต้องแก้หน้านี้
 * ทุกรายการมีผู้ลงนาม ฉบับที่ ป้ายบันทึกย้อนหลัง และป้ายเนื้อหาไม่ตรงกับที่ลงนาม ท้ายเอกสารมีประวัติการแก้ไขทั้งหมด
 *
 * หน้านี้เป็น "กระดาษ" สีขาวเสมอ (ใช้สีตายตัว ไม่ใช้ palette ที่สลับตามโหมดมืด) เพื่อให้จอกับที่พิมพ์ออกมาตรงกัน
 */

import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import dayjs from 'dayjs';
import { Button, Checkbox, Spin } from 'antd';
import { PiPrinterBold, PiWarningBold } from 'react-icons/pi';
import Navbar from '../../../components/Navbar';
import { getUserProfile } from '../../../lib/auth';
import { serverMessage } from '../../../lib/recordSign';
import { FIELD_LABELS, FIELD_VALUES, MH_QUESTIONS, mhAnswer, isMhTool } from './chartLabels';
import { WoundMapThumb, markLabel, type WoundMark } from './WoundBodyMap';

type Row = Record<string, unknown>;
interface Signature { signed_name?: string | null; signed_position?: string | null; signed_at?: string | null; version?: number; late_entry?: boolean; hash_ok?: boolean | null }
interface Section { key: string; title: string; time_column: string; rows: (Row & { _signature?: Signature })[] }
interface Revision { source_table: string; record_id: number; version: number; action: string; reason?: string | null; changed_name?: string | null; changed_at: string }
interface Chart { an: string; generated_at: string; sections: Section[]; revisions: Revision[] }
interface Patient { hn?: string; ptname?: string; name?: string; patient_name?: string; wardName?: string; ward?: string; bed?: string; bedno?: string; admitDateTimeIso?: string; reg_datetime?: string; regdate?: string }

/** ชื่อฟิลด์ที่พบบ่อย — ฟิลด์อื่นแสดงชื่อคอลัมน์ตรง ๆ */
const LABELS: Record<string, string> = {
    record_datetime: 'วันเวลา', shift: 'เวร', ward_code: 'หอ', nurse_name: 'ผู้บันทึก', created_at: 'บันทึกเข้าระบบ',
    total_score: 'คะแนนรวม', risk_level: 'ระดับ', interventions: 'การพยาบาล/มาตรการ', note: 'หมายเหตุ', items: 'คะแนนรายข้อ', details: 'รายละเอียด',
    data: 'รายละเอียด', temperature: 'อุณหภูมิ', pulse: 'ชีพจร', respiration: 'การหายใจ', sbp: 'SBP', dbp: 'DBP', spo2: 'SpO2',
    news2_score: 'NEWS2', pain_score: 'คะแนนปวด', situation: 'S - Situation', background: 'B - Background', assessment: 'A - Assessment',
    recommendation: 'R - Recommendation', signed_name: 'ผู้ลงนาม', medication_name: 'ยา', dose_value: 'ขนาด', dose_unit: 'หน่วย',
    route: 'ทาง', frequency_code: 'ความถี่', doctor_name: 'แพทย์', status: 'สถานะ', nanda_code: 'NANDA', note_type: 'ชนิดบันทึก',
    content: 'เนื้อหา', goal: 'เป้าหมาย', evaluation: 'การประเมินผล', discharge_type: 'ประเภทการจำหน่าย', discharge_condition: 'สภาพเมื่อจำหน่าย',
    discharge_datetime: 'วันเวลาจำหน่าย',
    // Braden / GCS / Morse
    sensory_perception: 'การรับรู้', moisture: 'ความชื้น', activity: 'กิจกรรม', mobility: 'การเคลื่อนไหว', nutrition: 'โภชนาการ',
    friction_shear: 'แรงเสียดทาน', eye_opening: 'E', verbal_response: 'V', motor_response: 'M',
    pupil_left: 'รูม่านตาซ้าย', pupil_right: 'รูม่านตาขวา', pupil_reaction_left: 'ปฏิกิริยาซ้าย', pupil_reaction_right: 'ปฏิกิริยาขวา',
    history_of_falling: 'เคยพลัดตก', secondary_diagnosis: 'โรคร่วม', ambulatory_aid: 'อุปกรณ์ช่วยเดิน', iv_heparin_lock: 'IV/heparin lock',
    gait: 'การเดิน', mental_status: 'สภาพจิต', assessment_tool: 'เครื่องมือ', mood: 'อารมณ์', referral: 'การส่งต่อ',
    // ส่งเวร / สอน / ผูกยึด / ดูแลพิเศษ / แผล / จำหน่าย
    shift_from: 'จากเวร', shift_to: 'ถึงเวร', nurse_to: 'ผู้รับเวร', pending_orders: 'คำสั่งค้าง', pending_labs: 'ผลตรวจค้าง',
    iv_fluid_status: 'สารน้ำ', diet: 'อาหาร', safety_concerns: 'ความปลอดภัย', family_issues: 'ครอบครัว',
    topic: 'หัวข้อ', category: 'หมวด', target_audience: 'ผู้รับความรู้', teaching_method: 'วิธีสอน', content_taught: 'เนื้อหาที่สอน',
    materials_used: 'สื่อ', learner_response: 'การตอบสนอง', understanding_level: 'ความเข้าใจ', barriers: 'อุปสรรค', follow_up_plan: 'แผนติดตาม',
    restraint_type: 'ชนิดการผูกยึด', restraint_site: 'ตำแหน่ง', indication: 'ข้อบ่งชี้', physician_order: 'มีคำสั่งแพทย์',
    start_time: 'เริ่ม', release_time: 'ปลด', duration: 'ระยะเวลา', circulation_check: 'ตรวจการไหลเวียน', skin_check: 'ตรวจผิวหนัง',
    rom_exercise: 'ROM', repositioning: 'จัดท่า', nutrition_hydration: 'อาหาร/น้ำ', toileting: 'ขับถ่าย', patient_response: 'การตอบสนองผู้ป่วย',
    complications: 'ภาวะแทรกซ้อน', care_type: 'ชนิดการดูแล', care_detail: 'รายละเอียด', procedure_done: 'หัตถการ', equipment_used: 'อุปกรณ์', next_plan: 'แผนต่อไป',
    wound_type: 'ชนิดแผล', wound_location: 'ตำแหน่งแผล', wound_size: 'ขนาด', wound_stage: 'ระยะ', wound_appearance: 'ลักษณะแผล',
    exudate_type: 'สิ่งคัดหลั่ง', exudate_amount: 'ปริมาณสิ่งคัดหลั่ง', surrounding_skin: 'ผิวรอบแผล', odor: 'กลิ่น',
    cleansing_solution: 'น้ำยาล้างแผล', dressing_type: 'วัสดุปิดแผล', procedure_detail: 'รายละเอียดการทำแผล', wound_status: 'สถานะแผล', next_dressing: 'ทำแผลครั้งต่อไป',
    vital_t: 'T', vital_p: 'P', vital_r: 'R', vital_bp: 'BP', vital_o2sat: 'O2 sat', diagnosis_summary: 'สรุปการวินิจฉัย',
    treatment_summary: 'สรุปการรักษา', medication_instructions: 'คำแนะนำยา', diet_instructions: 'คำแนะนำอาหาร',
    activity_instructions: 'คำแนะนำกิจกรรม', wound_care_instructions: 'คำแนะนำดูแลแผล', warning_signs: 'อาการที่ต้องกลับมา',
    follow_up_appointment: 'นัดติดตาม', education_completed: 'ให้ความรู้ครบ', medication_provided: 'ได้รับยากลับบ้าน',
    documents_given: 'ได้รับเอกสาร', transportation_arranged: 'จัดการเดินทาง', referral_arranged: 'ส่งต่อแล้ว',
    discharged_with: 'กลับพร้อม', caregiver_name: 'ผู้ดูแล', caregiver_phone: 'โทรผู้ดูแล', discharge_destination: 'จำหน่ายไปที่',
};
/** ค่ารหัสที่พบบ่อย → คำอ่านง่าย */
const VALUES: Record<string, string> = {
    very_high: 'เสี่ยงสูงมาก', high: 'เสี่ยงสูง', moderate: 'ปานกลาง', mild: 'เล็กน้อย', low: 'ต่ำ', no_risk: 'ไม่เสี่ยง',
    severe: 'รุนแรง', coma_deep: 'Deep coma', positive: 'ผลบวก', negative: 'ผลลบ', no_depression: 'ไม่มีอาการ',
    physician_order: 'แพทย์อนุญาต', against_advice: 'ขัดคำแนะนำแพทย์ (AMA)', transfer: 'ส่งต่อ', death: 'เสียชีวิต', escape: 'หนีกลับ',
    improved: 'ดีขึ้น', recovered: 'หายดี', unchanged: 'เหมือนเดิม', worse: 'แย่ลง',
    active: 'กำลังผูกยึด', released: 'ปลดแล้ว', discontinued: 'ยกเลิก', brisk: 'ไวปกติ', sluggish: 'ช้า', fixed: 'ไม่หด',
};
/** ไม่แสดงซ้ำในเนื้อหา (อยู่ที่หัว/ท้ายรายการแล้ว) */
const SKIP = new Set(['id', 'an', 'shift', '_signature', 'signed_name', 'signed_position', 'signed_at', 'version', 'nurse_name', 'updated_at']);
/** คอลัมน์ jsonb ที่แตกเป็นช่องแยก (รายละเอียดของแบบบันทึก) */
const NESTED = new Set(['data', 'items', 'details']);

/** คำถามสุขภาพจิตทั้งชุด (แสดงแทน q1..qn) */
const MH_ITEMS = '__mh_items';
/** ช่องที่แสดงเป็นบล็อกเต็มความกว้าง (รูป/รายการ) */
const BLOCK = new Set(['wound_map', MH_ITEMS]);

/** ช่องที่จะแสดงของแถวหนึ่ง: แตก data/items/details ออกเป็นช่องของตัวเอง */
const fieldsOf = (row: Row, timeColumn: string, hideEmpty: boolean, secKey: string): [string, unknown][] => {
    const out: [string, unknown][] = [];
    for (const [k, v] of Object.entries(row)) {
        if (SKIP.has(k) || k === timeColumn) continue;
        /* สุขภาพจิต: items เก็บเป็น q1..qn — แสดงเป็นคำถามพร้อมคำตอบตามเครื่องมือที่ใช้ */
        if (secKey === 'mental_health' && k === 'items' && v && typeof v === 'object') {
            out.push([MH_ITEMS, { items: v, tool: (row.details as Row | undefined)?.assessment_tool }]);
            continue;
        }
        if (NESTED.has(k) && v && typeof v === 'object' && !Array.isArray(v)) {
            for (const [k2, v2] of Object.entries(v as Row)) if (!(hideEmpty && isEmpty(v2))) out.push([k2, v2]);
            continue;
        }
        if (!(hideEmpty && isEmpty(v))) out.push([k, v]);
    }
    return out;
};

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
    || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as Row).length === 0);

/** ค่ารหัสของช่องนั้น → คำอ่าน (รายการคั่นจุลภาคแปลทีละตัว) */
const fieldText = (k: string, v: unknown): string => {
    const map = FIELD_VALUES[k];
    if (map && typeof v === 'string') return v.split(',').map(x => x.trim()).filter(Boolean).map(x => map[x] ?? x).join(', ');
    if (map && Array.isArray(v)) return v.map(x => map[String(x)] ?? text(x)).join(', ');
    return text(v);
};
const labelOf = (k: string) => FIELD_LABELS[k] ?? LABELS[k] ?? k;

/** แผนผังแผล: รูปเฉพาะด้านที่มีแผล + รายการแผลเป็นข้อความ (อ่านได้แม้พิมพ์ขาวดำ) */
function WoundMapBlock({ marks }: { marks: WoundMark[] }) {
    return (
        <div className="flex flex-wrap items-start gap-4">
            <WoundMapThumb marks={marks} height={200} pinScale={2} paper />
            <ol className="m-0 list-decimal pl-5 text-sm">
                {[...marks].sort((a, b) => a.no - b.no).map(m => (
                    /* เลขตรงกับเลขบนหมุดในรูป */
                    <li key={m.no} value={m.no}>{markLabel(m)}{m.path ? ' · วาดขอบแผลไว้' : ''}</li>
                ))}
            </ol>
        </div>
    );
}

/** คำถามสุขภาพจิตพร้อมคำตอบ — ข้อทำร้ายตนเองที่ตอบมีเน้นตัวหนา */
function MhItemsBlock({ value }: { value: { items: Row; tool: unknown } }) {
    const tool = isMhTool(value.tool) ? value.tool : null;
    if (!tool) return <span>{text(value.items)}</span>;
    return (
        <ol className="m-0 list-decimal pl-5 text-sm">
            {MH_QUESTIONS[tool].map((q, i) => {
                const raw = value.items[`q${i + 1}`];
                const v = raw === undefined || raw === null ? null : Number(raw);
                const flag = q.selfHarm && v !== null && v > 0;
                return (
                    <li key={i} className={flag ? 'font-bold text-[#b91c1c]' : undefined}>
                        {q.label} — <b>{v === null ? '-' : `${mhAnswer(tool, v)} (${v})`}</b>
                    </li>
                );
            })}
        </ol>
    );
}

function text(v: unknown): string {
    if (isEmpty(v)) return '-';
    if (typeof v === 'boolean') return v ? '✓' : '✗';
    if (Array.isArray(v)) return v.map(text).join(', ');
    if (typeof v === 'object') return Object.entries(v as Row).filter(([, x]) => !isEmpty(x)).map(([k, x]) => `${LABELS[k] ?? k}: ${text(x)}`).join(' · ');
    const s = String(v);
    if (VALUES[s]) return VALUES[s];
    return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s) ? dayjs(s).format('DD/MM/YYYY HH:mm') : s;
}

const fmt = (v?: string | null) => (v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '-');

export default function ChartExport({ an }: { an: string }) {
    const [chart, setChart] = useState<Chart | null>(null);
    const [patient, setPatient] = useState<Patient | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [hideEmpty, setHideEmpty] = useState(true);
    const printedBy = useMemo(() => getUserProfile()?.fullname || getUserProfile()?.name || '-', []);

    /* โหลดครั้งเดียวต่อ AN — state ตั้งหลังได้คำตอบเท่านั้น (ค่าเริ่มต้นคือกำลังโหลด) */
    useEffect(() => {
        let alive = true;
        const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        void Promise.allSettled([
            axios.post('/api/v1/patients/patient-by-an', { an }, { headers }),
            axios.get(`/api/v1/nursing-records/chart/${an}`, { headers }),
        ]).then(([p, c]) => {
            if (!alive) return;
            if (p.status === 'fulfilled') {
                const d = p.value.data?.data;
                setPatient(Array.isArray(d) ? d[0] : d ?? null);
            }
            if (c.status === 'fulfilled') setChart(c.value.data?.data ?? null);
            else setError(serverMessage(c.reason, 'โหลดเวชระเบียนไม่สำเร็จ'));
            setLoading(false);
        });
        return () => { alive = false; };
    }, [an]);

    const patientName = patient?.ptname || patient?.name || patient?.patient_name || '-';
    const admit = patient?.admitDateTimeIso || patient?.reg_datetime || patient?.regdate;
    const total = chart?.sections.reduce((n, s) => n + s.rows.length, 0) ?? 0;

    return (
        <div className="min-h-screen bg-[#eef2f1] print:bg-white font-sans">
            <div className="print:hidden"><Navbar /></div>
            <style>{`@media print { @page { size: A4; margin: 12mm } .chart-paper { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important } .chart-rec { break-inside: avoid } .chart-sec h2 { break-after: avoid } }`}</style>

            <div className="print:hidden max-w-5xl mx-auto px-4 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[#334155]">
                    เวชระเบียนทางการพยาบาลทั้งชุด · {total} รายการ · ใช้ปุ่มพิมพ์แล้วเลือก “บันทึกเป็น PDF” เพื่อเก็บเป็นไฟล์
                </div>
                <div className="flex items-center gap-3">
                    <Checkbox checked={hideEmpty} onChange={e => setHideEmpty(e.target.checked)}><span className="text-[#334155]">ซ่อนช่องที่ว่าง</span></Checkbox>
                    <Button type="primary" icon={<PiPrinterBold />} disabled={!chart} onClick={() => window.print()}
                        className="bg-[#006b5f]! hover:bg-[#00554c]!">
                        พิมพ์ / บันทึก PDF
                    </Button>
                </div>
            </div>

            <div className="chart-paper bg-[#ffffff] text-[#0f172a] max-w-5xl mx-auto my-4 p-6 sm:p-8 shadow-md rounded-lg print:rounded-none">
                <header className="border-b-2 border-[#0f172a] pb-3 mb-4">
                    <h1 className="text-xl font-bold m-0">บันทึกทางการพยาบาล (เวชระเบียนผู้ป่วยใน)</h1>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-sm mt-2">
                        <div><span className="text-[#64748b]">ชื่อ-สกุล</span> <b>{patientName}</b></div>
                        <div><span className="text-[#64748b]">HN</span> <b className="tabular-nums">{patient?.hn || '-'}</b></div>
                        <div><span className="text-[#64748b]">AN</span> <b className="tabular-nums">{an}</b></div>
                        <div><span className="text-[#64748b]">เตียง</span> <b>{patient?.bed || patient?.bedno || '-'}</b></div>
                        <div className="col-span-2"><span className="text-[#64748b]">หอผู้ป่วย</span> <b>{patient?.wardName || patient?.ward || '-'}</b></div>
                        <div className="col-span-2"><span className="text-[#64748b]">วันที่รับไว้</span> <b>{admit ? fmt(admit) : '-'}</b></div>
                    </div>
                    <div className="text-xs text-[#64748b] mt-2">
                        พิมพ์เมื่อ {fmt(chart?.generated_at)} โดย {printedBy} · เอกสารนี้สร้างจากระบบ ผู้ลงนามแต่ละรายการคือบัญชีที่เข้าสู่ระบบขณะบันทึก
                    </div>
                </header>

                {loading ? (
                    <div className="py-20 text-center"><Spin /></div>
                ) : error ? (
                    <div className="py-16 text-center text-[#b91c1c]">{error}</div>
                ) : !chart || chart.sections.length === 0 ? (
                    <div className="py-16 text-center text-[#64748b]">ยังไม่มีบันทึกทางการพยาบาลของผู้ป่วยรายนี้</div>
                ) : (
                    <>
                        {chart.sections.map(sec => (
                            <section key={sec.key} className="chart-sec mb-6">
                                <h2 className="text-base font-bold bg-[#e2e8f0] px-2 py-1 m-0 mb-2">{sec.title} <span className="font-normal text-sm text-[#475569]">({sec.rows.length})</span></h2>
                                {sec.rows.map((row, i) => {
                                    const sig = row._signature ?? {};
                                    const fields = fieldsOf(row, sec.time_column, hideEmpty, sec.key);
                                    return (
                                        <div key={String(row.id ?? i)} className="chart-rec border-b border-[#cbd5e1] py-2 text-sm">
                                            <div className="flex flex-wrap items-baseline gap-x-3 font-semibold">
                                                <span className="tabular-nums">{text(row[sec.time_column])}</span>
                                                {typeof row.shift === 'string' && <span className="font-normal text-[#475569]">เวร{row.shift}</span>}
                                                {sig.late_entry && <span className="font-normal text-xs border border-[#c2410c] text-[#c2410c] px-1 rounded">บันทึกย้อนหลัง</span>}
                                                {sig.hash_ok === false && (
                                                    <span className="font-normal text-xs border border-[#b91c1c] text-[#b91c1c] px-1 rounded inline-flex items-center gap-1">
                                                        <PiWarningBold aria-hidden /> เนื้อหาไม่ตรงกับที่ลงนาม
                                                    </span>
                                                )}
                                            </div>
                                            <dl className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-6 gap-y-0.5 m-0 mt-1">
                                                {fields.map(([k, v]) => BLOCK.has(k) ? (
                                                    <div key={k} className="sm:col-span-2 print:col-span-2 min-w-0 my-1">
                                                        <dt className="text-[#64748b]">{k === MH_ITEMS ? 'คำตอบรายข้อ' : labelOf(k)}</dt>
                                                        <dd className="m-0 mt-1">
                                                            {k === 'wound_map' && Array.isArray(v)
                                                                ? <WoundMapBlock marks={v as WoundMark[]} />
                                                                : <MhItemsBlock value={v as { items: Row; tool: unknown }} />}
                                                        </dd>
                                                    </div>
                                                ) : (
                                                    <div key={k} className="flex gap-2 min-w-0">
                                                        <dt className="text-[#64748b] shrink-0">{labelOf(k)}</dt>
                                                        <dd className="m-0 wrap-break-word whitespace-pre-line min-w-0">{fieldText(k, v)}</dd>
                                                    </div>
                                                ))}
                                            </dl>
                                            <div className="text-xs text-[#475569] mt-1 text-right">
                                                ลงนาม: {String(sig.signed_name ?? row.signed_name ?? row.nurse_name ?? '-')}
                                                {sig.signed_position ? ` (${sig.signed_position})` : ''}
                                                {sig.signed_at ? ` · ${fmt(sig.signed_at)}` : ''}
                                                {(sig.version ?? 1) > 1 ? ` · ฉบับที่ ${sig.version}` : ''}
                                            </div>
                                        </div>
                                    );
                                })}
                            </section>
                        ))}

                        {chart.revisions.length > 0 && (
                            <section className="chart-sec mb-2">
                                <h2 className="text-base font-bold bg-[#e2e8f0] px-2 py-1 m-0 mb-2">ประวัติการแก้ไข/ลบ ({chart.revisions.length})</h2>
                                <table className="w-full text-sm border-collapse">
                                    <thead>
                                        <tr className="text-left text-[#475569] border-b border-[#94a3b8]">
                                            <th className="py-1 pr-2 font-semibold">เวลา</th><th className="py-1 pr-2 font-semibold">ผู้แก้</th>
                                            <th className="py-1 pr-2 font-semibold">การกระทำ</th><th className="py-1 font-semibold">เหตุผล</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {chart.revisions.map((r, i) => (
                                            <tr key={i} className="border-b border-[#e2e8f0] align-top">
                                                <td className="py-1 pr-2 tabular-nums whitespace-nowrap">{fmt(r.changed_at)}</td>
                                                <td className="py-1 pr-2">{r.changed_name || '-'}</td>
                                                <td className="py-1 pr-2 whitespace-nowrap">{r.action === 'delete' ? 'ลบ' : 'แก้ไข'} ฉบับที่ {r.version}</td>
                                                <td className="py-1">{r.reason || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </section>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
