'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStoredViewAs, type ViewAs } from './viewAs';
import { MENU, BASE_LINKS, MENU_ACCESS_ITEM, defaultGroupsOf, type MenuGroup, type MenuItem, type MenuSection } from './menu';

/**
 * กลุ่มของผู้ใช้ และเมนูที่กลุ่มนั้นเห็น
 *
 * เซิร์ฟเวอร์บอกสองอย่าง: ผู้ใช้อยู่กลุ่มไหน และมีข้อยกเว้นอะไรบ้าง
 * ส่วนค่าเริ่มต้นของแต่ละเมนูอยู่ในสารบัญฝั่งหน้าจอ (menu.tsx) เมนูใหม่จึงใช้งานได้ทันที
 * โดยไม่ต้องรอใครไปเพิ่มแถวในฐานข้อมูล
 *
 * ระหว่างที่ยังไม่รู้คำตอบ (ready = false) หน้าจอควรยังไม่วาดเมนู
 * ไม่ใช่วาดทุกเมนูไว้ก่อนแล้วค่อยซ่อน เพราะเมนูที่กะพริบขึ้นมาครึ่งวินาทีก็ถูกกดได้
 */

export interface MenuAccess {
    ready: boolean;
    groups: MenuGroup[];
    groupLabels: string[];
    /** สิทธิ์จริงของบัญชี ไม่เปลี่ยนตามมุมมองที่เลือกดู — หน้าที่กันเฉพาะแอดมินใช้ค่านี้ */
    isAdmin: boolean;
    /** แอดมินกำลังดูเมนูในมุมมองของกลุ่มนี้อยู่ · null = มุมมองของตัวเอง */
    viewAs: ViewAs | null;
    /** เลือกมุมมองไว้ แต่อ่านตารางสิทธิ์ไม่ได้ จึงยังแสดงเมนูของตัวเอง */
    viewAsFailed: boolean;
    /** แสดงหมวดผู้ดูแลระบบไหม (แอดมินที่ไม่ได้กำลังดูมุมมองของกลุ่มอื่น) */
    showAdmin: boolean;
    majorName: string;
    /** เห็นเมนูนี้ไหม ใช้รหัสเมนูจากสารบัญ */
    can: (key: string) => boolean;
    /** หมวดที่เหลือหลังกรองแล้ว หมวดที่ไม่เหลือเมนูเลยจะหายไปทั้งหมวด */
    sections: { section: MenuSection; items: MenuItem[] }[];
    baseLinks: MenuItem[];
}

interface AccessResponse {
    groups?: string[];
    group_labels?: string[];
    is_admin?: boolean;
    major_name?: string;
    overrides?: Record<string, boolean>;
    tasks?: string[];
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * @param endpoint ของเจ้าหน้าที่ใช้ค่าเริ่มต้น ส่วนหน้าจอบริษัทผู้รับจ้างส่ง /api/v1/vendor/menu-access
 * @param headers  token ของบริษัทอยู่คนละคุกกี้กับของเจ้าหน้าที่ จึงต้องส่งตัวอ่านของตัวเองมาด้วย
 */
export const useMenuAccess = (
    endpoint = '/api/v1/system/menu-access',
    headers: () => Record<string, string> = authHeaders,
    /*
      กลุ่มที่ใช้เมื่อถามเซิร์ฟเวอร์ไม่สำเร็จ

      หน้าจอของเจ้าหน้าที่ไม่ต้องใส่ เพราะไม่รู้ว่าคนที่นั่งอยู่เป็นใคร เหลือเมนูพื้นฐานไว้ก็ยังใช้งานได้
      แต่หน้าจอของบริษัทผู้รับจ้างรู้แน่นอนว่าเป็นกลุ่ม vendor ถ้าไม่ใส่ค่าสำรอง
      เน็ตสะดุดครั้งเดียวจะได้แถบข้างว่างเปล่าทั้งแถบ ซึ่งดูเหมือนระบบพัง
    */
    fallbackGroups: MenuGroup[] = [],
): MenuAccess => {
    const [baseReady, setReady] = useState(false);
    const [groups, setGroups] = useState<MenuGroup[]>([]);
    const [groupLabels, setGroupLabels] = useState<string[]>([]);
    const [isAdmin, setIsAdmin] = useState(false);
    const [majorName, setMajorName] = useState('');
    const [ownOverrides, setOverrides] = useState<Record<string, boolean>>({});
    const [ownTasks, setTasks] = useState<string[]>([]);

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const res = await fetch(endpoint, { headers: headers() });
                const json = await res.json();
                if (!alive) return;
                const d = (json?.data ?? {}) as AccessResponse;
                setGroups((d.groups ?? []).filter(Boolean) as MenuGroup[]);
                setGroupLabels(d.group_labels ?? []);
                setIsAdmin(d.is_admin === true);
                setMajorName(d.major_name ?? '');
                setOverrides(d.overrides ?? {});
                setTasks(d.tasks ?? []);
            } catch {
                /* ถามไม่ได้ (เน็ตสะดุด เซิร์ฟเวอร์ restart) ใช้กลุ่มสำรองของหน้าจอนั้น ไม่เดาเอง */
                if (alive) setGroups(fallbackGroups);
            } finally {
                if (alive) setReady(true);
            }
        })();
        return () => { alive = false; };
        /* ตัวอ่าน header เป็นฟังก์ชันคงที่ของแต่ละหน้าจอ ไม่ต้องเฝ้า ไม่งั้นยิงซ้ำทุกครั้งที่ re-render */
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [endpoint]);

    /*
      มุมมองของกลุ่มอื่น — ใช้ข้อยกเว้นจริงของกลุ่มนั้นจากตารางสิทธิ์ (เซิร์ฟเวอร์ให้อ่านเฉพาะแอดมิน)
      งานเฉพาะกิจเป็นของรายคน ไม่ใช่ของกลุ่ม จึงไม่นับในมุมมองนี้
    */
    const stored = useStoredViewAs();
    const wanted = isAdmin && endpoint === '/api/v1/system/menu-access' ? stored : null;
    const [matrix, setMatrix] = useState<{ menu_key: string; group_key: string; visible: boolean }[] | 'failed' | null>(null);
    const needMatrix = wanted !== null && matrix === null;
    useEffect(() => {
        if (!needMatrix) return;
        let alive = true;
        (async () => {
            try {
                const res = await fetch('/api/v1/system/menu-access/matrix', { headers: authHeaders() });
                const json = await res.json();
                if (alive) setMatrix(json?.success && Array.isArray(json.data?.rows) ? json.data.rows : 'failed');
            } catch {
                if (alive) setMatrix('failed');
            }
        })();
        return () => { alive = false; };
    }, [needMatrix]);

    const viewAsFailed = wanted !== null && matrix === 'failed';
    const viewAs = viewAsFailed ? null : wanted;
    const ready = baseReady && !needMatrix;
    const effGroups = useMemo<MenuGroup[]>(
        () => (viewAs === null ? groups : viewAs === 'other' ? [] : [viewAs]), [viewAs, groups]);
    const overrides = useMemo(() => (viewAs === null ? ownOverrides : Object.fromEntries(
        (Array.isArray(matrix) ? matrix : []).filter(r => r.group_key === viewAs).map(r => [r.menu_key, r.visible]),
    ) as Record<string, boolean>), [viewAs, ownOverrides, matrix]);
    const tasks = useMemo(() => (viewAs === null ? ownTasks : []), [viewAs, ownTasks]);
    const showAdmin = isAdmin && viewAs === null;

    const can = useCallback((key: string) => {
        if (key === MENU_ACCESS_ITEM.key) return showAdmin;
        /* ผู้รับผิดชอบงานเฉพาะกิจเห็นเมนูของงานตัวเองเสมอ ข้อยกเว้นรายกลุ่มปิดไม่ได้ */
        for (const section of MENU) {
            const item = section.items.find(i => i.key === key);
            if (item?.tasks?.some(t => tasks.includes(t))) return true;
        }
        const override = overrides[key];
        if (override !== undefined) return override;
        for (const section of MENU) {
            const item = section.items.find(i => i.key === key);
            if (item) return defaultGroupsOf(section, item).some(g => effGroups.includes(g));
        }
        /* ไม่อยู่ในสารบัญ = เมนูพื้นฐาน ทุกคนเห็น */
        return true;
    }, [overrides, effGroups, showAdmin, tasks]);

    const sections = useMemo(() => MENU
        .map(section => ({ section, items: section.items.filter(i => can(i.key)) }))
        .filter(s => s.items.length > 0), [can]);

    return {
        ready, groups, groupLabels, isAdmin, viewAs, viewAsFailed, showAdmin, majorName, can, sections,
        baseLinks: BASE_LINKS,
    };
};
