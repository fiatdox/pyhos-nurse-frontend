import * as echarts from 'echarts';
import * as XLSX from 'xlsx';
import dayjs from 'dayjs';

/* ส่งออกรายงานห้องยาเป็น Excel และรูปภาพ มีเฉพาะผลรวม ไม่มีข้อมูลผู้ป่วย */

/** ตัวกรองที่ใช้กับข้อมูลชุดนั้น เขียนกำกับไว้ในทุกไฟล์ที่ส่งออก */
export interface Scope { from: string; to: string; wards: string; priorities: string }

export type Cell = string | number | null;
/** หัวคอลัมน์พร้อมรูปแบบตัวเลข ส่งเป็นตัวเลขจริง ไม่ใช่ข้อความ เปิดใน Excel แล้วรวม/ทำกราฟต่อได้ */
export interface Col<T> { title: string; width?: number; z?: string; v: (r: T) => Cell }
export interface Sheet { cols: Col<unknown>[]; rows: unknown[] }

/** จับคู่คอลัมน์กับแถวให้ชนิดตรงกัน แล้วส่งต่อได้โดยไม่ต้องพกชนิดของแถวไปด้วย */
export const makeSheet = <T,>(rows: T[], cols: Col<T>[]): Sheet => ({ rows, cols: cols as Col<unknown>[] });

export const PCT = '0.0%';
export const DEC = '0.0';
export const INT = '#,##0';

export const thaiDate = (v: string) => dayjs(v).format('DD/MM/BBBB');
const scopeText = (s: Scope) => `ช่วงวันที่ ${thaiDate(s.from)} – ${thaiDate(s.to)} · หอ: ${s.wards} · ความด่วน: ${s.priorities}`;
const issuedText = () => `ออกรายงานเมื่อ ${dayjs().format('DD/MM/BBBB HH:mm')} น.`;

export const reportHead = (title: string, scope: Scope, note?: string): Cell[][] => [
    [title], [scopeText(scope)], [note ? `${note} · ${issuedText()}` : issuedText()], [],
];

export const appendSheet = (wb: XLSX.WorkBook, name: string, top: Cell[][], { cols, rows }: Sheet) => {
    const ws = XLSX.utils.aoa_to_sheet([...top, cols.map(c => c.title), ...rows.map(r => cols.map(c => c.v(r)))]);
    rows.forEach((_, i) => cols.forEach((c, j) => {
        const cell = ws[XLSX.utils.encode_cell({ r: top.length + 1 + i, c: j })];
        if (cell && c.z && cell.t === 'n') cell.z = c.z;
    }));
    ws['!cols'] = cols.map(c => ({ wch: c.width ?? 12 }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: top.length, c: 0 }, e: { r: top.length + rows.length, c: cols.length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, name);
};

const fileName = (title: string, s: Scope, ext: string) => (
    `${title.replace(/\s*[\\/:*?"<>|→]+\s*/g, '-')}_${s.from}_ถึง_${s.to}.${ext}`
);

export function exportChartExcel(title: string, scope: Scope, sheet: Sheet, note?: string) {
    const wb = XLSX.utils.book_new();
    appendSheet(wb, 'ข้อมูลกราฟ', reportHead(title, scope, note), sheet);
    XLSX.writeFile(wb, fileName(title, scope, 'xlsx'));
}

const IMG_WIDTH = 1100;
const PAD = 28;

/** ตัดบรรทัดตามช่องว่าง (รายชื่อหอที่เลือกอาจยาวเกินหนึ่งบรรทัด) */
const wrap = (ctx: CanvasRenderingContext2D, text: string, width: number) => {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    return [...lines, line];
};

/**
 * วาดกราฟใหม่นอกจอเป็นรูปพื้นขาว พร้อมหัวเรื่องและตัวกรอง
 * ไม่จับภาพจากจอ เพราะบนมือถือจะได้รูปแคบ และโหมดมืดจะได้พื้นดำที่พิมพ์ลงกระดาษไม่ได้
 */
export async function exportChartImage(title: string, scope: Scope, option: echarts.EChartsOption, height: number, note?: string) {
    const font = getComputedStyle(document.body).fontFamily;
    const chart = echarts.init(document.createElement('div'), null, { width: IMG_WIDTH - PAD * 2, height, devicePixelRatio: 2 });
    try {
        chart.setOption({ ...option, animation: false, textStyle: { ...option.textStyle, fontFamily: font } });
        const plot = chart.renderToCanvas({ pixelRatio: 2, backgroundColor: '#ffffff' });

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        const small = `14px ${font}`;
        ctx.font = small;
        const lines = [note, scopeText(scope)].flatMap(t => (t ? wrap(ctx, t, IMG_WIDTH - PAD * 2) : []));
        const top = PAD + 34 + lines.length * 21 + 14;

        canvas.width = IMG_WIDTH * 2;
        canvas.height = (top + height + 24 + PAD) * 2;
        ctx.scale(2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#0b0b0b';
        ctx.font = `600 22px ${font}`;
        ctx.fillText(title, PAD, PAD);
        ctx.fillStyle = '#52514e';
        ctx.font = small;
        lines.forEach((t, i) => ctx.fillText(t, PAD, PAD + 34 + i * 21));
        ctx.drawImage(plot, PAD, top, IMG_WIDTH - PAD * 2, height);
        ctx.font = `12px ${font}`;
        ctx.fillText(issuedText(), PAD, top + height + 10);

        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
        if (!blob) throw new Error('สร้างรูปไม่สำเร็จ');
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName(title, scope, 'png');
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
        chart.dispose();
    }
}
