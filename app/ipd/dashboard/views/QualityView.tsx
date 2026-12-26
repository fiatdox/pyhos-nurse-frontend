'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, DatePicker, Select, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { STATUS, Kpi, Section, nf, type Status } from '@/app/lib/dashboardKit';

/*
  ตัวชี้วัดคุณภาพ (HA) และความครบถ้วนของการบันทึก

  อ่านอย่างเดียว ทุกตัวเลขคิดที่เซิร์ฟเวอร์ (POST /nursing-records/quality) หน้าจอแค่วาด
  ความครบถ้วนนับเฉพาะเวร/วันที่จบไปแล้ว หอจึงไม่แดงทั้งหอตอนกลางเวร
*/

interface Rate { done: number; due: number; pct: number | null }
type CompKey = 'vital' | 'nursing_note' | 'pain_shift' | 'care_level' | 'handover' | 'fall_daily' | 'braden_round'
  | 'admit_24h' | 'nutrition_screen' | 'fall_24h' | 'braden_24h' | 'care_plan' | 'discharge_form';

interface WardRow extends Record<CompKey, Rate> {
  ward_code: string; ward_name: string; stays: number; patients: number; patient_days: number;
}
interface GapRow { an: string; bedno: string | null; ward_name: string; reg: string; items: { key: CompKey; n?: number }[]; weight: number }

interface RecordRow { key: string; n: number; patients: number; wards: number }

interface QualityData {
  rules: {
    min_slot_hours: number; min_day_hours: number; first_assess_hours: number; handover_window: [number, number];
    fall_high: number; braden_risk: number; braden_high: number; pain_action: number; pain_action_cpot: number; news2_trigger: number; gcs_severe: number;
    recheck_minutes: number; late_entry_hours: number;
  };
  population: { stays: number; patients: number; patient_days: number };
  completeness: Record<CompKey, Rate>;
  quality: {
    fall: { patients: number; high: number; high_rate: number | null; high_with_plan: Rate };
    braden: { patients: number; at_risk: number; high: number; at_risk_rate: number | null };
    wound: { records: number; patients: number; pressure_patients: number; hapi: number; poa: number; hapi_per_1000: number | null };
    pain: { n: number; severe: number; reassessed: Rate };
    news2: { triggers: number; responded: Rate; rechecked: Rate };
    pews: { n: number; patients: number; any_three: number };
    rrt: { n: number; called: number; not_called: number; sepsis: number; median_call_min: number | null; median_arrive_min: number | null; outcomes: { key: string; n: number }[] };
    restraint: { episodes: number; patients: number; per_1000: number | null; with_order: Rate; monitored: Rate };
    mental: { patients: number; positive: number };
    gcs: { patients: number; severe: number };
    education: { records: number; patients: number };
    discharge: { n: number; educated: Rate; warning_signs: Rate; follow_up: Rate; against_advice: number; escape: number; transfer: number; death: number };
    focus: { n: number; closed: Rate; stale: number };
    note: { n: number; pending: number };
    nutrition: { screened: number; risk: number; naf_done: Rate; levels: { key: string; n: number }[] };
    mar: { due: number; documented_rate: number | null; missed: number; on_time_rate: number | null; high_alert: Rate; prn: Rate; adverse: number } | null;
    special_care: { key: string; n: number; patients: number; complications: number }[];
    io: { shifts: number; patients: number; blood_patients: number; blood_ml: number };
    admit: { n: number; readmit: number };
    late_entry: { n: number; late: number; pct: number | null };
  };
  records: RecordRow[];
  by_ward: WardRow[];
  gaps: GapRow[];
}

/* ชื่อสั้นใช้ในตาราง ชื่อเต็มใช้ในไทล์ — ลำดับนี้คือลำดับที่แสดง */
type CompGroup = 'shift' | 'day' | 'admit' | 'stay';
const COMP_GROUPS: { key: CompGroup; label: string }[] = [
  { key: 'shift', label: 'ทุกเวร' }, { key: 'day', label: 'ตามรอบวัน' },
  { key: 'admit', label: 'แรกรับ' }, { key: 'stay', label: 'ระหว่างนอนและจำหน่าย' },
];
const COMP: { key: CompKey; group: CompGroup; label: string; short: string; unit: string; hint: (r: QualityData['rules']) => string }[] = [
  { key: 'vital', group: 'shift', label: 'สัญญาณชีพ', short: 'V/S', unit: 'เวร', hint: r => `เวรที่ผู้ป่วยอยู่ ≥ ${r.min_slot_hours} ชม. และมีการวัดสัญญาณชีพอย่างน้อย 1 ครั้ง` },
  { key: 'pain_shift', group: 'shift', label: 'ความปวด', short: 'ปวด', unit: 'เวร', hint: () => 'มีคะแนนความปวดในเวรนั้น จากแบบประเมินความปวดหรือช่องความปวดในฟอร์มปรอท' },
  { key: 'nursing_note', group: 'shift', label: 'บันทึกทางการพยาบาล', short: 'บันทึกฯ', unit: 'เวร', hint: () => 'มี Focus list (ไม่นับที่ยกเลิก) หรือ progress note อย่างน้อย 1 ใบในเวรนั้น' },
  { key: 'care_level', group: 'shift', label: 'ระดับผู้ป่วยรายเวร', short: 'ระดับ', unit: 'เวร', hint: () => 'ลงระดับความรุนแรงของผู้ป่วยในเวรนั้น ใช้คิดอัตรากำลัง (FTE)' },
  { key: 'handover', group: 'shift', label: 'ส่งเวร (SBAR)', short: 'ส่งเวร', unit: 'เวร', hint: r => `มีใบส่งเวรของผู้ป่วยคนนั้น ลงเวลาตั้งแต่ชั่วโมงที่ ${r.handover_window[0]} ถึง ${r.handover_window[1]} ของเวร` },
  { key: 'fall_daily', group: 'day', label: 'Fall risk ทุกวัน', short: 'Fall/วัน', unit: 'วัน', hint: r => `วันที่ผู้ป่วยอยู่ ≥ ${r.min_day_hours} ชม. และมีการประเมิน Morse ในวันนั้น` },
  { key: 'braden_round', group: 'day', label: 'Braden ตามรอบ Alert', short: 'Braden/รอบ', unit: 'วัน', hint: () => 'วันที่ยังอยู่ในรอบของการประเมินครั้งล่าสุด: แดงทุก 1 วัน · ส้ม 3 · เหลือง 5 · ฟ้า 7 · เขียวไม่ต้องประเมินซ้ำ (ตามแบบฟอร์มแผลกดทับของโรงพยาบาล)' },
  { key: 'admit_24h', group: 'admit', label: 'บันทึกรับใหม่ใน 24 ชม.', short: 'รับใหม่', unit: 'ราย', hint: r => `ผู้ป่วยรับใหม่ (ไม่นับรับย้าย) ที่มีบันทึกรับผู้ป่วยภายใน ${r.first_assess_hours} ชม.` },
  { key: 'nutrition_screen', group: 'admit', label: 'คัดกรองโภชนาการ', short: 'โภชนาการ', unit: 'ราย', hint: () => 'ผู้ป่วยรับใหม่ (ไม่นับรับย้าย) ที่ตอบแบบคัดกรองภาวะโภชนาการตอนลงทะเบียน' },
  { key: 'fall_24h', group: 'admit', label: 'Fall risk ใน 24 ชม.', short: 'Fall แรกรับ', unit: 'ราย', hint: r => `ผู้ป่วยที่เข้าหอในช่วงนี้ ประเมิน Morse ภายใน ${r.first_assess_hours} ชม.` },
  { key: 'braden_24h', group: 'admit', label: 'Braden ใน 24 ชม.', short: 'Braden แรกรับ', unit: 'ราย', hint: r => `ผู้ป่วยที่เข้าหอในช่วงนี้ ประเมิน Braden ภายใน ${r.first_assess_hours} ชม.` },
  { key: 'care_plan', group: 'stay', label: 'มีแผนการพยาบาล', short: 'แผนฯ', unit: 'ราย', hint: r => `ผู้ป่วยที่เข้าหอครบ ${r.first_assess_hours} ชม. และมี Focus list หรือแผนการพยาบาลอย่างน้อย 1 ข้อ` },
  { key: 'discharge_form', group: 'stay', label: 'บันทึกการจำหน่าย', short: 'จำหน่าย', unit: 'ราย', hint: () => 'ผู้ป่วยที่จำหน่ายในช่วงนี้ (ไม่นับย้ายหอ) และมีแบบบันทึกการจำหน่าย' },
];
const COMP_LABEL = Object.fromEntries(COMP.map(c => [c.key, c.label])) as Record<CompKey, string>;

/** ชื่อแบบบันทึก — คีย์ตรงกับ RECORD_TYPES ใน qualityDashboardController ลำดับนี้คือลำดับที่แสดง */
const RECORD_LABEL: Record<string, string> = {
  admit: 'บันทึกรับผู้ป่วย', nutrition_screen: 'คัดกรองโภชนาการแรกรับ', care_level: 'ระดับผู้ป่วยรายเวร (FTE)',
  vital: 'สัญญาณชีพ', graphic_shift: 'ฟอร์มปรอท รายเวร (I/O)', graphic_daily: 'ฟอร์มปรอท รายวัน',
  focus: 'Focus list', progress: 'บันทึกทางการพยาบาล', careplan: 'แผนการพยาบาล (แบบเดิม)', handover: 'ส่งเวร (SBAR)',
  fall_risk: 'Fall risk (Morse)', braden: 'แผลกดทับ (Braden)', pain: 'ความปวด', gcs: 'GCS', mental_health: 'สุขภาพจิต', naf: 'ประเมินโภชนาการ (NAF)',
  mar_orders: 'คำสั่งยา (MAR)', mar_admins: 'การให้ยา (MAR)', rrt: 'การตาม RRT', wound_care: 'การทำแผล', restraint: 'การผูกยึด',
  special_care: 'การดูแลพิเศษ', education: 'การให้ความรู้', discharge: 'การจำหน่าย',
};
const RECORD_ORDER = Object.keys(RECORD_LABEL);

/** ค่า care_type ตรงกับ specialCareData.ts */
const CARE_LABEL: Record<string, string> = {
  suction: 'ดูดเสมหะ', o2therapy: 'ให้ออกซิเจน', ventilator: 'เครื่องช่วยหายใจ', tracheostomy: 'ท่อเจาะคอ', chest_tube: 'สายระบายทรวงอก',
  cvc: 'สายสวนหลอดเลือดดำใหญ่ (CVC)', ngt: 'สายให้อาหาร (NG)', foley: 'สายสวนปัสสาวะ', wound_vac: 'แผลสุญญากาศ', dialysis: 'ฟอกเลือด/ล้างไต',
  blood_transfusion: 'ให้เลือด', isolation: 'แยกผู้ป่วย', cpr: 'ช่วยฟื้นคืนชีพ', other: 'อื่น ๆ',
};
const RRT_OUTCOME: Record<string, string> = {
  stay_ward: 'ดูแลต่อที่หอเดิม', transfer_icu: 'ย้าย ICU', transfer_other: 'ย้ายหอ/ส่งต่ออื่น', cpr: 'CPR', death: 'เสียชีวิต', other: 'อื่น ๆ', '-': 'ยังไม่ระบุผล',
};

/* ความครบถ้วน: ≥ 95% ดี · ≥ 80% ควรดู · ต่ำกว่านั้นต้องแก้ */
const compStatus = (v: number | null): Status | null => (v === null ? null : v >= 95 ? STATUS.good : v >= 80 ? STATUS.warning : STATUS.critical);
const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v}%`);
const rateSub = (r: Rate, unit: string) => (r.due === 0 ? 'ยังไม่มีรายการที่ต้องทำ' : `${nf.format(r.done)} จาก ${nf.format(r.due)} ${unit}`);

const authHeaders = () => {
  const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** ช่องเปอร์เซ็นต์ในตารางรายหอ — สีพื้นตามเกณฑ์ พร้อมตัวเลข ไม่ใช้สีอย่างเดียว */
function PctCell({ r }: { r: Rate }) {
  if (r.due === 0) return <span className="text-slate-300">–</span>;
  const s = compStatus(r.pct);
  return (
    <Tooltip title={`${nf.format(r.done)} / ${nf.format(r.due)}`}>
      <span className="inline-block min-w-12 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums"
        style={{ color: s?.color, backgroundColor: s ? `${s.color}1a` : undefined }}>
        {pctTxt(r.pct)}
      </span>
    </Tooltip>
  );
}

export default function QualityView() {
  const [wards, setWards] = useState<{ his_code: string; ward_name: string }[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf('month'), dayjs()]);
  const [data, setData] = useState<QualityData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gapFilter, setGapFilter] = useState<CompKey | 'all'>('all');

  useEffect(() => {
    axios.get('/api/v1/system/wardsV1', { headers: authHeaders() })
      .then(r => setWards(Array.isArray(r.data) ? r.data : r.data?.data ?? []))
      .catch(() => setWards([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await axios.post('/api/v1/nursing-records/quality', {
        date_from: range[0].format('YYYY-MM-DD'), date_to: range[1].format('YYYY-MM-DD'),
        wards: selected.length ? selected : undefined,
      }, { headers: authHeaders() });
      setData(res.data?.data ?? null);
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [range, selected]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดรายงานใหม่เมื่อเปลี่ยนช่วงวันหรือหอ (แบบเดียวกับแท็บอื่น)
  useEffect(() => { load(); }, [load]);

  const gaps = useMemo(() => {
    const all = data?.gaps ?? [];
    return gapFilter === 'all' ? all : all.filter(g => g.items.some(i => i.key === gapFilter));
  }, [data, gapFilter]);

  const records = useMemo(() => [...(data?.records ?? [])].sort((a, b) => RECORD_ORDER.indexOf(a.key) - RECORD_ORDER.indexOf(b.key)), [data]);
  const unused = records.filter(x => x.n === 0);

  const exportExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.by_ward.map(w => ({
      'หอผู้ป่วย': w.ward_name, 'ผู้ป่วย (ราย)': w.patients, 'วันนอน': w.patient_days,
      ...Object.fromEntries(COMP.map(c => [`${c.label} (%)`, w[c.key].pct ?? ''])),
    }))), 'รายหอ');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.gaps.map(g => ({
      AN: g.an, 'หอ': g.ward_name, 'เตียง': g.bedno ?? '', 'รับเข้าหอ': g.reg,
      'ที่ยังขาด': g.items.map(i => `${COMP_LABEL[i.key]}${i.n ? ` ${i.n}` : ''}`).join(', '),
    }))), 'ผู้ป่วยที่ยังขาด');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(records.map(x => ({
      'แบบบันทึก': RECORD_LABEL[x.key] ?? x.key, 'จำนวน': x.n, 'ผู้ป่วย (ราย)': x.patients, 'หอที่ใช้': x.wards,
    }))), 'บันทึกทุกชนิด');
    XLSX.writeFile(wb, `ตัวชี้วัดคุณภาพ_${range[0].format('YYYYMMDD')}-${range[1].format('YYYYMMDD')}.xlsx`);
  };

  const wardCols: ColumnsType<WardRow> = [
    { title: 'หอผู้ป่วย', dataIndex: 'ward_name', fixed: 'left', width: 180 },
    { title: 'ผู้ป่วย', dataIndex: 'patients', align: 'right', width: 70 },
    { title: 'วันนอน', dataIndex: 'patient_days', align: 'right', width: 80, render: (v: number) => nf.format(v) },
    ...COMP.map(c => ({
      title: <Tooltip title={c.label}><span className="whitespace-nowrap">{c.short}</span></Tooltip>, key: c.key, align: 'center' as const, width: 96,
      sorter: (a: WardRow, b: WardRow) => (a[c.key].pct ?? 101) - (b[c.key].pct ?? 101),
      render: (_: unknown, w: WardRow) => <PctCell r={w[c.key]} />,
    })),
  ];

  const gapCols: ColumnsType<GapRow> = [
    { title: 'AN', dataIndex: 'an', width: 110, fixed: 'left' },
    { title: 'หอ', dataIndex: 'ward_name', width: 170 },
    { title: 'เตียง', dataIndex: 'bedno', width: 70, render: (v: string | null) => v ?? '–' },
    { title: 'รับเข้าหอ', dataIndex: 'reg', width: 140, render: (v: string) => dayjs(v).format('D/M/') + (dayjs(v).year() + 543) + dayjs(v).format(' HH:mm') },
    {
      title: 'ที่ยังขาด', key: 'items',
      render: (_, g) => (
        <div className="flex flex-wrap gap-1">
          {g.items.map(i => (
            <Tag key={i.key} className="m-0!" color={i.n ? 'orange' : 'red'}>
              {COMP_LABEL[i.key]}{i.n ? ` · ${i.n} ${COMP.find(c => c.key === i.key)?.unit}` : ''}
            </Tag>
          ))}
        </div>
      ),
    },
  ];

  const recordCols: ColumnsType<RecordRow> = [
    { title: 'แบบบันทึก', key: 'label', render: (_, x) => <span className={x.n ? '' : 'text-slate-400'}>{RECORD_LABEL[x.key] ?? x.key}</span> },
    { title: 'จำนวน', dataIndex: 'n', align: 'right', width: 90, render: (v: number) => (v ? nf.format(v) : <span className="text-slate-400">ไม่มี</span>) },
    { title: 'ผู้ป่วย (ราย)', dataIndex: 'patients', align: 'right', width: 110, render: (v: number) => (v ? nf.format(v) : '–') },
    { title: 'หอที่ใช้', dataIndex: 'wards', align: 'right', width: 80, render: (v: number) => (v ? nf.format(v) : '–') },
  ];

  const q = data?.quality;
  const r = data?.rules;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold m-0 text-(--brand-text)">ตัวชี้วัดคุณภาพและความครบถ้วนของการบันทึก</h2>
          <p className="text-xs text-slate-500 m-0">
            จากแบบบันทึกทางการพยาบาลทุกชนิดในระบบ · นับเฉพาะเวร/วันที่ผ่านไปแล้ว · อ่านอย่างเดียว ไม่เพิ่มขั้นตอนบันทึก
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select mode="multiple" allowClear placeholder="ทุกหอ" className="min-w-56" maxTagCount="responsive"
            value={selected} onChange={setSelected} optionFilterProp="label" aria-label="หอผู้ป่วย"
            options={wards.map(w => ({ value: w.his_code, label: w.ward_name }))} />
          <DatePicker.RangePicker value={range} format="DD/MM/YYYY" allowClear={false}
            disabledDate={d => d.isAfter(dayjs(), 'day')}
            onChange={v => v?.[0] && v?.[1] && setRange([v[0], v[1]])} />
          <Button onClick={exportExcel} disabled={!data} style={{ backgroundColor: '#217346', borderColor: '#217346', color: '#fff' }}>ส่งออก Excel</Button>
        </div>
      </div>

      {error && <Alert type="error" showIcon title="โหลดข้อมูลไม่สำเร็จ" description={error} />}
      {loading && !data ? <DashboardSkeleton kpis={13} charts={2} /> : data && q && r && (
        <>
          <div className="text-xs text-slate-500">
            ผู้ป่วย {nf.format(data.population.patients)} ราย · {nf.format(data.population.patient_days)} วันนอน ·
            เกณฑ์สี: ≥ 95% ดี · 80–94% ควรดู · &lt; 80% ต้องแก้
          </div>

          <Section title="ความครบถ้วนของการบันทึก" hint="ทำแล้ว ÷ ที่ควรทำตามรอบ · ชี้ที่ไทล์เพื่อดูวิธีนับ">
            <div className="flex flex-col gap-4">
              {COMP_GROUPS.map(g => (
                <div key={g.key}>
                  <div className="text-xs font-semibold text-slate-600 mb-2">{g.label}</div>
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                    {COMP.filter(c => c.group === g.key).map(c => {
                      const v = data.completeness[c.key];
                      return <Kpi key={c.key} label={c.label} value={pctTxt(v.pct)} status={compStatus(v.pct)} sub={rateSub(v, c.unit)} hint={c.hint(r)} />;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="ความเสี่ยงและความปลอดภัย (HA)" hint="ตัวเลขต่อ 1,000 วันนอนใช้เทียบข้ามหอ/ข้ามเดือน">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <Kpi label={`ผู้ป่วยเสี่ยงพลัดตกสูง (Morse ≥ ${r.fall_high})`} value={pctTxt(q.fall.high_rate)}
                sub={`${nf.format(q.fall.high)} จาก ${nf.format(q.fall.patients)} รายที่ประเมิน`}
                hint="ใช้ผลประเมินครั้งล่าสุดในช่วงของผู้ป่วยแต่ละราย" />
              <Kpi label="เสี่ยงพลัดตกสูง มีกิจกรรมป้องกัน" value={pctTxt(q.fall.high_with_plan.pct)} status={compStatus(q.fall.high_with_plan.pct)}
                sub={rateSub(q.fall.high_with_plan, 'ราย')} hint="ผลประเมินเสี่ยงสูงที่บันทึกกิจกรรมป้องกันไว้" />
              <Kpi label={`เสี่ยงแผลกดทับ (Braden ≤ ${r.braden_risk})`} value={pctTxt(q.braden.at_risk_rate)}
                sub={`${nf.format(q.braden.at_risk)} ราย · เสี่ยงสูง (≤ ${r.braden_high}) ${nf.format(q.braden.high)} ราย`}
                hint="ใช้คะแนนต่ำสุดในช่วงของผู้ป่วยแต่ละราย" />
              <Kpi label="แผลกดทับเกิดในโรงพยาบาล" value={q.wound.hapi_per_1000 === null ? '–' : `${q.wound.hapi_per_1000}`}
                sub={`ต่อ 1,000 วันนอน · เกิดใน รพ. ${nf.format(q.wound.hapi)} ราย · มีมาก่อนรับ ${nf.format(q.wound.poa)} ราย`}
                hint={`จากช่อง "พบแผลกดทับ" ในแบบ Braden พบครั้งแรกหลังรับเข้าเกิน 24 ชม. = เกิดในโรงพยาบาล · มีบันทึกทำแผลกดทับ ${nf.format(q.wound.pressure_patients)} ราย จากทำแผลทั้งหมด ${nf.format(q.wound.patients)} ราย`} />
              <Kpi label={`NEWS2 ≥ ${r.news2_trigger} มีการตอบสนอง`} value={pctTxt(q.news2.responded.pct)} status={compStatus(q.news2.responded.pct)}
                sub={<>{rateSub(q.news2.responded, 'ครั้ง')} · วัดซ้ำใน {r.recheck_minutes} นาที {pctTxt(q.news2.rechecked.pct)}</>}
                hint="การวัดที่ถึงเกณฑ์ และมีบันทึก RRT ผูกกับการวัดครั้งนั้น (ตามทีม หรือบันทึกเหตุผลที่ไม่ตาม)" />
              <Kpi label="ตาม RRT" value={nf.format(q.rrt.called)}
                sub={<>ครั้ง · ไม่ตาม {nf.format(q.rrt.not_called)} · สงสัย sepsis {nf.format(q.rrt.sepsis)} · เวลาถึงทีม (มัธยฐาน) {q.rrt.median_arrive_min === null ? '–' : `${q.rrt.median_arrive_min} นาที`}</>}
                hint={q.rrt.outcomes.length ? `ผลลัพธ์: ${q.rrt.outcomes.map(o => `${RRT_OUTCOME[o.key] ?? o.key} ${o.n}`).join(' · ')}` : undefined} />
              <Kpi label="PEWS (อายุต่ำกว่า 16 ปี)" value={nf.format(q.pews.patients)}
                sub={`ราย · วัด ${nf.format(q.pews.n)} ครั้ง · มีด้านใดได้ 3 คะแนน ${nf.format(q.pews.any_three)} ครั้ง`} />
              <Kpi label={`GCS ≤ ${r.gcs_severe}`} value={nf.format(q.gcs.severe)} sub={`ราย จากที่ประเมิน ${nf.format(q.gcs.patients)} ราย`}
                hint="รวมแบบประเมิน GCS และช่อง GCS ในฟอร์มปรอท" />
              <Kpi label="ปวดถึงเกณฑ์ ได้ประเมินซ้ำ" value={pctTxt(q.pain.reassessed.pct)}
                status={compStatus(q.pain.reassessed.pct)} sub={<>{rateSub(q.pain.reassessed, 'ครั้ง')} · ปวดรุนแรง {nf.format(q.pain.severe)} ครั้ง</>}
                hint={`เกณฑ์: คะแนน ≥ ${r.pain_action} (CPOT ≥ ${r.pain_action_cpot}) ตามหน้าประเมินความปวด`} />
              <Kpi label="ผูกยึด" value={q.restraint.per_1000 === null ? '–' : `${q.restraint.per_1000}`}
                sub={<>ต่อ 1,000 วันนอน · มีคำสั่งแพทย์ {pctTxt(q.restraint.with_order.pct)} · ตรวจไหลเวียน+ผิวหนัง {pctTxt(q.restraint.monitored.pct)}</>}
                status={q.restraint.episodes === 0 ? null : compStatus(Math.min(q.restraint.with_order.pct ?? 0, q.restraint.monitored.pct ?? 0))}
                hint={`${nf.format(q.restraint.episodes)} ครั้ง ${nf.format(q.restraint.patients)} ราย · สถานะคิดจากค่าที่ต่ำกว่าระหว่างคำสั่งแพทย์กับการเฝ้าระวัง`} />
              <Kpi label="คัดกรองสุขภาพจิต พบความเสี่ยง" value={nf.format(q.mental.positive)} sub={`ราย จากที่คัดกรอง ${nf.format(q.mental.patients)} ราย`} />
              <Kpi label="คัดกรองโภชนาการ พบข้อเสี่ยง" value={nf.format(q.nutrition.risk)}
                sub={<>ราย จาก {nf.format(q.nutrition.screened)} ราย · ประเมิน NAF แล้ว {nf.format(q.nutrition.naf_done.done)} ราย</>}
                hint={`ตอบ "ใช่" อย่างน้อย 1 ใน 3 ข้อ${q.nutrition.levels.length ? ` · ผล NAF ล่าสุด: ${q.nutrition.levels.map(l => `${l.key} ${l.n} ราย`).join(' · ')}` : ''}`} />
            </div>
          </Section>

          {q.mar && (
            <Section title="การให้ยา (MAR)" hint="สรุปจากตัวเลขชุดเดียวกับแท็บ การให้ยา (MAR)">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                <Kpi label="มื้อยาที่มีบันทึก" value={pctTxt(q.mar.documented_rate)} status={compStatus(q.mar.documented_rate)}
                  sub={q.mar.due === 0 ? 'ยังไม่มีมื้อยาที่ถึงกำหนด' : `จาก ${nf.format(q.mar.due)} มื้อ · ไม่มีบันทึก ${nf.format(q.mar.missed)} มื้อ · ตรงเวลา ${pctTxt(q.mar.on_time_rate)}`} />
                <Kpi label="ยา High alert ตรวจสอบ 2 คน" value={pctTxt(q.mar.high_alert.pct)} status={compStatus(q.mar.high_alert.pct)} sub={rateSub(q.mar.high_alert, 'ครั้ง')} />
                <Kpi label="ยา PRN ได้ประเมินผล" value={pctTxt(q.mar.prn.pct)} status={compStatus(q.mar.prn.pct)} sub={rateSub(q.mar.prn, 'ครั้ง')} />
                <Kpi label="อาการไม่พึงประสงค์จากยา" value={nf.format(q.mar.adverse)} sub="ครั้งที่บันทึกไว้" />
              </div>
            </Section>
          )}

          <Section title="คุณภาพการบันทึก การดูแลต่อเนื่อง และการจำหน่าย">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <Kpi label="Focus list ปิดครบ" value={pctTxt(q.focus.closed.pct)} status={compStatus(q.focus.closed.pct)}
                sub={<>{rateSub(q.focus.closed, 'ใบ')} · ค้างเกิน 24 ชม. {nf.format(q.focus.stale)} ใบ</>} hint="ไม่นับใบที่ยกเลิก" />
              <Kpi label="บันทึกรอพยาบาลวิชาชีพอนุมัติ" value={nf.format(q.note.pending)}
                status={q.note.n === 0 ? null : q.note.pending ? STATUS.warning : STATUS.good} sub={`ใบ จาก progress note ${nf.format(q.note.n)} ใบ`} />
              <Kpi label={`ลงบันทึกย้อนหลังเกิน ${r.late_entry_hours} ชม.`} value={pctTxt(q.late_entry.pct)}
                sub={q.late_entry.n === 0 ? 'ยังไม่มีบันทึก' : `${nf.format(q.late_entry.late)} จาก ${nf.format(q.late_entry.n)} บันทึก`}
                hint="สัญญาณชีพ แบบประเมิน แบบบันทึก Focus list progress note และความปวด" />
              <Kpi label="ผู้ป่วยมีบันทึก I/O" value={nf.format(q.io.patients)}
                sub={`ราย · ${nf.format(q.io.shifts)} เวร · ได้รับเลือด ${nf.format(q.io.blood_patients)} ราย (${nf.format(q.io.blood_ml)} มล.)`} hint="จากฟอร์มปรอทรายเวร" />
              <Kpi label="ได้รับความรู้ระหว่างนอน" value={nf.format(q.education.patients)} sub={`ราย · ${nf.format(q.education.records)} ครั้ง`} />
              <Kpi label="จำหน่าย: สอนครบ" value={pctTxt(q.discharge.educated.pct)} status={compStatus(q.discharge.educated.pct)}
                sub={<>บอกอาการผิดปกติ {pctTxt(q.discharge.warning_signs.pct)} · นัดติดตาม {pctTxt(q.discharge.follow_up.pct)} · จาก {nf.format(q.discharge.n)} ใบ</>} />
              <Kpi label="ไม่สมัครอยู่ / หนีกลับ" value={nf.format(q.discharge.against_advice + q.discharge.escape)}
                sub={`ราย · ส่งต่อ ${nf.format(q.discharge.transfer)} · เสียชีวิต ${nf.format(q.discharge.death)} ราย`} hint="จากประเภทการจำหน่ายในแบบบันทึกการจำหน่าย" />
              <Kpi label="กลับมานอนซ้ำใน 28 วัน" value={nf.format(q.admit.readmit)} sub={`ราย จากบันทึกรับผู้ป่วย ${nf.format(q.admit.n)} ใบ`} />
            </div>
            {q.special_care.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-slate-600 mb-2">การดูแลพิเศษ (อุปกรณ์และหัตถการ)</div>
                <div className="flex flex-wrap gap-2">
                  {q.special_care.map(x => (
                    <span key={x.key} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600">
                      <b className="text-slate-900">{CARE_LABEL[x.key] ?? x.key}</b> {nf.format(x.patients)} ราย · {nf.format(x.n)} ครั้ง
                      {x.complications > 0 && <span className="text-red-700 font-semibold"> · ภาวะแทรกซ้อน {nf.format(x.complications)} ครั้ง</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Section>

          <Section title="บันทึกทุกชนิดในช่วงนี้"
            hint={unused.length ? `ระบบมี ${records.length} แบบ · ยังไม่มีบันทึก ${unused.length} แบบ` : `มีบันทึกครบทั้ง ${records.length} แบบ`}>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6">
              {[records.slice(0, Math.ceil(records.length / 2)), records.slice(Math.ceil(records.length / 2))].map((half, i) => (
                <Table key={i} rowKey="key" size="small" pagination={false} dataSource={half} columns={recordCols} />
              ))}
            </div>
          </Section>

          <Section title="ความครบถ้วนรายหอ" hint="กดหัวคอลัมน์เพื่อเรียงจากน้อยไปมาก · ชี้ที่ช่องเพื่อดูจำนวน">
            <Table rowKey="ward_code" size="small" pagination={false} dataSource={data.by_ward} columns={wardCols} scroll={{ x: 'max-content' }} />
          </Section>

          <Section title="ผู้ป่วยที่ยังขาดบันทึก" hint="เรียงจากขาดมากไปน้อย · ส้ม = จำนวนเวร/วันที่ขาด · แดง = ยังไม่มีเลย"
            extra={
              <Select size="small" className="min-w-48" value={gapFilter} onChange={setGapFilter} aria-label="กรองชนิดที่ขาด"
                options={[{ value: 'all', label: 'ทุกชนิด' }, ...COMP.map(c => ({ value: c.key, label: c.label }))]} />
            }>
            <Table rowKey={g => `${g.an}-${g.ward_name}`} size="small" dataSource={gaps} columns={gapCols}
              pagination={{ pageSize: 20, showSizeChanger: false }} scroll={{ x: 'max-content' }}
              locale={{ emptyText: 'ไม่มีผู้ป่วยที่ขาดบันทึก' }} />
          </Section>
        </>
      )}
    </div>
  );
}
