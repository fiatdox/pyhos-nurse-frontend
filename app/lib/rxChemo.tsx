'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import { Tag } from 'antd';
import { PiFlaskBold } from 'react-icons/pi';

/**
 * ใบสั่งยาจากงานเคมีบำบัด
 *
 * ค่าตั้งระบบ (system_settings.rx_chemo) บอกว่าหอไหนคืองานเคมีบำบัด และแผนก HOSxP ที่ใช้ตรวจผู้ป่วยนอก
 * หอนั้นส่งใบได้ทั้งผู้ป่วยนอกที่มารับบริการวันนี้ และผู้ป่วยในที่นอนอยู่หอใดก็ได้
 * ห้องยาเห็นในคิวเดิม มีป้าย "เคมีบำบัด" ติด
 */

export const RX_CHEMO_API = '/api/v1/system/rx-chemo-setting';

export interface RxChemoSetting {
    ward: number | null;
    ward_name: string | null;
    departments: { depcode: string; department: string | null }[];
    updated_at: string | null;
    updated_by: string | null;
    can_manage: boolean;
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/* ถามครั้งเดียวต่อการเปิดหน้า อ่านไม่ได้ = ไม่มีหองานเคมีบำบัด หน้าจอทำงานแบบเดิม */
let cached: Promise<RxChemoSetting | null> | null = null;

export const fetchRxChemo = (): Promise<RxChemoSetting | null> => {
    cached ??= axios.get(RX_CHEMO_API, { headers: authHeaders(), timeout: 8000 })
        .then(res => (res.data?.data ?? null) as RxChemoSetting | null)
        .catch(() => { cached = null; return null; });
    return cached;
};

export const setCachedRxChemo = (v: RxChemoSetting) => { cached = Promise.resolve(v); };

/** หอที่เป็นงานเคมีบำบัด (null = ยังไม่ได้ตั้ง / ยังโหลดไม่เสร็จ) */
export function useRxChemoWard(): number | null {
    const [ward, setWard] = useState<number | null>(null);
    useEffect(() => {
        let alive = true;
        void fetchRxChemo().then(v => { if (alive) setWard(v?.ward ?? null); });
        return () => { alive = false; };
    }, []);
    return ward;
}

/**
 * ป้าย "เคมีบำบัด"
 *
 * สีม่วงทึบตามธรรมเนียมสากลของยาเคมีบำบัด (cytotoxic) — ทึบเพื่อไม่ให้สับสนกับป้าย "ฉบับแก้" ที่เป็นม่วงขอบ
 * สีตายตัวทั้งโหมดสว่างและมืด ตัวอักษรขาวบนม่วงเข้มอ่านชัดทั้งสองโหมด
 */
export function ChemoTag({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
    return (
        <Tag
            icon={<PiFlaskBold className="inline -mt-0.5 mr-0.5" />}
            style={{ background: '#6b21a8', borderColor: '#6b21a8', color: '#fff' }}
            className={`m-0! font-semibold ${compact ? 'text-[11px]!' : ''} ${className}`}
        >
            เคมีบำบัด
        </Tag>
    );
}
