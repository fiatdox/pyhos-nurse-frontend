'use client';

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
    Card, Button, Table, Input, Checkbox, Typography, Switch, Empty, Segmented, Tooltip, Tag,
} from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { TableColumnsType } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Swal from 'sweetalert2';
import Navbar from '../../components/Navbar';
import { PiForkKnifeBold, PiPlusBold, PiMagnifyingGlassBold, PiInfoBold, PiCheckBold } from 'react-icons/pi';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Title, Text } = Typography;

/*
  ประเภทห้อง เรียงตามลำดับเดียวกับฝั่งเซิร์ฟเวอร์
  ในฐานข้อมูลเป็นหนึ่งแถวต่อหนึ่งประเภท ชื่อ 'ข้าวต้มปลา (สามัญ)' เพราะครัวคิดต้นทุนและจัดถาดแยกตามประเภทห้อง
  แต่หน้าจอนี้รวมเป็นอาหารละแถว แล้วเปิด/ปิดแยกประเภทในแถวเดียวกัน
  (เดิมแสดงแถวละประเภท อาหารหนึ่งอย่างกระจายเป็นสามแถว คนใช้หาไม่เจอว่าเปิดประเภทไหนไว้บ้าง)
*/
const FOOD_CLASSES = ['สามัญ', 'พิเศษ', 'VIP', 'สายยาง'] as const;
type FoodClass = typeof FOOD_CLASSES[number];
const isFoodClass = (v: string | null): v is FoodClass => FOOD_CLASSES.includes(v as FoodClass);
/*
  อาหารหนึ่งชื่อเป็นได้กลุ่มเดียว: อาหารทางสายยาง หรืออาหารห้อง (สามัญ / พิเศษ / VIP)
  เพราะสายยางคิดราคาคนละแบบกับอาหารห้อง ถ้าปนกันพยาบาลเลือกผิดประเภทแล้วเงินผิด
*/
const TUBE: FoodClass = 'สายยาง';
const isTube = (c: string | null | undefined) => c === TUBE;
const ROOM_ONLY = FOOD_CLASSES.filter(c => !isTube(c));

/* จุดสีประจำประเภท ใช้คู่กับชื่อประเภทเสมอ ไม่ใช้สีอย่างเดียว */
const CLASS_DOT: Record<string, string> = {
    'สามัญ': 'bg-emerald-500',
    'พิเศษ': 'bg-blue-500',
    'VIP': 'bg-amber-500',
    'สายยาง': 'bg-violet-500',
};

/** ตัดวงเล็บประเภทที่ผู้ใช้พิมพ์ติดมาท้ายชื่อ ให้ตัวอย่างบนหน้าจอตรงกับที่เซิร์ฟเวอร์จะบันทึกจริง */
const stripClassSuffix = (name: string) =>
    name.replace(/\s*\(\s*(สามัญ|พิเศษ|VIP|สายยาง)\s*\)\s*$/i, '').trim();

/** หมวดอาหารเฉพาะโรค จากตาราง diet_categories (เบาหวาน / จืด / เก๊าต์ / Low fat ...) */
interface DietCategory {
    diet_category_id: number;
    name: string;
}

/** เทียบชื่อซ้ำแบบตัดช่องว่างและไม่สนตัวพิมพ์ ให้ตรงกับกติกาของเซิร์ฟเวอร์ */
const normalizeName = (name: string) => name.replace(/\s+/g, '').toLowerCase();

interface FoodItem {
    food_item_id: number;
    food_name: string;
    food_type_id: number | null;
    food_type_name: string | null;
    is_active: boolean;
    created_at: string | null;
    created_by_name: string | null;
    updated_at: string | null;
    updated_by_name: string | null;
    diet_category_ids: number[];
}

/** อาหารหนึ่งอย่าง รวมทุกประเภทห้องของมัน */
interface FoodGroup {
    key: string;
    name: string;
    variants: FoodItem[];
    /** หมวดอาหารเฉพาะโรคของอาหารนี้ (ว่าง = อาหารทั่วไป) */
    catIds: number[];
    /** ประเภทห้องที่ยังไม่มี (เฉพาะอาหารที่แยกประเภทห้อง ไม่รวมรายการพิเศษอย่างงดอาหาร) */
    missing: FoodClass[];
    activeCount: number;
    lastAdded: FoodItem | null;
}

const classRank = (t: string | null) => {
    const i = FOOD_CLASSES.indexOf(t as FoodClass);
    return i < 0 ? 99 : i;
};

export default function FoodItemsPage() {
    const [items, setItems] = useState<FoodItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [busyKey, setBusyKey] = useState<string | null>(null);

    const [foodName, setFoodName] = useState('');
    const [classes, setClasses] = useState<FoodClass[]>([]);
    const [categories, setCategories] = useState<DietCategory[]>([]);
    const [dietIds, setDietIds] = useState<number[]>([]);
    /* กรองตารางตามหมวด: 'all' | 0 (อาหารทั่วไป) | diet_category_id */
    const [catFilter, setCatFilter] = useState<'all' | number>('all');

    const [keyword, setKeyword] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'off'>('all');
    /* อาหารที่เพิ่งเพิ่ม ไฮไลต์แถวให้เห็นผลทันที */
    const [justAdded, setJustAdded] = useState<string | null>(null);

    const authHeaders = useCallback((): Record<string, string> => {
        const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
        return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
    }, []);

    const errorText = (error: unknown) => axios.isAxiosError(error)
        ? error.response?.data?.message ?? 'กรุณาลองใหม่อีกครั้ง'
        : 'กรุณาลองใหม่อีกครั้ง';

    const fetchItems = useCallback(async () => {
        setLoading(true);
        try {
            const res = await axios.get('/api/v1/nutrition/food-items', { headers: authHeaders() });
            if (res.data?.success) {
                setItems((res.data.data ?? []).map((i: FoodItem) => ({ ...i, diet_category_ids: i.diet_category_ids ?? [] })));
                setCategories(res.data.categories ?? []);
            }
        } catch (error) {
            Swal.fire({ icon: 'error', title: 'ดึงรายการเมนูไม่สำเร็จ', text: errorText(error), timer: 3000, showConfirmButton: false });
        } finally {
            setLoading(false);
        }
    }, [authHeaders]);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดทะเบียนเมนูครั้งแรกตอนเปิดหน้า
    useEffect(() => { fetchItems(); }, [fetchItems]);

    /* รวมแถวในฐานข้อมูลเป็นอาหารละแถว เรียงตามชื่อ */
    const groups = useMemo(() => {
        const map = new Map<string, FoodGroup>();
        for (const it of items) {
            const name = stripClassSuffix(it.food_name) || it.food_name;
            const key = normalizeName(name);
            let g = map.get(key);
            if (!g) {
                g = { key, name, variants: [], catIds: it.diet_category_ids, missing: [], activeCount: 0, lastAdded: null };
                map.set(key, g);
            }
            g.variants.push(it);
        }
        for (const g of map.values()) {
            g.variants.sort((a, b) => classRank(a.food_type_name) - classRank(b.food_type_name));
            const has = new Set(g.variants.map(v => v.food_type_name));
            /* ปุ่ม "+ เพิ่มประเภท" ให้เฉพาะกลุ่มเดียวกัน: อาหารห้องไม่เสนอสายยาง สายยางไม่เสนอห้อง */
            const tube = g.variants.some(v => isTube(v.food_type_name));
            g.missing = g.variants.some(v => isFoodClass(v.food_type_name))
                ? FOOD_CLASSES.filter(c => !has.has(c) && isTube(c) === tube)
                : [];
            g.activeCount = g.variants.filter(v => v.is_active).length;
            g.lastAdded = g.variants
                .filter(v => v.created_at)
                .sort((a, b) => (b.created_at! > a.created_at! ? 1 : -1))[0] ?? null;
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'));
    }, [items]);

    /* ── ฟอร์มเพิ่มเมนู ── */
    const catName = useMemo(() => new Map(categories.map(c => [c.diet_category_id, c.name])), [categories]);
    /* หมวดที่ติ๊ก เรียงตามลำดับทะเบียน ให้ชื่อออกมาเหมือนที่เซิร์ฟเวอร์ประกอบ */
    const pickedCats = categories.filter(c => dietIds.includes(c.diet_category_id));
    const typedName = stripClassSuffix(foodName);
    /* ตัดชื่อหมวดที่พิมพ์ติดท้ายมาเอง จะได้ไม่เป็น "ข้าวต้ม เบาหวาน เบาหวาน" (กติกาเดียวกับเซิร์ฟเวอร์) */
    const plainName = [...pickedCats].reverse().reduce((n, c) => {
        const tail = ` ${c.name}`;
        return n.toLowerCase().endsWith(tail.toLowerCase()) ? n.slice(0, -tail.length).trim() : n;
    }, typedName);
    const baseName = plainName ? [plainName, ...pickedCats.map(c => c.name)].join(' ') : '';
    /* ชื่อที่กรอกตรงกับอาหารที่มีอยู่ → ประเภทที่มีแล้วติ๊กไม่ได้ ไม่ต้องรอให้เซิร์ฟเวอร์บอกว่าข้าม */
    const existing = baseName ? groups.find(g => g.key === normalizeName(baseName)) : undefined;
    const existingClasses = new Set(existing?.variants.map(v => v.food_type_name) ?? []);
    /* กลุ่มที่ล็อกไว้: จากที่ติ๊กอยู่ หรือจากเมนูชื่อนี้ที่มีอยู่แล้ว (null = ยังไม่ล็อก) */
    const lockTube: boolean | null = existing?.variants.some(v => isTube(v.food_type_name)) ? true
        : existing?.variants.some(v => isFoodClass(v.food_type_name)) ? false
        : classes.length ? classes.some(isTube) : null;
    const blocked = (c: FoodClass) => lockTube !== null && isTube(c) !== lockTube;
    const pickable = FOOD_CLASSES.filter(c => classes.includes(c) && !existingClasses.has(c) && !blocked(c));
    const allTaken = !!existing && FOOD_CLASSES.filter(c => !blocked(c)).every(c => existingClasses.has(c));
    const canSave = !!baseName && pickable.length > 0;
    const whyDisabled = !baseName
        ? 'กรอกชื่ออาหารก่อน'
        : allTaken
            ? 'อาหารนี้มีครบทุกประเภทห้องแล้ว'
            : pickable.length === 0 ? 'ติ๊กประเภทห้องอย่างน้อย 1 ประเภท' : '';

    const handleCreate = async () => {
        if (!canSave) return;
        setSaving(true);
        try {
            const res = await axios.post('/api/v1/nutrition/food-items',
                { food_name: plainName, classes: pickable, diet_category_ids: pickedCats.map(c => c.diet_category_id) },
                { headers: authHeaders() });
            if (res.data?.success) {
                Swal.fire({ icon: 'success', title: res.data.message, timer: 2000, showConfirmButton: false });
                setJustAdded(normalizeName(baseName));
                /* ค้นด้วยชื่อที่เพิ่งเพิ่ม ให้เห็นแถวผลลัพธ์ทันที ไม่ต้องไล่หาในหน้าอื่นของตาราง */
                setKeyword(baseName);
                setStatusFilter('all');
                setFoodName('');
                setClasses([]);
                setDietIds([]);
                setCatFilter('all');
                await fetchItems();
            }
        } catch (error) {
            Swal.fire({ icon: 'error', title: 'เพิ่มเมนูไม่สำเร็จ', text: errorText(error) });
        } finally {
            setSaving(false);
        }
    };

    /* ── จัดการในตาราง ── */
    const handleToggle = async (g: FoodGroup, row: FoodItem, next: boolean) => {
        // ถามก่อนปิด เพราะเมนูจะหายจากหน้าสั่งอาหารทันที ส่วนรายการที่สั่งไปแล้วยังอยู่ครบ ไม่มีการลบแถว
        if (!next) {
            const confirm = await Swal.fire({
                icon: 'question',
                titleText: `ปิด "${g.name}" ห้อง${row.food_type_name ?? ''}?`,
                text: 'จะไม่ขึ้นให้เลือกในหน้าสั่งอาหาร แต่รายการที่สั่งไปแล้วยังอยู่ครบ เปิดกลับได้ทุกเมื่อ',
                showCancelButton: true,
                confirmButtonText: 'ปิดใช้งาน',
                cancelButtonText: 'ยกเลิก',
                confirmButtonColor: '#d97706',
            });
            if (!confirm.isConfirmed) return;
        }

        setBusyKey(`item:${row.food_item_id}`);
        try {
            const res = await axios.patch('/api/v1/nutrition/food-items/active',
                { food_item_id: row.food_item_id, is_active: next },
                { headers: authHeaders() });
            if (res.data?.success) {
                setItems(prev => prev.map(i => i.food_item_id === row.food_item_id ? { ...i, is_active: next } : i));
                Swal.fire({ icon: 'success', title: res.data.message, timer: 1500, showConfirmButton: false });
            }
        } catch (error) {
            Swal.fire({ icon: 'error', title: 'แก้ไขไม่สำเร็จ', text: errorText(error) });
        } finally {
            setBusyKey(null);
        }
    };

    const handleAddClass = async (g: FoodGroup, cls: FoodClass) => {
        const confirm = await Swal.fire({
            icon: 'question',
            titleText: `เพิ่ม "${g.name} (${cls})"?`,
            text: `จะขึ้นให้เลือกในหน้าสั่งอาหารของผู้ป่วยห้อง${cls}ทันที`,
            showCancelButton: true,
            confirmButtonText: 'เพิ่ม',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#006b5f',
        });
        if (!confirm.isConfirmed) return;

        setBusyKey(`add:${g.key}:${cls}`);
        try {
            const res = await axios.post('/api/v1/nutrition/food-items',
                { food_name: g.name, classes: [cls], diet_category_ids: g.catIds },
                { headers: authHeaders() });
            if (res.data?.success) {
                Swal.fire({ icon: 'success', title: res.data.message, timer: 1500, showConfirmButton: false });
                setJustAdded(g.key);
                await fetchItems();
            }
        } catch (error) {
            Swal.fire({ icon: 'error', title: 'เพิ่มไม่สำเร็จ', text: errorText(error) });
        } finally {
            setBusyKey(null);
        }
    };

    /* ── ตัวกรอง ── */
    const counts = useMemo(() => ({
        all: groups.length,
        active: groups.filter(g => g.activeCount > 0).length,
        off: groups.filter(g => g.activeCount < g.variants.length).length,
    }), [groups]);

    const filtered = useMemo(() => {
        const kw = normalizeName(keyword);
        return groups.filter(g => {
            if (statusFilter === 'active' && g.activeCount === 0) return false;
            if (statusFilter === 'off' && g.activeCount === g.variants.length) return false;
            if (catFilter === 0 && g.catIds.length > 0) return false;
            if (typeof catFilter === 'number' && catFilter > 0 && !g.catIds.includes(catFilter)) return false;
            return !kw || g.key.includes(kw);
        });
    }, [groups, keyword, statusFilter, catFilter]);

    const catCount = (id: number) => id === 0
        ? groups.filter(g => g.catIds.length === 0).length
        : groups.filter(g => g.catIds.includes(id)).length;

    /* ป้ายประเภทห้อง + สวิตช์ ใช้ทั้งคอลัมน์ของจอกว้าง และใต้ชื่ออาหารบนมือถือ */
    const renderVariants = (g: FoodGroup) => (
                <div className="flex flex-wrap items-center gap-2">
                    {g.variants.map(v => (
                        <label
                            key={v.food_item_id}
                            className={`inline-flex items-center gap-2 rounded-full border pl-3 pr-1.5 py-1 cursor-pointer select-none ${v.is_active
                                ? 'border-emerald-300 bg-emerald-50'
                                : 'border-gray-300 bg-gray-100'}`}
                        >
                            <span className={`h-2 w-2 rounded-full ${CLASS_DOT[v.food_type_name ?? ''] ?? 'bg-gray-400'}`} aria-hidden />
                            <span className={`text-sm ${v.is_active ? 'font-medium' : 'text-gray-500 line-through'}`}>
                                {v.food_type_name ?? 'ไม่ระบุประเภท'}
                            </span>
                            <Switch
                                size="small"
                                checked={v.is_active}
                                loading={busyKey === `item:${v.food_item_id}`}
                                onChange={next => handleToggle(g, v, next)}
                                aria-label={`${g.name} ห้อง${v.food_type_name ?? ''}: ${v.is_active ? 'เปิด' : 'ปิด'}ให้สั่งอยู่`}
                            />
                        </label>
                    ))}
                    {g.missing.map(c => (
                        <Tooltip key={c} title={`ยังไม่มีเมนูนี้สำหรับห้อง${c} กดเพื่อเพิ่ม`}>
                            <Button
                                size="small"
                                type="dashed"
                                shape="round"
                                icon={<PiPlusBold />}
                                loading={busyKey === `add:${g.key}:${c}`}
                                onClick={() => handleAddClass(g, c)}
                                className="text-gray-500!"
                            >
                                {c}
                            </Button>
                        </Tooltip>
                    ))}
                </div>
    );

    const columns: TableColumnsType<FoodGroup> = [
        {
            title: 'ชื่ออาหาร', key: 'name',
            render: (_, g) => (
                <div className="md:min-w-48">
                    <span className={`font-semibold ${g.activeCount === 0 ? 'text-gray-400' : ''}`}>{g.name}</span>
                    {justAdded === g.key && <Tag color="green" className="ml-2!">เพิ่งเพิ่ม</Tag>}
                    {g.catIds.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                            {g.catIds.map(id => (
                                <Tag key={id} color="purple" className="m-0! text-xs">{catName.get(id) ?? `หมวด ${id}`}</Tag>
                            ))}
                        </div>
                    )}
                    <div className="text-xs text-gray-500 mt-0.5">
                        {g.activeCount === 0
                            ? 'ปิดทุกประเภท · ไม่ขึ้นในหน้าสั่งอาหาร'
                            : `เปิดให้สั่ง ${g.activeCount} จาก ${g.variants.length} ประเภท`}
                    </div>
                    <div className="md:hidden mt-2">{renderVariants(g)}</div>
                </div>
            ),
        },
        {
            title: 'ประเภทห้อง · เปิดให้สั่งได้ไหม', key: 'variants',
            responsive: ['md'],
            render: (_, g) => renderVariants(g),
        },
        {
            title: 'เพิ่มล่าสุดโดย', key: 'created', width: 170, responsive: ['lg'],
            render: (_, g) => g.lastAdded?.created_by_name
                ? <div className="text-xs leading-tight">
                    <div>{g.lastAdded.created_by_name}</div>
                    <div className="text-gray-400">{dayjs(g.lastAdded.created_at).format('DD/MM/BBBB HH:mm')}</div>
                </div>
                : <span className="text-gray-400 text-xs">ข้อมูลเดิม</span>,
        },
    ];

    return (
        <div className="bg-slate-50 min-h-screen font-sans">
            <Navbar />
            <div className="p-4 sm:p-6 max-w-6xl mx-auto flex flex-col gap-4">
                <div className="flex items-center gap-3">
                    <div className="bg-[#006b5f] p-2.5 rounded-xl shadow-md">
                        <PiForkKnifeBold className="w-6 h-6 text-white" />
                    </div>
                    <div>
                        <Title level={4} className="m-0!">จัดการรายการเมนูอาหาร</Title>
                        <Text type="secondary" className="text-sm">
                            เมนูที่เปิดอยู่จะขึ้นให้หอผู้ป่วยเลือกในหน้าสั่งอาหาร แยกตามประเภทห้องของผู้ป่วย
                        </Text>
                    </div>
                </div>

                {/* ─── ฟอร์มเพิ่มเมนู ─── */}
                <Card size="small" title={<span className="flex items-center gap-2"><PiPlusBold /> เพิ่มเมนูใหม่</span>}
                    className="shadow-sm rounded-xl">
                    <div className="grid gap-4 md:grid-cols-[1fr_auto]">
                        <div>
                            <label htmlFor="food-name" className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                                <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">1</span>
                                ชื่ออาหาร
                            </label>
                            <Input
                                id="food-name"
                                size="large"
                                value={foodName}
                                onChange={e => setFoodName(e.target.value)}
                                onPressEnter={handleCreate}
                                placeholder="เช่น ข้าวต้มปลา"
                                maxLength={100}
                                allowClear
                            />
                            <div className="text-xs text-gray-500 mt-1">
                                ไม่ต้องพิมพ์ (สามัญ) / (พิเศษ) / (VIP) ต่อท้าย ระบบเติมให้เองตามประเภทที่ติ๊ก
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                                <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">2</span>
                                ประเภทห้องที่สั่งได้
                                <Button type="link" size="small" className="p-0! h-auto!"
                                    onClick={() => setClasses((lockTube ? [TUBE] : ROOM_ONLY).filter(c => !existingClasses.has(c)))}>
                                    {lockTube ? 'เลือกสายยาง' : 'เลือกสามัญ / พิเศษ / VIP'}
                                </Button>
                            </div>
                            <Checkbox.Group value={classes} onChange={v => setClasses(v as FoodClass[])} className="flex! flex-wrap gap-2">
                                {FOOD_CLASSES.map(c => {
                                    const taken = existingClasses.has(c);
                                    const off = taken || blocked(c);
                                    const on = classes.includes(c) && !off;
                                    const label = (
                                        <label key={c} className={`flex items-center gap-2 rounded-lg border px-3 h-10 ${isTube(c) ? 'ml-2' : ''} ${off
                                            ? 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
                                            : on ? 'border-emerald-500 bg-emerald-50 cursor-pointer' : 'border-gray-300 cursor-pointer'}`}>
                                            <Checkbox value={c} disabled={off} />
                                            <span className={`h-2 w-2 rounded-full ${off ? 'bg-gray-300' : CLASS_DOT[c]}`} aria-hidden />
                                            <span className={`text-sm font-medium ${blocked(c) && !taken ? 'line-through' : ''}`}>{c}</span>
                                            {taken && <span className="text-xs">(มีแล้ว)</span>}
                                        </label>
                                    );
                                    return blocked(c) && !taken
                                        ? <Tooltip key={c} title={isTube(c) ? 'อาหารห้อง (สามัญ / พิเศษ / VIP) เลือกสายยางร่วมไม่ได้' : 'อาหารสายยาง เลือกสามัญ / พิเศษ / VIP ร่วมไม่ได้'}>{label}</Tooltip>
                                        : label;
                                })}
                            </Checkbox.Group>
                            <div className="text-xs text-gray-500 mt-1">
                                {lockTube === null
                                    ? 'อาหารห้อง (สามัญ / พิเศษ / VIP) กับอาหารสายยาง เลือกร่วมกันไม่ได้ เพราะคิดราคาคนละแบบ'
                                    : lockTube
                                        ? `อาหารสายยาง${existing ? ' (ชื่อนี้มีเป็นสายยางอยู่แล้ว)' : ''} · ติ๊กสายยางออกก่อนถ้าจะเลือกห้อง`
                                        : `อาหารห้อง${existing ? ' (ชื่อนี้มีเป็นอาหารห้องอยู่แล้ว)' : ''} · สายยางใช้ชื่อแยก เช่น BD 1:1 250 ml`}
                            </div>
                        </div>
                    </div>

                    {categories.length > 0 && (
                        <div className="mt-4">
                            <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                                <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">3</span>
                                อาหารเฉพาะโรค
                                <span className="font-normal text-gray-500">(ไม่บังคับ · เลือกได้หลายหมวด · ไม่เลือก = อาหารทั่วไป)</span>
                            </div>
                            <Checkbox.Group value={dietIds} onChange={v => setDietIds(v as number[])} className="flex! flex-wrap gap-2">
                                {categories.map(c => {
                                    const on = dietIds.includes(c.diet_category_id);
                                    return (
                                        <label key={c.diet_category_id} className={`flex items-center gap-2 rounded-lg border px-3 h-10 cursor-pointer ${on
                                            ? 'border-purple-500 bg-purple-50' : 'border-gray-300'}`}>
                                            <Checkbox value={c.diet_category_id} />
                                            <span className="text-sm font-medium">{c.name}</span>
                                        </label>
                                    );
                                })}
                            </Checkbox.Group>
                            <div className="text-xs text-gray-500 mt-1">
                                ชื่อหมวดจะต่อท้ายชื่ออาหารให้เอง และใช้แยกยอดในแดชบอร์ด
                            </div>
                        </div>
                    )}

                    {existing && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm">
                            <PiInfoBold className="text-blue-600 mt-0.5 shrink-0" aria-hidden />
                            <span>
                                มี &quot;{existing.name}&quot; อยู่แล้วในประเภท {existing.variants.map(v => v.food_type_name ?? 'ไม่ระบุ').join(', ')}
                                {allTaken ? ' · ครบทุกประเภทแล้ว ถ้าต้องการเปิด/ปิด ใช้สวิตช์ในตารางด้านล่าง' : ' · ติ๊กเพิ่มได้เฉพาะประเภทที่ยังไม่มี'}
                            </span>
                        </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-gray-100 pt-3">
                        <Button
                            type="primary"
                            size="large"
                            icon={<PiPlusBold />}
                            loading={saving}
                            onClick={handleCreate}
                            disabled={!canSave}
                        >
                            {pickable.length > 1 ? `เพิ่ม ${pickable.length} เมนู` : 'เพิ่มเมนู'}
                        </Button>
                        {canSave ? (
                            <span className="flex flex-wrap items-center gap-1.5 text-sm">
                                <span className="text-gray-500">จะได้:</span>
                                {pickable.map(c => (
                                    <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-2.5 py-0.5">
                                        <span className={`h-2 w-2 rounded-full ${CLASS_DOT[c]}`} aria-hidden />
                                        {baseName} ({c})
                                    </span>
                                ))}
                            </span>
                        ) : (
                            <span className="text-sm text-gray-500">{whyDisabled}</span>
                        )}
                    </div>
                </Card>

                {/* ─── ทะเบียนเมนู ─── */}
                <Card size="small" className="shadow-sm rounded-xl"
                    title={<span>เมนูทั้งหมด <span className="font-normal text-gray-500">({counts.all.toLocaleString('th-TH')} อย่าง)</span></span>}>
                    <div className="flex flex-wrap items-center gap-3 mb-3">
                        <Input
                            value={keyword}
                            onChange={e => { setKeyword(e.target.value); setJustAdded(null); }}
                            placeholder="ค้นหาชื่ออาหาร"
                            prefix={<PiMagnifyingGlassBold className="text-gray-400" />}
                            allowClear
                            className="w-full! sm:w-64!"
                            aria-label="ค้นหาชื่ออาหาร"
                        />
                        <Segmented
                            value={statusFilter}
                            onChange={v => setStatusFilter(v as typeof statusFilter)}
                            options={[
                                { label: `ทั้งหมด ${counts.all}`, value: 'all' },
                                { label: `เปิดให้สั่ง ${counts.active}`, value: 'active' },
                                { label: `มีประเภทที่ปิดอยู่ ${counts.off}`, value: 'off' },
                            ]}
                        />
                    </div>

                    {categories.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 mb-3">
                            <span className="text-sm text-gray-500">อาหารเฉพาะโรค:</span>
                            {([['all', 'ทั้งหมด', counts.all], [0, 'อาหารทั่วไป', catCount(0)],
                                ...categories.map(c => [c.diet_category_id, c.name, catCount(c.diet_category_id)] as const)] as const)
                                .map(([v, label, n]) => (
                                    <Tag.CheckableTag key={String(v)} checked={catFilter === v}
                                        onChange={() => setCatFilter(v as 'all' | number)}
                                        className="border! border-gray-300! px-3! py-0.5! rounded-full! text-sm!">
                                        {label} {n}
                                    </Tag.CheckableTag>
                                ))}
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 text-xs text-gray-500">
                        <span className="flex items-center gap-1"><PiCheckBold className="text-emerald-600" aria-hidden /> สวิตช์เปิด = หอผู้ป่วยเลือกเมนูนี้ได้</span>
                        <span>สวิตช์ปิด = ซ่อนจากหน้าสั่งอาหาร (ของที่สั่งไปแล้วไม่หาย)</span>
                        <span className="flex items-center gap-1"><PiPlusBold aria-hidden /> ปุ่มเส้นประ = ประเภทห้องที่ยังไม่มี กดเพื่อเพิ่ม</span>
                    </div>

                    <Table
                        rowKey="key"
                        columns={columns}
                        dataSource={filtered}
                        rowClassName={g => (justAdded === g.key ? 'bg-emerald-50' : '')}
                        {...tableLoading(loading, filtered, <Empty description={keyword ? `ไม่พบ "${keyword}"` : 'ไม่พบรายการเมนู'} image={Empty.PRESENTED_IMAGE_SIMPLE} />)}
                        pagination={{ pageSize: 20, showSizeChanger: true, showTotal: t => `รวม ${t.toLocaleString('th-TH')} อย่าง` }}
                    />

                    <Text type="secondary" className="block mt-3 text-xs">
                        เมนูลบไม่ได้ ปิดได้อย่างเดียว เพราะใบสรุปและฉลากของวันเก่ายังอ้างถึงชื่อเมนูนั้นอยู่
                    </Text>
                </Card>
            </div>
        </div>
    );
}
