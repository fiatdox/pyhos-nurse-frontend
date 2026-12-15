'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Card, Form, Input, InputNumber, Select, DatePicker, Button, Row, Col, Tag,
  Table, Popconfirm, Tabs, Segmented, Alert, Tooltip, Empty, Divider, TimePicker, Collapse, Drawer, Radio,
} from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import type { ECharts } from 'echarts';
import Navbar from '../../../components/Navbar';
import PainAssessment, { type PainSaved } from './PainAssessment';
import Swal from 'sweetalert2';
import { getUserProfile } from '../../../lib/auth';
import { newRequestId } from '../../../lib/requestId';
import {
  calcNews2, checkRange, NEWS2_MIN_AGE, REFERENCE_RANGE, TEMP_RANGE,
  AGE_GROUP_LABEL, RISK_STYLE, RISK_CHART_COLOR, RISK_CHART_FALLBACK,
  type AgeGroup, type Avpu, type RangeVerdict,
} from '../../../lib/news2';
import { useThemeMode } from '../../../lib/theme';
import { PEWS_BANDS, PEWS_PART_LABEL, pewsCriteriaText, pewsSuggest, pewsTotal, type PewsBand, type PewsPart } from '../../../lib/pews';
import { registerNurseDark, chartThemeName } from '../../../lib/echartsTheme';
import { VscSave, VscTrash, VscWarning, VscCheck } from 'react-icons/vsc';
import { PiHeartbeatBold, PiChartLineBold, PiTableBold, PiGaugeBold, PiClockClockwiseBold, PiUserBold, PiPencilSimpleBold, PiPlusBold } from 'react-icons/pi';

// ---------- ชนิดข้อมูล ----------

interface PatientInfo {
  admission_list_id?: number;
  hn?: string;
  an?: string;
  ptname?: string;
  bedno?: string;
  regdate?: string;
  ward?: string;
  ward_name?: string;
  birthday?: string;
}

interface VitalRecord {
  id: number;
  an: string;
  record_datetime: string;
  entered_at?: string;
  shift?: string;
  is_late_entry?: boolean;
  late_entry_reason?: string;
  entry_method?: string;
  device_id?: string;

  vital_t?: string | number;
  temp_route?: string;
  vital_p?: number;
  pulse_rhythm?: string;
  pulse_site?: string;
  vital_r?: number;
  resp_pattern?: string;
  vital_bp_s?: number;
  vital_bp_d?: number;
  bp_position?: string;
  bp_site?: string;
  bp_cuff_size?: string;
  bp_method?: string;
  map_value?: string | number;
  pulse_pressure?: number;
  vital_o2sat?: number;
  o2_therapy?: string;
  o2_device?: string;
  o2_flow?: string | number;
  fio2?: number;

  pain_score?: number;
  pain_scale?: string;
  avpu?: Avpu;
  gcs_e?: number;
  gcs_v?: number;
  gcs_m?: number;
  gcs_total?: number;
  blood_glucose?: string | number;
  glucose_timing?: string;
  urine_output_ml?: number;

  news2_score?: number;
  news2_risk?: keyof typeof RISK_STYLE;
  /** มีเมื่อรัน sql/2026-12-09_vital_pews.sql แล้ว */
  crt_sec?: string | number | null;
  pews_resp?: number | null;
  pews_cvs?: number | null;
  pews_behavior?: number | null;
  pews_score?: number | null;
  news2_scale?: number;
  monitor_freq?: string;
  nurse_name?: string;
}

interface PatientVitalMeta {
  age_years: number | null;
  age_group: AgeGroup | null;
  age_known: boolean;
  news2_applicable: boolean;
  /** ช่วงอายุตามฟอร์มปรอทเด็ก (null = ผู้ใหญ่/ไม่รู้อายุ) — server รุ่นเก่าไม่ส่งมา */
  pews_band?: PewsBand | null;
  /** ฐานข้อมูลมีคอลัมน์ PEWS แล้ว (รัน sql แล้ว) — ยังไม่มีก็ไม่แสดงช่องกรอก จะได้ไม่กรอกแล้วหาย */
  pews_ready?: boolean;
}

// ตัวเลือกและคำแปลอยู่ที่ไฟล์กลาง ใช้ร่วมกับรายงานสรุป (PDF) เพื่อไม่ให้แปลรหัสไม่ตรงกัน
import {
  TEMP_ROUTES,
  PULSE_SITES,
  RESP_PATTERNS,
  BP_POSITIONS,
  BP_SITES,
  BP_CUFFS,
  BP_METHODS,
  O2_DEVICES,
  PAIN_SCALES,
  GLUCOSE_TIMINGS,
  AVPU_OPTIONS,
  GCS_E,
  GCS_V,
  GCS_M,
  labelOf,
} from '../../../lib/vitalOptions';

const PULSE_RHYTHMS = [
  { value: 'regular', label: 'สม่ำเสมอ' },
  { value: 'irregular', label: 'ไม่สม่ำเสมอ' },
];

/** Enter ในช่องตัวเลขสัญญาณชีพ = ไปช่องถัดไป (ช่องสุดท้ายไปปุ่มบันทึก) แทนการส่งฟอร์มทันที */
function quickEnter(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  const t = e.target as HTMLElement;
  if (t.tagName !== 'INPUT') return;
  e.preventDefault();
  const ins = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>('input:not([disabled])'));
  const i = ins.indexOf(t as HTMLInputElement);
  if (i >= 0 && i < ins.length - 1) { ins[i + 1].focus(); ins[i + 1].select(); }
  else t.closest('form')?.querySelector<HTMLButtonElement>('button[type=submit]')?.focus();
}

// ---------- ชิ้นส่วน UI ----------

/**
 * ที่มาของค่า (วัดเอง / จาก central monitor) — ปุ่มใหญ่สองปุ่ม เลือกแล้วเป็นพื้นสีเต็ม
 * เดิมเป็น Segmented เล็ก ๆ สีจาง ผู้ใช้ไม่ทันสังเกตว่าค่าที่จะบันทึกมาจากไหน
 */
function EntryMethodPicker({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  const opts = [
    { v: 'manual', title: 'วัดเอง', sub: 'พยาบาลวัด/นับเอง', icon: <PiUserBold />, on: 'bg-emerald-600 border-emerald-600 text-white shadow-md', ring: 'hover:border-emerald-400' },
    { v: 'monitor_import', title: 'จาก central monitor', sub: 'ค่าจากเครื่องติดตามข้างเตียง', icon: <PiHeartbeatBold />, on: 'bg-sky-600 border-sky-600 text-white shadow-md', ring: 'hover:border-sky-400' },
  ];
  return (
    <div role="radiogroup" aria-label="ที่มาของค่า" className="grid grid-cols-2 gap-2">
      {opts.map(o => {
        const sel = value === o.v;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={sel} onClick={() => onChange?.(o.v)}
            className={`relative flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left transition-colors cursor-pointer ${
              sel ? o.on : `bg-white border-gray-200 text-gray-500 ${o.ring}`}`}>
            <span className={`text-2xl shrink-0 ${sel ? '' : 'opacity-60'}`}>{o.icon}</span>
            <span className="leading-tight min-w-0">
              <span className="block font-bold text-sm">{o.title}</span>
              <span className={`block text-[11px] truncate ${sel ? 'text-white/85' : 'text-gray-400'}`}>{o.sub}</span>
            </span>
            {sel && <VscCheck className="absolute top-1.5 right-1.5 text-base" />}
          </button>
        );
      })}
    </div>
  );
}

const VERDICT_STYLE: Record<RangeVerdict, { color: string; mark: string }> = {
  normal: { color: '#16a34a', mark: '' },
  low: { color: '#2563eb', mark: '▼ ต่ำกว่าเกณฑ์' },
  high: { color: '#dc2626', mark: '▲ สูงกว่าเกณฑ์' },
  unknown: { color: '#9ca3af', mark: '' },
};

/** สีพื้นของค่าในตาราง monitor ที่ออกนอกเกณฑ์ (ปกติไม่ใส่สี ให้ค่าผิดปกติเด่นขึ้นมา) */
const MON_TONE: Partial<Record<RangeVerdict, string>> = {
  high: 'bg-red-100 text-red-700',
  low: 'bg-blue-100 text-blue-700',
};

/** ค่าหนึ่งช่องในตาราง monitor: นอกเกณฑ์ = พื้นสี + ตัวหนา + ลูกศร */
function MonCell({ v, range, digits }: { v: number | null; range?: [number, number]; digits?: number }) {
  if (v === null || v === undefined) return <span className="text-gray-300">-</span>;
  const vd = range ? checkRange(v, range) : 'unknown';
  const tone = MON_TONE[vd];
  const txt = digits !== undefined ? v.toFixed(digits) : String(v);
  if (!tone) return <>{txt}</>;
  return (
    <span className={`inline-block rounded px-1 font-bold whitespace-nowrap ${tone}`}
      title={`${VERDICT_STYLE[vd].mark} (ปกติ ${range![0]}–${range![1]})`}>
      {txt}{vd === 'high' ? '▲' : '▼'}
    </span>
  );
}

/** บอกช่วงปกติใต้ช่องกรอก และเปลี่ยนสีทันทีที่ค่าออกนอกเกณฑ์ */
function RangeHint({ verdict, range, unit }: { verdict: RangeVerdict; range?: [number, number]; unit?: string }) {
  if (!range) return null;
  const s = VERDICT_STYLE[verdict];
  return (
    <div className="text-[11px] leading-tight mt-0.5" style={{ color: s.color }}>
      ปกติ {range[0]}–{range[1]}{unit ? ` ${unit}` : ''} {s.mark}
    </div>
  );
}

/** หัวข้อย่อยในการ์ด */
function SubHead({ children, color = '#dc2626' }: { children: React.ReactNode; color?: string }) {
  return (
    <div className="flex items-center gap-2 mb-1.5 mt-1">
      <span className="w-1 h-3.5 rounded-sm" style={{ background: color }} />
      <span className="text-[13px] font-bold" style={{ color }}>{children}</span>
    </div>
  );
}

function SectionCard({ title, accent, children, extra }: {
  title: string; accent: string; children: React.ReactNode; extra?: React.ReactNode;
}) {
  return (
    <Card
      size="small"
      className="shadow-sm rounded-xl border mb-3"
      style={{ borderColor: `${accent}40` }}
      styles={{
        header: {
          background: `linear-gradient(90deg, ${accent}33, ${accent}14)`,
          borderBottom: `1px solid ${accent}59`,
          minHeight: 38,
        },
      }}
      title={<span className="font-bold text-[13px]" style={{ color: accent }}>{title}</span>}
      extra={extra}
    >
      {children}
    </Card>
  );
}

// ---------- แผง NEWS2 ----------

function News2Panel({ result, applicable, ageKnown, ageYears }: {
  result: ReturnType<typeof calcNews2>;
  applicable: boolean;
  ageKnown: boolean;
  ageYears: number | null;
}) {
  // ไม่รู้อายุกับเป็นเด็ก ไม่คิด NEWS2 เหมือนกันแต่คนละเรื่อง ต้องบอกให้ตรง
  if (!ageKnown) {
    return (
      <Alert
        type="warning"
        showIcon
        title="ไม่มีวันเกิดของผู้ป่วยใน HIS — ไม่คำนวณ NEWS2"
        description={
          <span className="text-xs">
            NEWS2 ใช้ได้กับอายุ {NEWS2_MIN_AGE} ปีขึ้นไป เมื่อไม่รู้อายุจึงคิดคะแนนให้ไม่ได้
            และช่วงค่าปกติที่แสดงด้านล่างเป็น<b>ของผู้ใหญ่</b> ไม่ได้ปรับตามอายุจริง
            กรุณาแก้วันเกิดใน HIS แล้วเปิดหน้านี้ใหม่
          </span>
        }
      />
    );
  }

  if (!applicable) {
    return (
      <Alert
        type="info"
        showIcon
        title="ผู้ป่วยกลุ่มเด็ก — ไม่ใช้ NEWS2"
        description={
          <span className="text-xs">
            NEWS2 ใช้กับอายุ {NEWS2_MIN_AGE} ปีขึ้นไปเท่านั้น
            {ageYears !== null && ` (ผู้ป่วยรายนี้อายุ ${ageYears} ปี)`}
            {' '}ผู้ป่วยเด็กใช้ PEWS แทน (กรอกในส่วน PEWS ของฟอร์ม · ฟอร์มปรอทแสดงเป็นแบบเด็กตามช่วงอายุ)
            ระบบยังคงเทียบช่วงค่าปกติตามอายุให้
          </span>
        }
      />
    );
  }

  const incomplete = result.score === null;
  const style = incomplete
    ? { label: 'ข้อมูลยังไม่ครบ', color: 'var(--color-slate-500)', bg: 'var(--color-slate-50)', border: 'var(--color-slate-300)' }
    : RISK_STYLE[result.risk as string];

  return (
    <div className="rounded-xl border p-3" style={{ background: style.bg, borderColor: style.border }}>
      <div className="flex items-center gap-4">
        <div
          className="shrink-0 w-20 h-20 rounded-xl flex flex-col items-center justify-center border-2"
          style={{ borderColor: style.border, background: 'var(--surface)' }}
        >
          <span className="text-[10px] font-semibold text-gray-400 leading-none">NEWS2</span>
          <span className="text-3xl font-black leading-none mt-1" style={{ color: style.color }}>
            {incomplete ? '–' : result.score}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-sm" style={{ color: style.color }}>
            {style.label}
            {result.hasSingleThree && (
              <Tag color="orange" className="ml-2 m-0 text-[11px]">มีค่าเดี่ยว 3 คะแนน</Tag>
            )}
          </div>
          {incomplete ? (
            <div className="text-xs text-gray-500 mt-1">
              กรอกครบ {result.completeness}/7 ตัว — ต้องครบทั้งหมดจึงจะตีความคะแนนรวมได้
            </div>
          ) : (
            <>
              <div className="text-xs text-gray-700 mt-1 flex items-center gap-1.5">
                <PiClockClockwiseBold className="shrink-0" />
                <span className="font-semibold">วัดซ้ำ {result.monitorFreq}</span>
              </div>
              <div className="text-xs text-gray-600 mt-0.5">{result.response}</div>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {result.params.map(p => (
          <Tooltip key={p.key} title={p.value === null ? 'ยังไม่ได้กรอก' : `${p.label}: ${p.value}`}>
            <span
              className="px-2 py-0.5 rounded-md text-[11px] font-semibold border"
              style={
                p.score === null
                  ? { background: 'var(--surface)', borderColor: 'var(--color-gray-200)', color: 'var(--color-gray-400)' }
                  : p.score === 0
                    ? { background: 'var(--surface)', borderColor: 'var(--color-green-200)', color: 'var(--color-green-600)' }
                    : p.score >= 3
                      ? { background: 'var(--color-red-100)', borderColor: 'var(--color-red-300)', color: 'var(--color-red-700)' }
                      : { background: 'var(--color-yellow-100)', borderColor: 'var(--color-yellow-300)', color: 'var(--color-yellow-700)' }
              }
            >
              {p.label} {p.score === null ? '–' : `+${p.score}`}
            </span>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}

// ---------- กราฟแนวโน้ม ----------

/**
 * กราฟค่าจาก central monitor ทั้งช่อง 4 ชั่วโมง (ทุกนาที) ให้เห็นทั้งซีรีส์ก่อนเลือกนาทีที่จะบันทึก
 * แยกเป็นแผงเล็กเรียงกันใช้แกนเวลาร่วม (ไม่ใช้สองแกน y ในกราฟเดียว เพราะหน่วยต่างกันจะอ่านผิด)
 * แถบเขียวจาง = ช่วงปกติ · เส้นตั้งสีฟ้า = นาทีที่เลือก · คลิกบนกราฟ = เลือกนาทีนั้น
 */
function MonitorChart({ rows, from, to, selected, savedMinutes, pulseRange, respRange, sbpRange, spo2Range, tempRange, onPick }: {
  rows: MonitorRow[]; from: Dayjs; to: Dayjs; selected: Dayjs | null; savedMinutes: Set<string>;
  pulseRange?: [number, number]; respRange?: [number, number]; sbpRange?: [number, number];
  spo2Range?: [number, number]; tempRange?: [number, number];
  onPick: (at: Dayjs) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<ECharts | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => { pickRef.current = onPick; }, [onPick]);
  const { resolved } = useThemeMode();
  const isDark = resolved === 'dark';
  const axisText = isDark ? '#a6a6a6' : '#666666';
  const axisLine = isDark ? '#434343' : '#e5e7eb';

  useEffect(() => {
    if (!ref.current || rows.length === 0) return;
    let cancelled = false;
    let onResize: (() => void) | null = null;
    import('echarts').then((echarts) => {
      if (cancelled || !ref.current) return;
      registerNurseDark(echarts);
      const themeName = chartThemeName(isDark);
      if (inst.current && ref.current.dataset.chartTheme !== (themeName ?? 'light')) { inst.current.dispose(); inst.current = null; }
      if (!inst.current) {
        inst.current = echarts.init(ref.current, themeName);
        ref.current.dataset.chartTheme = themeName ?? 'light';
        const c = inst.current;
        // คลิกตรงไหนในแผงก็ได้ (ไม่ต้องโดนจุด) → แปลงตำแหน่งเป็นเวลา แล้วปัดเป็นนาที
        c.getZr().on('click', (e: { offsetX: number; offsetY: number }) => {
          for (let gi = 0; gi < 5; gi++) {
            if (!c.containPixel({ gridIndex: gi }, [e.offsetX, e.offsetY])) continue;
            const [t] = c.convertFromPixel({ gridIndex: gi }, [e.offsetX, e.offsetY]) as number[];
            pickRef.current(dayjs(Math.round(t / 60000) * 60000));
            return;
          }
        });
      }
      const chart = inst.current;
      const ts = (r: MonitorRow) => dayjs(r.at).valueOf();
      const pts = (f: (r: MonitorRow) => number | null) => rows.map(r => [ts(r), f(r)] as [number, number | null]);
      const bpS = rows.filter(r => (r.abp_s ?? r.nbp_s) !== null).map(r => [ts(r), r.abp_s ?? r.nbp_s] as [number, number]);
      const bpD = rows.filter(r => (r.abp_d ?? r.nbp_d) !== null).map(r => [ts(r), r.abp_d ?? r.nbp_d] as [number, number]);
      const saved = rows.filter(r => savedMinutes.has(dayjs(r.at).format('YYYY-MM-DD HH:mm'))).map(ts);

      const panels = [
        { name: 'HR / P', unit: '/min', range: pulseRange },
        { name: 'BP', unit: 'mmHg', range: sbpRange },
        { name: 'SpO₂', unit: '%', range: spo2Range },
        { name: 'RR', unit: '/min', range: respRange },
        { name: 'T', unit: '°C', range: tempRange },
      ];
      const TOP = 8, GAP = 14, H = 62;
      const band = (r?: [number, number]) => (r ? { silent: true, itemStyle: { color: 'rgba(16,185,129,0.09)' }, data: [[{ yAxis: r[0] }, { yAxis: r[1] }]] } : undefined);
      const mark = () => ({
        silent: true, symbol: 'none', animation: false,
        data: [
          ...(selected ? [{ xAxis: selected.valueOf(), lineStyle: { color: '#0284c7', width: 2 }, label: { show: false } }] : []),
          ...saved.map(x => ({ xAxis: x, lineStyle: { color: '#10b981', width: 1, type: 'dashed' as const }, label: { show: false } })),
        ],
      });
      const line = (gi: number, name: string, data: [number, number | null][], color: string, extra: Record<string, unknown> = {}) => ({
        name, type: 'line', xAxisIndex: gi, yAxisIndex: gi, data, showSymbol: false, connectNulls: false,
        lineStyle: { width: 1.5, color }, itemStyle: { color }, ...extra,
      });

      chart.setOption({
        animation: false,
        axisPointer: { link: [{ xAxisIndex: 'all' }] },
        tooltip: {
          trigger: 'axis', axisPointer: { type: 'line' },
          formatter: (ps: { seriesName: string; value: [number, number | null]; color: string }[]) => {
            if (!ps.length) return '';
            const head = dayjs(ps[0].value[0]).format('HH:mm');
            return `<b>${head} น.</b><br/>` + ps.filter(p => p.value[1] !== null && p.value[1] !== undefined)
              .map(p => `<span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${p.color};margin-right:4px"></span>${p.seriesName} <b>${p.value[1]}</b>`).join('<br/>')
              + '<br/><span style="color:#64748b">คลิกเพื่อเลือกนาทีนี้</span>';
          },
        },
        grid: panels.map((_, i) => ({ left: 64, right: 14, top: TOP + i * (H + GAP), height: H })),
        xAxis: panels.map((_, i) => ({
          type: 'time', gridIndex: i, min: from.valueOf(), max: to.valueOf(),
          axisLabel: { show: i === panels.length - 1, color: axisText, fontSize: 10, formatter: (v: number) => dayjs(v).format('HH:mm') },
          axisTick: { show: i === panels.length - 1 }, axisLine: { lineStyle: { color: axisLine } },
          splitLine: { show: true, lineStyle: { color: axisLine } }, splitNumber: 8,
        })),
        yAxis: panels.map((p, i) => ({
          type: 'value', gridIndex: i, scale: true, splitNumber: 2,
          name: `${p.name}\n${p.unit}`, nameLocation: 'middle', nameGap: 38, nameRotate: 0,
          nameTextStyle: { color: axisText, fontSize: 10, fontWeight: 600, align: 'center' },
          axisLabel: { color: axisText, fontSize: 9 }, splitLine: { lineStyle: { color: axisLine } },
        })),
        series: [
          line(0, 'HR', pts(r => r.hr), '#dc2626', { markArea: band(pulseRange), markLine: mark() }),
          line(0, 'P', pts(r => r.pulse), '#f97316', { lineStyle: { width: 1, color: '#f97316', type: 'dashed' } }),
          line(1, 'BP บน', bpS, '#2563eb', { showSymbol: true, symbolSize: 5, connectNulls: true, markArea: band(sbpRange), markLine: mark() }),
          line(1, 'BP ล่าง', bpD, '#93c5fd', { showSymbol: true, symbolSize: 4, connectNulls: true }),
          line(2, 'SpO₂', pts(r => r.spo2), '#059669', { markArea: band(spo2Range), markLine: mark() }),
          line(3, 'RR', pts(r => r.rr), '#7c3aed', { markArea: band(respRange), markLine: mark() }),
          line(4, 'T', pts(r => r.temp), '#b45309', { markArea: band(tempRange), markLine: mark() }),
        ],
      }, true);
      onResize = () => chart.resize();
      window.addEventListener('resize', onResize);
    });
    return () => { cancelled = true; if (onResize) window.removeEventListener('resize', onResize); };
  }, [rows, from, to, selected, savedMinutes, pulseRange, respRange, sbpRange, spo2Range, tempRange, isDark, axisText, axisLine]);

  useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);
  return <div ref={ref} className="w-full cursor-crosshair" style={{ height: 8 + 5 * (62 + 14) + 14 }} />;
}

function VitalChart({ records, refRange }: {
  records: VitalRecord[];
  refRange?: (typeof REFERENCE_RANGE)[AgeGroup];
}) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<ECharts | null>(null);
  // echarts วาดลง canvas ไม่ได้รับสีจาก CSS ต้องส่งสีตัวหนังสือ/เส้นแกนเข้าไปเอง
  // ไม่งั้นพอสลับโหมดมืด ป้ายแกนจะเป็นสีเข้มบนพื้นเข้ม มองไม่เห็นเลย
  const { resolved } = useThemeMode();
  const isDark = resolved === 'dark';
  const axisText = isDark ? '#a6a6a6' : '#666666';
  const axisLine = isDark ? '#434343' : '#d9d9d9';

  const sorted = useMemo(
    () => [...records].sort((a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix()),
    [records]
  );

  useEffect(() => {
    if (!chartRef.current || sorted.length === 0) return;

    let cancelled = false;
    let resizeHandler: (() => void) | null = null;

    import('echarts').then((echarts) => {
      if (cancelled || !chartRef.current) return;
      registerNurseDark(echarts);
      const themeName = chartThemeName(isDark);
      // ธีมตั้งได้แค่ตอน init พอสลับโหมดจึงต้องทิ้งกราฟเดิมแล้วสร้างใหม่
      if (chartInstance.current && chartRef.current.dataset.chartTheme !== (themeName ?? 'light')) {
        chartInstance.current.dispose();
        chartInstance.current = null;
      }
      if (!chartInstance.current) {
        chartInstance.current = echarts.init(chartRef.current, themeName);
        chartRef.current.dataset.chartTheme = themeName ?? 'light';
      }
      const chart = chartInstance.current;

      const x = sorted.map(r => dayjs(r.record_datetime).format('DD/MM HH:mm'));
      const numOf = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

      // แถบช่วงค่าปกติตามอายุ ช่วยให้เห็นทันทีว่าค่าไหนหลุดเกณฑ์
      const band = (range: [number, number] | undefined, color: string) =>
        range
          ? [{ yAxis: range[0], itemStyle: { color }, label: { show: false } },
             { yAxis: range[1] }]
          : [];

      chart.setOption({
        tooltip: { trigger: 'axis' },
        legend: { bottom: 0, textStyle: { fontSize: 11, color: axisText }, itemWidth: 14 },
        grid: { top: 34, right: 46, bottom: 46, left: 46 },
        xAxis: {
          type: 'category', data: x,
          axisLabel: { fontSize: 10, rotate: 30, color: axisText },
          axisLine: { lineStyle: { color: axisLine } },
        },
        yAxis: [
          {
            type: 'value', name: 'T / P / R / BP', min: 0,
            nameTextStyle: { fontSize: 10, color: axisText },
            axisLabel: { color: axisText },
            splitLine: { lineStyle: { color: axisLine } },
          },
          {
            type: 'value', name: 'SpO₂ / NEWS2', position: 'right', min: 0, max: 100,
            nameTextStyle: { fontSize: 10, color: axisText },
            axisLabel: { color: axisText },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: 'T (°C)', type: 'line', smooth: true, connectNulls: true, symbolSize: 6,
            data: sorted.map(r => numOf(r.vital_t)),
            lineStyle: { width: 2, color: '#ef4444' }, itemStyle: { color: '#ef4444' },
          },
          {
            name: 'ชีพจร', type: 'line', smooth: true, connectNulls: true, symbolSize: 6, symbol: 'diamond',
            data: sorted.map(r => numOf(r.vital_p)),
            lineStyle: { width: 2, color: '#f97316' }, itemStyle: { color: '#f97316' },
            markArea: refRange ? { silent: true, data: [band(refRange.pulse, 'rgba(249,115,22,0.05)')] } : undefined,
          },
          {
            name: 'หายใจ', type: 'line', smooth: true, connectNulls: true, symbolSize: 6, symbol: 'triangle',
            data: sorted.map(r => numOf(r.vital_r)),
            lineStyle: { width: 2, color: '#8b5cf6' }, itemStyle: { color: '#8b5cf6' },
          },
          {
            name: 'BP บน', type: 'line', smooth: true, connectNulls: true, symbolSize: 6, symbol: 'rect',
            data: sorted.map(r => numOf(r.vital_bp_s)),
            lineStyle: { width: 2, color: '#3b82f6' }, itemStyle: { color: '#3b82f6' },
          },
          {
            name: 'BP ล่าง', type: 'line', smooth: true, connectNulls: true, symbolSize: 5, symbol: 'rect',
            data: sorted.map(r => numOf(r.vital_bp_d)),
            lineStyle: { width: 1.5, type: 'dashed', color: '#93c5fd' }, itemStyle: { color: '#93c5fd' },
          },
          {
            name: 'MAP', type: 'line', smooth: true, connectNulls: true, symbolSize: 4,
            data: sorted.map(r => numOf(r.map_value)),
            lineStyle: { width: 1, type: 'dotted', color: '#1d4ed8' }, itemStyle: { color: '#1d4ed8' },
          },
          {
            name: 'SpO₂ %', type: 'line', yAxisIndex: 1, smooth: true, connectNulls: true, symbolSize: 6,
            data: sorted.map(r => numOf(r.vital_o2sat)),
            lineStyle: { width: 2, color: '#10b981' }, itemStyle: { color: '#10b981' },
          },
          {
            name: 'NEWS2', type: 'bar', yAxisIndex: 1, barMaxWidth: 14,
            data: sorted.map(r => (r.news2_score ?? null)),
            itemStyle: {
              color: (p: { dataIndex: number }) => {
                const risk = sorted[p.dataIndex]?.news2_risk;
                return (risk ? RISK_CHART_COLOR[risk] : null) ?? RISK_CHART_FALLBACK;
              },
            },
          },
        ],
      }, true);

      resizeHandler = () => chart.resize();
      window.addEventListener('resize', resizeHandler);
    });

    return () => {
      cancelled = true;
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
    };
  }, [sorted, refRange, isDark, axisText, axisLine]);

  useEffect(() => () => { chartInstance.current?.dispose(); }, []);

  if (records.length === 0) {
    return <Empty description="ยังไม่มีข้อมูลสำหรับแสดงกราฟ" className="py-16" />;
  }
  return <div ref={chartRef} className="w-full h-105" />;
}

// ---------- ค่าตั้งต้นของฟอร์ม ----------

const DEFAULTS = {
  temp_route: 'axillary',
  pulse_rhythm: 'regular',
  pulse_site: 'radial',
  resp_pattern: 'regular',
  bp_position: 'supine',
  bp_site: 'left_arm',
  bp_cuff_size: 'adult',
  bp_method: 'automatic',
  o2_therapy: 'room_air',
  pain_scale: 'NRS',
  avpu: 'A' as Avpu,
  entry_method: 'manual',
};

/**
 * ปิดปุ่มบันทึกกี่วินาทีหลังบันทึกสำเร็จ
 * กันพยาบาลกดซ้ำเพราะไม่แน่ใจว่าเข้าไปแล้วหรือยัง — ฝั่ง server กันข้อมูลซ้ำอยู่แล้ว
 * แต่ปุ่มที่กดไม่ได้พร้อมนับถอยหลังบอกได้ชัดกว่าว่า "เรียบร้อยแล้ว ไม่ต้องกดอีก"
 * ปิดเฉพาะตอนสำเร็จ ถ้าบันทึกไม่ผ่านต้องแก้แล้วส่งใหม่ได้ทันที
 */
const SAVE_COOLDOWN_SECONDS = 5;

const PEWS_FIELD: Record<PewsPart, 'pews_resp' | 'pews_cvs' | 'pews_behavior'> = { resp: 'pews_resp', cvs: 'pews_cvs', behavior: 'pews_behavior' };
/** สีเลขคะแนนตามฟอร์มกระดาษ: 1 เขียว · 2 เหลือง · 3 ชมพู (คลาส Tailwind กลับเฉดเองในโหมดมืด) */
const PEWS_TONE = ['text-gray-600', 'text-green-700', 'text-amber-600', 'text-pink-600'];

interface FormValues {
  record_datetime?: Dayjs;
  vital_t?: number; temp_route?: string;
  vital_p?: number; pulse_rhythm?: string; pulse_site?: string;
  vital_r?: number; resp_pattern?: string;
  vital_bp_s?: number; vital_bp_d?: number;
  bp_position?: string; bp_site?: string; bp_cuff_size?: string; bp_method?: string;
  vital_o2sat?: number; o2_therapy?: string; o2_device?: string; o2_flow?: number; fio2?: number;
  pain_score?: number; pain_scale?: string; avpu?: Avpu;
  gcs_e?: number; gcs_v?: number; gcs_m?: number;
  blood_glucose?: number; glucose_timing?: string; urine_output_ml?: number;
  crt_sec?: number; pews_resp?: number; pews_cvs?: number; pews_behavior?: number;
  entry_method?: string; device_id?: string;
  late_entry_reason?: string;
}

/** ค่ารายนาทีจาก central monitor (GET /nursing-records/monitor/:an) */
interface MonitorRow {
  at: string; hr: number | null; pulse: number | null; spo2: number | null; rr: number | null;
  nbp_s: number | null; nbp_d: number | null; abp_s: number | null; abp_d: number | null; temp: number | null;
  rhythm: string | null; ward_code: string | null; bed: string | null; location: string | null;
}
/** ค่าของนาทีที่เลือก: ใช้แถวของนาทีนั้น (หรือใกล้สุดไม่เกิน 2 นาที)
 *  BP: เครื่องวัด NBP เป็นรอบ (เช่น ทุก 15 นาที) จึงใช้ครั้งล่าสุดก่อน/ตรงเวลานั้น ไม่มีค่อยใช้ครั้งถัดไป — ABP ถ้ามีใช้ก่อน */
const pickMonitor = (rows: MonitorRow[], at: Dayjs) => {
  if (!rows.length) return null;
  const t = at.valueOf();
  let best: MonitorRow | null = null, gap = Infinity;
  for (const r of rows) {
    const g = Math.abs(dayjs(r.at).valueOf() - t);
    if (g < gap) { gap = g; best = r; }
  }
  if (!best || gap > 2 * 60_000) return null;
  const bpRows = rows.filter(r => r.abp_s !== null || r.nbp_s !== null);
  const before = bpRows.filter(r => dayjs(r.at).valueOf() <= t).at(-1);
  const bp = before ?? bpRows.find(r => dayjs(r.at).valueOf() > t) ?? null;
  return {
    row: best,
    bpAt: bp ? dayjs(bp.at) : null,
    values: {
      vital_t: best.temp ?? undefined,
      vital_p: best.pulse ?? best.hr ?? undefined,
      vital_r: best.rr ?? undefined,
      vital_o2sat: best.spo2 ?? undefined,
      vital_bp_s: bp ? (bp.abp_s ?? bp.nbp_s ?? undefined) : undefined,
      vital_bp_d: bp ? (bp.abp_d ?? bp.nbp_d ?? undefined) : undefined,
      entry_method: 'monitor_import',
      device_id: [best.ward_code, best.bed].filter(Boolean).join('/') || undefined,
    } satisfies FormValues,
  };
};

/** ค่าที่นำเข้าจาก monitor เป็นค่าที่เครื่องวัด ณ เวลานั้นจริง — ถ้าลงช้าเกิน 24 ชม. (ต้องมีเหตุผล) เติมที่มาให้ แก้เองได้ */
const monitorLateReason = (at: Dayjs, device?: string) =>
  dayjs().diff(at, 'hour', true) > 24 ? { late_entry_reason: `นำเข้าค่าจาก central monitor${device ? ` (${device})` : ''} ที่เครื่องวัดเวลา ${at.format('DD/MM/YYYY HH:mm')} น.` } : {};

/** ช่องเวลาของฟอร์มปรอท (ช่องละ 4 ชม.) — ใช้หารายการที่อยู่ช่องเดียวกับที่คลิก */
const sameSlot = (a: Dayjs, b: Dayjs) => a.isSame(b, 'day') && Math.floor(a.hour() / 4) === Math.floor(b.hour() / 4);
const numOrUndef = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v));
const strOrUndef = <T extends string>(v: T | null | undefined) => (v === null || v === undefined || v === '' ? undefined : v);
/**
 * ค่าของทั้งฟอร์มจากรายการเดิม (แก้ไข) หรือค่าตั้งต้น (ลงใหม่) — ระบุครบทุกช่องเสมอ
 * ไม่งั้นค่าจากรายการที่เปิดแก้ก่อนหน้าจะค้างในช่องที่ไม่ได้ระบุ
 */
const toFormValues = (r: VitalRecord | null, at: Dayjs): FormValues => r ? {
  record_datetime: dayjs(r.record_datetime),
  vital_t: numOrUndef(r.vital_t), temp_route: strOrUndef(r.temp_route) ?? DEFAULTS.temp_route,
  vital_p: numOrUndef(r.vital_p), pulse_rhythm: strOrUndef(r.pulse_rhythm) ?? DEFAULTS.pulse_rhythm, pulse_site: strOrUndef(r.pulse_site) ?? DEFAULTS.pulse_site,
  vital_r: numOrUndef(r.vital_r), resp_pattern: strOrUndef(r.resp_pattern) ?? DEFAULTS.resp_pattern,
  vital_bp_s: numOrUndef(r.vital_bp_s), vital_bp_d: numOrUndef(r.vital_bp_d),
  bp_position: strOrUndef(r.bp_position) ?? DEFAULTS.bp_position, bp_site: strOrUndef(r.bp_site) ?? DEFAULTS.bp_site,
  bp_cuff_size: strOrUndef(r.bp_cuff_size) ?? DEFAULTS.bp_cuff_size, bp_method: strOrUndef(r.bp_method) ?? DEFAULTS.bp_method,
  vital_o2sat: numOrUndef(r.vital_o2sat), o2_therapy: strOrUndef(r.o2_therapy) ?? DEFAULTS.o2_therapy,
  o2_device: strOrUndef(r.o2_device), o2_flow: numOrUndef(r.o2_flow), fio2: numOrUndef(r.fio2),
  pain_score: numOrUndef(r.pain_score), pain_scale: strOrUndef(r.pain_scale) ?? DEFAULTS.pain_scale, avpu: r.avpu ?? undefined,
  gcs_e: numOrUndef(r.gcs_e), gcs_v: numOrUndef(r.gcs_v), gcs_m: numOrUndef(r.gcs_m),
  blood_glucose: numOrUndef(r.blood_glucose), glucose_timing: strOrUndef(r.glucose_timing), urine_output_ml: numOrUndef(r.urine_output_ml),
  crt_sec: numOrUndef(r.crt_sec), pews_resp: numOrUndef(r.pews_resp), pews_cvs: numOrUndef(r.pews_cvs), pews_behavior: numOrUndef(r.pews_behavior),
  entry_method: strOrUndef(r.entry_method) ?? DEFAULTS.entry_method, device_id: strOrUndef(r.device_id),
  late_entry_reason: strOrUndef(r.late_entry_reason),
} : {
  ...DEFAULTS,
  record_datetime: at,
  vital_t: undefined, vital_p: undefined, vital_r: undefined, vital_bp_s: undefined, vital_bp_d: undefined,
  vital_o2sat: undefined, o2_device: undefined, o2_flow: undefined, fio2: undefined, pain_score: undefined,
  gcs_e: undefined, gcs_v: undefined, gcs_m: undefined, blood_glucose: undefined, glucose_timing: undefined,
  urine_output_ml: undefined, device_id: undefined, late_entry_reason: undefined,
  crt_sec: undefined, pews_resp: undefined, pews_cvs: undefined, pews_behavior: undefined,
};

// ---------- คอมโพเนนต์หลัก ----------

/**
 * embedded = เปิดอยู่ในลิ้นชักของหน้าอื่น (ฟอร์มปรอท) ไม่มี Navbar/หัวหน้า
 * onSaved = แจ้งหน้าที่เปิดลิ้นชักให้โหลดใหม่หลังบันทึก/แก้/ลบ (กราฟในใบปรอทขึ้นทันที)
 * initialAt = เวลาเริ่มต้นของฟอร์ม (คลิกช่องเวลาในใบปรอท) · ถ้าช่องนั้นมีบันทึกแล้ว เปิดรายการล่าสุดของช่องมาให้แก้ทันที
 */
export default function VitalSignsRecord({ an, embedded = false, onSaved, initialAt }: {
  an: string; embedded?: boolean; onSaved?: () => void; initialAt?: Dayjs;
}) {
  const [form] = Form.useForm<FormValues>();
  /** รายการที่กำลังแก้ (null = ลงรายการใหม่) */
  const [editing, setEditing] = useState<VitalRecord | null>(null);
  const formTop = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [records, setRecords] = useState<VitalRecord[]>([]);
  // เริ่มด้วย age_known เพื่อไม่ให้ขึ้นคำเตือนวูบหนึ่งก่อนข้อมูลผู้ป่วยจะมาถึง
  const [meta, setMeta] = useState<PatientVitalMeta>({
    age_years: null, age_group: null, age_known: true, news2_applicable: true,
  });
  /* ในฟอร์มปรอท (embedded) เปิดที่ตารางรายการก่อน — กราฟฟอร์มปรอทมีอยู่แล้ว สิ่งที่ขาดคือที่แก้/ลบรายการย้อนหลัง */
  const [rightTab, setRightTab] = useState(embedded ? 'table' : 'chart');
  // Scale 2 ใช้กับผู้ป่วยที่มีเป้าหมาย SpO₂ 88–92% เป็นการตัดสินใจทางคลินิกต่อผู้ป่วย
  // ไม่ใช่ค่าที่วัด จึงแยกจากฟอร์มแต่ส่งไปกับ payload
  const [news2Scale, setNews2Scale] = useState<1 | 2>(1);
  /* ค่าจาก central monitor ของช่องที่คลิกมา (เปิดจากฟอร์มปรอทเท่านั้น) · monitorAt = นาทีที่เลือก เริ่มที่เวลาของช่อง เช่น 06:00 */
  const [monitorRows, setMonitorRows] = useState<MonitorRow[]>([]);
  const [monitorAt, setMonitorAt] = useState<Dayjs | null>(initialAt ? initialAt.second(0).millisecond(0) : null);
  /* ค่าที่เติมให้ตอนเปิดฟอร์ม (ต้องพร้อมก่อนฟอร์มขึ้น เพราะ initialValues ใช้ครั้งเดียวตอน mount) */
  const [monitorPrefill, setMonitorPrefill] = useState<FormValues>({});
  // อ่านจาก sessionStorage ครั้งเดียว ใช้แค่แสดงผล ฝั่ง server ยึดตาม token เสมอ
  const profile = useMemo(() => getUserProfile(), []);
  // กุญแจกันส่งซ้ำ หนึ่งใบต่อการกรอกหนึ่งครั้ง เปลี่ยนใหม่เมื่อบันทึกสำเร็จ
  // ส่ง payload เดิมซ้ำกี่รอบ (กดรัว เน็ตค้างแล้ว retry) server ก็บันทึกให้แถวเดียว
  const requestId = useRef(newRequestId());

  const w = Form.useWatch([], form) ?? {};

  const getHeaders = useCallback(() => {
    const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchRecords = useCallback(async (): Promise<VitalRecord[]> => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/vital/${an}`, { headers: getHeaders() });
      if (res.data?.success) {
        const rows: VitalRecord[] = res.data.data || [];
        setRecords(rows);
        if (res.data.patient) setMeta(res.data.patient);
        return rows;
      }
      return [];
    } catch (error) {
      console.error('โหลดสัญญาณชีพไม่สำเร็จ:', error);
      setRecords([]);
      return [];
    }
  }, [an, getHeaders]);

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      try {
        const res = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: getHeaders() });
        if (res.data?.success && res.data.data) {
          const p = Array.isArray(res.data.data) ? res.data.data[0] : res.data.data;
          setPatient(p ?? null);
        }
        const rows = await fetchRecords();
        // เปิดจากช่องเวลาในใบปรอท: ช่องนั้นมีบันทึกแล้ว → เปิดรายการล่าสุดของช่องมาให้ดู/แก้
        // (ตั้งก่อน setLoading(false) ใน tick เดียวกัน ฟอร์มจึงขึ้นมาพร้อมค่าของรายการนั้นเลย)
        if (initialAt) {
          const hit = rows.filter(r => sameSlot(dayjs(r.record_datetime), initialAt))
            .sort((a, b) => dayjs(b.record_datetime).valueOf() - dayjs(a.record_datetime).valueOf())[0];
          if (hit) {
            setEditing(hit);
            setNews2Scale(hit.news2_scale === 2 ? 2 : 1);
          }
          // ค่าจาก monitor ทั้งช่อง (4 ชม.) — โหลดไม่ได้ก็แค่ไม่มีค่าให้เลือก ลงเองได้ตามปกติ
          try {
            const slotStart = initialAt.startOf('day').hour(Math.floor(initialAt.hour() / 4) * 4);
            const m = await axios.get(`/api/v1/nursing-records/monitor/${encodeURIComponent(an)}`, {
              headers: getHeaders(),
              params: { from: slotStart.format('YYYY-MM-DDTHH:mm'), to: slotStart.add(4, 'hour').format('YYYY-MM-DDTHH:mm') },
            });
            const mrows: MonitorRow[] = m.data?.data ?? [];
            setMonitorRows(mrows);
            // ช่องที่ยังไม่มีบันทึก: เติมค่าของเวลาช่อง (เช่น 06:00) ให้ก่อน พยาบาลตรวจแล้วกดบันทึก
            const pick = hit ? null : pickMonitor(mrows, initialAt.second(0).millisecond(0));
            const at0 = initialAt.second(0).millisecond(0);
            if (pick) setMonitorPrefill({ ...pick.values, record_datetime: at0, ...monitorLateReason(at0, pick.values.device_id) });
          } catch {
            setMonitorRows([]);
          }
        }
      } catch (error) {
        console.error('โหลดข้อมูลผู้ป่วยไม่สำเร็จ:', error);
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [an, getHeaders, fetchRecords, initialAt]);

  /** เปิดรายการเดิมมาแก้ (จากช่องในใบปรอท หรือปุ่มแก้ในตาราง) */
  const startEdit = (r: VitalRecord) => {
    setEditing(r);
    setNews2Scale(r.news2_scale === 2 ? 2 : 1);
    form.resetFields();
    form.setFieldsValue(toFormValues(r, dayjs()));
    formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** กลับเป็นลงรายการใหม่ — เวลาเป็นช่องที่คลิกมา หรือเวลาปัจจุบัน */
  const startNew = () => {
    setEditing(null);
    requestId.current = newRequestId();
    form.resetFields();
    const pick = monitorAt ? pickMonitor(monitorRows, monitorAt) : null;
    form.setFieldsValue({ ...toFormValues(null, initialAt ?? dayjs()), ...(pick ? { ...pick.values, record_datetime: monitorAt!, ...monitorLateReason(monitorAt!, pick.values.device_id) } : {}) });
  };
  /** เลือกนาทีใหม่ในช่อง → เติมค่าของนาทีนั้น (ลงใหม่: เติมทันที · แก้รายการเดิม: กดปุ่ม "ใช้ค่านี้" เอง) */
  const applyMonitor = (at: Dayjs) => {
    const pick = pickMonitor(monitorRows, at);
    if (!pick) return null;
    // เหตุผลที่ระบบเติมเอง (ขึ้นต้นด้วย "นำเข้าค่าจาก central monitor") เปลี่ยนตามเวลาที่เลือก · ที่พยาบาลพิมพ์เองไม่แตะ
    const cur = String(form.getFieldValue('late_entry_reason') ?? '');
    const auto = !cur || cur.startsWith('นำเข้าค่าจาก central monitor');
    form.setFieldsValue({ ...pick.values, record_datetime: at, ...(auto ? { late_entry_reason: undefined, ...monitorLateReason(at, pick.values.device_id) } : {}) });
    return pick;
  };
  /** รายการจาก monitor: กด "บันทึก" = ลงค่านาทีนั้นเป็นรายการใหม่ทันที (ใช้ค่าอื่นในฟอร์ม เช่น AVPU/O₂ ตามที่ตั้งไว้) */
  const quickSave = async (row: MonitorRow) => {
    const at = dayjs(row.at);
    setMonitorAt(at);
    if (!applyMonitor(at)) return;
    try {
      const v = await form.validateFields();
      await onFinish(v, true);
    } catch {
      formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      Swal.fire({ icon: 'warning', title: 'ยังบันทึกไม่ได้', text: 'มีช่องที่ต้องกรอกเพิ่มในฟอร์มด้านซ้าย', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };
  const [monitorStep, setMonitorStep] = useState<1 | 5 | 15>(1);
  const [monitorTab, setMonitorTab] = useState<'list' | 'chart'>('list');
  const [painOpen, setPainOpen] = useState(false);
  const [painSaved, setPainSaved] = useState<PainSaved | null>(null);
  /* เปิดจากช่องในฟอร์มปรอท: เวลาที่วัดต้องอยู่ในช่อง 4 ชม. นั้น (เช่น ช่อง 6 = 04:00–07:59) */
  const slotStart = initialAt ? initialAt.startOf('day').hour(Math.floor(initialAt.hour() / 4) * 4) : null;
  const slotEnd = slotStart ? slotStart.add(4, 'hour') : null;
  const inSlot = (d: Dayjs) => !slotStart || !slotEnd || (!d.isBefore(slotStart) && d.isBefore(slotEnd));
  const nowInSlot = inSlot(dayjs());
  const monitorBox = useRef<HTMLDivElement>(null);
  /* เปิดมา/เปลี่ยนเวลา → เลื่อนรายการไปที่นาทีที่เลือก */
  useEffect(() => {
    if (!monitorAt || !monitorRows.length) return;
    const t = setTimeout(() => {
      const key = monitorRows.filter(r => dayjs(r.at).minute() % monitorStep === 0)
        .reduce<string | null>((k, r) => (dayjs(r.at).isAfter(monitorAt) ? k : r.at), null);
      // เลื่อนเฉพาะในตาราง (scrollIntoView จะพาลิ้นชักทั้งอันเลื่อนตาม)
      const body = monitorBox.current?.querySelector<HTMLElement>('.ant-table-body');
      const tr = key ? body?.querySelector<HTMLElement>(`tr[data-row-key="${key}"]`) : null;
      if (body && tr) body.scrollTop = Math.max(0, tr.offsetTop - 4);
    }, 50);
    return () => clearTimeout(t);
  }, [monitorAt, monitorRows, monitorStep]);
  const savedMinutes = useMemo(() => new Set(records.map(r => dayjs(r.record_datetime).format('YYYY-MM-DD HH:mm'))), [records]);
  const monitorList = useMemo(
    () => monitorRows.filter(r => dayjs(r.at).minute() % monitorStep === 0)
      .map(r => ({ ...r, bp: pickMonitor(monitorRows, dayjs(r.at)) })),
    [monitorRows, monitorStep]
  );
  const monitorPick = monitorAt ? pickMonitor(monitorRows, monitorAt) : null;
  const slotRecords = initialAt
    ? records.filter(r => sameSlot(dayjs(r.record_datetime), initialAt))
      .sort((a, b) => dayjs(a.record_datetime).valueOf() - dayjs(b.record_datetime).valueOf())
    : [];
  const slotFrom = initialAt ? Math.floor(initialAt.hour() / 4) * 4 : 0;

  // ---------- คำนวณสดขณะพิมพ์ ----------

  const onOxygen = w.o2_therapy === 'on_oxygen';

  const liveNews2 = useMemo(
    () => calcNews2({
      resp_rate: w.vital_r, spo2: w.vital_o2sat, on_oxygen: onOxygen,
      temperature: w.vital_t, systolic_bp: w.vital_bp_s, pulse: w.vital_p,
      avpu: w.avpu ?? null, scale: news2Scale,
    }),
    [w.vital_r, w.vital_o2sat, onOxygen, w.vital_t, w.vital_bp_s, w.vital_p, w.avpu, news2Scale]
  );

  /* PEWS: เฉพาะเด็กและเมื่อฐานข้อมูลพร้อมเก็บ */
  const pewsBand = meta.pews_ready ? meta.pews_band ?? null : null;
  const pewsText = pewsBand ? pewsCriteriaText(pewsBand) : null;
  const pewsSug = useMemo(() => pewsBand
    ? pewsSuggest(pewsBand, {
      rr: w.vital_r, hr: w.vital_p, spo2: w.vital_o2sat, crt: w.crt_sec,
      onOxygen, o2Flow: w.o2_flow, fio2: w.fio2, avpu: w.avpu,
    })
    : { resp: null, cvs: null, behavior: null },
  [pewsBand, w.vital_r, w.vital_p, w.vital_o2sat, w.crt_sec, onOxygen, w.o2_flow, w.fio2, w.avpu]);
  const pewsSum = pewsTotal({ resp: w.pews_resp, cvs: w.pews_cvs, behavior: w.pews_behavior });

  const refRange = meta.age_group ? REFERENCE_RANGE[meta.age_group] : REFERENCE_RANGE.adult;
  const tempRange = TEMP_RANGE[w.temp_route ?? DEFAULTS.temp_route];

  const map = useMemo(() => {
    const s = w.vital_bp_s, d = w.vital_bp_d;
    if (typeof s !== 'number' || typeof d !== 'number' || d >= s) return null;
    return Math.round((d + (s - d) / 3) * 10) / 10;
  }, [w.vital_bp_s, w.vital_bp_d]);
  const pulsePressure =
    typeof w.vital_bp_s === 'number' && typeof w.vital_bp_d === 'number' ? w.vital_bp_s - w.vital_bp_d : null;

  const gcsTotal =
    typeof w.gcs_e === 'number' && typeof w.gcs_v === 'number' && typeof w.gcs_m === 'number'
      ? w.gcs_e + w.gcs_v + w.gcs_m
      : null;

  // เวลาที่วัดกับเวลาที่บันทึกต่างกันเกิน 1 ชม. ถือเป็นการลงย้อนหลัง มีผลทางกฎหมาย
  const enteredRef = editing ? dayjs(editing.entered_at ?? editing.record_datetime) : dayjs();
  const backdatedHours = w.record_datetime ? enteredRef.diff(w.record_datetime, 'hour', true) : 0;
  const isLateEntry = backdatedHours > 1;
  const reasonRequired = backdatedHours > 24;

  // นับถอยหลัง cooldown ทีละวินาที เคลียร์เองเมื่อออกจากหน้า
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // ---------- บันทึก ----------

  const onFinish = async (values: FormValues, forceNew = false) => {
    if (saving || cooldown > 0) return;   // กันกดซ้ำก่อนที่ปุ่มจะเข้าสถานะ loading
    setSaving(true);
    const isEdit = !!editing && !forceNew;
    try {
      // ไม่ส่ง nurse_name / staff_id — server ดึงจาก token เอง
      const payload = {
        an,
        ward_code: patient?.ward || profile?.ward_code || '',
        ward_name: patient?.ward_name || profile?.ward_name || '',
        ...values,
        news2_scale: news2Scale,
        request_id: requestId.current,
        record_datetime: dayjs(values.record_datetime ?? dayjs()).format('YYYY-MM-DD HH:mm:ss'),
      };
      const res = isEdit && editing
        ? await axios.put(`/api/v1/nursing-records/vital/${editing.id}`, payload, { headers: getHeaders() })
        : await axios.post('/api/v1/nursing-records/vital', payload, { headers: getHeaders() });

      // เริ่มนับถอยหลังทันทีที่ server ตอบ ไม่รอให้ปิดกล่องข้อความ
      setCooldown(SAVE_COOLDOWN_SECONDS);

      if (res.data?.duplicate) {
        // คำขอเดิมสำเร็จไปแล้ว ไม่ใช่ความผิดพลาด แค่บอกให้รู้ว่าไม่ได้บันทึกซ้ำ
        await Swal.fire({
          icon: 'info',
          title: 'บันทึกไว้แล้ว',
          text: res.data.message,
          confirmButtonColor: '#006b5f',
          confirmButtonText: 'ตกลง',
          timer: SAVE_COOLDOWN_SECONDS * 1000,
          timerProgressBar: true,
        });
      } else {
        const saved = res.data?.news2;
        const risk = saved?.risk ? RISK_STYLE[saved.risk as string] : null;
        // คะแนนสูงต้องให้พยาบาลอ่านเอง ห้ามปิดเอง ส่วนเคสปกติปิดให้เพื่อกรอกรายต่อไปได้เร็ว
        const needsAttention = saved?.risk === 'high' || saved?.risk === 'medium' || saved?.hasSingleThree;
        await Swal.fire({
          icon: needsAttention ? 'warning' : 'success',
          title: isEdit ? 'แก้ไขสัญญาณชีพสำเร็จ' : 'บันทึกสัญญาณชีพสำเร็จ',
          html: saved?.score !== null && saved?.score !== undefined
            ? `<div style="font-size:14px">NEWS2 = <b style="color:${risk?.color}">${saved.score}</b> (${risk?.label})<br/>
               <span style="color:var(--color-slate-500)">วัดซ้ำ ${saved.monitorFreq}</span></div>`
            : undefined,
          confirmButtonColor: '#006b5f',
          confirmButtonText: 'ตกลง',
          timer: needsAttention ? undefined : SAVE_COOLDOWN_SECONDS * 1000,
          timerProgressBar: !needsAttention,
        });
      }

      // ขึ้นใบใหม่ การกรอกครั้งถัดไปคือคนละรายการ
      startNew();
      await fetchRecords();
      onSaved?.();
    } catch (error) {
      const err = error as { response?: { status?: number; data?: { message?: string } } };
      const status = err.response?.status;
      Swal.fire({
        // 409 = มีบันทึกของเวลานี้อยู่แล้ว เป็นเรื่องที่แก้ได้ ไม่ใช่ระบบพัง
        icon: status === 409 ? 'warning' : 'error',
        title: status === 409 ? 'บันทึกซ้ำ' : `บันทึกไม่สำเร็จ (${status ?? 'Network Error'})`,
        text: err.response?.data?.message ?? 'เกิดข้อผิดพลาดในการบันทึก',
        confirmButtonColor: '#006b5f',
        confirmButtonText: 'ตกลง',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await axios.delete(`/api/v1/nursing-records/vital/${id}`, { headers: getHeaders() });
      Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
      if (editing?.id === id) startNew();
      await fetchRecords();
      onSaved?.();
    } catch {
      Swal.fire({ icon: 'error', title: 'ลบไม่สำเร็จ', confirmButtonColor: '#006b5f', confirmButtonText: 'ตกลง' });
    }
  };

  // ---------- ตาราง ----------

  const cellOf = (value: unknown, verdict: RangeVerdict, suffix = '') => {
    if (value === null || value === undefined || value === '') return <span className="text-gray-300">-</span>;
    return (
      <span className="font-semibold" style={{ color: VERDICT_STYLE[verdict].color }}>
        {String(value)}{suffix}
      </span>
    );
  };

  const columns: ColumnsType<VitalRecord> = [
    {
      title: 'เวลาที่วัด', dataIndex: 'record_datetime', width: 140, fixed: 'left',
      defaultSortOrder: 'descend',
      sorter: (a, b) => dayjs(a.record_datetime).unix() - dayjs(b.record_datetime).unix(),
      render: (v, r) => (
        <div className="leading-tight">
          <div className="font-semibold text-xs">{dayjs(v).format('DD/MM/YY HH:mm')}</div>
          <div className="text-[10px] text-gray-400">
            เวร{r.shift ?? '-'}
            {r.is_late_entry && (
              <Tooltip title={`บันทึกเข้าระบบ ${dayjs(r.entered_at).format('DD/MM/YY HH:mm')}${r.late_entry_reason ? ` — ${r.late_entry_reason}` : ''}`}>
                <Tag color="orange" className="ml-1 m-0 text-[10px] leading-4">ย้อนหลัง</Tag>
              </Tooltip>
            )}
          </div>
        </div>
      ),
    },
    {
      title: pewsBand ? 'PEWS' : 'NEWS2', dataIndex: 'news2_score', width: 76, align: 'center',
      render: (v, r) => {
        if (r.pews_score !== null && r.pews_score !== undefined) {
          return (
            <Tooltip title={`Respi ${r.pews_resp} · CVS ${r.pews_cvs} · Behavior ${r.pews_behavior}${r.crt_sec != null ? ` · CRT ${Number(r.crt_sec)} sec` : ''}`}>
              <span className="inline-block px-2 py-0.5 rounded-md font-bold border text-xs bg-pink-50 border-pink-200 text-pink-700">{r.pews_score}</span>
            </Tooltip>
          );
        }
        if (v === null || v === undefined) return <span className="text-gray-300">-</span>;
        const s = r.news2_risk ? RISK_STYLE[r.news2_risk] : null;
        return (
          <Tooltip title={r.monitor_freq ? `วัดซ้ำ ${r.monitor_freq}` : undefined}>
            <span
              className="inline-block px-2 py-0.5 rounded-md font-bold border text-xs"
              style={{ color: s?.color, background: s?.bg, borderColor: s?.border }}
            >
              {v}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: 'T', dataIndex: 'vital_t', width: 84, align: 'center',
      render: (v, r) => (
        <Tooltip title={`วัดทาง${labelOf(TEMP_ROUTES, r.temp_route)}`}>
          {cellOf(v, checkRange(Number(v), TEMP_RANGE[r.temp_route ?? 'axillary']), ' °C')}
        </Tooltip>
      ),
    },
    {
      title: 'ชีพจร', dataIndex: 'vital_p', width: 84, align: 'center',
      render: (v, r) => (
        <Tooltip title={`${labelOf(PULSE_SITES, r.pulse_site)} • ${r.pulse_rhythm === 'irregular' ? 'ไม่สม่ำเสมอ' : 'สม่ำเสมอ'}`}>
          <span>
            {cellOf(v, checkRange(v, refRange.pulse))}
            {r.pulse_rhythm === 'irregular' && <span className="text-red-500 text-[10px] ml-0.5">irr</span>}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'หายใจ', dataIndex: 'vital_r', width: 76, align: 'center',
      render: (v, r) => (
        <Tooltip title={labelOf(RESP_PATTERNS, r.resp_pattern)}>
          {cellOf(v, checkRange(v, refRange.resp))}
        </Tooltip>
      ),
    },
    {
      title: 'ความดัน', key: 'bp', width: 130, align: 'center',
      render: (_, r) => {
        if (!r.vital_bp_s || !r.vital_bp_d) return <span className="text-gray-300">-</span>;
        return (
          <Tooltip title={`${labelOf(BP_POSITIONS, r.bp_position)} • ${labelOf(BP_SITES, r.bp_site)} • ${labelOf(BP_METHODS, r.bp_method)}`}>
            <div className="leading-tight">
              <span className="font-semibold" style={{ color: VERDICT_STYLE[checkRange(r.vital_bp_s, refRange.sbp)].color }}>
                {r.vital_bp_s}/{r.vital_bp_d}
              </span>
              <div className="text-[10px] text-gray-400">MAP {r.map_value ?? '-'} • PP {r.pulse_pressure ?? '-'}</div>
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: 'SpO₂', dataIndex: 'vital_o2sat', width: 116, align: 'center',
      render: (v, r) => (
        <div className="leading-tight">
          {cellOf(v, checkRange(v, refRange.spo2), '%')}
          <div className="text-[10px] text-gray-400">
            {r.o2_therapy === 'on_oxygen'
              ? `${labelOf(O2_DEVICES, r.o2_device)}${r.o2_flow ? ` ${r.o2_flow} LPM` : ''}`
              : 'room air'}
          </div>
        </div>
      ),
    },
    {
      title: 'ปวด', dataIndex: 'pain_score', width: 70, align: 'center',
      render: (v, r) => {
        if (v === null || v === undefined) return <span className="text-gray-300">-</span>;
        const color = v >= 7 ? 'red' : v >= 4 ? 'orange' : 'green';
        return <Tooltip title={r.pain_scale}><Tag color={color} className="m-0 font-semibold">{v}</Tag></Tooltip>;
      },
    },
    {
      title: 'รู้สึกตัว', key: 'loc', width: 90, align: 'center',
      render: (_, r) => (
        <div className="leading-tight">
          {r.avpu ? (
            <Tag color={r.avpu === 'A' ? 'green' : 'red'} className="m-0 font-bold">{r.avpu}</Tag>
          ) : <span className="text-gray-300">-</span>}
          {r.gcs_total && <div className="text-[10px] text-gray-400 mt-0.5">GCS {r.gcs_total}</div>}
        </div>
      ),
    },
    {
      title: 'DTX', dataIndex: 'blood_glucose', width: 88, align: 'center',
      render: (v, r) => v ? (
        <Tooltip title={labelOf(GLUCOSE_TIMINGS, r.glucose_timing)}>
          <span className="font-semibold text-xs">{v}</span>
        </Tooltip>
      ) : <span className="text-gray-300">-</span>,
    },
    {
      title: 'ปัสสาวะ', dataIndex: 'urine_output_ml', width: 78, align: 'center',
      render: v => v ? <span className="text-xs">{v} ml</span> : <span className="text-gray-300">-</span>,
    },
    {
      title: 'ผู้บันทึก', dataIndex: 'nurse_name', width: 130,
      render: (v, r) => (
        <div className="leading-tight">
          <div className="text-xs">{v || '-'}</div>
          {r.entry_method === 'monitor_import' && (
            <Tag color="blue" className="m-0 text-[10px] leading-4 mt-0.5">จาก monitor</Tag>
          )}
        </div>
      ),
    },
    {
      title: '', key: 'action', width: 76, align: 'center', fixed: 'right',
      render: (_, r) => (
        <span className="inline-flex">
          <Tooltip title="แก้ไข">
            <Button type="text" size="small" icon={<PiPencilSimpleBold />} aria-label="แก้ไข" onClick={() => startEdit(r)} />
          </Tooltip>
          <Popconfirm title="ยืนยันลบรายการนี้?" description="ระบบจะเก็บแถวไว้เพื่อการตรวจสอบ"
            onConfirm={() => handleDelete(r.id)} okText="ลบ" cancelText="ยกเลิก" okButtonProps={{ danger: true }}>
            <Button type="text" danger size="small" icon={<VscTrash />} aria-label="ลบ" />
          </Popconfirm>
        </span>
      ),
    },
  ];

  const latest = records[0];
  const admitDate = patient?.regdate;

  return (
    <div className={embedded ? 'font-sans' : 'bg-slate-50 min-h-screen font-sans'}>
      {!embedded && <Navbar />}
      <Drawer focusable={{ trap: false }} open={painOpen} onClose={() => setPainOpen(false)} size="min(1100px, 100vw)" destroyOnHidden
        title={<span>ประเมินความปวด <span className="font-normal text-gray-500 text-sm">· AN {an}</span></span>}
        styles={{ body: { background: '#f8fafc', padding: '12px 12px 0' } }}>
        <PainAssessment an={an} embedded initialAt={(form.getFieldValue('record_datetime') as Dayjs | undefined) ?? initialAt ?? dayjs()}
          onSaved={saved => {
            if (!saved) return;
            setPainSaved(saved);
            // คะแนน 0-10 เติมลงฟอร์มนี้ · CPOT (0-8) ไม่เติม เพราะช่องนี้เป็นสเกล 0-10 จะอ่านผิด
            if (saved.assessment_tool !== 'CPOT') {
              form.setFieldsValue({
                pain_score: saved.pain_score,
                ...(PAIN_SCALES.some(o => o.value === saved.assessment_tool) ? { pain_scale: saved.assessment_tool } : {}),
              });
            }
            setPainOpen(false);
          }} />
      </Drawer>
      {/* ทำให้ label ของฟอร์มนี้หนาทุกอัน อ่านเร็วขึ้นตอนกรอกงานเร่ง */}
      <style>{`
        .vital-form .ant-form-item-label > label { font-weight: 600; font-size: 13px; }
        .vital-form .ant-form-item { margin-bottom: 12px; }
        .vital-form .ant-input-number { width: 100%; }

        /* ขนาดของ control ตั้งไว้ที่ <Form size="large"> ที่เดียว ทุกตัวจึงสูง 40px เท่ากัน
           เคยลองบังคับความสูงด้วย CSS แล้วไม่ติด เพราะต้องไปทับ selector ภายในของ antd
           ปล่อยให้ antd คุมความสูงเอง เหลือแต่แต่งตัวเลขให้ใหญ่และอยู่กึ่งกลาง */
        .vital-form .vs-line .ant-input-number-input {
          font-size: 20px; font-weight: 700; text-align: center;
        }
        /* ซ่อนลูกศรขึ้น-ลง globals.css บังคับให้แสดงตลอด มันกินที่ด้านขวา
           ทำให้ตัวเลขที่จัดกึ่งกลางเยื้องไปทางซ้าย และค่าสัญญาณชีพก็พิมพ์เร็วกว่ากดอยู่แล้ว */
        .vital-form .vs-line .ant-input-number-handler-wrap { display: none; }

        /* ช่วงค่าปกติใต้ช่องกรอก จองที่ไว้เท่ากันทุกช่องให้ก้นแถวตรงกัน */
        .vital-form .vs-line .ant-form-item-extra { min-height: 18px; }
        .vital-form .vs-quick .ant-form-item { margin-bottom: 8px; }
        .vital-form .vs-quick .ant-form-item-label { padding-bottom: 2px; }
        .vital-form .vs-detail .ant-collapse-header { padding: 4px 12px !important; align-items: center !important; }
        .vital-form .vs-detail .ant-form-item { margin-bottom: 8px; }
      `}</style>

      <div className={embedded ? '' : 'p-4 max-w-400 mx-auto'}>
        {/* หัวเรื่อง (ในลิ้นชักใช้หัวของลิ้นชักแทน) */}
        <div hidden={embedded} className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiHeartbeatBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">แบบบันทึกสัญญาณชีพ (Vital Signs)</h1>
              <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                <span className="text-white/90 text-sm font-semibold">{patient?.ptname || '-'}</span>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">HN: {patient?.hn || '-'}</Tag>
                <Tag className="border-none bg-white/20 text-white m-0 text-xs">AN: {an}</Tag>
                <span className="text-white/70 text-xs">เตียง {patient?.bedno || '-'}</span>
                {meta.age_years !== null && (
                  <span className="text-white/70 text-xs">
                    อายุ {meta.age_years} ปี
                    {meta.age_group && ` (${AGE_GROUP_LABEL[meta.age_group]})`}
                  </span>
                )}
                <span className="text-white/70 text-xs">
                  Admit: {admitDate ? dayjs(admitDate).format('DD/MM/YYYY HH:mm') : '-'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <FormSkeleton />
        ) : (
          <Row gutter={16}>
            {/* ---------- ฟอร์ม ---------- */}
            <Col xs={24} xl={10}>
              <div ref={formTop} />
              {slotRecords.length > 0 && (
                <div className="mb-3 rounded-lg border border-gray-200 bg-white p-2">
                  <div className="text-xs font-semibold text-gray-600 mb-1">
                    ช่อง {String(slotFrom).padStart(2, '0')}:00–{String(slotFrom + 3).padStart(2, '0')}:59 น. มี {slotRecords.length} รายการ (กดเพื่อดู/แก้)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {slotRecords.map(r => (
                      <Button key={r.id} size="small" type={editing?.id === r.id ? 'primary' : 'default'} onClick={() => startEdit(r)}>
                        {dayjs(r.record_datetime).format('HH:mm')}
                        {r.vital_t !== null && r.vital_t !== undefined ? ` · T ${r.vital_t}` : ''}
                        {r.vital_p ? ` · P ${r.vital_p}` : ''}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {editing && (
                <Alert type="info" showIcon className="mb-3!"
                  title={<span className="text-sm">กำลังแก้รายการ <b>{dayjs(editing.record_datetime).format('DD/MM HH:mm')} น.</b> · บันทึกจะทับรายการเดิม</span>}
                  description={<span className="text-xs text-gray-600">ผู้วัด {editing.nurse_name || '-'} (คงเดิม) · ชื่อคุณจะถูกบันทึกเป็นผู้แก้ไข · วัดครั้งใหม่ให้กด ลงรายการใหม่</span>}
                  action={<Button size="small" icon={<PiPlusBold />} onClick={startNew}>ลงรายการใหม่</Button>} />
              )}
              {initialAt && (
                <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50 p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-sky-800">
                      ค่าจาก central monitor{monitorRows[0]?.location ? ` · ${monitorRows[0].location}` : ''}
                    </span>
                    {monitorRows.length > 0 && (
                      <>
                        <TimePicker size="small" format="HH:mm" allowClear={false} needConfirm={false} showNow={false}
                          value={monitorAt}
                          disabledTime={() => {
                            const from = Math.floor(initialAt.hour() / 4) * 4;
                            const now = dayjs();
                            return {
                              disabledHours: () => Array.from({ length: 24 }, (_, h) => h).filter(h => h < from || h > from + 3
                                || initialAt.hour(h).minute(0).isAfter(now)),
                              disabledMinutes: (h: number) => Array.from({ length: 60 }, (_, mi) => mi)
                                .filter(mi => initialAt.hour(h).minute(mi).isAfter(now)),
                            };
                          }}
                          // เปลี่ยนค่าทันทีที่เลือกชั่วโมง/นาทีในแผง ไม่ต้องรอปิด picker
                          onCalendarChange={v => {
                            const one = Array.isArray(v) ? v[0] : v;
                            if (!one) return;
                            const at = initialAt.hour(one.hour()).minute(one.minute()).second(0).millisecond(0);
                            if (monitorAt && at.isSame(monitorAt, 'minute')) return;
                            setMonitorAt(at);
                            if (!editing) applyMonitor(at);
                          }} />
                        {editing && monitorPick && (
                          <Button size="small" onClick={() => monitorAt && applyMonitor(monitorAt)}>ใช้ค่านี้</Button>
                        )}
                      </>
                    )}
                  </div>
                  {monitorRows.length === 0 ? (
                    <div className="text-xs text-gray-500 mt-1">ไม่มีข้อมูลจาก monitor ในช่วงเวลานี้ — ลงค่าเอง</div>
                  ) : monitorPick ? (
                    <div className="text-xs text-gray-700 mt-1">
                      {monitorAt?.format('HH:mm')} น. · HR {monitorPick.row.hr ?? '-'} · P {monitorPick.row.pulse ?? '-'} · RR {monitorPick.row.rr ?? '-'}
                      {' '}· SpO₂ {monitorPick.row.spo2 ?? '-'}% · T {monitorPick.row.temp ?? '-'}
                      {' '}· BP {monitorPick.values.vital_bp_s ?? '-'}/{monitorPick.values.vital_bp_d ?? '-'}
                      {monitorPick.bpAt ? ` (วัด ${monitorPick.bpAt.format('HH:mm')})` : ''}
                      {monitorPick.row.rhythm ? ` · ${monitorPick.row.rhythm}` : ''}
                      <div className="text-[11px] text-gray-500">
                        {editing ? 'กำลังแก้รายการเดิม — กด "ใช้ค่านี้" ถ้าต้องการแทนด้วยค่าจาก monitor' : 'เติมลงฟอร์มแล้ว ตรวจค่าก่อนกดบันทึก · เปลี่ยนเวลาเพื่อเลือกนาทีอื่นในช่องนี้'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 mt-1">ไม่มีค่าจาก monitor ที่นาที {monitorAt?.format('HH:mm')} — เลือกเวลาอื่น</div>
                  )}
                </div>
              )}
              <Form
                form={form}
                layout="vertical"
                size="large"
                className="vital-form"
                onFinish={v => onFinish(v)}
                initialValues={{ ...toFormValues(editing, initialAt ?? dayjs()), ...(editing ? {} : monitorPrefill) }}
              >
                {/* ---------- เวลา: แถวเดียว ผู้บันทึก/วิธีได้ค่าย่อเป็นบรรทัดเล็ก ---------- */}
                <SectionCard title="เวลาที่วัด" accent="#64748b"
                  extra={
                    <span className="flex items-center gap-1 text-[11px] text-slate-500 max-w-55 truncate">
                      <PiUserBold className="shrink-0" />
                      <span className="truncate">{profile?.name || 'ไม่พบบัญชีผู้ใช้'}</span>
                    </span>
                  }>
                  <div className="flex gap-2 items-start">
                    <Form.Item name="record_datetime" className="flex-1 mb-2!"
                      rules={[
                        { required: true, message: 'กรุณาระบุเวลาที่วัด' },
                        {
                          validator: (_, v?: Dayjs) => (!v || inSlot(v) ? Promise.resolve()
                            : Promise.reject(new Error(`ต้องอยู่ในช่อง ${slotStart?.format('HH:mm')}–${slotEnd?.subtract(1, 'minute').format('HH:mm')} น. ของวันที่ ${slotStart?.format('DD/MM/YYYY')}`))),
                        },
                      ]}
                    >
                      <DatePicker showTime format="DD/MM/YYYY HH:mm" className="w-full" allowClear={false}
                        disabledDate={d => d.isAfter(dayjs(), 'day') || (!!slotStart && !d.isSame(slotStart, 'day'))}
                        disabledTime={() => (slotStart ? {
                          disabledHours: () => Array.from({ length: 24 }, (_, h) => h)
                            .filter(h => h < slotStart.hour() || h > slotStart.hour() + 3 || slotStart.hour(h).isAfter(dayjs())),
                          disabledMinutes: (h: number) => Array.from({ length: 60 }, (_, mi) => mi)
                            .filter(mi => slotStart.hour(h).minute(mi).isAfter(dayjs())),
                        } : {})} />
                    </Form.Item>
                    <Tooltip title={nowInSlot ? undefined : `เวลาปัจจุบันอยู่นอกช่อง ${slotStart?.format('HH:mm')}–${slotEnd?.subtract(1, 'minute').format('HH:mm')} น.`}>
                      <Button disabled={!nowInSlot} onClick={() => form.setFieldValue('record_datetime', dayjs())}>ตอนนี้</Button>
                    </Tooltip>
                  </div>
                  {isLateEntry && (
                    <div className="text-[11px] text-amber-600 -mt-1 mb-2">
                      ลงย้อนหลัง {backdatedHours < 24 ? `${Math.round(backdatedHours)} ชม.` : `${Math.round(backdatedHours / 24)} วัน`}
                      {' '}— ระบบเก็บเวลาที่กรอกเข้าระบบแยกไว้
                    </div>
                  )}
                  {reasonRequired && (
                    <Form.Item label="เหตุผลที่บันทึกย้อนหลัง" name="late_entry_reason" className="mb-2!"
                      rules={[{ required: true, min: 5, message: 'ระบุเหตุผลอย่างน้อย 5 ตัวอักษร' }]}>
                      <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} placeholder="เช่น เครื่องขัดข้อง ลงย้อนหลังจากใบวัดกระดาษ" />
                    </Form.Item>
                  )}
                  <Form.Item name="entry_method" noStyle>
                    <EntryMethodPicker />
                  </Form.Item>
                  {w.entry_method === 'monitor_import' && (
                    <Form.Item name="device_id" noStyle>
                      <Input className="mt-2" prefix={<span className="text-xs text-sky-700 font-semibold">เครื่อง/เตียง</span>}
                        placeholder="เช่น ICU1/ICU01" maxLength={50} />
                    </Form.Item>
                  )}
                </SectionCard>

                {/* ---------- Core Five: ค่าตัวเลขรวมในตารางเดียว กด Enter ไปช่องถัดไป ---------- */}
                <SectionCard title="สัญญาณชีพ" accent="#dc2626"
                  extra={<span className="text-[11px] text-gray-400">Enter = ช่องถัดไป</span>}>
                  <div className="vs-line vs-quick grid grid-cols-3 gap-x-2" onKeyDown={quickEnter}>
                    <Form.Item label="T (°C)" name="vital_t"
                      extra={<RangeHint verdict={checkRange(w.vital_t, tempRange)} range={tempRange} />}>
                      <InputNumber min={30} max={45} step={0.1} placeholder="36.5" inputMode="decimal" />
                    </Form.Item>
                    <Form.Item label="P (/นาที)" name="vital_p"
                      extra={<RangeHint verdict={checkRange(w.vital_p, refRange.pulse)} range={refRange.pulse} />}>
                      <InputNumber min={20} max={300} precision={0} placeholder="80" inputMode="numeric" />
                    </Form.Item>
                    <Form.Item label="RR (/นาที)" name="vital_r"
                      extra={<RangeHint verdict={checkRange(w.vital_r, refRange.resp)} range={refRange.resp} />}>
                      {/* ทารกหายใจเกิน 60 ได้ (เกณฑ์ PEWS) — server ตรวจเพดานตามฐานข้อมูลเอง */}
                      <InputNumber min={5} max={120} precision={0} placeholder="18" inputMode="numeric" />
                    </Form.Item>
                    <Form.Item label="BP บน" name="vital_bp_s"
                      extra={<RangeHint verdict={checkRange(w.vital_bp_s, refRange.sbp)} range={refRange.sbp} />}>
                      <InputNumber min={50} max={300} precision={0} placeholder="120" inputMode="numeric" />
                    </Form.Item>
                    <Form.Item label="BP ล่าง" name="vital_bp_d"
                      dependencies={['vital_bp_s']}
                      extra={<div className="text-[11px] leading-tight mt-0.5 text-blue-600">MAP {map ?? '–'} · PP {pulsePressure ?? '–'}</div>}
                      rules={[({ getFieldValue }) => ({
                        validator: (_, v) =>
                          v == null || getFieldValue('vital_bp_s') == null || v < getFieldValue('vital_bp_s')
                            ? Promise.resolve()
                            : Promise.reject(new Error('ต้องน้อยกว่าตัวบน')),
                      })]}>
                      <InputNumber min={20} max={200} precision={0} placeholder="80" inputMode="numeric" />
                    </Form.Item>
                    <Form.Item label="SpO₂ (%)" name="vital_o2sat"
                      extra={<RangeHint verdict={checkRange(w.vital_o2sat, refRange.spo2)} range={refRange.spo2} />}>
                      <InputNumber min={0} max={100} precision={0} placeholder="98" inputMode="numeric" />
                    </Form.Item>
                  </div>

                  {/* ออกซิเจนขณะวัด มีผลกับ NEWS2 จึงให้เห็นตลอด */}
                  <Form.Item label="ขณะวัด SpO₂" name="o2_therapy" className="mb-2!">
                    <Segmented block options={[
                      { value: 'room_air', label: 'Room air' },
                      { value: 'on_oxygen', label: 'ได้รับ O₂' },
                    ]} />
                  </Form.Item>
                  {onOxygen && (
                    <div className="grid grid-cols-3 gap-x-2">
                      <Form.Item label="อุปกรณ์" name="o2_device"
                        rules={[{ required: true, message: 'กรุณาเลือกอุปกรณ์' }]}>
                        <Select options={O2_DEVICES} placeholder="เลือก" />
                      </Form.Item>
                      <Form.Item label="Flow (LPM)" name="o2_flow">
                        <InputNumber min={0} max={80} step={0.5} placeholder="3" inputMode="decimal" />
                      </Form.Item>
                      <Form.Item label="FiO₂ (%)" name="fio2">
                        <InputNumber min={21} max={100} precision={0} placeholder="40" inputMode="numeric" />
                      </Form.Item>
                    </div>
                  )}

                  {/* วิธีวัดมีค่าเริ่มต้นอยู่แล้ว พับไว้ แสดงค่าปัจจุบันเป็นบรรทัดสรุป กดเปิดเมื่อต้องเปลี่ยน */}
                  <Collapse size="small" ghost className="vs-detail -mx-3!" items={[{
                    key: 'd', forceRender: true,
                    label: (
                      <span className="text-xs text-gray-500">
                        <b className="text-gray-700">วิธีวัด</b> · T {labelOf(TEMP_ROUTES, w.temp_route)}
                        {' '}· P {labelOf(PULSE_RHYTHMS, w.pulse_rhythm)} {labelOf(PULSE_SITES, w.pulse_site)}
                        {' '}· RR {labelOf(RESP_PATTERNS, w.resp_pattern)}
                        {' '}· BP {labelOf(BP_POSITIONS, w.bp_position)} {labelOf(BP_SITES, w.bp_site)} {labelOf(BP_CUFFS, w.bp_cuff_size)} {labelOf(BP_METHODS, w.bp_method)}
                      </span>
                    ),
                    children: (
                      <div className="grid grid-cols-2 gap-x-2">
                        <Form.Item label="T วัดทาง" name="temp_route"><Select options={TEMP_ROUTES} /></Form.Item>
                        <Form.Item label="ลักษณะการหายใจ" name="resp_pattern"><Select options={RESP_PATTERNS} /></Form.Item>
                        <Form.Item label="จังหวะชีพจร" name="pulse_rhythm"><Select options={PULSE_RHYTHMS} /></Form.Item>
                        <Form.Item label="ตำแหน่งที่คลำ" name="pulse_site"><Select options={PULSE_SITES} /></Form.Item>
                        <Form.Item label="BP ท่า" name="bp_position"><Select options={BP_POSITIONS} /></Form.Item>
                        <Form.Item label="BP ตำแหน่ง" name="bp_site"><Select options={BP_SITES} /></Form.Item>
                        <Form.Item label="ขนาด cuff" name="bp_cuff_size"><Select options={BP_CUFFS} /></Form.Item>
                        <Form.Item label="BP วิธีวัด" name="bp_method"><Select options={BP_METHODS} /></Form.Item>
                      </div>
                    ),
                  }]} />
                </SectionCard>

                {/* ---------- PEWS (ผู้ป่วยอายุต่ำกว่า 16 ปี) ---------- */}
                {pewsBand && pewsText && (
                  <SectionCard title={`PEWS · ${PEWS_BANDS[pewsBand].title}`} accent="#db2777"
                    extra={pewsSug.resp !== null || pewsSug.cvs !== null || pewsSug.behavior !== null ? (
                      <Button size="small" onClick={() => form.setFieldsValue({
                        pews_resp: w.pews_resp ?? pewsSug.resp ?? undefined,
                        pews_cvs: w.pews_cvs ?? pewsSug.cvs ?? undefined,
                        pews_behavior: w.pews_behavior ?? pewsSug.behavior ?? undefined,
                      })}>เติมจากค่าที่วัด</Button>
                    ) : undefined}>
                    <Row gutter={8} align="bottom">
                      <Col span={12}>
                        <Form.Item label="CRT (วินาที)" name="crt_sec">
                          <InputNumber min={0} max={10} step={0.5} placeholder="2" inputMode="decimal" />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item label="PEWS รวม" colon={false}>
                          <div className={`h-10 flex items-center justify-center rounded-lg font-bold text-base border ${pewsSum === null
                            ? 'bg-gray-50 border-gray-200 text-gray-300'
                            : 'bg-pink-50 border-pink-200 text-pink-700'}`}>
                            {pewsSum ?? '–'}
                          </div>
                        </Form.Item>
                      </Col>
                    </Row>
                    {(['resp', 'cvs', 'behavior'] as PewsPart[]).map(k => {
                      const field = PEWS_FIELD[k];
                      const picked = w[field];
                      const sug = pewsSug[k];
                      return (
                        <Form.Item key={k} name={field} className="mb-2!"
                          label={<span className="font-semibold">{PEWS_PART_LABEL[k]}
                            {sug !== null && <span className="ml-2 font-normal text-[11px] text-gray-500">ค่าที่วัดได้บ่งบอก ≥ {sug}</span>}
                          </span>}
                          extra={typeof picked === 'number' && sug !== null && picked < sug
                            ? <span className="text-[11px] text-amber-600">เลือกต่ำกว่าที่ค่าที่วัดได้บ่งบอก ({sug}) — ตรวจอีกครั้ง</span>
                            : undefined}>
                          <Radio.Group className="w-full">
                            <div className="flex flex-col gap-0.5">
                              {pewsText[k].map((t, i) => (
                                <Radio key={i} value={i} className="items-start!">
                                  <span className={`font-bold mr-1.5 ${PEWS_TONE[i]}`}>{i}</span>
                                  <span className="text-xs">{t}</span>
                                </Radio>
                              ))}
                            </div>
                          </Radio.Group>
                        </Form.Item>
                      );
                    })}
                    {(w.pews_resp !== undefined || w.pews_cvs !== undefined || w.pews_behavior !== undefined) && (
                      <Button type="link" size="small" className="px-0!"
                        onClick={() => form.setFieldsValue({ pews_resp: undefined, pews_cvs: undefined, pews_behavior: undefined })}>
                        ล้างคะแนน PEWS
                      </Button>
                    )}
                  </SectionCard>
                )}

                {/* ---------- สัญญาณชีพที่ 6 ---------- */}
                <SectionCard title="สัญญาณชีพที่ 6 และตัวชี้วัดเสริม" accent="#7c3aed">
                  <SubHead color="#7c3aed">ความปวด</SubHead>
                  {/* ประเมินความปวดแบบเต็ม (เครื่องมือ CPOT ตำแหน่ง การจัดการ ประเมินซ้ำ) ในลิ้นชักเดียวกับที่เปิดจากใบปรอท
                      บันทึกแล้วเติมคะแนนกลับมาที่ฟอร์มนี้ให้ */}
                  <button type="button" onClick={() => setPainOpen(true)}
                    className="w-full mb-2 flex items-center gap-3 rounded-xl border-2 border-violet-300 bg-violet-50 px-3 py-2 text-left cursor-pointer hover:border-violet-500 hover:bg-violet-100 transition-colors">
                    <PiPencilSimpleBold className="text-2xl text-violet-600 shrink-0" />
                    <span className="leading-tight flex-1 min-w-0">
                      <span className="block font-bold text-sm text-violet-800">ประเมินความปวดแบบละเอียด</span>
                      <span className="block text-[11px] text-violet-600">
                        {painSaved
                          ? `บันทึกแล้ว ${dayjs(painSaved.record_datetime).format('HH:mm')} น. · ${painSaved.assessment_tool} ${painSaved.pain_score}/${painSaved.assessment_tool === 'CPOT' ? 8 : 10}`
                          : 'เปิดแบบประเมินความปวด: เครื่องมือ (รวม CPOT) ตำแหน่ง การจัดการ และประเมินซ้ำ'}
                      </span>
                    </span>
                  </button>
                  <Row gutter={8}>
                    <Col span={16}>
                      <Form.Item label="เครื่องมือประเมิน (เลือกตามกลุ่มผู้ป่วย)" name="pain_scale">
                        <Select options={PAIN_SCALES} />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="คะแนน" name="pain_score">
                        <Select allowClear placeholder="0–10"
                          options={[...Array(11)].map((_, i) => ({ value: i, label: String(i) }))} />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider className="my-2!" />
                  <SubHead color="#7c3aed">ระดับความรู้สึกตัว</SubHead>
                  <Form.Item label="ACVPU (ใช้ให้คะแนน NEWS2)" name="avpu">
                    <Segmented block options={AVPU_OPTIONS.map(o => ({
                      value: o.value,
                      label: <Tooltip title={o.hint}><span className="font-bold">{o.label}</span></Tooltip>,
                    }))} />
                  </Form.Item>
                  <Row gutter={8}>
                    <Col span={6}><Form.Item label="GCS Eye" name="gcs_e"><Select allowClear options={GCS_E} placeholder="E" /></Form.Item></Col>
                    <Col span={6}><Form.Item label="Verbal" name="gcs_v"><Select allowClear options={GCS_V} placeholder="V" /></Form.Item></Col>
                    <Col span={6}><Form.Item label="Motor" name="gcs_m"><Select allowClear options={GCS_M} placeholder="M" /></Form.Item></Col>
                    <Col span={6}>
                      <Form.Item label="รวม" colon={false}>
                        {/* สูงเท่า Select ขนาด small ให้อยู่ระนาบเดียวกับสามช่องซ้าย */}
                        <div className={`h-10 flex items-center justify-center rounded-lg font-bold text-base border ${
                          gcsTotal === null ? 'bg-gray-50 border-gray-200 text-gray-300'
                            : gcsTotal <= 8 ? 'bg-red-50 border-red-200 text-red-600'
                            : gcsTotal <= 12 ? 'bg-amber-50 border-amber-200 text-amber-600'
                            : 'bg-green-50 border-green-200 text-green-600'
                        }`}>
                          {gcsTotal ?? '–'}
                        </div>
                      </Form.Item>
                    </Col>
                  </Row>

                  <Divider className="my-2!" />
                  <SubHead color="#7c3aed">น้ำตาลในเลือดและปัสสาวะ</SubHead>
                  <Row gutter={8}>
                    <Col span={8}>
                      <Form.Item label="DTX (mg/dL)" name="blood_glucose">
                        <InputNumber min={10} max={900} step={1} placeholder="110" inputMode="decimal" />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="สัมพันธ์กับมื้ออาหาร" name="glucose_timing">
                        <Select allowClear options={GLUCOSE_TIMINGS} placeholder="เลือก" />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="ปัสสาวะ (ml)" name="urine_output_ml">
                        <InputNumber min={0} max={20000} precision={0} placeholder="400" inputMode="numeric" />
                      </Form.Item>
                    </Col>
                  </Row>
                </SectionCard>

                <div className="vs-save sticky bottom-0 z-10 -mx-1 px-1 pt-2 bg-linear-to-t from-slate-50 via-slate-50 to-transparent">
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={cooldown > 0 ? <VscCheck /> : <VscSave />}
                  loading={saving}
                  disabled={cooldown > 0}
                  size="large"
                  className="bg-red-500 hover:bg-red-600! w-full shadow-md mb-1"
                >
                  {saving
                    ? 'กำลังบันทึก...'
                    : cooldown > 0
                      ? `บันทึกแล้ว · เปิดให้บันทึกอีกครั้งใน ${cooldown} วินาที`
                      : editing ? 'บันทึกการแก้ไข' : 'บันทึกสัญญาณชีพ'}
                </Button>
                <div className="text-[11px] text-gray-400 text-center mb-4 h-4">
                  {cooldown > 0 && 'ข้อมูลเข้าระบบแล้ว ไม่ต้องกดซ้ำ'}
                </div>
                </div>
              </Form>
            </Col>

            {/* ---------- ผลลัพธ์ ---------- */}
            <Col xs={24} xl={14}>
              <div className="mb-3">
                {meta.news2_applicable && (
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-gray-500 flex items-center gap-1.5">
                      <PiGaugeBold /> คะแนนเตือนภัยล่วงหน้า (คำนวณสดจากค่าที่กำลังกรอก)
                    </span>
                    <Tooltip title="Scale 2 ใช้กับผู้ป่วยที่แพทย์กำหนดเป้าหมาย SpO₂ 88–92% เช่น COPD ที่คั่ง CO₂">
                      <Segmented
                        size="small"
                        value={news2Scale}
                        onChange={v => setNews2Scale(v as 1 | 2)}
                        options={[
                          { value: 1, label: 'Scale 1' },
                          { value: 2, label: 'Scale 2 (COPD)' },
                        ]}
                      />
                    </Tooltip>
                  </div>
                )}
                <News2Panel result={liveNews2} applicable={meta.news2_applicable}
                  ageKnown={meta.age_known} ageYears={meta.age_years} />
              </div>

              {/* ค่าล่าสุดที่บันทึกไว้ */}
              {latest && (
                <Card size="small" className="rounded-xl border border-gray-100 shadow-sm mb-3"
                  title={<span className="text-xs font-bold text-gray-500">
                    ค่าล่าสุดที่บันทึก — {dayjs(latest.record_datetime).format('DD/MM/YYYY HH:mm')}
                  </span>}>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {([
                      ['T', latest.vital_t, '°C', checkRange(Number(latest.vital_t), TEMP_RANGE[latest.temp_route ?? 'axillary'])],
                      ['ชีพจร', latest.vital_p, '', checkRange(latest.vital_p, refRange.pulse)],
                      ['หายใจ', latest.vital_r, '', checkRange(latest.vital_r, refRange.resp)],
                      ['BP', latest.vital_bp_s && latest.vital_bp_d ? `${latest.vital_bp_s}/${latest.vital_bp_d}` : null, '', checkRange(latest.vital_bp_s, refRange.sbp)],
                      ['SpO₂', latest.vital_o2sat, '%', checkRange(latest.vital_o2sat, refRange.spo2)],
                      ['MAP', latest.map_value, '', 'unknown' as RangeVerdict],
                    ] as [string, string | number | null | undefined, string, RangeVerdict][]).map(([label, value, unit, verdict]) => (
                      <div key={label} className="text-center rounded-lg bg-slate-50 border border-slate-100 py-1.5">
                        <div className="text-[10px] text-gray-400 font-semibold">{label}</div>
                        <div className="font-bold text-sm" style={{ color: VERDICT_STYLE[verdict].color }}>
                          {value ?? '–'}<span className="text-[10px] font-normal">{value ? unit : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {embedded && initialAt && monitorRows.length > 0 && (
                <Card size="small" className="shadow-sm rounded-xl border border-sky-200"
                  title={<span className="text-xs font-bold text-sky-800">
                    รายการจาก central monitor {String(Math.floor(initialAt.hour() / 4) * 4).padStart(2, '0')}:00–{String(Math.floor(initialAt.hour() / 4) * 4 + 3).padStart(2, '0')}:59 น.
                    {monitorRows[0]?.location ? ` · ${monitorRows[0].location}` : ''}
                  </span>}
                  /* แท็บแรกรายการ (ใช้หยิบค่าเป็นหลัก) แท็บสองกราฟทั้งคาบ 4 ชม. ดูแนวโน้ม */
                  tabList={[{ key: 'list', label: 'รายการ' }, { key: 'chart', label: 'กราฟ' }]}
                  activeTabKey={monitorTab} onTabChange={k => setMonitorTab(k as 'list' | 'chart')}
                  tabProps={{ size: 'small' }}
                  extra={monitorTab === 'list' ? <Segmented size="small" value={monitorStep} onChange={v => setMonitorStep(v as 1 | 5 | 15)}
                    options={[{ value: 1, label: 'ทุกนาที' }, { value: 5, label: '5 นาที' }, { value: 15, label: '15 นาที' }]} /> : undefined}>
                  {monitorTab === 'chart' ? (
                  <>
                  <MonitorChart rows={monitorRows}
                    from={initialAt.hour(slotFrom).minute(0).second(0).millisecond(0)}
                    to={initialAt.hour(slotFrom).minute(0).second(0).millisecond(0).add(4, 'hour')}
                    selected={monitorAt} savedMinutes={savedMinutes}
                    pulseRange={refRange.pulse} respRange={refRange.resp} sbpRange={refRange.sbp} spo2Range={refRange.spo2} tempRange={tempRange}
                    onPick={at => {
                      if (!inSlot(at) || at.isAfter(dayjs())) return;
                      setMonitorAt(at); applyMonitor(at);
                    }} />
                  <div className="text-[11px] text-gray-500 mt-1">
                    คลิกบนกราฟ = เลือกนาทีนั้นเติมลงฟอร์ม · เส้นตั้งสีฟ้า = นาทีที่เลือก · เส้นประเขียว = นาทีที่บันทึกแล้ว
                    · แถบเขียวจาง = ช่วงปกติ (จุดที่หลุดแถบ = นอกเกณฑ์) · BP เป็นจุดตามรอบที่เครื่องวัด
                  </div>
                  </>
                  ) : (
                  <>
                  <div ref={monitorBox}>
                  <Table
                    dataSource={monitorList}
                    rowKey="at"
                    size="small"
                    pagination={false}
                    tableLayout="fixed"
                    scroll={{ y: 520 }}
                    rowClassName={r => (monitorAt && dayjs(r.at).isSame(monitorAt, 'minute') ? 'bg-sky-50' : '')}
                    columns={[
                      {
                        title: 'เวลา', dataIndex: 'at', width: 70,
                        render: (v: string) => {
                          const done = savedMinutes.has(dayjs(v).format('YYYY-MM-DD HH:mm'));
                          return (
                            <span className="font-semibold whitespace-nowrap" title={done ? 'บันทึกเวลานี้แล้ว' : undefined}>
                              {dayjs(v).format('HH:mm')}{done && <VscCheck className="inline text-emerald-600 ml-0.5" />}
                            </span>
                          );
                        },
                      },
                      { title: 'HR', dataIndex: 'hr', align: 'center', render: (v: number | null) => <MonCell v={v} range={refRange.pulse} /> },
                      { title: 'P', dataIndex: 'pulse', align: 'center', render: (v: number | null) => <MonCell v={v} range={refRange.pulse} /> },
                      { title: 'RR', dataIndex: 'rr', align: 'center', render: (v: number | null) => <MonCell v={v} range={refRange.resp} /> },
                      { title: 'SpO₂', dataIndex: 'spo2', align: 'center', render: (v: number | null) => <MonCell v={v} range={refRange.spo2} /> },
                      { title: 'T', dataIndex: 'temp', align: 'center', render: (v: number | null) => <MonCell v={v} range={tempRange} digits={1} /> },
                      {
                        title: 'BP', key: 'bp', width: 76, align: 'center',
                        render: (_: unknown, r: MonitorRow & { bp: ReturnType<typeof pickMonitor> }) => {
                          const b = r.bp;
                          if (!b?.values.vital_bp_s) return '-';
                          const own = b.bpAt && b.bpAt.isSame(dayjs(r.at), 'minute');
                          // สีตาม systolic (ตัวที่ใช้ให้คะแนน NEWS2) ค่าที่ยกมาจากนาทีก่อนหน้าแสดงจางลง
                          const vd = checkRange(b.values.vital_bp_s, refRange.sbp);
                          const tone = MON_TONE[vd];
                          return (
                            <span className={`whitespace-nowrap rounded px-1 ${own ? 'font-semibold' : 'opacity-60'} ${tone ?? (own ? '' : 'text-gray-400')}`}
                              title={`${own ? 'วัดนาทีนี้' : `ค่าที่เครื่องวัดล่าสุด ${b.bpAt?.format('HH:mm')} น.`}${tone ? ` · ${VERDICT_STYLE[vd].mark}` : ''}`}>
                              {b.values.vital_bp_s}/{b.values.vital_bp_d}
                            </span>
                          );
                        },
                      },
                      {
                        title: '', key: 'act', width: 124, align: 'center',
                        render: (_: unknown, r: MonitorRow) => (
                          <span className="inline-flex gap-1 whitespace-nowrap">
                            <Button size="small" onClick={() => { const at = dayjs(r.at); setMonitorAt(at); applyMonitor(at); formTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>เลือก</Button>
                            <Button size="small" type="primary" loading={saving} disabled={cooldown > 0} onClick={() => void quickSave(r)}>บันทึก</Button>
                          </span>
                        ),
                      },
                    ]}
                    className="[&_.ant-table-thead_.ant-table-cell]:bg-sky-50! [&_.ant-table-thead_.ant-table-cell]:text-sky-800! [&_.ant-table-thead_.ant-table-cell]:text-xs! [&_.ant-table-cell]:py-1!"
                  />
                  </div>
                  <div className="text-[11px] text-gray-500 mt-2">
                    บันทึก = ลงค่านาทีนั้นเป็นรายการใหม่ทันที (AVPU / O₂ ใช้ตามที่ตั้งในฟอร์ม) · เลือก = เติมลงฟอร์มเพื่อตรวจ/แก้ก่อนบันทึก
                    · BP ตัวหนา = วัดนาทีนั้น สีจาง = ค่าที่เครื่องวัดล่าสุดก่อนหน้า (ชี้เพื่อดูเวลา)
                    · <span className="rounded px-1 bg-red-100 text-red-700 font-semibold">แดง</span> = สูงกว่าเกณฑ์
                    {' '}<span className="rounded px-1 bg-blue-100 text-blue-700 font-semibold">น้ำเงิน</span> = ต่ำกว่าเกณฑ์
                  </div>
                  </>
                  )}
                </Card>
              )}
              {/*
                แท็บรายการ (แก้/ลบย้อนหลัง) และแนวโน้ม NEWS2 แสดงทั้งหน้าเดี่ยวและในลิ้นชักของฟอร์มปรอท
                เมนู "สัญญาณชีพ" ถูกยุบรวมเข้าฟอร์มปรอทแล้ว ลิ้นชักนี้จึงต้องทำได้ครบเท่าหน้าเดิม
              */}
              <Card size="small" className="shadow-sm rounded-xl border border-gray-100"
                styles={{ body: { padding: 0 } }}>
                <Tabs
                  activeKey={rightTab}
                  onChange={setRightTab}
                  type="card"
                  className="[&_.ant-tabs-nav]:mb-0 [&_.ant-tabs-nav]:px-3 [&_.ant-tabs-nav]:pt-2 [&_.ant-tabs-tab]:font-semibold [&_.ant-tabs-tab]:text-sm"
                  items={[
                    {
                      key: 'chart',
                      label: <span className="flex items-center gap-1.5"><PiChartLineBold /> แนวโน้ม</span>,
                      children: (
                        <div className="p-3">
                          <div className="text-[11px] text-gray-400 mb-1">
                            แท่งด้านหลังคือคะแนน NEWS2 — การทรุดลงมักเห็นจากแนวโน้มก่อนเห็นจากค่าเดี่ยว
                          </div>
                          <VitalChart records={records} refRange={refRange} />
                        </div>
                      ),
                    },
                    {
                      key: 'table',
                      label: <span className="flex items-center gap-1.5"><PiTableBold /> รายการ ({records.length})</span>,
                      children: (
                        <div className="p-3">
                          <Table
                            columns={columns}
                            dataSource={records}
                            rowKey="id"
                            size="small"
                            pagination={{ pageSize: 20, size: 'small', showSizeChanger: false }}
                            scroll={{ x: 1250 }}
                            locale={{ emptyText: 'ยังไม่มีข้อมูลสัญญาณชีพ' }}
                            rowClassName={r => (r.id === editing?.id ? 'bg-blue-50' : r.news2_risk === 'high' ? 'bg-red-50/60' : r.news2_risk === 'medium' ? 'bg-orange-50/50' : '')}
                            className="[&_.ant-table-thead_.ant-table-cell]:bg-red-50! [&_.ant-table-thead_.ant-table-cell]:text-red-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold! [&_.ant-table-thead_.ant-table-cell]:text-xs!"
                          />
                          <div className="text-[11px] text-gray-400 mt-2 flex items-center gap-1.5">
                            <VscWarning /> ค่าที่แสดงเป็นสีเทียบกับช่วงปกติของ
                            {meta.age_group
                              ? `กลุ่ม${AGE_GROUP_LABEL[meta.age_group]} ไม่ใช่ช่วงเดียวตายตัว`
                              : 'ผู้ใหญ่ (ไม่มีวันเกิดใน HIS จึงปรับตามอายุไม่ได้)'}
                          </div>
                        </div>
                      ),
                    },
                  ]}
                />
              </Card>
            </Col>
          </Row>
        )}
      </div>
    </div>
  );
}
