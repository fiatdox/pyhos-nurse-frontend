'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Form, Input, InputNumber, TimePicker, Typography } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import Swal from 'sweetalert2';
import { PiFloppyDiskBold, PiArrowDownLeftBold, PiStethoscopeBold } from 'react-icons/pi';
import { ChoiceButtons, ChipSelect } from '@/app/ipd/nursing-records/components/formKit';
import {
    PROCEDURES, DECISIONS, REFER_ROWS, CAG_OVERVIEW, VESSELS, VESSEL_RESULTS, SEGMENTS, type VesselKey,
} from './consult';
import { thDT } from './his-ui';

const { Text } = Typography;

export interface ConsultRow {
    data: Record<string, unknown>; version: number;
    created_by_name: string | null; created_at: string | null; updated_by_name: string | null; updated_at: string | null;
}

/** ค่าที่ดึงจาก HIS / ขั้น F มาเสนอให้กด "ใช้ค่านี้" (ไม่กรอกให้เองเมื่อมีค่าอยู่แล้ว) */
export interface ConsultSuggest {
    admit_date?: string | null; consult_date?: string | null; echo_date?: string | null;
    refer_at?: string | null; opd_date?: string | null;
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};
const errMsg = (e: unknown) => (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'กรุณาลองใหม่อีกครั้ง';

const DATE_KEYS = [
    'admit_date', 'consult_date', 'advice_date', 'echo_date', 'decision_change_date', 'opd_date', 'record_date',
    ...REFER_ROWS.map(r => `${r.key}_date`),
];
const TIME_KEYS = REFER_ROWS.map(r => `${r.key}_time`);

/** หัวข้อแบบเดียวกับฟอร์มกระดาษ: เลขข้อ + ชื่อ + เส้นใต้ */
function Head({ no, title, sub }: { no: number; title: string; sub?: string }) {
    return (
        <div className="mb-3 flex items-baseline gap-2 border-b-2 border-[#7c2d12]/70 pb-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-md bg-[#7c2d12] text-xs font-bold text-white">{no}</span>
            <span className="text-[15px] font-bold text-[#7c2d12]">{title}</span>
            {sub && <span className="text-xs text-gray-500">{sub}</span>}
        </div>
    );
}

const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
    <section className={`@container rounded-xl border border-gray-200 bg-white p-4 ${className}`}>{children}</section>
);

/** "จาก HIS: 12/12/2569 [ใช้ค่านี้]" ใต้ช่องวันที่ */
function Suggest({ label, at, onUse, disabled }: { label: string; at: string | null | undefined; onUse: () => void; disabled: boolean }) {
    if (!at) return null;
    return (
        <span className="inline-flex flex-wrap items-center gap-1 text-xs text-gray-500">
            {label}: <b className="tabular-nums text-gray-700">{thDT(at)}</b>
            {!disabled && (
                <button type="button" onClick={onUse} className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1 font-semibold text-amber-700 hover:bg-amber-50">
                    <PiArrowDownLeftBold aria-hidden />ใช้ค่านี้
                </button>
            )}
        </span>
    );
}

/**
 * แบบบันทึกข้อมูลการให้คำปรึกษา-ผลการทำหัตถการผู้ป่วยกลุ่มโรคหัวใจและหลอดเลือด (1 เคส = 1 ฉบับ · Case Manager บันทึก)
 * หัวข้อ 1–8 เรียงตามฟอร์มกระดาษ · ส่วนหัว (ชื่อ HN AN อายุ เพศ) อยู่ที่หัวของ Workspace แล้ว
 */
export default function ConsultRecord({ caseId, row, ready, canWrite, closed, suggest, onSaved }: {
    caseId: number; row: ConsultRow | null; ready: boolean; canWrite: boolean; closed: boolean;
    suggest: ConsultSuggest; onSaved: () => void;
}) {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const editable = canWrite && ready;

    const initial = useMemo(() => {
        const v: Record<string, unknown> = { ...(row?.data ?? {}) };
        for (const k of DATE_KEYS) v[k] = typeof v[k] === 'string' ? dayjs(v[k] as string) : undefined;
        for (const k of TIME_KEYS) v[k] = typeof v[k] === 'string' ? dayjs(`2000-01-01 ${v[k]}`) : undefined;
        if (!row) v.record_date = dayjs();
        return v;
    }, [row]);

    const procs = (Form.useWatch('procedures', form) as string[] | undefined) ?? [];
    const decision = Form.useWatch('decision', form) as string | undefined;
    const planMedical = Form.useWatch('plan_medical', form) as boolean | undefined;

    const use = (patch: Record<string, unknown>) => form.setFieldsValue(patch);
    const dateOf = (s: string | null | undefined) => (s ? dayjs(s.slice(0, 10)) : undefined);

    const save = async () => {
        let v: Record<string, unknown>;
        try { v = await form.validateFields(); } catch { return; }
        const data: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v)) {
            if (x === undefined || x === null || x === '' || x === false) continue;
            if (Array.isArray(x) && x.length === 0) continue;
            if (DATE_KEYS.includes(k)) data[k] = (x as dayjs.Dayjs).format('YYYY-MM-DD');
            else if (TIME_KEYS.includes(k)) data[k] = (x as dayjs.Dayjs).format('HH:mm');
            else data[k] = typeof x === 'string' ? x.trim() : x;
        }
        setSaving(true);
        try {
            const res = await axios.put(`/api/v1/nste/cases/${caseId}/consult`, { data, version: row?.version ?? 0 }, { headers: authHeaders() });
            Swal.fire({ icon: 'success', title: res.data?.message ?? 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
            onSaved();
        } catch (e) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: errMsg(e) });
        } finally {
            setSaving(false);
        }
    };

    const dp = (k: string, extra?: React.ReactNode, label?: React.ReactNode) => (
        <Form.Item name={k} label={label} className="mb-3!" extra={extra}>
            <DatePicker format="DD/MM/BBBB" placeholder="วว/ดด/ปปปป" className="w-full" />
        </Form.Item>
    );

    return (
        <Form form={form} layout="vertical" initialValues={initial} size="middle">
            {/* หัวแบบบันทึก */}
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex h-9 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-700 text-white" aria-hidden><PiStethoscopeBold className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                    <h2 className="m-0 text-lg font-bold leading-tight">แบบบันทึกการให้คำปรึกษา-ผลการทำหัตถการ</h2>
                    <div className="text-xs text-gray-500">ผู้ป่วยกลุ่มโรคหัวใจและหลอดเลือด · ผู้บันทึก: Case Manager</div>
                </div>
                <Text type="secondary" className="text-xs">
                    {row ? `แก้ไขล่าสุด ${thDT(row.updated_at)} · ${row.updated_by_name ?? ''}` : 'ยังไม่ได้บันทึก'}
                </Text>
            </div>

            {!ready && <Alert type="warning" showIcon className="mb-3" title="ยังไม่ได้ติดตั้งตารางของแบบบันทึกนี้" description="ผู้ดูแลระบบต้องรัน sql/2026-12-17_nste_consult.sql ก่อน จึงจะบันทึกได้" />}
            {ready && !canWrite && (
                <Alert type="info" showIcon className="mb-3" title={closed ? 'เคสปิดแล้ว — Case Manager เปิดเคสอีกครั้งก่อนแก้ไข' : 'แบบบันทึกนี้บันทึกโดย Case Manager · ดูได้อย่างเดียว'} />
            )}

            <fieldset disabled={!editable} className="m-0 min-w-0 border-0 p-0">
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    {/* 1 */}
                    <Card className="xl:col-span-2">
                        <Head no={1} title="หัตถการ-ให้คำแนะนำ-ประเมิน" sub="เลือกได้หลายข้อ" />
                        <Form.Item name="procedures" className="mb-2!">
                            <ChipSelect onTone="border-amber-700 bg-amber-700 text-white"
                                options={PROCEDURES.map(p => ({ value: p.value, label: p.sub ? <>{p.label} <span className="opacity-70">· {p.sub}</span></> : p.label }))} />
                        </Form.Item>
                        {procs.includes('other') && (
                            <Form.Item name="procedure_other" className="mb-0!" rules={[{ required: true, whitespace: true, message: 'ระบุหัตถการอื่น ๆ' }]}>
                                <Input maxLength={200} placeholder="อื่น ๆ (ระบุ)" />
                            </Form.Item>
                        )}
                    </Card>

                    {/* 2 */}
                    <Card>
                        <Head no={2} title="วันที่และการตัดสินใจ" />
                        <div className="grid grid-cols-1 gap-x-3 @md:grid-cols-2">
                            {dp('admit_date', <Suggest label="Admit ใน HIS" at={suggest.admit_date} disabled={!editable} onUse={() => use({ admit_date: dateOf(suggest.admit_date) })} />, 'วันที่ Admit')}
                            {dp('consult_date', <Suggest label="ส่งปรึกษา (F6)" at={suggest.consult_date} disabled={!editable} onUse={() => use({ consult_date: dateOf(suggest.consult_date) })} />, 'วันที่ consult cardiologist')}
                            {dp('advice_date', null, <>วัน Advice <span className="text-red-500">*</span></>)}
                            {dp('echo_date', <Suggest label="Echo" at={suggest.echo_date} disabled={!editable} onUse={() => use({ echo_date: dateOf(suggest.echo_date) })} />, <>วัน ECHO (ถ้ามี)<span className="ml-1 text-xs text-gray-400">ICD-9: 88.72</span></>)}
                        </div>
                        <Form.Item name="decision" label={<>ผู้ป่วย <span className="text-red-500">*</span></>} className="mb-3!">
                            <ChoiceButtons cols={3} size="sm" allowClear options={DECISIONS.map(x => ({ ...x }))} />
                        </Form.Item>
                        <div className={`rounded-lg border p-3 ${decision ? 'border-gray-200 bg-gray-50' : 'border-dashed border-gray-200'}`}>
                            <div className="mb-2 text-xs font-semibold text-gray-600">Note (กรณีผู้ป่วยเปลี่ยนการตัดสินใจ)</div>
                            <div className="grid grid-cols-1 gap-x-3 @md:grid-cols-[11rem_1fr]">
                                <Form.Item name="decision_change_date" className="mb-0!">
                                    <DatePicker format="DD/MM/BBBB" placeholder="วันที่เปลี่ยน" className="w-full" />
                                </Form.Item>
                                <Form.Item name="decision_note" className="mb-0!">
                                    <Input maxLength={500} placeholder="เช่น เดิมรอตัดสินใจ ญาติปรึกษากันแล้วยินยอม" />
                                </Form.Item>
                            </div>
                        </div>
                    </Card>

                    {/* 3 */}
                    <Card>
                        <Head no={3} title="การส่งตรวจ / การ Refer" />
                        <div className="divide-y divide-gray-100">
                            {REFER_ROWS.map(r => (
                                <div key={r.key} className="grid grid-cols-2 gap-x-2 py-2 first:pt-0 @md:grid-cols-[9rem_6.5rem_1fr]">
                                    <div className="col-span-2 mb-1 flex flex-wrap items-baseline gap-x-3 text-sm font-semibold text-gray-700 @md:col-span-3">
                                        {r.label}
                                        {r.key === 'refer' && suggest.refer_at && (
                                            <div className="text-xs font-normal"><Suggest label="HIS" at={suggest.refer_at} disabled={!editable}
                                                onUse={() => use({ refer_date: dateOf(suggest.refer_at), refer_time: suggest.refer_at && suggest.refer_at.length > 10 ? dayjs(suggest.refer_at) : undefined })} /></div>
                                        )}
                                    </div>
                                    <Form.Item name={`${r.key}_date`} className="mb-1!">
                                        <DatePicker format="DD/MM/BBBB" placeholder="วันที่" className="w-full" />
                                    </Form.Item>
                                    <Form.Item name={`${r.key}_time`} className="mb-1!">
                                        <TimePicker format="HH:mm" placeholder="เวลา" className="w-full" needConfirm={false} />
                                    </Form.Item>
                                    <Form.Item name={`${r.key}_note`} className="col-span-2 mb-1! @md:col-span-1">
                                        <Input maxLength={300} placeholder="หมายเหตุ / รายละเอียด" />
                                    </Form.Item>
                                </div>
                            ))}
                            <div className="grid grid-cols-2 gap-x-2 py-2 @md:grid-cols-[9rem_6.5rem_1fr]">
                                <div className="col-span-2 mb-1 flex flex-wrap items-baseline gap-x-3 text-sm font-semibold text-gray-700 @md:col-span-3">
                                    วันนัด OPD
                                    {suggest.opd_date && <div className="text-xs font-normal"><Suggest label="นัดใน HIS" at={suggest.opd_date} disabled={!editable} onUse={() => use({ opd_date: dateOf(suggest.opd_date) })} /></div>}
                                </div>
                                <Form.Item name="opd_date" className="mb-1!">
                                    <DatePicker format="DD/MM/BBBB" placeholder="วันที่" className="w-full" />
                                </Form.Item>
                                <div className="hidden pt-1 text-center text-gray-300 @md:block">ไม่มีเวลา</div>
                                <Form.Item name="opd_note" className="col-span-2 mb-1! @md:col-span-1">
                                    <Input maxLength={300} placeholder="หมายเหตุ" />
                                </Form.Item>
                            </div>
                        </div>
                    </Card>

                    {/* 4 + 5 */}
                    <Card className="xl:col-span-2">
                        <Head no={4} title="ผลการตรวจ CAG : ภาพรวมของโรคหลอดเลือดหัวใจ" />
                        <Form.Item name="cag_overview" className="mb-4!">
                            <ChipSelect onTone="border-red-700 bg-red-700 text-white"
                                options={CAG_OVERVIEW.map(o => ({ value: o.value, label: <>{o.label} <span className="opacity-70">· {o.sub}</span></> }))} />
                        </Form.Item>
                        <Head no={5} title="ผลการสวนหัวใจ" sub="เลือกผลของแต่ละเส้น · ตีบ ระบุ % ตามตำแหน่ง" />
                        <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-2">
                            {VESSELS.map(v => <VesselRow key={v.key} v={v} form={form} />)}
                        </div>
                    </Card>

                    {/* 6 */}
                    <Card className="xl:col-span-2">
                        <Head no={6} title="การรักษาโดยการขยายหลอดเลือด (PCI) และการรักษาด้วยบอลลูน (POBA)" sub="เลือกตำแหน่งที่ทำ" />
                        <div className="hidden grid-cols-[4rem_1fr_1fr] gap-x-3 text-xs @2xl:grid">
                            <span className="px-1 py-1.5 text-gray-500">เส้น</span>
                            <span className="rounded-t-lg bg-[#7c2d12] px-2 py-1.5 font-semibold text-white">PCI at · ขยายหลอดเลือด</span>
                            <span className="rounded-t-lg bg-teal-700 px-2 py-1.5 font-semibold text-white">POBA at · บอลลูน</span>
                        </div>
                        <div className="divide-y divide-gray-100">
                            {VESSELS.map(v => (
                                <div key={v.key} className="grid grid-cols-[3rem_1fr] items-center gap-x-3 gap-y-1.5 py-2 @2xl:grid-cols-[4rem_1fr_1fr]">
                                    <span className="row-span-2 px-1 font-bold @2xl:row-span-1">{v.label}</span>
                                    <div className="flex items-center gap-2">
                                        <span className="w-10 shrink-0 text-xs font-semibold text-[#7c2d12] @2xl:hidden">PCI</span>
                                        <Form.Item name={`pci_${v.key}`} noStyle>
                                            <ChipSelect onTone="border-[#7c2d12] bg-[#7c2d12] text-white" options={SEGMENTS.map(x => ({ ...x }))} />
                                        </Form.Item>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="w-10 shrink-0 text-xs font-semibold text-teal-700 @2xl:hidden">POBA</span>
                                        <Form.Item name={`poba_${v.key}`} noStyle>
                                            <ChipSelect onTone="border-teal-700 bg-teal-700 text-white" options={SEGMENTS.map(x => ({ ...x }))} />
                                        </Form.Item>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>

                    {/* 7 */}
                    <Card>
                        <Head no={7} title="แผนการรักษาเพิ่มเติม" />
                        <div className="space-y-3">
                            <div className={`rounded-lg border p-3 ${planMedical ? 'border-amber-300 bg-amber-50' : 'border-gray-200'}`}>
                                <Form.Item name="plan_medical" valuePropName="checked" className="mb-0!">
                                    <Checkbox><b>Medical treatment to</b></Checkbox>
                                </Form.Item>
                                {planMedical && (
                                    <Form.Item name="plan_medical_vessels" className="mt-2! mb-0!">
                                        <ChipSelect onTone="border-amber-700 bg-amber-700 text-white" options={VESSELS.map(v => ({ value: v.key, label: v.label }))} />
                                    </Form.Item>
                                )}
                            </div>
                            <div className="rounded-lg border border-gray-200 p-3">
                                <Form.Item name="plan_cabg" valuePropName="checked" className="mb-0!">
                                    <Checkbox><b>CABG</b> (Coronary Artery Bypass Graft)</Checkbox>
                                </Form.Item>
                                <div className="ml-6 text-xs text-gray-500">การผ่าตัดทำทางเบี่ยงหลอดเลือดหัวใจ</div>
                            </div>
                        </div>
                    </Card>

                    {/* 8 */}
                    <Card>
                        <Head no={8} title="ผลการรักษาอื่น ๆ / แผนการรักษาเพิ่มเติม" sub="cardiologist and case manager note" />
                        <Form.Item name="note" className="mb-3!">
                            <Input.TextArea maxLength={3000} autoSize={{ minRows: 4, maxRows: 12 }} showCount placeholder="บันทึกของแพทย์โรคหัวใจ / Case Manager" />
                        </Form.Item>
                        <div className="grid grid-cols-1 gap-x-3 @md:grid-cols-[1fr_11rem]">
                            <Form.Item name="counselor" label="ผู้ให้คำปรึกษา / ผู้บันทึก" className="mb-0!">
                                <Input maxLength={200} placeholder="ชื่อ-สกุล" />
                            </Form.Item>
                            <Form.Item name="record_date" label="วันที่" className="mb-0!">
                                <DatePicker format="DD/MM/BBBB" className="w-full" />
                            </Form.Item>
                        </div>
                    </Card>
                </div>
            </fieldset>

            {editable && (
                <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center justify-end gap-2 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
                    <Text type="secondary" className="mr-auto text-xs"><span className="text-red-500">*</span> ช่องสำคัญตามแบบฟอร์ม (ไม่บังคับ บันทึกบางส่วนก่อนได้)</Text>
                    <Button type="primary" icon={<PiFloppyDiskBold />} loading={saving} onClick={save} className="bg-amber-700! hover:bg-amber-800! border-none">
                        บันทึกแบบให้คำปรึกษา
                    </Button>
                </div>
            )}
        </Form>
    );
}

/** หัวข้อ 5: หนึ่งเส้น — ผล Normal / Mild / ตีบ · ตีบแล้วกรอก % ตาม Proximal / Mid / Distal */
function VesselRow({ v, form }: { v: typeof VESSELS[number]; form: ReturnType<typeof Form.useForm>[0] }) {
    const k = v.key as VesselKey;
    const result = Form.useWatch(`${k}_result`, form) as string | undefined;
    const tone = result === 'stenosis' ? 'border-red-200 bg-red-50/50' : result === 'mild' ? 'border-amber-200 bg-amber-50/40' : result === 'normal' ? 'border-green-200 bg-green-50/40' : 'border-gray-200';
    return (
        <div className={`rounded-lg border p-3 ${tone}`}>
            <div className="mb-2 flex items-baseline gap-2">
                <span className="text-base font-bold">{v.label}</span>
                <span className="text-xs text-gray-500">{v.th}</span>
            </div>
            <Form.Item name={`${k}_result`} className="mb-0!">
                <ChoiceButtons cols={3} size="sm" allowClear options={VESSEL_RESULTS.map(x => ({ ...x }))} />
            </Form.Item>
            {result === 'stenosis' && (
                <div className="mt-2 grid grid-cols-3 gap-2">
                    {SEGMENTS.map(s => (
                        <Form.Item key={s.value} name={`${k}_${s.value}`} label={<span className="text-xs">{s.label}</span>} className="mb-0!"
                            dependencies={s.value === 'proximal' ? [`${k}_mid`, `${k}_distal`] : undefined}
                            rules={s.value === 'proximal' ? [{
                                validator: () => (SEGMENTS.every(x => form.getFieldValue(`${k}_${x.value}`) == null)
                                    ? Promise.reject(new Error('ระบุ % อย่างน้อย 1 ตำแหน่ง')) : Promise.resolve()),
                            }] : undefined}>
                            <InputNumber min={0} max={100} precision={0} suffix="%" className="w-full!" />
                        </Form.Item>
                    ))}
                </div>
            )}
        </div>
    );
}
