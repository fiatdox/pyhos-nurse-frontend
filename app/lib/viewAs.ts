'use client';

import { useSyncExternalStore } from 'react';
import type { MenuGroup } from './menu';

/**
 * "ดูในมุมมองของกลุ่ม…" — ผู้ดูแลระบบสลับดูว่าผู้ใช้แต่ละกลุ่มเห็นเมนูอะไร
 *
 * เปลี่ยนเฉพาะเมนูที่แสดง ไม่ได้เปลี่ยนบัญชีหรือสิทธิ์ เซิร์ฟเวอร์ยังเห็นเป็นแอดมินคนเดิม
 * เก็บใน sessionStorage: อยู่ข้ามหน้าในแท็บเดิม ปิดแท็บหรือออกจากระบบแล้วหาย
 * จะมีผลต่อเมื่อเซิร์ฟเวอร์ยืนยันว่าเป็นแอดมินเท่านั้น (ดู useMenuAccess)
 */
export type ViewAs = MenuGroup | 'other';

/** ไม่มีกลุ่มบริษัททำอาหาร: ใช้บัญชีและหน้าจอคนละชุด (/vendor) ไม่ได้เข้าหน้านี้ */
export const VIEW_AS_OPTIONS: { value: ViewAs; label: string }[] = [
    { value: 'nursing', label: 'งานพยาบาล' },
    { value: 'pharmacy', label: 'ห้องยา' },
    { value: 'nutrition', label: 'โภชนาการ' },
    { value: 'lab', label: 'เทคนิคการแพทย์' },
    { value: 'other', label: 'กลุ่มงานอื่น' },
];
export const viewAsLabel = (v: ViewAs) => VIEW_AS_OPTIONS.find(o => o.value === v)?.label ?? v;

const KEY = 'nurse-view-as';
const EVENT = 'nurse-view-as-change';

const subscribe = (cb: () => void) => {
    window.addEventListener(EVENT, cb);
    return () => window.removeEventListener(EVENT, cb);
};
const read = (): ViewAs | null => {
    try {
        const v = sessionStorage.getItem(KEY);
        return VIEW_AS_OPTIONS.find(o => o.value === v)?.value ?? null;
    } catch {
        return null;
    }
};

export const setViewAs = (v: ViewAs | null) => {
    try {
        if (v) sessionStorage.setItem(KEY, v);
        else sessionStorage.removeItem(KEY);
    } catch { /* โหมดส่วนตัวบางเบราว์เซอร์เขียนไม่ได้ */ }
    window.dispatchEvent(new Event(EVENT));
};

export const useStoredViewAs = () => useSyncExternalStore(subscribe, read, () => null);
