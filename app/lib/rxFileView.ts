'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';

/**
 * วิธีแสดงไฟล์ใบสั่งยาที่มีหลายไฟล์ — ค่าตั้งระดับระบบ (system_settings.rx_file_view) แอดมินเลือก
 *
 * tabs  = แถบ "หน้า 1 / หน้า 2" ดูทีละไฟล์ (แบบเดิม)
 * stack = ทุกไฟล์เรียงต่อกันลงมาในช่องเดียว เลื่อนอ่านต่อเนื่อง ไม่ต้องกดสลับ
 */
export type RxFileView = 'tabs' | 'stack';

export const RX_FILE_VIEW_API = '/api/v1/system/rx-file-view-setting';

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/*
  ถามเซิร์ฟเวอร์ครั้งเดียวต่อการเปิดหน้า แล้วใช้ร่วมกันทุกตัวดูไฟล์
  ห้องยาเปิดดูใบเป็นร้อยใบต่อเวร ไม่ควรยิงคำขอเพิ่มทุกครั้งที่เปิดใบ
  อ่านไม่ได้ = แบบแท็บ (แบบเดิม) หน้าจอยังใช้งานได้ ไม่ค้างรอ
*/
let cached: Promise<RxFileView> | null = null;

export const fetchRxFileView = (): Promise<RxFileView> => {
    cached ??= axios.get(RX_FILE_VIEW_API, { headers: authHeaders(), timeout: 8000 })
        .then(res => (res.data?.data?.mode === 'stack' ? 'stack' : 'tabs') as RxFileView)
        .catch(() => {
            cached = null; /* ล้มแล้วให้ลองใหม่รอบหน้า ไม่จำความล้มเหลวไว้ทั้งเวร */
            return 'tabs' as RxFileView;
        });
    return cached;
};

/** แอดมินเพิ่งบันทึกค่าใหม่ในแท็บนี้ ให้ตัวดูไฟล์ใช้ค่าใหม่ทันทีโดยไม่ต้องโหลดหน้าใหม่ */
export const setCachedRxFileView = (mode: RxFileView) => {
    cached = Promise.resolve(mode);
};

/** null = ยังไม่รู้ (ใช้ช่วงสั้น ๆ ตอนเปิดหน้าครั้งแรก) */
export function useRxFileView(): RxFileView | null {
    const [mode, setMode] = useState<RxFileView | null>(null);
    useEffect(() => {
        let alive = true;
        void fetchRxFileView().then(m => { if (alive) setMode(m); });
        return () => { alive = false; };
    }, []);
    return mode;
}
