'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { App, Button, Card, InputNumber, Slider, Switch, Typography, Upload } from 'antd';
import { PiArrowCounterClockwiseBold, PiFileArrowUpBold, PiHandGrabbingBold } from 'react-icons/pi';
import {
    DEFAULT_STAMP_POS, RX_STAMP_API, STAMP_LIMITS, drawStamp, setCachedStampPos, stampLines, stampedBlobs,
    type StampPos,
} from '../../lib/rxStamp';

const { Text } = Typography;

/**
 * ตั้งตำแหน่งและขนาดตรา "สแกน" ที่หอประทับลงไฟล์ใบสั่งยาตอนส่ง
 *
 * ภาพตัวอย่างใช้ฟังก์ชันวาดตราตัวเดียวกับตอนส่งจริง เห็นอะไรที่นี่ ไฟล์จริงได้แบบนั้น
 * ลากตราบนภาพได้ หรือพิมพ์ตัวเลขเป็นมิลลิเมตรบนกระดาษ A4
 * ลองกับไฟล์ใบสั่งยาจริงได้ ไฟล์อยู่ในเครื่องนี้เท่านั้น ไม่ถูกอัปโหลด
 */

interface Setting extends StampPos {
    defaults: StampPos;
    updated_at: string | null;
    updated_by: string | null;
    can_manage: boolean;
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

const thaiDateTime = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
};

/** A4 ที่ราว 150 dpi — พอให้ตัวอย่างคม ไม่หนักเครื่อง */
const SHEET_W = 1240;
const SHEET_H = 1754;
const A4_W_MM = 210;

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (k: keyof StampPos, n: number) => round1(Math.min(STAMP_LIMITS[k].max, Math.max(STAMP_LIMITS[k].min, n)));
const samePos = (a: StampPos, b: StampPos) => a.left_mm === b.left_mm && a.top_mm === b.top_mm && a.size_mm === b.size_mm;

/** ใบสั่งยาจำลอง: โลโก้มุมซ้าย ชื่อโรงพยาบาล กล่องข้อมูลผู้ป่วย และตาราง — ให้เห็นว่าตราจะทับอะไร */
const drawSampleSheet = (ctx: CanvasRenderingContext2D) => {
    const s = SHEET_W / A4_W_MM; // px ต่อ มม.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, SHEET_W, SHEET_H);
    ctx.strokeStyle = '#111';
    ctx.fillStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(28 * s, 26 * s, 13 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${4 * s}px sans-serif`;
    ctx.fillText('LOGO', 28 * s, 26 * s);
    ctx.font = `bold ${7 * s}px sans-serif`;
    ctx.fillText('โรงพยาบาลตัวอย่าง', 92 * s, 22 * s);
    ctx.font = `${5 * s}px sans-serif`;
    ctx.fillText('ใบสั่งการรักษา (ตัวอย่าง)', 92 * s, 33 * s);
    ctx.strokeRect(140 * s, 10 * s, 60 * s, 30 * s);
    ctx.textAlign = 'left';
    ctx.font = `${4 * s}px sans-serif`;
    ['ชื่อ  ผู้ป่วย ตัวอย่าง', 'HN  000000000', 'AN  690000000', 'หอ  ตัวอย่าง'].forEach((t, i) => ctx.fillText(t, 143 * s, (16 + i * 7) * s));
    ctx.strokeRect(10 * s, 48 * s, 190 * s, 235 * s);
    ctx.beginPath();
    ctx.moveTo(105 * s, 48 * s);
    ctx.lineTo(105 * s, 283 * s);
    ctx.stroke();
    ctx.font = `${4.5 * s}px sans-serif`;
    ['- Paracetamol 500 mg 1 tab prn q 6 hr', '- CBC, BUN, Cr, Electrolyte', '- NSS 1000 ml IV 80 ml/hr']
        .forEach((t, i) => ctx.fillText(t, 14 * s, (60 + i * 10) * s));
};

export default function StampPositionCard() {
    const { message } = App.useApp();
    const [setting, setSetting] = useState<Setting | null>(null);
    const [pos, setPos] = useState<StampPos>(DEFAULT_STAMP_POS);
    const [tube, setTube] = useState(false);
    const [saving, setSaving] = useState(false);
    const [fileName, setFileName] = useState<string | null>(null);
    const [loadingFile, setLoadingFile] = useState(false);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    /* หน้าแรกของไฟล์จริงที่ผู้ใช้เลือกมาลอง (ยังไม่มีตรา) · null = ใช้ใบจำลอง */
    const baseRef = useRef<ImageBitmap | null>(null);
    const drawSeq = useRef(0);
    const drag = useRef<{ x: number; y: number; start: StampPos } | null>(null);

    useEffect(() => {
        axios.get(RX_STAMP_API, { headers: authHeaders() })
            .then(res => {
                const d = res.data?.data as Setting;
                setSetting(d);
                setPos({ left_mm: d.left_mm, top_mm: d.top_mm, size_mm: d.size_mm });
            })
            .catch(() => message.error('อ่านตำแหน่งตราไม่สำเร็จ'));
    }, [message]);

    const redraw = useCallback(async () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const seq = ++drawSeq.current;
        /* วาดลงผืนพักก่อน แล้วค่อยแปะทีเดียว ภาพไม่กระพริบระหว่างลาก */
        const off = document.createElement('canvas');
        const base = baseRef.current;
        off.width = base ? base.width : SHEET_W;
        off.height = base ? base.height : SHEET_H;
        const octx = off.getContext('2d');
        if (!octx) return;
        if (base) octx.drawImage(base, 0, 0); else drawSampleSheet(octx);
        await drawStamp(off, stampLines(tube), pos);
        if (seq !== drawSeq.current) return;
        canvas.width = off.width;
        canvas.height = off.height;
        ctx.drawImage(off, 0, 0);
    }, [pos, tube]);

    useEffect(() => { void redraw(); }, [redraw]);

    useEffect(() => () => { baseRef.current?.close(); }, []);

    const loadFile = async (file: File) => {
        setLoadingFile(true);
        try {
            const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            let pages = 0;
            /* เอาแค่หน้าแรก ไม่ประทับตรา (lines ว่าง) — ตราวาดทับทีหลังตามค่าที่กำลังปรับ */
            const [first] = await stampedBlobs(file, isPdf, [], () => pages++ >= 1);
            if (!first) throw new Error('empty');
            baseRef.current?.close();
            baseRef.current = await createImageBitmap(first);
            setFileName(file.name);
            void redraw();
        } catch {
            message.error('เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ PDF หรือภาพ (JPG/PNG)');
        } finally {
            setLoadingFile(false);
        }
    };

    const useSample = () => {
        baseRef.current?.close();
        baseRef.current = null;
        setFileName(null);
        void redraw();
    };

    /* ลากตรา: ระยะที่เมาส์/นิ้วเลื่อน (px บนจอ) แปลงเป็น มม. ตามความกว้างที่แสดงอยู่ */
    const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, start: pos };
    };
    const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const d = drag.current;
        if (!d) return;
        const mmPerPx = A4_W_MM / e.currentTarget.getBoundingClientRect().width;
        setPos({
            ...d.start,
            left_mm: clamp('left_mm', d.start.left_mm + (e.clientX - d.x) * mmPerPx),
            top_mm: clamp('top_mm', d.start.top_mm + (e.clientY - d.y) * mmPerPx),
        });
    };
    const onPointerUp = () => { drag.current = null; };

    const save = async () => {
        setSaving(true);
        try {
            const res = await axios.put(RX_STAMP_API, pos, { headers: authHeaders() });
            const d = res.data.data as Setting;
            setSetting(d);
            setCachedStampPos(d);
            message.success(res.data.message ?? 'บันทึกแล้ว');
        } catch (err) {
            const r = axios.isAxiosError(err) ? err.response : undefined;
            message.error((r?.data as { message?: string } | undefined)?.message ?? 'บันทึกไม่สำเร็จ');
        } finally {
            setSaving(false);
        }
    };

    if (!setting) return <Card size="small" title="ตำแหน่งตรา &quot;สแกน&quot;" loading />;

    const saved: StampPos = { left_mm: setting.left_mm, top_mm: setting.top_mm, size_mm: setting.size_mm };
    const dirty = !samePos(pos, saved);
    const isDefault = samePos(pos, setting.defaults ?? DEFAULT_STAMP_POS);

    const field = (k: keyof StampPos, label: string, hint: string) => (
        <div>
            <div className="flex items-center justify-between gap-2">
                <label htmlFor={`stamp-${k}`} className="text-sm font-semibold">{label}</label>
                <InputNumber
                    id={`stamp-${k}`}
                    size="small"
                    min={STAMP_LIMITS[k].min}
                    max={STAMP_LIMITS[k].max}
                    step={0.5}
                    precision={1}
                    value={pos[k]}
                    onChange={v => v !== null && setPos(p => ({ ...p, [k]: clamp(k, Number(v)) }))}
                    suffix="มม."
                    className="w-28!"
                />
            </div>
            <Slider
                min={STAMP_LIMITS[k].min}
                max={k === 'top_mm' ? 80 : STAMP_LIMITS[k].max}
                step={0.5}
                value={Math.min(pos[k], k === 'top_mm' ? 80 : STAMP_LIMITS[k].max)}
                onChange={v => setPos(p => ({ ...p, [k]: clamp(k, v) }))}
                tooltip={{ formatter: v => `${v} มม.` }}
                className="my-1.5!"
            />
            <div className="text-xs text-gray-500">{hint}</div>
        </div>
    );

    return (
        <Card size="small" title={<>ตำแหน่งตรา &quot;สแกน&quot; บนไฟล์ใบสั่งยา</>}>
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
                <div className="flex flex-col gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Text type="secondary" className="flex items-center gap-1">
                            <PiHandGrabbingBold /> ลากตราบนภาพเพื่อย้ายได้
                        </Text>
                        <span className="ml-auto flex flex-wrap items-center gap-2">
                            <Upload
                                accept=".pdf,image/*"
                                showUploadList={false}
                                beforeUpload={f => { void loadFile(f); return false; }}
                            >
                                <Button size="small" icon={<PiFileArrowUpBold />} loading={loadingFile}>
                                    ลองกับไฟล์จริง
                                </Button>
                            </Upload>
                            {fileName && <Button size="small" onClick={useSample}>ใช้ใบจำลอง</Button>}
                        </span>
                    </div>
                    {fileName && (
                        <div className="text-xs text-gray-500 truncate">
                            หน้าแรกของ {fileName} · เปิดดูในเครื่องนี้เท่านั้น ไม่ถูกอัปโหลด
                        </div>
                    )}
                    <div className="rounded border border-gray-200 bg-slate-100 dark:bg-[#1f1f1f] p-3 flex justify-center">
                        <canvas
                            ref={canvasRef}
                            role="img"
                            aria-label={`ตัวอย่างตรา ห่างขอบซ้าย ${pos.left_mm} มม. ห่างขอบบน ${pos.top_mm} มม.`}
                            className="w-full max-w-md shadow-sm cursor-grab active:cursor-grabbing touch-none select-none"
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={onPointerUp}
                            onPointerCancel={onPointerUp}
                        />
                    </div>
                </div>

                <div className="flex flex-col gap-4">
                    {field('left_mm', 'ห่างขอบซ้าย', 'A4 กว้าง 210 มม. · เว้นจากขอบพอให้พ้นลวดเย็บมุมกระดาษ')}
                    {field('top_mm', 'ห่างขอบบน', 'A4 สูง 297 มม. · พิมพ์ตัวเลขได้ถึง 260 มม.')}
                    {field('size_mm', 'ขนาดตัวอักษร', 'ความสูงตัวอักษรบนกระดาษ · กรอบตราขยายตาม')}
                    <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
                        <Switch size="small" checked={tube} onChange={setTube} />
                        ดูตัวอย่างใบที่มี &quot;NG Tube&quot; ด้วย
                    </label>
                    <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                        <Button type="primary" onClick={save} loading={saving} disabled={!dirty}>บันทึก</Button>
                        <Button onClick={() => setPos(saved)} disabled={!dirty}>ยกเลิกที่แก้</Button>
                        <Button
                            type="text"
                            icon={<PiArrowCounterClockwiseBold />}
                            onClick={() => setPos(setting.defaults ?? DEFAULT_STAMP_POS)}
                            disabled={isDefault}
                        >
                            ค่าเริ่มต้น
                        </Button>
                    </div>
                    <div className="text-xs text-gray-500 flex flex-col gap-0.5">
                        <span>มีผลกับใบที่ส่งหลังบันทึก ใบที่ส่งไปแล้วมีตราฝังในไฟล์ที่ตำแหน่งเดิม</span>
                        <span>เครื่องที่เปิดหน้าส่งใบค้างไว้ จะได้ตำแหน่งใหม่เมื่อโหลดหน้าใหม่</span>
                        {setting.updated_at && (
                            <span>แก้ล่าสุด {thaiDateTime(setting.updated_at)}{setting.updated_by ? ` โดย ${setting.updated_by}` : ''}</span>
                        )}
                    </div>
                </div>
            </div>
        </Card>
    );
}
