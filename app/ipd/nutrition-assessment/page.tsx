'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Table, Card, Select, Input, Button, Tag, DatePicker, Tabs, Tooltip, Alert, App, Segmented } from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import axios from 'axios';
import type { ColumnsType } from 'antd/es/table';
import { VscSearch, VscRefresh } from 'react-icons/vsc';
import {
  PiBowlFoodBold, PiBedBold, PiClipboardTextBold, PiWarningCircleBold, PiClockCountdownBold, PiPlusBold, PiCalendarBlankBold, PiCheckBold,
} from 'react-icons/pi';
import dayjs from 'dayjs';
import Navbar from '../../components/Navbar';
import NafDrawer, { LevelChip, LEVEL_TONE, type NafRecord, type NafPatient } from './NafDrawer';
import { NAF_DUE_HOURS, NAF_LEVEL, NAF_MAX_ROUNDS, type NafLevel } from '@/app/lib/naf';

/**
 * ทะเบียนผู้ป่วยประเมินภาวะโภชนาการ (NAF SD-IM-003.080)
 * รายชื่อชุดเดียวกับหน้าทะเบียนผู้ป่วย (ผู้ป่วยปัจจุบัน / จำหน่าย ของหอที่เลือก)
 * แต่ละ admit ประเมินได้ 3 ครั้ง กดช่องครั้งที่ประเมินแล้วเพื่อดู/แก้ไข
 */

interface PatientRecord {
  admission_list_id: number;
  hn: string;
  an: string;
  name: string;
  patient_name?: string;
  age?: number;
  bed?: string;
  bedno?: string;
  admitDate?: string;
  admitDateTimeIso?: string;
  reg_datetime?: string;
  discharge_datetime?: string;
  discharge_type_name?: string;
}

interface Ward { ward: number; ward_name: string; his_code: string }

/** สรุปจาก POST /nutrition/naf/summary */
interface NafBrief { id: number; an: string; round: number; assess_datetime: string; total_score: number; naf_level: NafLevel; nurse_name: string | null }

/** ใช้คีย์เดียวกับหน้าทะเบียนผู้ป่วย — เลือกหอที่ไหน อีกหน้าก็จำ */
const WARD_KEY = 'patients.ward';

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
/** API ส่ง reg_datetime เป็นปี พ.ศ. — แปลงกลับเป็น ค.ศ. */
const toCE = (raw?: string) => {
  if (!raw) return null;
  const d = dayjs(raw);
  if (!d.isValid()) return null;
  return d.year() > 2500 ? d.year(d.year() - 543) : d;
};
const admitOf = (r: PatientRecord) => toCE(r.admitDateTimeIso || r.reg_datetime);
const beShort = (d: dayjs.Dayjs, time = true) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)}${time ? d.format(' HH:mm') : ''}`;
const dayOfStay = (admit: dayjs.Dayjs, at = dayjs()) => Math.max(1, at.startOf('day').diff(admit.startOf('day'), 'day') + 1);
const nameOf = (r: PatientRecord) => r.name || r.patient_name || '';
const bedOf = (r: PatientRecord) => r.bed || r.bedno || '';

type Status = 'none' | 'A' | 'B' | 'C' | 'done';
type Quick = 'all' | 'none' | 'B' | 'C' | 'due';

export default function NutritionAssessmentPage() {
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState('current');
  const [wards, setWards] = useState<Ward[]>([]);
  const [selectedWard, setSelectedWard] = useState<string>();
  const [searchText, setSearchText] = useState('');
  const [quick, setQuick] = useState<Quick>('all');
  /** กรองตามจำนวนครั้งที่ประเมินแล้ว (0–3) ใช้ได้ทั้งสองแท็บ */
  const [roundFilter, setRoundFilter] = useState<'all' | 0 | 1 | 2 | 3>('all');
  /** กรองวันที่ประเมิน: แสดงเฉพาะผู้ป่วยที่มีการประเมินอย่างน้อย 1 ครั้งในช่วงนี้ (null = ไม่กรอง) */
  const [assessRange, setAssessRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [discharged, setDischarged] = useState<PatientRecord[]>([]);
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf('month'), dayjs()]);
  const [naf, setNaf] = useState<Record<string, NafBrief[]>>({});
  const [nafReady, setNafReady] = useState(true);

  // ลิ้นชักแบบประเมิน
  const [drawer, setDrawer] = useState<{ patient: NafPatient; round: number } | null>(null);
  const [records, setRecords] = useState<NafRecord[]>([]);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    const headers = authHeaders();
    if (!('Authorization' in headers)) return;
    axios.get('/api/v1/system/wardsV1', { headers })
      .then(res => {
        const list: Ward[] = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setWards(list);
        let saved: string | null = null;
        try { saved = new URLSearchParams(window.location.search).get('ward') || localStorage.getItem(WARD_KEY); } catch { /* ไม่มี storage */ }
        if (saved && list.some(w => w.his_code === saved)) setSelectedWard(cur => cur ?? saved);
      })
      .catch(error => console.error('Error fetching wards:', error));
  }, []);

  /* รายชื่อผู้ป่วยปัจจุบัน */
  const [tick, setTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const loading = !!selectedWard && loadedKey !== `${selectedWard}|${tick}`;
  useEffect(() => {
    if (!selectedWard) return;
    let alive = true;
    const key = `${selectedWard}|${tick}`;
    axios.get(`/api/v1/patients/view-patient-by-ward/${selectedWard}`, { headers: authHeaders() })
      .then(res => (res.data?.success ? (res.data.data || []) as PatientRecord[] : []))
      .catch(error => { console.error('Error fetching patients:', error); return [] as PatientRecord[]; })
      .then(rows => { if (alive) { setPatients(rows); setLoadedKey(key); } });
    return () => { alive = false; };
  }, [selectedWard, tick]);

  /* ผู้ป่วยจำหน่าย (ประเมินย้อนหลังหรือแก้ไขใบเดิม) */
  const ds1 = range[0].format('YYYY-MM-DD'), ds2 = range[1].format('YYYY-MM-DD');
  const [dLoadedKey, setDLoadedKey] = useState('');
  const dLoading = !!selectedWard && dLoadedKey !== `${selectedWard}|${ds1}|${ds2}|${tick}`;
  useEffect(() => {
    if (!selectedWard) return;
    let alive = true;
    const key = `${selectedWard}|${ds1}|${ds2}|${tick}`;
    axios.post('/api/v1/patients/view-discharged-patient-by-ward', { ward: selectedWard, ds1, ds2 }, { headers: authHeaders() })
      .then(res => (res.data?.success ? (res.data.data || []) as PatientRecord[] : []))
      .catch(error => { console.error('Error fetching discharged patients:', error); return [] as PatientRecord[]; })
      .then(rows => { if (alive) { setDischarged(rows); setDLoadedKey(key); } });
    return () => { alive = false; };
  }, [selectedWard, ds1, ds2, tick]);

  /* ผลประเมิน NAF ของทุก AN ในสองรายการ */
  const ansKey = useMemo(() => [...new Set([...patients, ...discharged].map(p => p.an))].sort().join(','), [patients, discharged]);
  const [nafTick, setNafTick] = useState(0);
  useEffect(() => {
    if (!ansKey) return;
    let alive = true;
    axios.post('/api/v1/nutrition/naf/summary', { ans: ansKey.split(',') }, { headers: authHeaders() })
      .then(res => { if (alive) { setNaf(res.data?.data ?? {}); setNafReady(res.data?.ready !== false); } })
      .catch(error => {
        if (!alive) return;
        if (axios.isAxiosError(error) && error.response?.data?.ready === false) setNafReady(false);
        else console.error('Error fetching NAF summary:', error);
      });
    return () => { alive = false; };
  }, [ansKey, nafTick]);

  const handleWardChange = (value: string) => {
    setSelectedWard(value);
    setQuick('all');
    try { localStorage.setItem(WARD_KEY, value); } catch { /* ไม่จำก็ได้ */ }
  };

  const now = dayjs();
  const latestOf = (an: string) => {
    const list = naf[an] ?? [];
    return list.length ? list.reduce((a, b) => (a.round > b.round ? a : b)) : null;
  };
  /** ถึงกำหนด: A ครบ 7 วัน · B ครบ 3 วัน · C ครบ 24 ชม. นับจากครั้งล่าสุด (ยังไม่ครบ 3 ครั้ง) */
  const dueOf = (an: string) => {
    const last = latestOf(an);
    if (!last || (naf[an]?.length ?? 0) >= NAF_MAX_ROUNDS) return null;
    const at = dayjs(last.assess_datetime).add(NAF_DUE_HOURS[last.naf_level], 'hour');
    return { at, over: !at.isAfter(now) };
  };
  const statusOf = (an: string): Status => {
    const last = latestOf(an);
    return !last ? 'none' : last.naf_level;
  };

  const q = searchText.trim();
  const matches = (p: PatientRecord) => !q || nameOf(p).includes(q) || p.hn?.includes(q) || p.an?.includes(q) || bedOf(p) === q;
  const counts = {
    all: patients.length,
    none: patients.filter(p => statusOf(p.an) === 'none').length,
    B: patients.filter(p => statusOf(p.an) === 'B').length,
    C: patients.filter(p => statusOf(p.an) === 'C').length,
    due: patients.filter(p => dueOf(p.an)?.over).length,
  };
  const inAssessRange = (at: string) => !assessRange
    || (!dayjs(at).isBefore(assessRange[0].startOf('day')) && !dayjs(at).isAfter(assessRange[1].endOf('day')));
  const dateOk = (p: PatientRecord) => !assessRange || (naf[p.an] ?? []).some(x => inAssessRange(x.assess_datetime));
  const roundsOf = (an: string) => naf[an]?.length ?? 0;
  const roundOk = (p: PatientRecord) => roundFilter === 'all' || roundsOf(p.an) === roundFilter;
  /* จำนวนในตัวกรองครั้งที่ นับจากรายการของแท็บที่เปิดอยู่ (หลังค้นหา) */
  const roundBase = (activeTab === 'current' ? patients : discharged).filter(matches).filter(dateOk);
  const roundCount = (n: number) => roundBase.filter(p => roundsOf(p.an) === n).length;
  const filtered = patients
    .filter(matches)
    .filter(dateOk)
    .filter(roundOk)
    .filter(p => quick === 'all' || (quick === 'due' ? !!dueOf(p.an)?.over : statusOf(p.an) === quick))
    .sort((a, b) => bedOf(a).localeCompare(bedOf(b), undefined, { numeric: true }));
  const filteredDischarged = discharged.filter(matches).filter(dateOk).filter(roundOk);
  const wardName = wards.find(w => w.his_code === selectedWard)?.ward_name || '-';

  const openRound = useCallback(async (p: PatientRecord, round: number) => {
    if (!selectedWard) return;
    setOpening(`${p.an}|${round}`);
    try {
      const res = await axios.get(`/api/v1/nutrition/naf/${encodeURIComponent(p.an)}`, { headers: authHeaders() });
      setRecords(res.data?.data ?? []);
      const a = admitOf(p);
      setDrawer({
        round,
        patient: { an: p.an, hn: p.hn, name: nameOf(p), bed: bedOf(p), age: p.age ?? null, wardCode: selectedWard, wardName, admit: a ? beShort(a) : '' },
      });
    } catch (error) {
      message.error(axios.isAxiosError(error) ? error.response?.data?.message ?? 'โหลดแบบประเมินไม่สำเร็จ' : 'โหลดแบบประเมินไม่สำเร็จ');
    } finally {
      setOpening(null);
    }
  }, [selectedWard, wardName, message]);

  /* ---- คอลัมน์ ---- */
  const bedCol: ColumnsType<PatientRecord>[number] = {
    title: 'เตียง', key: 'bed', width: 76, align: 'center',
    render: (_, r) => (
      <span className="inline-flex min-w-11 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-base font-bold text-teal-800 tabular-nums">
        {bedOf(r) || '–'}
      </span>
    ),
  };
  const patientCol = (muted = false): ColumnsType<PatientRecord>[number] => ({
    title: 'ผู้ป่วย', key: 'name', width: 240,
    render: (_, r) => (
      <div className="min-w-0">
        <div className={`flex flex-wrap items-center gap-x-2 font-semibold ${muted ? 'text-gray-600' : 'text-gray-900'}`}>
          <span>{nameOf(r) || '-'}</span>
          {r.age != null && <span className="text-xs font-normal text-gray-500">{r.age} ปี</span>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-500 tabular-nums">
          <span>HN <b className="font-semibold text-gray-700">{r.hn}</b></span>
          <span>AN <b className="font-semibold text-gray-700">{r.an}</b></span>
        </div>
      </div>
    ),
  });

  /** ช่องครั้งที่ 1–3: ประเมินแล้ว = ป้ายระดับ + คะแนน + วันที่ (กดเพื่อแก้ไข) · ครั้งถัดไป = ปุ่มประเมิน · ที่เหลือ = ช่องว่าง */
  const roundsCol: ColumnsType<PatientRecord>[number] = {
    title: `ผลประเมิน NAF (${NAF_MAX_ROUNDS} ครั้งต่อ admit)`, key: 'naf',
    render: (_, r) => {
      const list = naf[r.an] ?? [];
      const next = [1, 2, 3].find(n => !list.some(x => x.round === n));
      const due = dueOf(r.an);
      return (
        <div className="flex flex-wrap items-stretch gap-1.5">
          {[1, 2, 3].map(n => {
            const rec = list.find(x => x.round === n);
            const busy = opening === `${r.an}|${n}`;
            if (rec) {
              const t = LEVEL_TONE[rec.naf_level];
              return (
                <Tooltip key={n} title={`${NAF_LEVEL[rec.naf_level].title} · ${rec.nurse_name ?? ''} · กดเพื่อดู/แก้ไข`}>
                  <button type="button" onClick={() => openRound(r, n)} disabled={!!opening}
                    aria-label={`ครั้งที่ ${n} NAF ${rec.naf_level} คะแนน ${rec.total_score} — ดู/แก้ไข`}
                    className={`flex w-36 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors hover:brightness-95 ${t.ring} ${t.soft} ${busy || !inAssessRange(rec.assess_datetime) ? 'opacity-50' : ''}`}>
                    <LevelChip level={rec.naf_level} />
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[11px] text-gray-500">ครั้งที่ {n}</span>
                      <span className={`block text-sm font-bold tabular-nums ${t.text}`}>{rec.total_score} คะแนน</span>
                      <span className="block text-[11px] text-gray-500 tabular-nums">{beShort(dayjs(rec.assess_datetime))}</span>
                    </span>
                  </button>
                </Tooltip>
              );
            }
            if (n === next) {
              return (
                <button key={n} type="button" onClick={() => openRound(r, n)} disabled={!nafReady || !!opening}
                  className={`flex w-36 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-2 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${due?.over ? 'border-red-400 bg-red-50 text-red-700 hover:bg-red-100' : 'border-teal-400 bg-white text-teal-700 hover:bg-teal-50'}`}>
                  <PiPlusBold className="shrink-0" aria-hidden /> <span className="whitespace-nowrap">ประเมินครั้งที่ {n}</span>
                </button>
              );
            }
            return <span key={n} className="flex w-36 items-center justify-center rounded-lg border border-dashed border-gray-200 text-xs text-gray-300">ครั้งที่ {n}</span>;
          })}
        </div>
      );
    },
  };

  const dueCol: ColumnsType<PatientRecord>[number] = {
    title: 'ประเมินซ้ำ/ส่งต่อ', key: 'due', width: 170,
    render: (_, r) => {
      const last = latestOf(r.an);
      if (!last) return <Tag color="default" className="m-0">ยังไม่ได้ประเมิน</Tag>;
      if ((naf[r.an]?.length ?? 0) >= NAF_MAX_ROUNDS) return <Tag color="blue" className="m-0">ครบ {NAF_MAX_ROUNDS} ครั้ง</Tag>;
      const due = dueOf(r.an)!;
      const what = last.naf_level === 'A' ? 'ประเมินซ้ำ' : 'แพทย์/นักโภชนาการดูแล';
      return (
        <div className="leading-tight">
          <Tag color={due.over ? 'red' : last.naf_level === 'A' ? 'default' : 'orange'} className="m-0">
            {due.over ? 'เลยกำหนด' : `ภายใน ${beShort(due.at)}`}
          </Tag>
          <div className="mt-0.5 text-[11px] text-gray-500">{what}</div>
        </div>
      );
    },
  };

  const columns: ColumnsType<PatientRecord> = [
    bedCol,
    patientCol(),
    {
      title: 'Admit', key: 'admit', width: 130,
      render: (_, r) => {
        const a = admitOf(r);
        if (!a) return r.admitDate || '-';
        return (
          <div>
            <div className="text-sm tabular-nums">{beShort(a)}</div>
            <Tag className="m-0 mt-0.5">นอนวันที่ {dayOfStay(a, now)}</Tag>
          </div>
        );
      },
    },
    roundsCol,
    dueCol,
  ];
  const dischargedColumns: ColumnsType<PatientRecord> = [
    bedCol,
    patientCol(true),
    {
      title: 'Admit → จำหน่าย', key: 'dates', width: 170,
      render: (_, r) => {
        const a = admitOf(r);
        const d = r.discharge_datetime ? dayjs(r.discharge_datetime) : null;
        return (
          <div className="text-sm tabular-nums">
            <div className="text-gray-500">{a ? beShort(a) : '-'}</div>
            <div className="font-semibold">{d ? beShort(d) : '-'}</div>
          </div>
        );
      },
    },
    roundsCol,
  ];

  const tiles: { key: Quick; label: string; value: number | string; icon: React.ReactNode; tone: string }[] = [
    { key: 'all', label: 'ผู้ป่วยในหอ', value: selectedWard ? counts.all : '–', icon: <PiBedBold />, tone: 'bg-teal-100 text-teal-700' },
    { key: 'none', label: 'ยังไม่ได้ประเมิน', value: selectedWard ? counts.none : '–', icon: <PiClipboardTextBold />, tone: counts.none ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500' },
    { key: 'B', label: 'NAF B (6–10) ล่าสุด', value: selectedWard ? counts.B : '–', icon: <PiWarningCircleBold />, tone: counts.B ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500' },
    { key: 'C', label: 'NAF C (≥ 11) ล่าสุด', value: selectedWard ? counts.C : '–', icon: <PiWarningCircleBold />, tone: counts.C ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500' },
    { key: 'due', label: 'เลยกำหนดประเมินซ้ำ', value: selectedWard ? counts.due : '–', icon: <PiClockCountdownBold />, tone: counts.due ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500' },
  ];
  const quickLabel = tiles.find(t => t.key === quick)?.label;

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-400 mx-auto">
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiBowlFoodBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ประเมินภาวะโภชนาการ (NAF-A)</h1>
              <div className="text-white/80 text-sm">
                {selectedWard ? wardName : 'เลือกหอผู้ป่วยเพื่อดูรายชื่อ'} · Nutrition Alert Form SD-IM-003.080 · {NAF_MAX_ROUNDS} ครั้งต่อ admit
              </div>
            </div>
          </div>
          <Select
            value={selectedWard}
            onChange={handleWardChange}
            className="w-full sm:w-72"
            size="large"
            placeholder="เลือกหอผู้ป่วย..."
            showSearch
            optionFilterProp="label"
            options={wards.map(w => ({ value: w.his_code, label: w.ward_name }))}
            aria-label="หอผู้ป่วย"
          />
        </div>

        {!nafReady && (
          <Alert className="mb-4" type="warning" showIcon
            title="ฐานข้อมูลยังไม่พร้อมสำหรับแบบประเมิน NAF"
            description="ผู้ดูแลระบบต้องรัน sql/2026-12-09_nutrition_naf.sql ก่อน จึงจะบันทึกได้ (รายชื่อผู้ป่วยยังดูได้ตามปกติ)" />
        )}

        <div className="mb-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {tiles.map(t => {
            const on = activeTab === 'current' && quick === t.key && t.key !== 'all';
            return (
              <button key={t.key} type="button" aria-pressed={on} disabled={!selectedWard}
                onClick={() => { setActiveTab('current'); setQuick(cur => (cur === t.key ? 'all' : t.key)); }}
                className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition-colors cursor-pointer disabled:cursor-default ${on ? 'border-teal-600 ring-1 ring-teal-600' : 'border-gray-200 hover:border-teal-300'}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl ${t.tone}`} aria-hidden>{t.icon}</span>
                <span className="min-w-0">
                  <span className="block text-2xl font-bold leading-tight tabular-nums">{t.value}</span>
                  <span className="block truncate text-xs text-gray-500">{t.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นหา ชื่อ / HN / AN / เตียง"
              allowClear
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              className="w-full! sm:w-80!"
              size="large"
              aria-label="ค้นหาผู้ป่วย"
            />
            <Segmented<'all' | 0 | 1 | 2 | 3>
              value={roundFilter}
              onChange={setRoundFilter}
              disabled={!selectedWard}
              options={[
                { value: 'all', label: `ทั้งหมด (${roundBase.length})` },
                { value: 0, label: `ยังไม่ประเมิน (${roundCount(0)})` },
                ...[1, 2, 3].map(n => ({ value: n as 1 | 2 | 3, label: `ประเมิน ${n} ครั้ง (${roundCount(n)})` })),
              ]}
              aria-label="กรองตามจำนวนครั้งที่ประเมิน"
              className="max-w-full overflow-x-auto"
            />
            <DatePicker.RangePicker
              value={assessRange}
              onChange={d => setAssessRange(d?.[0] && d[1] ? [d[0], d[1]] : null)}
              format="DD/MM/BBBB"
              allowClear
              maxDate={dayjs()}
              placeholder={['ประเมินตั้งแต่', 'ถึงวันที่']}
              presets={[
                { label: 'วันนี้', value: [dayjs(), dayjs()] },
                { label: '7 วัน', value: [dayjs().subtract(6, 'day'), dayjs()] },
                { label: 'เดือนนี้', value: [dayjs().startOf('month'), dayjs()] },
              ]}
              prefix={<PiCalendarBlankBold className="text-gray-400" />}
              aria-label="กรองวันที่ประเมิน"
            />
            {quick !== 'all' && activeTab === 'current' && (
              <Tag closable onClose={() => setQuick('all')} color="cyan" className="m-0 flex items-center gap-1 px-2 py-1 text-sm">
                <PiCheckBold aria-hidden /> {quickLabel}
              </Tag>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {activeTab === 'discharged' && (
                <DatePicker.RangePicker
                  value={range}
                  onChange={d => { if (d?.[0] && d[1]) setRange([d[0], d[1]]); }}
                  format="DD/MM/BBBB"
                  allowClear={false}
                  prefix={<span className="text-xs text-gray-500">จำหน่าย</span>}
                  aria-label="ช่วงวันที่จำหน่าย"
                />
              )}
              <Button icon={<VscRefresh />} onClick={() => { setTick(t => t + 1); setNafTick(t => t + 1); }}
                loading={activeTab === 'current' ? loading : dLoading} disabled={!selectedWard}>
                รีเฟรช
              </Button>
            </div>
          </div>

          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            type="card"
            className="[&_.ant-tabs-tab-active]:bg-[#006b5f]! [&_.ant-tabs-tab-active_.ant-tabs-tab-btn]:text-white! [&_.ant-tabs-tab]:font-semibold [&_.ant-tabs-tab]:px-5 [&_.ant-tabs-nav]:mb-0!"
            items={[
              {
                key: 'current',
                label: `ผู้ป่วยปัจจุบัน (${filtered.length})`,
                children: (
                  <Table
                    columns={columns}
                    dataSource={filtered}
                    rowKey="admission_list_id"
                    pagination={{ defaultPageSize: 50, showSizeChanger: true, pageSizeOptions: [20, 50, 100], hideOnSinglePage: true }}
                    size="middle"
                    scroll={{ x: 1100 }}
                    sticky
                    {...tableLoading(loading, filtered, selectedWard ? (q || quick !== 'all' || roundFilter !== 'all' || assessRange ? 'ไม่พบผู้ป่วยที่ตรงกับการค้นหา' : 'ไม่มีผู้ป่วยในหอนี้') : 'เลือกหอผู้ป่วยด้านบนก่อน')}
                    className="[&_.ant-table-thead_.ant-table-cell]:bg-teal-50! [&_.ant-table-thead_.ant-table-cell]:text-teal-900! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
                  />
                ),
              },
              {
                key: 'discharged',
                label: `ผู้ป่วยจำหน่าย (${filteredDischarged.length})`,
                children: (
                  <Table
                    columns={dischargedColumns}
                    dataSource={filteredDischarged}
                    rowKey="admission_list_id"
                    pagination={{ defaultPageSize: 50, showSizeChanger: true, pageSizeOptions: [20, 50, 100], hideOnSinglePage: true }}
                    size="middle"
                    scroll={{ x: 1000 }}
                    sticky
                    {...tableLoading(dLoading, filteredDischarged, selectedWard ? 'ไม่พบผู้ป่วยจำหน่ายในช่วงวันที่นี้' : 'เลือกหอผู้ป่วยด้านบนก่อน')}
                    className="[&_.ant-table-thead_.ant-table-cell]:bg-slate-100! [&_.ant-table-thead_.ant-table-cell]:text-slate-700! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
                  />
                ),
              },
            ]}
          />
          <p className="mt-2 mb-0 text-[11px] text-gray-500">
            NAF A (0–5) ประเมินซ้ำภายใน 7 วัน · B (6–10) แจ้งแพทย์และนักกำหนดอาหาร/นักโภชนาการทันที ดูแลภายใน 3 วัน ·
            C (≥ 11) แจ้งทันที ดูแลภายใน 24 ชั่วโมง · ระดับในการ์ดสรุปนับจากครั้งล่าสุดของแต่ละ admit
          </p>
        </Card>
      </div>

      <NafDrawer
        open={!!drawer}
        patient={drawer?.patient ?? null}
        round={drawer?.round ?? 1}
        records={records}
        onClose={() => setDrawer(null)}
        onSaved={() => { setDrawer(null); setNafTick(t => t + 1); }}
      />
    </div>
  );
}
