'use client';

/**
 * Workspace แบบประเมิน — แยกจาก Workspace รับผู้ป่วย (ไม่รวมกับแรกรับ)
 *
 *   ซ้าย  แบบประเมินทั้ง 7 พร้อมผลล่าสุด (คะแนน/ระดับ เวลา จำนวนครั้ง) — กดสลับแบบประเมิน
 *         มือถือเป็นแถบชิปด้านบน
 *   ขวา   ฟอร์มของแบบประเมินที่เลือก (คอมโพเนนต์เดียวกับหน้าเดิม ในโหมด embedded) พร้อมประวัติของแบบนั้น
 *
 * แต่ละแบบประเมินบันทึกด้วยปุ่มของตัวเอง เหมือนหน้าเดิม · บันทึก/ลบแล้วผลล่าสุดในเมนูซ้ายโหลดใหม่
 * หน้าเดิม /ipd/nursing-records/<แบบประเมิน>/<AN> ยังใช้ได้ตามปกติ
 */

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Drawer, Skeleton, Tag } from 'antd';
import axios from 'axios';
import PatientNav, { useUnsavedWatch } from '../nursing-records/components/PatientNav';
import dayjs from 'dayjs';
import {
  PiBrainBold, PiLinkBold, PiPersonSimpleBold, PiScissorsBold, PiShieldWarningBold, PiSmileyNervousBold, PiThermometerBold,
} from 'react-icons/pi';

const loading = () => <Skeleton active paragraph={{ rows: 10 }} />;
type EmbeddedProps = { an: string; embedded?: boolean; onSaved?: () => void };
const FallRiskAssessment = dynamic<EmbeddedProps>(() => import('../nursing-records/components/FallRiskAssessment'), { ssr: false, loading });
const BradenScale = dynamic<EmbeddedProps>(() => import('../nursing-records/components/BradenScale'), { ssr: false, loading });
const PainAssessment = dynamic<EmbeddedProps>(() => import('../nursing-records/components/PainAssessment'), { ssr: false, loading });
const WoundCareRecord = dynamic<EmbeddedProps>(() => import('../nursing-records/components/WoundCareRecord'), { ssr: false, loading });
const RestraintRecord = dynamic<EmbeddedProps>(() => import('../nursing-records/components/RestraintRecord'), { ssr: false, loading });
const GCSAssessment = dynamic<EmbeddedProps>(() => import('../nursing-records/components/GCSAssessment'), { ssr: false, loading });
const MentalHealthAssessment = dynamic<EmbeddedProps>(() => import('../nursing-records/components/MentalHealthAssessment'), { ssr: false, loading });

/** แถวที่ API ส่งมา — อ่านเฉพาะช่องที่ใช้สรุป */
type Row = Record<string, unknown> & { record_datetime?: string };
type Tone = 'red' | 'orange' | 'gold' | 'green' | 'default';
interface Summary { text: string; tone: Tone }

/** ระดับ → ข้อความไทยสั้นและสี (ค่าตรงกับ risk_level/level ที่แต่ละฟอร์มบันทึก) */
const LEVEL: Record<string, Summary> = {
  very_high: { text: 'เสี่ยงสูงมาก', tone: 'red' },
  high: { text: 'เสี่ยงสูง', tone: 'red' },
  moderate: { text: 'ปานกลาง', tone: 'orange' },
  mild: { text: 'เล็กน้อย', tone: 'gold' },
  low: { text: 'เสี่ยงต่ำ', tone: 'green' },
  no_risk: { text: 'ไม่เสี่ยง', tone: 'green' },
  positive: { text: 'ผลบวก', tone: 'red' },
  negative: { text: 'ผลลบ', tone: 'green' },
  severe: { text: 'รุนแรง', tone: 'red' },
  no_depression: { text: 'ไม่มีอาการ', tone: 'green' },
};
const GCS_LEVEL: Record<string, Summary> = {
  coma_deep: { text: 'Deep coma', tone: 'red' },
  severe: { text: 'Severe', tone: 'red' },
  moderate: { text: 'Moderate', tone: 'orange' },
  mild: { text: 'Mild', tone: 'green' },
};
const levelOf = (v: unknown, map = LEVEL): Summary | null => (typeof v === 'string' && map[v]) || null;
const listText = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '');

interface Module {
  key: string;
  title: string;
  /** ชื่อสั้นบนแถบชิปมือถือ */
  short: string;
  sub: string;
  icon: React.ReactNode;
  /** สีของไอคอน (คลาสเต็มให้ Tailwind หาเจอ) */
  tone: string;
  Comp: React.ComponentType<EmbeddedProps>;
  /** ผลล่าสุดแบบสั้น */
  summarize: (latest: Row, rows: Row[]) => Summary[];
  /** แบบที่ฟอร์มกำหนดให้ประเมินวันละครั้ง — เตือนเมื่อวันนี้ยังไม่มี */
  daily?: boolean;
}

export const ASSESSMENT_MODULES: Module[] = [
  {
    key: 'fall-risk', short: 'พลัดตก', title: 'ความเสี่ยงพลัดตกหกล้ม', sub: 'Morse Fall Scale', icon: <PiPersonSimpleBold />, tone: 'bg-orange-100 text-orange-600', Comp: FallRiskAssessment, daily: true,
    summarize: r => [{ text: `${r.total_score ?? '–'} คะแนน`, tone: 'default' }, ...[levelOf(r.risk_level)].filter((x): x is Summary => !!x)],
  },
  {
    key: 'braden', short: 'แผลกดทับ', title: 'แผลกดทับ', sub: 'Braden Scale', icon: <PiShieldWarningBold />, tone: 'bg-yellow-100 text-yellow-700', Comp: BradenScale,
    summarize: r => [{ text: `${r.total_score ?? '–'} คะแนน`, tone: 'default' }, ...[levelOf(r.risk_level)].filter((x): x is Summary => !!x)],
  },
  {
    key: 'pain', short: 'ความปวด', title: 'ความปวด', sub: 'NRS / FACES / CPOT', icon: <PiThermometerBold />, tone: 'bg-red-100 text-red-500', Comp: PainAssessment,
    summarize: r => {
      const n = Number(r.pain_score);
      const cpot = r.assessment_tool === 'CPOT';
      const tone: Tone = cpot ? (n > 2 ? 'red' : 'green') : n >= 7 ? 'red' : n >= 4 ? 'orange' : n > 0 ? 'gold' : 'green';
      return [{ text: `${Number.isFinite(n) ? n : '–'}${cpot ? '/8' : '/10'}`, tone }, ...(r.assessment_tool ? [{ text: String(r.assessment_tool), tone: 'default' as Tone }] : [])];
    },
  },
  {
    key: 'wound-care', short: 'ทำแผล', title: 'การทำแผล', sub: 'Wound Care', icon: <PiScissorsBold />, tone: 'bg-pink-100 text-pink-600', Comp: WoundCareRecord,
    summarize: r => {
      const site = listText(r.wound_location);
      return site ? [{ text: site.length > 24 ? `${site.slice(0, 24)}…` : site, tone: 'default' }] : [];
    },
  },
  {
    key: 'restraint', short: 'ผูกยึด', title: 'การผูกยึด', sub: 'Restraint', icon: <PiLinkBold />, tone: 'bg-gray-200 text-gray-700', Comp: RestraintRecord,
    summarize: r => [r.status === 'active' ? { text: 'กำลังผูกยึด', tone: 'red' } : { text: 'ปลดแล้ว', tone: 'default' }],
  },
  {
    key: 'gcs', short: 'GCS', title: 'ระดับความรู้สึกตัว', sub: 'Glasgow Coma Scale', icon: <PiBrainBold />, tone: 'bg-violet-100 text-violet-600', Comp: GCSAssessment,
    summarize: r => [{ text: `GCS ${r.total_score ?? '–'}`, tone: 'default' }, ...[levelOf(r.level, GCS_LEVEL)].filter((x): x is Summary => !!x)],
  },
  {
    key: 'mental-health', short: 'สุขภาพจิต', title: 'สุขภาพจิต / ความวิตกกังวล', sub: 'ST-5 / 2Q / 9Q', icon: <PiSmileyNervousBold />, tone: 'bg-teal-100 text-teal-600', Comp: MentalHealthAssessment,
    summarize: r => [{ text: `${r.assessment_tool ?? ''} ${r.total_score ?? '–'}`.trim(), tone: 'default' }, ...[levelOf(r.risk_level)].filter((x): x is Summary => !!x)],
  },
];

const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
const beShort = (d: dayjs.Dayjs) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)} ${d.format('HH:mm')}`;
const ago = (d: dayjs.Dayjs) => {
  const m = dayjs().diff(d, 'minute');
  if (m < 1) return 'เมื่อสักครู่';
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.ที่แล้ว`;
  return `${Math.floor(h / 24)} วันที่แล้ว`;
};

interface ModuleState { loaded: boolean; error: boolean; count: number; latest: Row | null }

/** ผลล่าสุดของแบบประเมิน: จำนวนครั้ง + รายการล่าสุด (ตาม record_datetime) */
async function fetchSummaries(an: string, keys: string[]): Promise<Record<string, ModuleState>> {
  const results = await Promise.all(keys.map(async key => {
    try {
      const res = await axios.get(`/api/v1/nursing-records/${key}/${encodeURIComponent(an)}`, { headers: authHeaders() });
      const rows: Row[] = res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
      const latest = rows.reduce<Row | null>((a, r) => (!a || String(r.record_datetime ?? '') > String(a.record_datetime ?? '') ? r : a), null);
      return [key, { loaded: true, error: false, count: rows.length, latest }] as const;
    } catch {
      return [key, { loaded: true, error: true, count: 0, latest: null }] as const;
    }
  }));
  return Object.fromEntries(results);
}

export interface AssessmentPatient {
  an: string;
  hn: string;
  name: string;
  bed?: string;
  wardName?: string;
  admit?: dayjs.Dayjs | null;
}

export default function AssessmentWorkspace({ open, patient, initialKey, onClose, onSwitch }: {
  open: boolean;
  patient: AssessmentPatient;
  /** แบบประเมินที่เปิดก่อน (จากเมนูในแถว) */
  initialKey?: string;
  onClose: () => void;
  /** กด ◀ ▶ หรือเลือกจากรายชื่อเตียง — เปลี่ยนผู้ป่วยในลิ้นชักเดิม ค้างที่แบบประเมินเดิม */
  onSwitch?: (row: Record<string, unknown>, wardName: string) => void;
}) {
  useUnsavedWatch(patient.an, open);
  const [active, setActive] = useState(ASSESSMENT_MODULES.some(m => m.key === initialKey) ? initialKey! : ASSESSMENT_MODULES[0].key);
  const [states, setStates] = useState<Record<string, ModuleState>>({});
  const chipsRef = useRef<HTMLDivElement>(null);
  /* เปลี่ยนผู้ป่วย — ล้างผลล่าสุดของคนก่อนทันที ไม่ให้ค้างอยู่ใต้ชื่อคนใหม่ระหว่างโหลด */
  const [statesAn, setStatesAn] = useState(patient.an);
  if (statesAn !== patient.an) {
    setStatesAn(patient.an);
    setStates({});
  }

  /* มือถือ: เลื่อนแถบชิปให้เห็นแบบที่เลือก (เปิดจากเมนูแบบท้าย ๆ จะไม่ตกขอบ) */
  useEffect(() => {
    const box = chipsRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-chip="${active}"]`);
    if (!box || !el || box.scrollWidth <= box.clientWidth) return;
    const left = el.offsetLeft - 12;
    const right = el.offsetLeft + el.offsetWidth - box.clientWidth + 12;
    if (box.scrollLeft > left) box.scrollLeft = left;
    else if (box.scrollLeft < right) box.scrollLeft = right;
  }, [active]);

  useEffect(() => {
    let alive = true;
    void fetchSummaries(patient.an, ASSESSMENT_MODULES.map(m => m.key)).then(r => { if (alive) setStates(prev => ({ ...prev, ...r })); });
    return () => { alive = false; };
  }, [patient.an]);
  /** บันทึก/ลบแล้ว โหลดผลล่าสุดเฉพาะแบบนั้น */
  const refresh = (key: string) => {
    void fetchSummaries(patient.an, [key]).then(r => setStates(prev => ({ ...prev, ...r })));
  };

  const mod = ASSESSMENT_MODULES.find(m => m.key === active) ?? ASSESSMENT_MODULES[0];
  const Comp = mod.Comp;

  /** บรรทัดผลล่าสุดใต้ชื่อแบบประเมิน */
  const resultLine = (m: Module, compact = false) => {
    const st = states[m.key];
    if (!st?.loaded) return <span className="text-gray-400">กำลังโหลด…</span>;
    if (st.error) return <span className="text-orange-600">โหลดผลไม่สำเร็จ</span>;
    if (!st.latest) {
      return <span className={m.daily ? 'text-amber-600' : 'text-gray-400'}>{m.daily ? 'ยังไม่เคยประเมิน' : 'ยังไม่มีบันทึก'}</span>;
    }
    const at = st.latest.record_datetime ? dayjs(st.latest.record_datetime) : null;
    const notToday = m.daily && at && !at.isSame(dayjs(), 'day');
    return (
      <span className="flex flex-wrap items-center gap-1">
        {m.summarize(st.latest, []).map((s, i) => (
          <Tag key={`${i}-${s.text}`} color={s.tone === 'default' ? undefined : s.tone} className="m-0! px-1.5! text-[11px]! leading-4.5!">{s.text}</Tag>
        ))}
        {!compact && at && <span className="text-gray-500" title={beShort(at)}>{ago(at)}</span>}
        {!compact && notToday && <span className="text-amber-600">· วันนี้ยังไม่ประเมิน</span>}
      </span>
    );
  };

  const title = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-white/15 leading-none text-white">
        <span className="text-[10px] opacity-80">เตียง</span>
        <span className="text-base font-bold">{patient.bed || '–'}</span>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-normal text-white/70">แบบประเมิน</div>
        <div className="truncate text-base font-bold leading-snug text-white">{patient.name}</div>
        <div className="flex flex-wrap gap-x-3 text-xs font-normal text-white/80 tabular-nums">
          <span>HN {patient.hn}</span>
          <span>AN {patient.an}</span>
          {patient.wardName && <span>{patient.wardName}</span>}
          {patient.admit && <span>Admit {beShort(patient.admit)}</span>}
        </div>
      </div>
    </div>
      {/* เฉพาะตอนเปิด: ลิ้นชักนี้ไม่ถูกถอดเมื่อปิด ไม่งั้นลูกศรบนแป้นยังเปลี่ยนผู้ป่วยอยู่เบื้องหลัง */}
      {open && onSwitch && <div className="ml-auto font-normal"><PatientNav an={patient.an} onSelect={onSwitch} /></div>}
    </div>
  );

  return (
    <Drawer focusable={{ trap: false }}
      title={title}
      placement="right"
      size="100vw"
      open={open}
      onClose={onClose}
      className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-header]:py-2.5! [&_.ant-drawer-close]:text-white! [&_.ant-drawer-close:hover]:bg-white/15!"
      styles={{ body: { padding: 0, display: 'flex', overflow: 'hidden' } }}
    >
      {/* เมนูแบบประเมิน */}
      <aside className="hidden w-80 shrink-0 flex-col border-r border-gray-200 bg-gray-50 lg:flex" aria-label="แบบประเมิน">
        <nav className="flex-1 overflow-y-auto p-3">
          <div className="mb-1.5 px-2 text-[11px] font-semibold tracking-wide text-gray-500">แบบประเมินระหว่างนอนโรงพยาบาล</div>
          <div className="flex flex-col gap-1">
            {ASSESSMENT_MODULES.map(m => {
              const on = m.key === active;
              const count = states[m.key]?.count ?? 0;
              return (
                <button key={m.key} type="button" onClick={() => setActive(m.key)} aria-current={on ? 'true' : undefined}
                  className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${on
                    ? 'bg-white shadow-sm ring-1 ring-teal-200'
                    : 'hover:bg-white/70'}`}>
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base ${m.tone}`} aria-hidden>{m.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-1.5">
                      <span className={`truncate text-sm ${on ? 'font-bold text-teal-800' : 'font-semibold text-gray-800'}`}>{m.title}</span>
                      {count > 0 && <span className="shrink-0 text-[11px] text-gray-400 tabular-nums">{count} ครั้ง</span>}
                    </span>
                    <span className="block text-[11px] text-gray-500">{m.sub}</span>
                    <span className="mt-1 block text-[11px]">{resultLine(m)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {/* มือถือ/แท็บเล็ต: แถบชิปเลื่อนแนวนอน */}
        <div ref={chipsRef} data-view-only className="sticky top-0 z-20 flex gap-1.5 overflow-x-auto border-b border-gray-200 bg-white px-3 py-2 lg:hidden" aria-label="แบบประเมิน">
          {ASSESSMENT_MODULES.map(m => (
            <button key={m.key} type="button" data-chip={m.key} onClick={() => setActive(m.key)}
              className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${m.key === active ? 'border-teal-600 bg-teal-50 font-semibold text-teal-800' : 'border-gray-200 text-gray-600'}`}>
              <span aria-hidden>{m.icon}</span>{m.short}
            </button>
          ))}
        </div>

        <div className="p-3 sm:p-4">
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg ${mod.tone}`} aria-hidden>{mod.icon}</span>
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-lg font-bold leading-tight">{mod.title} <span className="text-sm font-normal text-gray-500">· {mod.sub}</span></h2>
              <div className="text-xs">{resultLine(mod)}</div>
            </div>
          </div>
          {/* key ตามแบบประเมิน: สลับแล้วเริ่มฟอร์มใหม่ ไม่ค้างค่าของแบบก่อน */}
          <Comp key={`${mod.key}-${patient.an}`} an={patient.an} embedded onSaved={() => refresh(mod.key)} />
        </div>
      </div>
    </Drawer>
  );
}
