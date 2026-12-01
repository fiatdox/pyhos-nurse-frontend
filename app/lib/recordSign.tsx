'use client';

/**
 * การลงนาม/ล็อก/ประวัติการแก้ไขของแบบบันทึก — ฝั่งหน้าจอ (คู่กับ backend utils/recordIntegrity.ts)
 *
 * - withAmendReason: เรียก PUT/DELETE ถ้า server ตอบ 423 (บันทึกถูกล็อก) ถามเหตุผลแล้วส่งซ้ำพร้อมเหตุผล
 * - SignatureLine: แถว "ลงนาม ... · ฉบับที่ n" ท้ายการ์ด พร้อมป้ายบันทึกย้อนหลัง/เนื้อหาไม่ตรงกับที่ลงนาม
 *   และปุ่มดูประวัติการแก้ไขเมื่อมีมากกว่าหนึ่งฉบับ
 */

import React, { useState } from 'react';
import axios from 'axios';
import dayjs from 'dayjs';
import Swal from 'sweetalert2';
import { Modal, Tag, Spin, Empty } from 'antd';
import { PiSealCheckBold, PiClockCounterClockwiseBold, PiWarningBold, PiLockSimpleBold } from 'react-icons/pi';

export interface SignatureMeta {
    signed_name?: string | null;
    signed_position?: string | null;
    signed_at?: string | null;
    version?: number;
    locked?: boolean;
    late_entry?: boolean;
    hash_ok?: boolean | null;
}

const authHeaders = () => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/** ข้อความผิดพลาดจาก server (ถ้ามี) */
export const serverMessage = (error: unknown, fallback = 'เกิดข้อผิดพลาด') =>
    (axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined) || fallback;

const AMEND_MIN = 5;

/**
 * เรียก run(); ถ้าบันทึกถูกล็อก (423 AMEND_REASON_REQUIRED) ถามเหตุผลแล้วเรียก run(reason) อีกครั้ง
 * คืน undefined เมื่อผู้ใช้ยกเลิก (ไม่ใช่ความผิดพลาด ผู้เรียกไม่ต้องแจ้งเตือน)
 */
export async function withAmendReason<T>(run: (reason?: string) => Promise<T>): Promise<T | undefined> {
    try {
        return await run();
    } catch (error) {
        const res = axios.isAxiosError(error) ? error.response : undefined;
        if (res?.status !== 423 || (res.data as { code?: string })?.code !== 'AMEND_REASON_REQUIRED') throw error;
        const { value, isConfirmed } = await Swal.fire({
            icon: 'warning',
            title: 'บันทึกนี้ถูกล็อกแล้ว',
            text: (res.data as { message?: string })?.message ?? 'ต้องระบุเหตุผลการแก้ไข',
            input: 'textarea',
            inputPlaceholder: 'เหตุผลการแก้ไข/ลบ (จะถูกเก็บไว้ในประวัติของเวชระเบียน)',
            inputValidator: v => (!v || v.trim().length < AMEND_MIN ? `กรุณาระบุอย่างน้อย ${AMEND_MIN} ตัวอักษร` : undefined),
            showCancelButton: true,
            confirmButtonText: 'ยืนยัน',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#006b5f',
        });
        if (!isConfirmed || !value) return undefined;
        return await run(String(value).trim());
    }
}

/** ตัวช่วยลบ: DELETE พร้อมเหตุผลใน query เมื่อจำเป็น */
export const deleteWithReason = (url: string) =>
    withAmendReason(reason => axios.delete(url, { headers: authHeaders(), params: reason ? { amend_reason: reason } : undefined }));

interface Revision {
    version: number;
    action: 'update' | 'delete';
    reason?: string | null;
    changed_name?: string | null;
    changed_at: string;
    content: Record<string, unknown>;
}

const fmt = (v?: string | null) => (v ? dayjs(v).format('DD/MM/YY HH:mm') : '-');

const showValue = (v: unknown): string => {
    if (v === null || v === undefined || v === '') return '-';
    if (typeof v === 'boolean') return v ? 'ใช่' : 'ไม่';
    if (Array.isArray(v)) return v.map(showValue).join(', ');
    if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${showValue(x)}`).join(' · ');
    return String(v);
};

/** แถวลงนามท้ายการ์ดของแบบบันทึก */
export function SignatureLine({ rec, table, id, label = 'ลงนาม' }: {
    rec: SignatureMeta & { nurse_name?: string | null };
    table: 'assessments' | 'forms';
    id: number;
    label?: string;
}) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [revs, setRevs] = useState<Revision[]>([]);
    const name = rec.signed_name || rec.nurse_name || '-';
    const version = rec.version ?? 1;

    const openHistory = async () => {
        setOpen(true);
        setLoading(true);
        try {
            const res = await axios.get(`/api/v1/nursing-records/revisions/${table}/${id}`, { headers: authHeaders() });
            setRevs(res.data?.data ?? []);
        } catch (error) {
            setRevs([]);
            Swal.fire({ icon: 'error', title: 'โหลดประวัติไม่สำเร็จ', text: serverMessage(error), confirmButtonColor: '#006b5f' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-gray-500">
                {rec.late_entry && <Tag color="orange" className="m-0! text-xs">บันทึกย้อนหลัง</Tag>}
                {rec.hash_ok === false && (
                    <Tag color="red" icon={<PiWarningBold className="inline mr-1" />} className="m-0! text-xs inline-flex! items-center">
                        เนื้อหาไม่ตรงกับที่ลงนาม
                    </Tag>
                )}
                {rec.locked && <PiLockSimpleBold className="text-gray-400" title="ล็อกแล้ว — แก้/ลบต้องระบุเหตุผล" aria-label="ล็อกแล้ว" />}
                <span className="inline-flex items-center gap-1">
                    <PiSealCheckBold className="text-[#006b5f]" aria-hidden />
                    {label}: <span className="font-semibold text-gray-700">{name}</span>
                    {rec.signed_position && <span className="text-gray-400">({rec.signed_position})</span>}
                    {rec.signed_at && <span className="text-gray-400">· {fmt(rec.signed_at)}</span>}
                </span>
                {version > 1 ? (
                    <button type="button" onClick={openHistory}
                        className="inline-flex items-center gap-1 text-[#006b5f] hover:underline cursor-pointer bg-transparent border-0 p-0">
                        <PiClockCounterClockwiseBold aria-hidden /> ฉบับที่ {version} · ดูประวัติ
                    </button>
                ) : null}
            </div>
            <Modal open={open} onCancel={() => setOpen(false)} footer={null} title="ประวัติการแก้ไข" width={720}>
                {loading ? <div className="py-10 text-center"><Spin /></div> : revs.length === 0 ? <Empty description="ไม่มีประวัติ" /> : (
                    <div className="space-y-3 max-h-[65vh] overflow-y-auto">
                        {revs.map(r => (
                            <div key={`${r.version}-${r.changed_at}`} className="border border-gray-200 rounded-lg p-3">
                                <div className="flex flex-wrap items-center gap-2 mb-1 text-sm">
                                    <Tag color={r.action === 'delete' ? 'red' : 'blue'} className="m-0!">
                                        ฉบับที่ {r.version} · {r.action === 'delete' ? 'ก่อนลบ' : 'ก่อนแก้ไข'}
                                    </Tag>
                                    <span className="text-gray-600">{r.action === 'delete' ? 'ลบ' : 'แก้'}โดย <b>{r.changed_name || '-'}</b> · {fmt(r.changed_at)}</span>
                                </div>
                                {r.reason && <div className="text-sm text-orange-700 mb-1">เหตุผล: {r.reason}</div>}
                                <div className="text-xs text-gray-600 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5">
                                    {Object.entries(r.content)
                                        .filter(([k]) => !['an', 'ward_code', 'created_at', 'updated_at', 'signed_at', 'signed_name', 'signed_position', 'nurse_name', 'shift'].includes(k))
                                        .map(([k, v]) => <div key={k} className="wrap-break-word"><span className="text-gray-400">{k}:</span> {showValue(v)}</div>)}
                                </div>
                                <div className="text-xs text-gray-400 mt-1">ลงนามฉบับนี้: {String(r.content.signed_name ?? r.content.nurse_name ?? '-')} · {fmt(r.content.signed_at as string)}</div>
                            </div>
                        ))}
                    </div>
                )}
            </Modal>
        </>
    );
}
