/**
 * ยุบเมนูให้เหลือหนึ่งบรรทัดต่อชื่อรายการอาหาร แล้วแยกจำนวนเป็นคอลัมน์ สามัญ / พิเศษ / VIP / สายยาง
 *
 * ชื่อเมนูในระบบคือ "{ลักษณะ} {หมวดโรค} ({ประเภทห้อง})" เช่น "ข้าวสวย จืด (สามัญ)" "ข้าวสวย (พิเศษ)"
 * ตารางที่ต้องจัดส่งนับตามชื่อรายการ (ข้าวสวย) อย่างเดียว ตัดทั้งประเภทห้องและหมวดโรคออก
 * ว่าเตียงไหนได้จืด / เบาหวาน ดูที่ตารางรายเตียง
 * แยกคอลัมน์ด้วย food_type_id ไม่ใช่วงเล็บท้ายชื่อ (วงเล็บตัดออกเพื่อแสดงผลเท่านั้น)
 * NPO ไม่อยู่ในตาราง เพราะไม่ต้องจัดส่ง แต่นับแยกไว้ให้ผู้เรียกบอกในแถวรวม
 */

export const TYPE_COLUMNS = [
    { id: 1, key: 'normal', label: 'สามัญ' },
    { id: 2, key: 'special', label: 'พิเศษ' },
    { id: 3, key: 'vip', label: 'VIP' },
    { id: 4, key: 'tube', label: 'สายยาง' },
] as const;
export type TypeKey = typeof TYPE_COLUMNS[number]['key'] | 'other';

const NPO_TYPE_ID = 9;
const ROOM_SUFFIX = /\s*\((สามัญ|พิเศษ|VIP|สายยาง)\)\s*$/i;

export interface MenuByTypeRow {
    name: string;
    categories: string[];
    qty: Record<TypeKey, number>;
    total: number;
}

export interface MenuIn { food_name: string; qty: number; food_type_id?: number | null; categories?: string[] }

/** ตัดประเภทห้องในวงเล็บท้ายชื่อ แล้วตัดชื่อหมวดโรคที่ต่อท้าย ("ข้าวสวย เบาหวาน จืด (สามัญ)" → "ข้าวสวย") */
export function baseName(foodName: string, categories: string[]) {
    let name = foodName.replace(ROOM_SUFFIX, '').trim();
    const cats = [...categories].sort((a, b) => b.length - a.length);
    for (let changed = true; changed;) {
        changed = false;
        for (const c of cats) {
            if (c && name.toLowerCase().endsWith(' ' + c.toLowerCase())) {
                name = name.slice(0, -(c.length + 1)).trim();
                changed = true;
            }
        }
    }
    return name || foodName;
}

export function menuByType(menus: MenuIn[]) {
    const rows = new Map<string, MenuByTypeRow>();
    let npo = 0;
    for (const m of menus) {
        const isNpo = m.food_type_id === NPO_TYPE_ID || (m.food_type_id == null && m.food_name.toUpperCase().includes('NPO'));
        if (isNpo) { npo += m.qty; continue; }
        const name = baseName(m.food_name, m.categories ?? []);
        const col: TypeKey = TYPE_COLUMNS.find(c => c.id === m.food_type_id)?.key ?? 'other';
        const r = rows.get(name) ?? {
            name, categories: m.categories ?? [],
            qty: { normal: 0, special: 0, vip: 0, tube: 0, other: 0 }, total: 0,
        };
        r.qty[col] += m.qty;
        r.total += m.qty;
        rows.set(name, r);
    }
    const list = [...rows.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'th'));
    const sum = list.reduce((s, r) => {
        for (const k of Object.keys(r.qty) as TypeKey[]) s[k] += r.qty[k];
        return s;
    }, { normal: 0, special: 0, vip: 0, tube: 0, other: 0 } as Record<TypeKey, number>);
    return { rows: list, sum, npo, hasOther: sum.other > 0 };
}
