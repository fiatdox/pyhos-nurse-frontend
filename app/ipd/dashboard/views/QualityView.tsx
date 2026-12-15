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
type CompKey = 'vital' | 'handover' | 'fall_daily' | 'braden_daily' | 'admit_24h' | 'fall_24h' | 'braden_24h' | 'care_plan' | 'discharge_form';

interface WardRow extends Record<CompKey, Rate> {
  ward_code: string; ward_name: string; stays: number; patients: number; patient_days: number;
}
interface GapRow { an: string; bedno: string | null; ward_name: string; reg: string; items: { key: CompKey; n?: number }[]; weight: number }

interface QualityData {
  rules: {
    min_slot_hours: number; min_day_hours: number; first_assess_hours: number; handover_window: [number, number];
    fall_high: number; braden_risk: number; braden_high: number; pain_severe: number; news2_trigger: number; gcs_severe: number;
  };
  population: { stays: number; patients: number; patient_days: number };
  completeness: Record<CompKey, Rate>;
  quality: {
    fall: { patients: number; high: number; high_rate: number | null; high_with_plan: Rate };
    braden: { patients: number; at_risk: number; high: number; at_risk_rate: number | null };
    wound: { records: number; patients: number; pressure_patients: number; pressure_per_1000: number | null };
    pain: { n: number; severe: number; severe_reassessed: Rate };
    news2: { triggers: number; responded: Rate };
    rrt: { n: number; called: number; not_called: number; sepsis: number; median_call_min: number | null; median_arrive_min: number | null; outcomes: { key: string; n: number }[] };
    restraint: { episodes: number; patients: number; per_1000: number | null; with_order: Rate; monitored: Rate };
    mental: { patients: number; positive: number };
    gcs: { patients: number; severe: number };
    education: { records: number; patients: number };
    discharge: { n: number; educated: Rate; warning_signs: Rate; follow_up: Rate };
  };
  by_ward: WardRow[];
  gaps: GapRow[];
}

/* ชื่อสั้นใช้ในตาราง ชื่อเต็มใช้ในไทล์ — ลำดับนี้คือลำดับที่แสดง */
const COMP: { key: CompKey; label: string; short: string; unit: string; hint: (r: QualityData['rules']) => string }[] = [
  { key: 'vital', label: 'สัญญาณชีพทุกเวร', short: 'V/S', unit: 'เวร', hint: r => `เวรที่ผู้ป่วยอยู่ ≥ ${r.min_slot_hours} ชม. และมีการวัดสัญญาณชีพอย่างน้อย 1 ครั้ง` },
  { key: 'handover', label: 'ส่งเวร (SBAR) ทุกเวร', short: 'ส่งเวร', unit: 'เวร', hint: r => `มีใบส่งเวรของผู้ป่วยคนนั้น ลงเวลาตั้งแต่ชั่วโมงที่ ${r.handover_window[0]} ถึง ${r.handover_window[1]} ของเวร` },
  { key: 'fall_daily', label: 'Fall risk ทุกวัน', short: 'Fall/วัน', unit: 'วัน', hint: r => `วันที่ผู้ป่วยอยู่ ≥ ${r.min_day_hours} ชม. และมีการประเมิน Morse ในวันนั้น` },
  { key: 'braden_daily', label: 'Braden ทุกวัน', short: 'Braden/วัน', unit: 'วัน', hint: r => `วันที่ผู้ป่วยอยู่ ≥ ${r.min_day_hours} ชม. และมีการประเมิน Braden ในวันนั้น` },
  { key: 'admit_24h', label: 'บันทึกรับใหม่ใน 24 ชม.', short: 'รับใหม่', unit: 'ราย', hint: r => `ผู้ป่วยรับใหม่ (ไม่นับรับย้าย) ที่มีบันทึกรับผู้ป่วยภายใน ${r.first_assess_hours} ชม.` },
  { key: 'fall_24h', label: 'Fall risk แรกรับใน 24 ชม.', short: 'Fall แรกรับ', unit: 'ราย', hint: r => `ผู้ป่วยที่เข้าหอในช่วงนี้ ประเมิน Morse ภายใน ${r.first_assess_hours} ชม.` },
  { key: 'braden_24h', label: 'Braden แรกรับใน 24 ชม.', short: 'Braden แรกรับ', unit: 'ราย', hint: r => `ผู้ป่วยที่เข้าหอในช่วงนี้ ประเมิน Braden ภายใน ${r.first_assess_hours} ชม.` },
  { key: 'care_plan', label: 'มีแผนการพยาบาล', short: 'แผนฯ', unit: 'ราย', hint: () => 'ผู้ป่วยที่มีแผนการพยาบาลอย่างน้อย 1 ข้อ' },
  { key: 'discharge_form', label: 'บันทึกการจำหน่าย', short: 'จำหน่าย', unit: 'ราย', hint: () => 'ผู้ป่วยที่จำหน่ายในช่วงนี้ (ไม่นับย้ายหอ) และมีแบบบันทึกการจำหน่าย' },
];
const COMP_LABEL = Object.fromEntries(COMP.map(c => [c.key, c.label])) as Record<CompKey, string>;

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
      {loading && !data ? <DashboardSkeleton kpis={9} charts={2} /> : data && q && r && (
        <>
          <div className="text-xs text-slate-500">
            ผู้ป่วย {nf.format(data.population.patients)} ราย · {nf.format(data.population.patient_days)} วันนอน ·
            เกณฑ์สี: ≥ 95% ดี · 80–94% ควรดู · &lt; 80% ต้องแก้
          </div>

          <Section title="ความครบถ้วนของการบันทึก" hint="ทำแล้ว ÷ ที่ควรทำตามรอบ · ชี้ที่ไทล์เพื่อดูวิธีนับ">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
              {COMP.map(c => {
                const v = data.completeness[c.key];
                return <Kpi key={c.key} label={c.label} value={pctTxt(v.pct)} status={compStatus(v.pct)} sub={rateSub(v, c.unit)} hint={c.hint(r)} />;
              })}
            </div>
          </Section>

          <Section title="ตัวชี้วัดคุณภาพ (HA)" hint="ความเสี่ยงและการตอบสนองที่ได้จากแบบประเมิน · ตัวเลขต่อ 1,000 วันนอนใช้เทียบข้ามหอ/ข้ามเดือน">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <Kpi label={`ผู้ป่วยเสี่ยงพลัดตกสูง (Morse ≥ ${r.fall_high})`} value={pctTxt(q.fall.high_rate)}
                sub={`${nf.format(q.fall.high)} จาก ${nf.format(q.fall.patients)} รายที่ประเมิน`}
                hint="ใช้ผลประเมินครั้งล่าสุดในช่วงของผู้ป่วยแต่ละราย" />
              <Kpi label="เสี่ยงพลัดตกสูง มีกิจกรรมป้องกัน" value={pctTxt(q.fall.high_with_plan.pct)} status={compStatus(q.fall.high_with_plan.pct)}
                sub={rateSub(q.fall.high_with_plan, 'ราย')} hint="ผลประเมินเสี่ยงสูงที่บันทึกกิจกรรมป้องกันไว้" />
              <Kpi label={`เสี่ยงแผลกดทับ (Braden ≤ ${r.braden_risk})`} value={pctTxt(q.braden.at_risk_rate)}
                sub={`${nf.format(q.braden.at_risk)} ราย · เสี่ยงสูง (≤ ${r.braden_high}) ${nf.format(q.braden.high)} ราย`}
                hint="ใช้คะแนนต่ำสุดในช่วงของผู้ป่วยแต่ละราย" />
              <Kpi label="ผู้ป่วยมีแผลกดทับ" value={q.wound.pressure_per_1000 === null ? '–' : `${q.wound.pressure_per_1000}`}
                sub={`ต่อ 1,000 วันนอน · ${nf.format(q.wound.pressure_patients)} ราย (ทำแผลทั้งหมด ${nf.format(q.wound.patients)} ราย)`}
                hint="นับจากบันทึกการทำแผลที่ระบุชนิดแผลกดทับ — ยังแยกไม่ได้ว่าเกิดในโรงพยาบาลหรือมีมาก่อนรับ" />
              <Kpi label={`ปวดรุนแรง (≥ ${r.pain_severe}) ได้ประเมินซ้ำ`} value={pctTxt(q.pain.severe_reassessed.pct)}
                status={compStatus(q.pain.severe_reassessed.pct)} sub={rateSub(q.pain.severe_reassessed, 'ครั้ง')} />
              <Kpi label={`NEWS2 ≥ ${r.news2_trigger} มีการตอบสนอง`} value={pctTxt(q.news2.responded.pct)} status={compStatus(q.news2.responded.pct)}
                sub={rateSub(q.news2.responded, 'ครั้ง')} hint="การวัดที่ถึงเกณฑ์ และมีบันทึก RRT ผูกกับการวัดครั้งนั้น (ตามทีม หรือบันทึกเหตุผลที่ไม่ตาม)" />
              <Kpi label="ตาม RRT" value={nf.format(q.rrt.called)}
                sub={<>ครั้ง · ไม่ตาม {nf.format(q.rrt.not_called)} · เวลาถึงทีม (มัธยฐาน) {q.rrt.median_arrive_min === null ? '–' : `${q.rrt.median_arrive_min} นาที`}</>}
                hint={q.rrt.outcomes.length ? `ผลลัพธ์: ${q.rrt.outcomes.map(o => `${o.key} ${o.n}`).join(' · ')}` : undefined} />
              <Kpi label="ผูกยึด" value={q.restraint.per_1000 === null ? '–' : `${q.restraint.per_1000}`}
                sub={<>ต่อ 1,000 วันนอน · มีคำสั่งแพทย์ {pctTxt(q.restraint.with_order.pct)} · ตรวจไหลเวียน+ผิวหนัง {pctTxt(q.restraint.monitored.pct)}</>}
                status={q.restraint.episodes === 0 ? null : compStatus(Math.min(q.restraint.with_order.pct ?? 0, q.restraint.monitored.pct ?? 0))}
                hint={`${nf.format(q.restraint.episodes)} ครั้ง ${nf.format(q.restraint.patients)} ราย · สถานะคิดจากค่าที่ต่ำกว่าระหว่างคำสั่งแพทย์กับการเฝ้าระวัง`} />
              <Kpi label="คัดกรองสุขภาพจิต พบความเสี่ยง" value={nf.format(q.mental.positive)} sub={`ราย จากที่คัดกรอง ${nf.format(q.mental.patients)} ราย`} />
              <Kpi label={`GCS ≤ ${r.gcs_severe}`} value={nf.format(q.gcs.severe)} sub={`ราย จากที่ประเมิน ${nf.format(q.gcs.patients)} ราย`} />
              <Kpi label="ได้รับความรู้ระหว่างนอน" value={nf.format(q.education.patients)} sub={`ราย · ${nf.format(q.education.records)} ครั้ง`} />
              <Kpi label="จำหน่าย: สอนครบ / บอกอาการผิดปกติ / นัด" value={pctTxt(q.discharge.educated.pct)} status={compStatus(q.discharge.educated.pct)}
                sub={<>อาการผิดปกติ {pctTxt(q.discharge.warning_signs.pct)} · นัดติดตาม {pctTxt(q.discharge.follow_up.pct)} · จาก {nf.format(q.discharge.n)} ใบ</>} />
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
