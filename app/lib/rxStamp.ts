/**
 * ประทับตรา "สแกน" (และ "NG Tube") ลงในไฟล์ใบสั่งยา
 *
 * ประทับตอนหอกดส่ง (stampFileForUpload) ไฟล์ที่เก็บในระบบจึงมีตราอยู่ในตัว
 * เปิด ดาวน์โหลด หรือพิมพ์จากที่ไหนก็เห็นตรา ไม่ขึ้นกับหน้าจอของเรา
 * - PDF: ยังเป็น PDF เหมือนเดิม (pdf-lib วางภาพตราลงบนทุกหน้าของไฟล์ต้นฉบับ เนื้อเอกสารเดิมไม่ถูกแปลงหรือลดความคมชัด)
 *        ถ้าทำไม่ได้ (ไฟล์เสีย/หน้าถูกหมุนไว้) ค่อยถอยไปวาดเป็นภาพ JPEG แบบเดิม
 * - ภาพ: วาดภาพลงผืนผ้าใบแล้ววาดตราทับ ได้ JPEG
 * ไฟล์ที่ประทับแล้วตั้งชื่อลงท้าย .stamped.pdf / .stamped.jpg ตัวดูไฟล์จะได้ไม่วาดซ้ำ
 * ใบเก่าที่ส่งก่อนมีการประทับตอนส่ง ตัวดูไฟล์ยังวาดตราให้ตอนแสดง (stampedPages)
 *
 * สีแดงตายตัว ไม่เปลี่ยนตามโหมดมืด เพราะอยู่บนกระดาษสีขาวเสมอ
 */

/** ชื่อไฟล์ที่ประทับตราแล้วตอนส่ง */
export const STAMPED_SUFFIX = '.stamped.jpg';
export const STAMPED_PDF_SUFFIX = '.stamped.pdf';
export const isStampedName = (name?: string | null) => {
    const n = (name ?? '').toLowerCase();
    return n.endsWith(STAMPED_SUFFIX) || n.endsWith(STAMPED_PDF_SUFFIX);
};

/** ข้อความบนตรา */
export const stampLines = (tubeFeed?: boolean) => (tubeFeed ? ['สแกน', 'NG Tube'] : ['สแกน']);

/** ด้านยาวสุดของหน้า PDF ที่วาด — ราว 250 dpi บน A4 พอซูมดูตัวเลขเล็ก ๆ และพิมพ์ได้คม */
const PDF_MAX_SIDE = 2900;
/** กันไฟล์ผิดปกติหลายร้อยหน้ากินหน่วยความจำจนแท็บค้าง ใบสั่งยาจริงมีไม่กี่หน้า */
const PDF_MAX_PAGES = 30;
/** ภาพตราที่วางลงใน PDF วาดละเอียดกี่เท่าของหน่วย point (4 เท่า ≈ 288 dpi พิมพ์ได้คม) */
const PDF_STAMP_SCALE = 4;

const RED = '#dc2626';

/*
  ตำแหน่งตรา: แอดมินตั้งเองที่หน้า "การแสดงไฟล์ใบสั่งยา" (system_settings.rx_stamp)
  เก็บเป็นมิลลิเมตรบนกระดาษ A4 กว้าง 210 มม. ให้คนตั้งนึกภาพออก
  แปลงเป็นสัดส่วนของความกว้างหน้า จึงใช้ได้กับทุกความละเอียดของภาพ และ PDF ทุกขนาดหน้า
  ใช้ร่วมกันทั้งภาพและ PDF ตราจึงอยู่ที่เดียวกันไม่ว่าไฟล์จะเป็นชนิดไหน
*/
export interface StampPos {
    /** ระยะจากขอบซ้ายถึงขอบตรา (มม.) */
    left_mm: number;
    /** ระยะจากขอบบนถึงขอบตรา (มม.) */
    top_mm: number;
    /** ความสูงตัวอักษร (มม.) */
    size_mm: number;
}
const A4_WIDTH_MM = 210;
/** ค่าเริ่มต้น = ตำแหน่งที่ผู้ใช้เลือกไว้ก่อนมีหน้าตั้งค่า (บนซ้าย ห่างขอบ ≈ 11 มม. ตัวอักษร ≈ 7 มม.) */
export const DEFAULT_STAMP_POS: StampPos = { left_mm: 10.9, top_mm: 4.2, size_mm: 6.7 };
export const STAMP_LIMITS = {
    left_mm: { min: 0, max: 180 },
    top_mm: { min: 0, max: 260 },
    size_mm: { min: 4, max: 20 },
} as const;

const clampPos = (p: Partial<StampPos> | null | undefined): StampPos => {
    const pick = (k: keyof StampPos) => {
        const v = Number(p?.[k]);
        const { min, max } = STAMP_LIMITS[k];
        return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : DEFAULT_STAMP_POS[k];
    };
    return { left_mm: pick('left_mm'), top_mm: pick('top_mm'), size_mm: pick('size_mm') };
};

export const RX_STAMP_API = '/api/v1/system/rx-stamp-setting';

/*
  จำค่าไว้แค่ STAMP_POS_TTL_MS — หน้าส่งใบสั่งยามักเปิดค้างทั้งเวร (และ Next.js เปลี่ยนหน้าโดยไม่โหลดใหม่)
  ถ้าจำตลอดอายุแท็บ แอดมินเปลี่ยนตำแหน่งแล้วใบที่ส่งต่อจากนั้นยังได้ตำแหน่งเก่าจนกว่าจะรีเฟรช
  อ่านไม่ได้ใช้ค่าเริ่มต้น การส่งใบต้องไม่สะดุดเพราะค่าตั้ง
*/
const STAMP_POS_TTL_MS = 60_000;
let cachedPos: Promise<StampPos> | null = null;
let cachedAt = 0;
export const fetchStampPos = (): Promise<StampPos> => {
    if (cachedPos && Date.now() - cachedAt > STAMP_POS_TTL_MS) cachedPos = null;
    if (!cachedPos) cachedAt = Date.now();
    cachedPos ??= (async () => {
        try {
            const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), 8000);
            const res = await fetch(RX_STAMP_API, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: ctl.signal });
            clearTimeout(timer);
            /* 401/404/500 ไม่จำค่า ครั้งหน้าถามใหม่ (เช่น backend ยังไม่ได้ deploy หรือ token หมดอายุชั่วคราว) */
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            return clampPos(json?.data);
        } catch {
            cachedPos = null;
            return DEFAULT_STAMP_POS;
        }
    })();
    return cachedPos;
};
export const setCachedStampPos = (p: StampPos) => { cachedPos = Promise.resolve(clampPos(p)); cachedAt = Date.now(); };

/** มม. บน A4 → สัดส่วนของความกว้างหน้า */
const frac = (p: StampPos) => ({
    left: p.left_mm / A4_WIDTH_MM,
    top: p.top_mm / A4_WIDTH_MM,
    size: p.size_mm / A4_WIDTH_MM,
});

/** ฟอนต์ของหน้าเว็บ (Sarabun จาก next/font ซึ่งตั้งชื่อตระกูลแบบสุ่ม) — อ่านจากที่ body ใช้จริง */
const pageFont = () => {
    try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { return 'sans-serif'; }
};

/**
 * ภาพตราอย่างเดียว (พื้นรอบนอกโปร่งใส) ขนาดตัวอักษร size px
 * pad = ระยะเผื่อเส้นขอบที่ล้นออกนอกกล่อง ผู้วางต้องเลื่อนภาพถอยไปเท่านี้
 * พื้นตราโปร่งครึ่งหนึ่ง แบบตรายาง ข้อความบนหัวใบที่อยู่ใต้ตรายังพอมองเห็น ไม่ถูกปิดทึบ
 */
const stampCanvas = async (lines: string[], size: number) => {
    const font = `700 ${size}px ${pageFont()}`;
    /* ฟอนต์ยังโหลดไม่เสร็จ canvas จะวาดด้วยฟอนต์สำรองเงียบ ๆ รอให้พร้อมก่อน */
    try { await document.fonts.load(font, lines.join('')); } catch { /* ใช้ฟอนต์สำรอง */ }
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) return null;
    probe.font = font;
    const lineH = Math.round(size * 1.3);
    const padX = Math.round(size * 0.6), padY = Math.round(size * 0.25);
    const textW = Math.max(...lines.map(l => probe.measureText(l).width));
    const boxW = Math.round(textW + padX * 2);
    const boxH = lineH * lines.length + padY * 2;
    const border = Math.max(2, Math.round(size * 0.1));
    const pad = Math.ceil(border / 2);

    const canvas = canvasOf(boxW + pad * 2, boxH + pad * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.beginPath();
    ctx.roundRect(pad, pad, boxW, boxH, Math.round(size * 0.2));
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    ctx.lineWidth = border;
    ctx.strokeStyle = RED;
    ctx.stroke();
    ctx.font = font;
    ctx.fillStyle = RED;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, pad + boxW / 2, pad + padY + lineH * i + lineH / 2));
    return { canvas, pad };
};

/**
 * วาดตราลงบนภาพทั้งหน้า (ไฟล์ภาพ หรือ PDF ที่ถูกวาดเป็นภาพ)
 * pos ไม่ส่งมา = ใช้ค่าที่แอดมินตั้ง · หน้าตั้งค่าส่งค่าที่กำลังลากอยู่มาเพื่อดูตัวอย่าง
 */
export const drawStamp = async (canvas: HTMLCanvasElement, lines: string[], pos?: StampPos) => {
    const ctx = canvas.getContext('2d');
    if (!ctx || lines.length === 0) return;
    const f = frac(pos ? clampPos(pos) : await fetchStampPos());
    const w = canvas.width;
    const stamp = await stampCanvas(lines, Math.max(8, Math.round(w * f.size)));
    if (!stamp) return;
    ctx.drawImage(stamp.canvas, Math.round(w * f.left) - stamp.pad, Math.round(w * f.top) - stamp.pad);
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
    blob: Blob, isPdf: boolean, lines: string[], isStale: () => boolean = () => false, pos?: StampPos,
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
        await drawStamp(canvas, lines, pos);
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
            await drawStamp(canvas, lines, pos);
            out.push(await toJpeg(canvas));
        }
        return out;
    } finally {
        void task.destroy();
    }
}

/** สำหรับตัวดูไฟล์: หน้าละหนึ่ง object URL (ผู้เรียกต้อง revokeObjectURL เอง) */
export async function stampedPages(
    blob: Blob, isPdf: boolean, lines: string[], isStale: () => boolean = () => false, pos?: StampPos,
): Promise<string[]> {
    return (await stampedBlobs(blob, isPdf, lines, isStale, pos)).map(b => URL.createObjectURL(b));
}

/**
 * วางตราลงบนทุกหน้าของ PDF โดยไม่แปลงเนื้อเอกสาร — ผลยังเป็น PDF
 * ตราเป็นภาพ PNG (วาดด้วยฟอนต์ของหน้าเว็บ) ไม่ฝังฟอนต์ไทยลง PDF เพราะ pdf-lib จัดสระ/วรรณยุกต์ไทยไม่ได้
 * หน้าที่ถูกตั้งให้หมุนไว้ (/Rotate) ไม่รองรับ โยนออกไปให้ผู้เรียกถอยไปทางภาพแทน วางผิดมุมแย่กว่าไม่ใช้ PDF
 */
export async function stampPdf(blob: Blob, lines: string[], pos?: StampPos): Promise<Blob> {
    const f = frac(pos ? clampPos(pos) : await fetchStampPos());
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
    const pages = doc.getPages();
    if (pages.length === 0 || pages.length > PDF_MAX_PAGES) throw new Error('จำนวนหน้าไม่รองรับ');
    if (pages.some(p => p.getRotation().angle % 360 !== 0)) throw new Error('หน้าถูกหมุนไว้');
    /* ภาพตราขนาดเดียวใช้ได้ทุกหน้าที่กว้างเท่ากัน (ปกติทั้งไฟล์เป็น A4) ฝังครั้งเดียว ไฟล์ไม่บวม */
    const cache = new Map<number, { image: Awaited<ReturnType<typeof doc.embedPng>>; pad: number }>();
    for (const page of pages) {
        const box = page.getCropBox();
        const key = Math.round(box.width);
        let hit = cache.get(key);
        if (!hit) {
            const stamp = await stampCanvas(lines, Math.max(8, Math.round(box.width * PDF_STAMP_SCALE * f.size)));
            if (!stamp) throw new Error('วาดตราไม่สำเร็จ');
            const png = await new Promise<Blob | null>(res => stamp.canvas.toBlob(b => res(b), 'image/png'));
            if (!png) throw new Error('วาดตราไม่สำเร็จ');
            hit = { image: await doc.embedPng(new Uint8Array(await png.arrayBuffer())), pad: stamp.pad };
            cache.set(key, hit);
        }
        const w = hit.image.width / PDF_STAMP_SCALE;
        const h = hit.image.height / PDF_STAMP_SCALE;
        const pad = hit.pad / PDF_STAMP_SCALE;
        /* PDF นับแกน y จากล่างขึ้นบน และกล่องหน้าอาจไม่ได้เริ่มที่ (0,0) */
        page.drawImage(hit.image, {
            x: box.x + box.width * f.left - pad,
            y: box.y + box.height - box.width * f.top + pad - h,
            width: w,
            height: h,
        });
    }
    const bytes = await doc.save();
    return new Blob([bytes.slice().buffer], { type: 'application/pdf' });
}

/**
 * แยก PDF หลายหน้าเป็น PDF หน้าละไฟล์ (ยังเป็น PDF เนื้อเดิม ไม่แปลงเป็นภาพ)
 * ลำดับตรงกับหน้าในไฟล์ ใช้ตอนหอลาก PDF หลายผู้ป่วยมาวาง
 */
export async function splitPdf(file: File): Promise<Blob[]> {
    const { PDFDocument } = await import('pdf-lib');
    const src = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));
    const out: Blob[] = [];
    for (let i = 0; i < src.getPageCount(); i++) {
        const one = await PDFDocument.create();
        const [page] = await one.copyPages(src, [i]);
        one.addPage(page);
        const bytes = await one.save();
        out.push(new Blob([bytes.slice().buffer], { type: 'application/pdf' }));
    }
    return out;
}

/**
 * ประทับตราลงในไฟล์ก่อนอัปโหลด (หน้าส่งใบสั่งยา)
 * - PDF → PDF ไฟล์เดียว ชื่อลงท้าย .stamped.pdf (ทำไม่ได้ค่อยถอยเป็น JPEG หน้าละไฟล์)
 * - ภาพ → JPEG ชื่อลงท้าย .stamped.jpg
 * ประทับไม่สำเร็จเลย (ไฟล์เสีย/เบราว์เซอร์ไม่รองรับ) คืนไฟล์เดิม ตัวดูไฟล์จะวาดตราให้ตอนแสดงแทน ไม่ให้ส่งใบไม่ได้
 */
export async function stampFileForUpload(file: File, tubeFeed: boolean): Promise<File[]> {
    if (isStampedName(file.name)) return [file];
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
        try {
            const pdf = await stampPdf(file, stampLines(tubeFeed));
            const base = file.name.replace(/\.pdf$/i, '') || 'rx';
            return [new File([pdf], `${base}${STAMPED_PDF_SUFFIX}`, { type: 'application/pdf' })];
        } catch { /* ถอยไปวาดเป็นภาพด้านล่าง */ }
    }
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
