import React from 'react';
import { Text as PdfText } from '@react-pdf/renderer';

/**
 * Text ของ react-pdf ที่พิมพ์ภาษาไทยได้ครบ — ใช้แทน Text จาก '@react-pdf/renderer' ในทุกเอกสาร PDF
 *
 * สระอำ (U+0E33) ฟอนต์ Sarabun แยกเป็นสองรูป (นิคหิต + สระอา) แล้ว react-pdf นับตำแหน่งตัวอักษรเพี้ยน
 * ข้อความที่มี "ำ" จะหายตัวท้ายไปหนึ่งตัวต่อสระอำหนึ่งตัว (จำกัด → จำกั, ผู้จัดทำ → ผู้จัดทํ, ลำดับ → ลำดั)
 * เขียนสระอำเป็นสองตัวตั้งแต่ต้น (ํ + า) — รูปที่พิมพ์ออกมาเหมือนเดิมทุกประการ
 */
export const fixThai = (c: React.ReactNode): React.ReactNode =>
    typeof c === 'string' ? c.replace(/ำ/g, 'ํา') : Array.isArray(c) ? c.map(fixThai) : c;

type PageInfo = { pageNumber: number; totalPages: number; subPageNumber: number; subPageTotalPages: number };
type TextProps = React.ComponentProps<typeof PdfText> & {
    children?: React.ReactNode;
    /** เลขหน้า ฯลฯ — ผลลัพธ์ผ่าน fixThai ด้วย */
    render?: (info: PageInfo) => React.ReactNode;
};

export function Text({ children, render, ...rest }: TextProps) {
    return (
        <PdfText {...rest} {...(render ? { render: (info: PageInfo) => fixThai(render(info)) } : {})}>
            {fixThai(children)}
        </PdfText>
    );
}
