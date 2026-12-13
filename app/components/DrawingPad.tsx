'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button, Flex, Tooltip, Typography } from 'antd';
import { PiArrowCounterClockwiseBold, PiEraserBold, PiImageBrokenBold } from 'react-icons/pi';
import axios from 'axios';

const { Text } = Typography;

/**
 * กรอบวาดทับรูป — ใช้กับรายการประเมินชนิด "รูปวาด" ในแผนการพยาบาล (เช่น แผนภาพดวงตา)
 *
 * เก็บเฉพาะเส้นที่วาดเป็นพิกัด ไม่เก็บภาพผลลัพธ์:
 *   - ข้อมูลเล็ก (ไม่กี่ KB ต่อรายการ) เก็บใน answers ของใบได้ตรงๆ
 *   - พิกัดอยู่ในระบบ 0–1000 ของกว้าง/สูงรูป จอเล็กจอใหญ่ก็ตรงตำแหน่งเดิม
 * รูปพื้นหลังมาจาก /care-plan-templates/images/:id ซึ่งไม่ถูกแก้ภายหลัง
 * ใบเก่าที่อ้างรูปเดิมจึงแสดงตรงกับตอนที่วาดเสมอ
 */

export interface DrawingStroke { c: string; w: number; p: number[] }
export interface DrawingAnswer { strokes: DrawingStroke[] }

export const DRAWING_IMAGE_API = '/api/v1/care-plan-templates/images';

/* ตรงกับเพดานฝั่งเซิร์ฟเวอร์ (utils/focusTemplate.ts) — เกินแล้วบันทึกไม่ผ่าน */
const MAX_STROKES = 300;
const MAX_POINTS_PER_STROKE = 4000;

const PENS = [
  { c: '#dc2626', name: 'แดง' },
  { c: '#2563eb', name: 'น้ำเงิน' },
  { c: '#111827', name: 'ดำ' },
  { c: '#16a34a', name: 'เขียว' },
];
const WIDTHS = [2, 4, 8];

export const isDrawingAnswer = (v: unknown): v is DrawingAnswer =>
  typeof v === 'object' && v !== null && Array.isArray((v as DrawingAnswer).strokes);

const authHeaders = (): Record<string, string> => {
  const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/*
  รูปต้องส่ง token จึงใช้ <img src> ตรงไม่ได้ — โหลดเป็น blob แล้วทำ object URL
  เก็บไว้ทั้งแท็บ ใบเดียวกันมักมีรูปเดิมหลายช่อง และรูปไม่เคยเปลี่ยน
*/
const blobUrls = new Map<number, Promise<string>>();
export const loadDrawingImage = (imageId: number): Promise<string> => {
  let p = blobUrls.get(imageId);
  if (!p) {
    p = axios.get(`${DRAWING_IMAGE_API}/${imageId}`, { headers: authHeaders(), responseType: 'blob', timeout: 15000 })
      .then(res => URL.createObjectURL(res.data as Blob))
      .catch(err => { blobUrls.delete(imageId); throw err; });
    blobUrls.set(imageId, p);
  }
  return p;
};

/** พิกัด 0–1000 → คู่ "x,y" ของ polyline */
const toPoints = (p: number[]) => {
  const out: string[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push(`${p[i]},${p[i + 1]}`);
  return out.join(' ');
};

/**
 * วาดรูปพร้อมเส้นเป็น PNG — ใช้ตอนพิมพ์ PDF (react-pdf วาดทับรูปเองไม่ได้)
 * ความหนาเส้นคิดตามความกว้างที่แสดงบนจอ (ราว 480px) ให้หน้าตาบนกระดาษใกล้กับบนจอ
 */
export const renderDrawingPng = async (
  imageId: number, answer: DrawingAnswer | null, maxWidth = 900,
): Promise<{ dataUrl: string; width: number; height: number }> => {
  const url = await loadDrawingImage(imageId);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = url;
  });
  const k = Math.min(1, maxWidth / img.naturalWidth);
  const width = Math.round(img.naturalWidth * k);
  const height = Math.round(img.naturalHeight * k);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const scale = width / 480;
  for (const s of answer?.strokes ?? []) {
    ctx.strokeStyle = s.c;
    ctx.lineWidth = Math.max(1, s.w * scale);
    ctx.beginPath();
    for (let i = 0; i + 1 < s.p.length; i += 2) {
      const x = (s.p[i] / 1000) * width;
      const y = (s.p[i + 1] / 1000) * height;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    if (s.p.length === 2) ctx.lineTo((s.p[0] / 1000) * width + 0.1, (s.p[1] / 1000) * height);
    ctx.stroke();
  }
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
};

/** แสดงรูปจาก id (ใช้ในหน้าแม่แบบเป็นภาพตัวอย่าง) */
export function DrawingImage({ imageId, style }: { imageId: number; style?: React.CSSProperties }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadDrawingImage(imageId)
      .then(u => { if (alive) { setSrc(u); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [imageId]);
  if (failed) return <Text type="danger" style={{ fontSize: 12 }}><PiImageBrokenBold /> เปิดรูปไม่ได้</Text>;
  if (!src) return <div style={{ ...style, background: 'var(--surface-muted)', minHeight: 60 }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" style={{ display: 'block', ...style }} />;
}

export default function DrawingPad({
  imageId, value, disabled, onChange, maxWidth = 480,
}: {
  imageId: number;
  value: DrawingAnswer | null | undefined;
  disabled?: boolean;
  /** ไม่มีเส้นเหลือ = null (ถือว่ายังไม่ประเมิน) */
  onChange?: (next: DrawingAnswer | null) => void;
  maxWidth?: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pen, setPen] = useState(PENS[0].c);
  const [width, setWidth] = useState(WIDTHS[1]);
  /* เส้นที่กำลังลากอยู่ — ยังไม่ส่งออกจนกว่าจะยกนิ้ว/ปากกา */
  const [live, setLive] = useState<DrawingStroke | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<DrawingStroke | null>(null);

  useEffect(() => {
    let alive = true;
    loadDrawingImage(imageId)
      .then(u => { if (alive) { setSrc(u); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [imageId]);

  const strokes = value?.strokes ?? [];
  const editable = !disabled && Boolean(onChange);

  const pointOf = (e: React.PointerEvent): [number, number] | null => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    const x = Math.round(((e.clientX - box.left) / box.width) * 1000);
    const y = Math.round(((e.clientY - box.top) / box.height) * 1000);
    return [Math.min(1000, Math.max(0, x)), Math.min(1000, Math.max(0, y))];
  };

  const onDown = (e: React.PointerEvent) => {
    if (!editable || strokes.length >= MAX_STROKES) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = pointOf(e);
    if (!pt) return;
    /* จับ pointer ไว้ ลากออกนอกกรอบแล้วยังเป็นเส้นเดียวกัน — บางอุปกรณ์ไม่รองรับก็วาดต่อได้ */
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่เป็นไร */ }
    liveRef.current = { c: pen, w: width, p: [...pt] };
    setLive(liveRef.current);
  };

  const onMove = (e: React.PointerEvent) => {
    const cur = liveRef.current;
    if (!cur) return;
    const pt = pointOf(e);
    if (!pt || cur.p.length >= MAX_POINTS_PER_STROKE) return;
    const lx = cur.p[cur.p.length - 2];
    const ly = cur.p[cur.p.length - 1];
    /* ตัดจุดที่ห่างกันน้อยมาก — เส้นเหมือนเดิมแต่ข้อมูลเล็กลงหลายเท่า */
    if (Math.abs(pt[0] - lx) + Math.abs(pt[1] - ly) < 4) return;
    liveRef.current = { ...cur, p: [...cur.p, ...pt] };
    setLive(liveRef.current);
  };

  const onUp = () => {
    const cur = liveRef.current;
    liveRef.current = null;
    setLive(null);
    if (cur && onChange) onChange({ strokes: [...strokes, cur] });
  };

  const undo = () => {
    if (!onChange || strokes.length === 0) return;
    const rest = strokes.slice(0, -1);
    onChange(rest.length ? { strokes: rest } : null);
  };

  const shown = live ? [...strokes, live] : strokes;

  return (
    <Flex vertical gap={6} style={{ maxWidth }}>
      {editable && (
        <Flex gap={6} align="center" wrap>
          {PENS.map(p => (
            <Tooltip key={p.c} title={`ปากกา${p.name}`}>
              <button
                type="button"
                aria-label={`ปากกา${p.name}`}
                aria-pressed={pen === p.c}
                onClick={() => setPen(p.c)}
                style={{
                  width: 24, height: 24, borderRadius: '50%', background: p.c, cursor: 'pointer',
                  border: pen === p.c ? '3px solid #fff' : '2px solid #fff',
                  boxShadow: pen === p.c ? `0 0 0 2px ${p.c}` : '0 0 0 1px var(--color-slate-300)',
                }}
              />
            </Tooltip>
          ))}
          <span style={{ width: 1, height: 18, background: 'var(--color-slate-200)', margin: '0 2px' }} />
          {WIDTHS.map(w => (
            <Tooltip key={w} title={`เส้น ${w === 2 ? 'บาง' : w === 4 ? 'กลาง' : 'หนา'}`}>
              <button
                type="button"
                aria-label={`ขนาดเส้น ${w}`}
                aria-pressed={width === w}
                onClick={() => setWidth(w)}
                style={{
                  width: 28, height: 24, borderRadius: 6, cursor: 'pointer', display: 'grid', placeItems: 'center',
                  background: width === w ? 'var(--color-slate-100)' : 'transparent',
                  border: width === w ? '1px solid var(--color-slate-400)' : '1px solid var(--color-slate-200)',
                }}
              >
                <span style={{ width: 16, height: w, borderRadius: w, background: pen }} />
              </button>
            </Tooltip>
          ))}
          <span style={{ flex: 1 }} />
          <Button size="small" icon={<PiArrowCounterClockwiseBold />} disabled={strokes.length === 0} onClick={undo}>
            ย้อน
          </Button>
          <Button size="small" danger icon={<PiEraserBold />} disabled={strokes.length === 0} onClick={() => onChange?.(null)}>
            ล้าง
          </Button>
        </Flex>
      )}

      <div
        ref={boxRef}
        style={{
          position: 'relative', border: '1px solid var(--color-slate-200)', borderRadius: 8, overflow: 'hidden',
          background: '#fff', minHeight: src ? undefined : 120,
          cursor: editable ? 'crosshair' : 'default',
          /* กันหน้าจอเลื่อน/ซูมตอนวาดบนแท็บเล็ต */
          touchAction: editable ? 'none' : 'auto',
          userSelect: 'none',
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {failed ? (
          <Flex align="center" justify="center" style={{ height: 120 }}>
            <Text type="danger" style={{ fontSize: 12 }}><PiImageBrokenBold /> เปิดรูปไม่ได้</Text>
          </Flex>
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" draggable={false} style={{ display: 'block', width: '100%', height: 'auto', pointerEvents: 'none' }} />
        ) : null}
        <svg
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          {shown.map((s, i) => (
            <polyline
              key={i}
              points={s.p.length === 2 ? `${s.p[0]},${s.p[1]} ${s.p[0] + 0.5},${s.p[1]}` : toPoints(s.p)}
              fill="none"
              stroke={s.c}
              strokeWidth={s.w}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
    </Flex>
  );
}
