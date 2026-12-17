'use client';

import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import * as echarts from 'echarts';
import { Segmented } from 'antd';
import { useThemeMode } from '../../../lib/theme';
import { registerNurseDark, chartThemeName } from '../../../lib/echartsTheme';

/* สีชุดข้อมูล (ตรวจด้วย validate_palette แล้ว: 3 ช่องแรกผ่านทุกคู่ทั้งโหมดสว่าง/มืด) · ตัวอักษรใช้สีตัวอักษร ไม่ใช้สีชุดข้อมูล */
export const palette = (dark: boolean) => ({
    s1: dark ? '#338ced' : '#257de0', s2: dark ? '#e76624' : '#f47230', s3: dark ? '#00a888' : '#00b894',
    ink: dark ? '#efefef' : '#191919', ink2: dark ? '#9c9c9c' : '#666666', surface: dark ? '#1f1f1f' : '#ffffff',
    wash: dark ? 'rgba(51,140,237,0.22)' : 'rgba(37,125,224,0.16)', track: dark ? '#22344d' : '#e3eefb',
    heat: dark ? ['#163a66', '#84b9f3'] : ['#cce3fd', '#0e3d7e'],
});

export type Palette = ReturnType<typeof palette>;

/* ---------- echarts ที่กดได้ ---------- */

/** จอแคบ (มือถือ) — ป้ายแกนยาวตัดขึ้นบรรทัดใหม่ และลดจำนวนขีดบนแกน */
const subscribeNarrow = (cb: () => void) => { const m = window.matchMedia('(max-width: 640px)'); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
export const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia('(max-width: 640px)').matches, () => false);

function useEChart(option: echarts.EChartsOption | null, onClick?: (p: echarts.ECElementEvent) => void) {
    const ref = useRef<HTMLDivElement>(null);
    const clickRef = useRef(onClick);
    const { resolved } = useThemeMode();
    useEffect(() => { clickRef.current = onClick; });
    useEffect(() => {
        if (!ref.current || !option) return;
        registerNurseDark(echarts);
        const chart = echarts.init(ref.current, chartThemeName(resolved === 'dark'));
        chart.setOption(option);
        chart.on('click', p => clickRef.current?.(p));
        const ro = new ResizeObserver(() => chart.resize());
        ro.observe(ref.current);
        return () => { ro.disconnect(); chart.dispose(); };
    }, [option, resolved]);
    return ref;
}

export function EChart({ option, height, label, onClick }: { option: echarts.EChartsOption | null; height: number; label: string; onClick?: (p: echarts.ECElementEvent) => void }) {
    const ref = useEChart(option, onClick);
    return <div ref={ref} role="img" aria-label={label} className={`w-full ${onClick ? 'cursor-pointer' : ''}`} style={{ height }} />;
}

export const ChartTableToggle = ({ value, onChange }: { value: 'chart' | 'table'; onChange: (v: 'chart' | 'table') => void }) => (
    <Segmented size="small" value={value} onChange={v => onChange(v as 'chart' | 'table')} options={[{ value: 'chart', label: 'กราฟ' }, { value: 'table', label: 'ตาราง' }]} />
);

