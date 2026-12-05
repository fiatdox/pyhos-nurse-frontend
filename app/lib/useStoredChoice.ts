'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';

const noSubscribe = () => () => {};

/**
 * ค่าที่ผู้ใช้เลือกไว้แล้วจำลง localStorage (เช่น มุมมองตาราง/กระดาน เปิด/ปิดเสียง)
 *
 * อ่านผ่าน useSyncExternalStore แทนการ setState ใน useEffect หลัง mount
 * รอบเซิร์ฟเวอร์ได้ค่าเริ่มต้น แล้ว React สลับเป็นค่าที่จำไว้เองตอน hydrate โดยไม่ render ซ้อน
 * ค่าที่อ่านได้ต้องอยู่ใน allowed เท่านั้น ค่าแปลกปลอม/โหมดส่วนตัวที่อ่านไม่ได้ = ใช้ค่าเริ่มต้น
 */
export function useStoredChoice<T extends string>(
    key: string,
    fallback: T,
    allowed: readonly T[],
): [T, (v: T) => void] {
    const stored = useSyncExternalStore(
        noSubscribe,
        () => { try { return localStorage.getItem(key); } catch { return null; } },
        () => null,
    );
    /* เลือกในหน้านี้แล้วใช้ค่านั้นทันที ไม่ต้องรอ localStorage (ซึ่งอาจเขียนไม่ได้ในโหมดส่วนตัว) */
    const [picked, setPicked] = useState<T | null>(null);
    const value = picked ?? ((allowed as readonly string[]).includes(stored ?? '') ? (stored as T) : fallback);

    const set = useCallback((v: T) => {
        setPicked(v);
        try { localStorage.setItem(key, v); } catch { /* โหมดส่วนตัว จำไม่ได้ก็แค่กลับเป็นค่าเริ่มต้นรอบหน้า */ }
    }, [key]);

    return [value, set];
}
