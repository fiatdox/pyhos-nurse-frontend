'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { ECharts } from 'echarts';
import dayjs from 'dayjs';
import { useThemeMode } from '../../../lib/theme';
import { registerNurseDark, chartThemeName } from '../../../lib/echartsTheme';

/** การประเมินหนึ่งครั้ง: คะแนนรวม + คะแนนรายข้อ */
export interface TrendPoint {
  id: number;
  at: string;
  shift?: string | null;
  total: number;
  items: Record<string, number>;
  nurse?: string | null;
}
/** โซนความเสี่ยงของคะแนนรวม (แถบสีพื้นหลังของกราฟรวม) — from/to รวมปลายทั้งสองข้าง */
export interface TrendZone { from: number; to: number; label: string; color: string }

const SERIES = { light: '#257de0', dark: '#338ced' };
const INK = { light: '#334155', dark: '#cbd5e1' };

/**
 * กราฟเส้นแนวโน้มของแบบประเมินที่ให้คะแนน (Fall risk / Braden)
 * บน: คะแนนรวม แถบสีตามโซนความเสี่ยง จุดสีตามโซนของคะแนนนั้น
 * ล่าง: กราฟเล็กรายข้อ (หนึ่งข้อหนึ่งแผง แกนเวลาเดียวกัน) เห็นว่าข้อไหนเปลี่ยน
 * ชี้จุดไหนก็ขึ้นทุกแผง · กดจุดเพื่อเปิดครั้งนั้นมาแก้ (onPick)
 */
export default function ScoreTrendCharts({ points, zones, min, max, totalTitle, items, onPick, selectedId, limit = 21, note }: {
  points: TrendPoint[];
  zones: TrendZone[];
  /** ช่วงแกน y ของกราฟรวม */
  min: number; max: number;
  totalTitle: string;
  /** รายข้อ: คีย์ · ชื่อ · ช่วงคะแนนของข้อนั้น */
  items: { key: string; label: string; min: number; max: number }[];
  onPick?: (id: number) => void;
  selectedId?: number | null;
  /** แสดงกี่ครั้งล่าสุด (ทั้งหมดอยู่ในตารางด้านล่าง) */
  limit?: number;
  /** ข้อความใต้ชื่อกราฟรวม เช่น "คะแนนต่ำ = เสี่ยงสูง" */
  note?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<ECharts | null>(null);
  const { resolved } = useThemeMode();
  const isDark = resolved === 'dark';
  /* แผงรายข้อ 3 คอลัมน์ ถ้าพื้นที่แคบ (มือถือ) เหลือ 2 */
  const [cols, setCols] = useState(3);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      setCols(e.contentRect.width < 520 ? 2 : 3);
      inst.current?.resize();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = [...points].sort((a, b) => dayjs(a.at).valueOf() - dayjs(b.at).valueOf()).slice(-limit);
  const rows = Math.ceil(items.length / cols);
  const TOP = 40, TOTAL_H = 170, GAP = 74, SMALL_H = 64, SMALL_GAP = 58;
  const smallTop = (r: number) => TOP + TOTAL_H + GAP + r * (SMALL_H + SMALL_GAP);
  const height = smallTop(rows) - SMALL_GAP + 30;

  useEffect(() => {
    if (!ref.current || !shown.length) return;
    let cancelled = false;
    import('echarts').then(echarts => {
      if (cancelled || !ref.current) return;
      registerNurseDark(echarts);
      const themeName = chartThemeName(isDark);
      if (inst.current && ref.current.dataset.chartTheme !== (themeName ?? 'light')) { inst.current.dispose(); inst.current = null; }
      if (!inst.current) {
        inst.current = echarts.init(ref.current, themeName);
        ref.current.dataset.chartTheme = themeName ?? 'light';
      }
      const chart = inst.current;
      const axisText = isDark ? '#a6a6a6' : '#666666';
      const axisLine = isDark ? '#303030' : '#eeeeee';
      const titleText = isDark ? '#e8e8e8' : '#262626';
      const s1 = isDark ? SERIES.dark : SERIES.light;
      const ink = isDark ? INK.dark : INK.light;
      const zoneOf = (v: number) => zones.find(z => v >= z.from && v <= z.to) ?? zones[zones.length - 1];
      const cats = shown.map(p => `${dayjs(p.at).format('DD/MM')}${p.shift ? `\n${p.shift}` : ''}`);
      const selIdx = shown.findIndex(p => p.id === selectedId);
      const yStep = [1, 2, 5, 10, 20, 25, 50].find(s => (max - min) / s <= 5) ?? 50;

      /* ตำแหน่งแผงรายข้อ: เว้นขอบซ้าย/ขวาเป็นเปอร์เซ็นต์ของความกว้าง */
      const colW = 100 / cols;
      const smallGrid = (i: number) => ({
        left: `${(i % cols) * colW + 4}%`, width: `${colW - 7}%`,
        top: smallTop(Math.floor(i / cols)), height: SMALL_H, containLabel: false,
      });

      chart.setOption({
        animation: false,
        axisPointer: { link: [{ xAxisIndex: 'all' }] },
        title: [
          { text: `${totalTitle}${note ? `  {n|${note}}` : ''}`, left: 4, top: 4, textStyle: { fontSize: 13, fontWeight: 600, color: titleText, rich: { n: { fontSize: 11, fontWeight: 400, color: axisText } } } },
          ...items.map((it, i) => {
            const last = shown[shown.length - 1]?.items[it.key];
            const g = smallGrid(i);
            return {
              text: `${it.label}  {v|${last ?? '–'}}`, left: g.left, top: g.top - 24,
              textStyle: { fontSize: 11.5, fontWeight: 600, color: titleText, rich: { v: { fontSize: 11.5, fontWeight: 700, color: s1 } } },
            };
          }),
        ],
        tooltip: {
          trigger: 'axis', confine: true, axisPointer: { type: 'line' },
          formatter: (ps: { dataIndex: number }[]) => {
            const p = shown[ps[0]?.dataIndex ?? -1];
            if (!p) return '';
            const z = zoneOf(p.total);
            return [
              `<b>${dayjs(p.at).format('DD/MM/YYYY HH:mm')}</b>${p.shift ? ` · เวร${p.shift}` : ''}`,
              `${totalTitle} <b>${p.total}</b> <span style="color:${z.color}">● ${z.label}</span>`,
              items.map(it => `${it.label} <b>${p.items[it.key] ?? '–'}</b>`).join(' · '),
              p.nurse ? `<span style="color:#888">ผู้ประเมิน ${p.nurse}</span>` : '',
              onPick ? '<span style="color:#888">กดจุดเพื่อเปิดครั้งนี้มาแก้</span>' : '',
            ].filter(Boolean).join('<br/>');
          },
        },
        grid: [{ left: 40, right: 64, top: TOP, height: TOTAL_H }, ...items.map((_, i) => smallGrid(i))],
        xAxis: [
          {
            type: 'category', gridIndex: 0, data: cats, boundaryGap: true,
            axisLabel: { color: axisText, fontSize: 10, hideOverlap: true, lineHeight: 12 },
            axisLine: { lineStyle: { color: axisLine } }, axisTick: { show: false },
          },
          ...items.map((_, i) => ({
            type: 'category', gridIndex: i + 1, data: cats, boundaryGap: true,
            axisLabel: { show: false }, axisLine: { lineStyle: { color: axisLine } }, axisTick: { show: false },
          })),
        ],
        yAxis: [
          {
            /* ช่วงเลขแกนลงตัว (1/2/5/10/20/25/50) · ป้ายบนสุดซ่อนถ้าไม่ตรงช่วง (เดิม 90 กับ 100 ซ้อนกัน) */
            type: 'value', gridIndex: 0, min, max, interval: yStep,
            axisLabel: { color: axisText, fontSize: 10, showMaxLabel: (max - min) % yStep === 0 }, splitLine: { show: false },
          },
          ...items.map((it, i) => ({
            type: 'value', gridIndex: i + 1, min: it.min, max: it.max, interval: it.max - it.min,
            axisLabel: { color: axisText, fontSize: 9 }, splitLine: { lineStyle: { color: axisLine } },
          })),
        ],
        series: [
          {
            name: totalTitle, type: 'line', xAxisIndex: 0, yAxisIndex: 0,
            data: shown.map((p, i) => ({
              value: p.total,
              symbolSize: i === selIdx ? 14 : 9,
              itemStyle: { color: zoneOf(p.total).color, borderColor: i === selIdx ? ink : (isDark ? '#141414' : '#fff'), borderWidth: 2 },
            })),
            lineStyle: { width: 2, color: ink }, symbol: 'circle', cursor: onPick ? 'pointer' : 'default',
            /* ป้ายตัวเลขเฉพาะครั้งล่าสุด (ตัวอื่นดูจากการชี้) */
            label: { show: true, position: 'top', fontSize: 11, fontWeight: 700, color: titleText, formatter: (p: { dataIndex: number; value: number }) => (p.dataIndex === shown.length - 1 ? String(p.value) : '') },
            emphasis: { scale: 1.3 },
            markArea: {
              silent: true,
              data: zones.map(z => [
                { yAxis: Math.max(z.from - 0.5, min), itemStyle: { color: z.color, opacity: isDark ? 0.16 : 0.1 }, label: { show: true, position: 'insideRight', offset: [56, 0], color: z.color, fontSize: 10, fontWeight: 600, formatter: z.label } },
                { yAxis: Math.min(z.to + 0.5, max) },
              ]),
            },
          },
          ...items.map((it, i) => ({
            name: it.label, type: 'line', xAxisIndex: i + 1, yAxisIndex: i + 1,
            data: shown.map(p => p.items[it.key] ?? null), step: 'middle',
            symbol: 'circle', symbolSize: 5, lineStyle: { width: 2, color: s1 }, itemStyle: { color: s1 },
            cursor: onPick ? 'pointer' : 'default', emphasis: { disabled: true },
          })),
        ],
      }, true);
      chart.off('click');
      if (onPick) chart.on('click', (p: { dataIndex?: number }) => { const id = shown[p.dataIndex ?? -1]?.id; if (id != null) onPick(id); });
      chart.resize();
    });
    return () => { cancelled = true; };
  });

  useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);

  if (!points.length) {
    return (
      <div className="py-12 text-center text-sm text-gray-500">
        ยังไม่มีบันทึกของผู้ป่วยรายนี้
        <div className="mt-1 text-xs text-gray-400">บันทึกครั้งแรกแล้ว กราฟจะแสดงที่นี่</div>
      </div>
    );
  }
  return (
    <div>
      <div ref={ref} className="w-full" style={{ height }} role="img"
        aria-label={`กราฟเส้น${totalTitle} ${shown.length} ครั้งล่าสุด และกราฟรายข้อ: ${items.map(i => i.label).join(', ')}`} />
      {points.length > shown.length && <div className="mt-1 text-center text-xs text-gray-500">แสดง {shown.length} ครั้งล่าสุด · ทั้งหมดดูในตารางด้านล่าง</div>}
    </div>
  );
}
