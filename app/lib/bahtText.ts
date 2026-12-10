/**
 * จำนวนเงินเป็นตัวอักษรภาษาไทย สำหรับเอกสารเบิกจ่าย เช่น 1,467.34 → "หนึ่งพันสี่ร้อยหกสิบเจ็ดบาทสามสิบสี่สตางค์"
 * รับเงินที่ปัดเป็นสตางค์แล้ว (ทศนิยม 2 ตำแหน่ง) · ติดลบไม่รองรับ (เอกสารเบิกจ่ายไม่มียอดติดลบ)
 */
const DIGIT = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

/** อ่านกลุ่มไม่เกิน 6 หลัก · ed = หลักหน่วยเป็น 1 แล้วอ่าน "เอ็ด" ได้ (มีหลักที่สูงกว่าอยู่) */
const read6 = (g: string, ed: boolean): string => {
    let out = '';
    const len = g.length;
    for (let i = 0; i < len; i++) {
        const d = Number(g[i]);
        const p = len - 1 - i;
        if (d === 0) continue;
        if (p === 1) out += d === 1 ? 'สิบ' : d === 2 ? 'ยี่สิบ' : `${DIGIT[d]}สิบ`;
        else if (p === 0) out += d === 1 && ed ? 'เอ็ด' : DIGIT[d];
        else out += DIGIT[d] + POS[p];
    }
    return out;
};

const readInt = (s: string): string => {
    const n = s.replace(/^0+/, '');
    if (!n) return '';
    const groups: string[] = [];
    let rest = n;
    while (rest.length > 6) { groups.unshift(rest.slice(-6)); rest = rest.slice(0, -6); }
    groups.unshift(rest);
    return groups.map((g, i) => {
        /* "เอ็ด" เมื่อมีหลักที่สูงกว่าหลักหน่วย ในกลุ่มนี้หรือกลุ่มล้านก่อนหน้า (11, 101, 1,000,001) */
        const ed = i > 0 || Number(g.slice(0, -1) || '0') > 0;
        return read6(g, ed) + (i < groups.length - 1 ? 'ล้าน' : '');
    }).join('');
};

export const bahtText = (amount: number): string => {
    if (!Number.isFinite(amount) || amount < 0) return '';
    const satangTotal = Math.round(amount * 100);
    const baht = Math.floor(satangTotal / 100);
    const satang = satangTotal % 100;
    const bahtPart = readInt(String(baht));
    if (!bahtPart && satang === 0) return 'ศูนย์บาทถ้วน';
    const satangPart = satang > 0 ? `${readInt(String(satang))}สตางค์` : '';
    return `${bahtPart ? `${bahtPart}บาท` : ''}${satangPart || 'ถ้วน'}`;
};
