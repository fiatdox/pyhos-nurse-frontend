/**
 * ยอดตามอาหารเฉพาะโรค (จืด เก๊าต์ เบาหวาน ...) จากรายการเมนู × จำนวน
 *
 * ใช้ร่วมกันทั้งหน้าจองานโภชนาการ หน้าครัวบริษัท และใบ PDF จะได้นับแบบเดียวกันทุกที่
 * เมนูที่มีหลายหมวด (เช่น เบาหวาน + จืด) นับในทุกหมวดที่มี · NPO แยกออกมา ไม่นับเป็นอาหารทั่วไป
 */
export interface DietTotals {
    /** ชื่อหมวด → จำนวนที่ เรียงจากมากไปน้อย */
    byCategory: [string, number][];
    general: number;
    npo: number;
    /** มีเมนูที่อยู่หลายหมวด ยอดรวมของหมวดจึงเกินยอดทั้งหมดได้ */
    multiCat: boolean;
}

export const isNpoFood = (name: string) => name.toUpperCase().includes('NPO');

export function dietTotals(menus: { food_name: string; qty: number; categories?: string[] }[]): DietTotals {
    const by = new Map<string, number>();
    let general = 0, npo = 0, multiCat = false;
    for (const m of menus) {
        if (isNpoFood(m.food_name)) { npo += m.qty; continue; }
        const cats = m.categories ?? [];
        if (cats.length > 1) multiCat = true;
        if (cats.length === 0) general += m.qty;
        for (const c of cats) by.set(c, (by.get(c) ?? 0) + m.qty);
    }
    // มากไปน้อย ครัวเห็นหมวดที่ต้องทำเยอะก่อน
    return { byCategory: [...by.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'th')), general, npo, multiCat };
}
