/*
  แปลงทะเบียนเมนูเป็นสามมิติ: ลักษณะอาหาร × หมวดอาหารเฉพาะโรค × ประเภทห้อง

  ชื่อเมนูในฐานข้อมูลเป็น "อาหารอ่อน เบาหวาน (สามัญ)" หนึ่งแถวต่อหนึ่งชุด
  หน้าสั่งอาหารให้พยาบาลเลือก "อาหารอ่อน" + "เบาหวาน" แล้วระบบหาแถวที่ตรงห้องของแต่ละเตียงเอง
  หมวดอ่านจาก diet_category_ids ไม่ใช่จากชื่อ ส่วนลักษณะอาหารได้จากชื่อที่ตัดหมวดกับวงเล็บห้องออก
*/

export interface NutritionMenu {
  food_item_id: number;
  food_name: string;
  food_type_id: number | null;
  food_type_name?: string | null;
  /** หมวดอาหารเฉพาะโรค (ว่าง = อาหารทั่วไป) */
  diet_category_ids?: number[];
}

export interface DietCategory {
  diet_category_id: number;
  name: string;
}

/** รหัสโรคที่ HIS บอกว่าเกี่ยวกับอาหาร ใช้แนะนำหมวด ไม่ได้เลือกแทนพยาบาล */
export interface DietHint {
  icd: string;
  label: string;
  category: string;
  source: 'ipd' | 'opd';
}

/** ประเภท "งดอาหาร (NPO)" ตรงกับ NPO_FOOD_TYPE_ID ฝั่งเซิร์ฟเวอร์ */
export const NPO_FOOD_TYPE_ID = 9;

/** ประเภทห้อง/ประเภทอาหารตามสัญญา (คิดราคาแยกกัน) ลำดับเดียวกับหน้าจัดการเมนู */
export const ROOM_CLASSES = ['สามัญ', 'พิเศษ', 'VIP', 'สายยาง'] as const;

export interface MenuInfo {
  item: NutritionMenu;
  base: string;
  cats: number[];
  cls: string | null;
  isNpo: boolean;
}

const CLASS_SUFFIX = /\s*\(\s*([^()]*)\s*\)\s*$/;

export const parseMenu = (item: NutritionMenu, catName: Map<number, string>): MenuInfo => {
  const isNpo = item.food_type_id === NPO_FOOD_TYPE_ID;
  const m = item.food_name.match(CLASS_SUFFIX);
  const cls = item.food_type_name ?? m?.[1]?.trim() ?? null;
  let base = item.food_name.replace(CLASS_SUFFIX, '').trim();
  const cats = [...(item.diet_category_ids ?? [])].sort((a, b) => a - b);
  // ตัดชื่อหมวดที่ต่อท้ายออก จากท้ายสุดย้อนขึ้นมา ตามที่หน้าจัดการเมนูประกอบชื่อไว้
  for (const id of [...cats].reverse()) {
    const tail = ` ${catName.get(id) ?? ''}`;
    if (tail.trim() && base.toLowerCase().endsWith(tail.toLowerCase())) base = base.slice(0, -tail.length).trim();
  }
  return { item, base, cats, cls, isNpo };
};

export const menuKey = (base: string, cats: number[], cls: string | null) =>
  `${base.replace(/\s+/g, '').toLowerCase()}|${[...cats].sort((a, b) => a - b).join(',')}|${cls ?? ''}`;

export interface MenuIndex {
  infos: MenuInfo[];
  byId: Map<number, MenuInfo>;
  byKey: Map<string, MenuInfo>;
  /** ลักษณะอาหารที่มีให้เลือก (ไม่รวม NPO) เรียงตามชื่อ */
  bases: string[];
  npo: MenuInfo | null;
}

export const buildMenuIndex = (menus: NutritionMenu[], categories: DietCategory[]): MenuIndex => {
  const catName = new Map(categories.map(c => [c.diet_category_id, c.name]));
  const infos = menus.map(m => parseMenu(m, catName));
  const byKey = new Map<string, MenuInfo>();
  for (const i of infos) if (!i.isNpo) byKey.set(menuKey(i.base, i.cats, i.cls), i);
  const bases = [...new Set(infos.filter(i => !i.isNpo).map(i => i.base))].sort((a, b) => a.localeCompare(b, 'th'));
  return {
    infos,
    byId: new Map(infos.map(i => [i.item.food_item_id, i])),
    byKey,
    bases,
    npo: infos.find(i => i.isNpo) ?? null,
  };
};

/** หมวดที่ผู้ป่วยมีรหัสโรค แต่เมนูนี้ไม่มี (ไม่เตือนกับ NPO / สายยาง ที่ไม่ใช่อาหารปกติ) */
export const missingHints = (info: MenuInfo | undefined, hints: DietHint[], catId: Map<string, number>) => {
  if (!info || info.isNpo || info.cls === 'สายยาง') return [];
  return hints.filter(h => {
    const id = catId.get(h.category);
    return id !== undefined && !info.cats.includes(id);
  });
};
