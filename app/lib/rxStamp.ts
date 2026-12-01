/**
 * ประทับตรา "สแกน" (และ "NG Tube") ลงในไฟล์ใบสั่งยา
 *
 * ประทับตอนหอกดส่ง (stampFileForUpload) ไฟล์ที่เก็บในระบบจึงมีตราอยู่ในตัว
 * เปิด ดาวน์โหลด หรือพิมพ์จากที่ไหนก็เห็นตรา ไม่ขึ้นกับหน้าจอของเรา
 * - ภาพ: วาดภาพลงผืนผ้าใบแล้ววาดตราทับ
 * - PDF: ให้ pdf.js วาดทีละหน้าเป็นภาพแล้ววาดตราทับทุกหน้า (ไม่ต้องเพิ่มไลบรารีแก้ PDF · ใบสแกนเป็นภาพอยู่แล้ว)
 * ไฟล์ที่ประทับแล้วตั้งชื่อลงท้าย STAMPED_SUFFIX ตัวดูไฟล์จะได้ไม่วาดซ้ำ
 * ใบเก่าที่ส่งก่อนมีการประทับตอนส่ง ตัวดูไฟล์ยังวาดตราให้ตอนแสดง (stampedPages)
 *
 * สีแดงตายตัว ไม่เปลี่ยนตามโหมดมืด เพราะอยู่บนกระดาษสีขาวเสมอ
 */

/** ชื่อไฟล์ที่ประทับตราแล้วตอนส่ง */
export const STAMPED_SUFFIX = '.stamped.jpg';
export const isStampedName = (name?: string | null) => !!name && name.toLowerCase().endsWith(STAMPED_SUFFIX);

/** ข้อความบนตรา */
export const stampLines = (tubeFeed?: boolean) => (tubeFeed ? ['สแกน', 'NG Tube'] : ['สแกน']);

/** ด้านยาวสุดของหน้า PDF ที่วาด — ราว 250 dpi บน A4 พอซูมดูตัวเลขเล็ก ๆ และพิมพ์ได้คม */
const PDF_MAX_SIDE = 2900;
/** กันไฟล์ผิดปกติหลายร้อยหน้ากินหน่วยความจำจนแท็บค้าง ใบสั่งยาจริงมีไม่กี่หน้า */
const PDF_MAX_PAGES = 30;

const RED = '#dc2626';

/** ฟอนต์ของหน้าเว็บ (Sarabun จาก next/font ซึ่งตั้งชื่อตระกูลแบบสุ่ม) — อ่านจากที่ body ใช้จริง */
const pageFont = () => {
    try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { return 'sans-serif'; }
};

/** วาดตรากลางแถบบนของหน้า ขนาดตามความกว้างหน้า (A4 กว้าง 21 ซม. → ตัวอักษรสูงราว 7 มม.) */
const drawStamp = async (canvas: HTMLCanvasElement, lines: string[]) => {
    const ctx = canvas.getContext('2d');
    if (!ctx || lines.length === 0) return;
    const w = canvas.width;
    const size = Math.max(18, Math.round(w * 0.032));
    const family = pageFont();
    const font = `700 ${size}px ${family}`;
    /* ฟอนต์ยังโหลดไม่เสร็จ canvas จะวาดด้วยฟอนต์สำรองเงียบ ๆ รอให้พร้อมก่อน */
    try { await document.fonts.load(font, lines.join('')); } catch { /* ใช้ฟอนต์สำรอง */ }
    ctx.save();
    ctx.font = font;
    const lineH = Math.round(size * 1.3);
    const padX = Math.round(size * 0.6), padY = Math.round(size * 0.25);
    const textW = Math.max(...lines.map(l => ctx.measureText(l).width));
    const boxW = Math.round(textW + padX * 2);
    const boxH = lineH * lines.length + padY * 2;
    /*
      กึ่งกลางของแถบบน 20% ของหน้า (แนวนอนกลางหน้า แนวตั้งกลางแถบ) — ตำแหน่งที่ผู้ใช้เลือก
      พื้นตราโปร่งครึ่งหนึ่ง แบบตรายาง ข้อความบนหัวใบที่อยู่ใต้ตรายังพอมองเห็น ไม่ถูกปิดทึบ
    */
    const h = canvas.height;
    const x = Math.round((w - boxW) / 2);
    const y = Math.max(Math.round(w * 0.02), Math.round(h * 0.10 - boxH / 2));
    const border = Math.max(2, Math.round(size * 0.1));
    const r = Math.round(size * 0.2);

    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, r);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    ctx.lineWidth = border;
    ctx.strokeStyle = RED;
    ctx.stroke();

    ctx.fillStyle = RED;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x + boxW / 2, y + padY + lineH * i + lineH / 2));
    ctx.restore();
};

const toJpeg = async (canvas: HTMLCanvasElement) => {
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(b => res(b), 'image/jpeg', 0.9));
    if (!blob) throw new Error('สร้างภาพไม่สำเร็จ');
    return blob;
};

const canvasOf = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
};

/**
 * ภาพ JPEG ที่ประทับตราแล้ว หน้าละหนึ่ง (lines ว่าง = แค่แปลงเป็นภาพ ไม่วาดตรา)
 * isStale = ถามว่าคำขอนี้ถูกแทนแล้วหรือยัง ถ้าใช่หยุดวาดหน้าที่เหลือทันที
 */
export async function stampedBlobs(
    blob: Blob, isPdf: boolean, lines: string[], isStale: () => boolean = () => false,
): Promise<Blob[]> {
    if (!isPdf) {
        const bitmap = await createImageBitmap(blob);
        const canvas = canvasOf(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
            /* PNG โปร่งใสแปลงเป็น JPEG แล้วพื้นจะดำ ลงพื้นขาวก่อน */
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0);
        }
        bitmap.close();
        await drawStamp(canvas, lines);
        return [await toJpeg(canvas)];
    }

    /* โหลด pdf.js เมื่อเปิด PDF จริงเท่านั้น ไลบรารีใหญ่ ไม่ควรติดมากับทุกหน้า */
    const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
    /* worker รวมอยู่ใน build ไม่ดึงจาก CDN เครือข่ายโรงพยาบาลออกอินเทอร์เน็ตไม่ได้ */
    GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
    const out: Blob[] = [];
    try {
        const pdf = await task.promise;
        const n = Math.min(pdf.numPages, PDF_MAX_PAGES);
        /* ทีละหน้า ไม่พร้อมกัน ผืนผ้าใบหน้าละหลายสิบ MB */
        for (let i = 1; i <= n; i++) {
            if (isStale()) break;
            const page = await pdf.getPage(i);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: PDF_MAX_SIDE / Math.max(base.width, base.height) });
            const canvas = canvasOf(viewport.width, viewport.height);
            const ctx = canvas.getContext('2d');
            if (!ctx) continue;
            /* พื้นขาวก่อน PDF บางไฟล์ไม่มีพื้น แปลงเป็น JPEG แล้วจะกลายเป็นพื้นดำ */
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            await drawStamp(canvas, lines);
            out.push(await toJpeg(canvas));
        }
        return out;
    } finally {
        void task.destroy();
    }
}

/** สำหรับตัวดูไฟล์: หน้าละหนึ่ง object URL (ผู้เรียกต้อง revokeObjectURL เอง) */
export async function stampedPages(
    blob: Blob, isPdf: boolean, lines: string[], isStale: () => boolean = () => false,
): Promise<string[]> {
    return (await stampedBlobs(blob, isPdf, lines, isStale)).map(b => URL.createObjectURL(b));
}

/**
 * ประทับตราลงในไฟล์ก่อนอัปโหลด (หน้าส่งใบสั่งยา) — คืนไฟล์ JPEG หน้าละไฟล์ ชื่อลงท้าย STAMPED_SUFFIX
 * ประทับไม่สำเร็จ (ไฟล์เสีย/เบราว์เซอร์ไม่รองรับ) คืนไฟล์เดิม ตัวดูไฟล์จะวาดตราให้ตอนแสดงแทน ไม่ให้ส่งใบไม่ได้
 */
export async function stampFileForUpload(file: File, tubeFeed: boolean): Promise<File[]> {
    if (isStampedName(file.name)) return [file];
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    try {
        const blobs = await stampedBlobs(file, isPdf, stampLines(tubeFeed));
        if (blobs.length === 0) return [file];
        const base = file.name.replace(/\.[^.]+$/, '') || 'rx';
        return blobs.map((b, i) => new File([b],
            `${base}${blobs.length > 1 ? `-p${i + 1}` : ''}${STAMPED_SUFFIX}`, { type: 'image/jpeg' }));
    } catch {
        return [file];
    }
}
