import { renderToStaticMarkup } from 'react-dom/server';
import { WoundMapView, mapViewsOf, type WoundMark } from './WoundBodyMap';

/** รูปแผนผังแผล 1 ด้าน (PNG) สำหรับวางใน PDF */
export interface WoundMapPng { view: string; label: string; dataUrl: string; width: number; height: number }

/**
 * แผนผังแผลเป็นรูป PNG ทีละด้าน — react-pdf วาด SVG ที่มี gradient/transform แบบหน้าจอไม่ได้ จึงแปลงเป็นรูปก่อน
 * เส้นโครงร่างบนจอใช้คลาส Tailwind ให้เส้นไม่หนาตามการย่อ — รูปแยกไม่มี CSS ของหน้าเว็บ จึงใส่ style ลงใน SVG แทน
 */
export async function renderWoundMapPngs(marks: WoundMark[], height = 900): Promise<WoundMapPng[]> {
  const out: WoundMapPng[] = [];
  for (const v of mapViewsOf(marks)) {
    let svg = renderToStaticMarkup(<WoundMapView marks={marks} view={v.value} uid={`wpdf-${v.value}`} paper />);
    svg = svg
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace(/class="\[&amp;_\*\]:\[vector-effect:non-scaling-stroke\]"/g, 'class="nsx"')
      .replace(/(<svg[^>]*>)/, '$1<style>.nsx *{vector-effect:non-scaling-stroke}</style>');
    const width = Math.round(height * 200 / 480);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('wound map image')); img.src = url; });
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      out.push({ view: v.value, label: v.label, dataUrl: canvas.toDataURL('image/png'), width, height });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return out;
}
