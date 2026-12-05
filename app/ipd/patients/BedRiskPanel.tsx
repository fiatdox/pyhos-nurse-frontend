'use client';

/*
  แผงวิเคราะห์ความเสี่ยงได้รับเชื้อดื้อยารายเตียง/รายห้อง (ใช้คู่กับผัง 3D ในโหมด "วิเคราะห์ย้อนหลัง")
  ตัวเลขทั้งหมดมาจาก bedRisk.ts · สีเดียวกับแท่งในผัง (riskColor)
*/

import { Segmented, Spin, Tag, Tooltip } from 'antd';
import { PiWarningBold, PiTrendUpBold, PiTrendDownBold, PiInfoBold, PiFlaskBold } from 'react-icons/pi';
import { colorOfResistance } from '@/app/components/ic/resistance';
import { fmtRR, type BedRiskData, type BedRiskResult, type Exposure2x2, type UnitStat } from './bedRisk';
import type { Layout } from './wardLayout';

/** สีตามอัตราส่วนเทียบค่าเฉลี่ยหอ (หลังปรับให้นิ่ง): เขียวอมฟ้า = ต่ำกว่า · เทา = ใกล้เคียง · ส้ม/แดง = สูงกว่า */
export const RISK_STEPS = [
  { max: 0.75, color: '#0d9488', label: '< 0.75' },
  { max: 0.9, color: '#5eead4', label: '0.75–0.9' },
  { max: 1.1, color: '#cbd5e1', label: '0.9–1.1' },
  { max: 1.4, color: '#fb923c', label: '1.1–1.4' },
  { max: Infinity, color: '#dc2626', label: '≥ 1.4' },
] as const;
export const riskColor = (rr: number | null) => (rr === null ? '#e5e7eb' : RISK_STEPS.find(s => rr < s.max)!.color);

const r1 = (x: number | null, d = 1) => (x === null ? '–' : x.toFixed(d));
const n0 = (x: number) => x.toLocaleString('th-TH');

const TONE = {
  high: { box: 'border-red-200 bg-red-50 text-red-900', icon: <PiTrendUpBold className="mt-0.5 shrink-0 text-red-600" aria-hidden /> },
  low: { box: 'border-teal-200 bg-teal-50 text-teal-900', icon: <PiTrendDownBold className="mt-0.5 shrink-0 text-teal-600" aria-hidden /> },
  warn: { box: 'border-amber-200 bg-amber-50 text-amber-900', icon: <PiWarningBold className="mt-0.5 shrink-0 text-amber-600" aria-hidden /> },
  info: { box: 'border-gray-200 bg-white text-gray-700', icon: <PiInfoBold className="mt-0.5 shrink-0 text-gray-400" aria-hidden /> },
} as const;

const SignifTag = ({ u }: { u: UnitStat }) =>
  u.vsRest.signif === 'high' ? <Tag color="red" className="m-0! text-[10px]!">สูงกว่าหอ*</Tag>
    : u.vsRest.signif === 'low' ? <Tag color="cyan" className="m-0! text-[10px]!">ต่ำกว่าหอ*</Tag> : null;

/** แถวตารางรายห้อง/รายเตียง — แถบสีแสดงอัตราส่วนเทียบหอ */
const UnitRow = ({ u, max, active, onClick }: { u: UnitStat; max: number; active?: boolean; onClick?: () => void }) => {
  const w = u.smoothRR === null ? 0 : Math.min(100, (u.smoothRR / max) * 100);
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? !!active : undefined}
      className={`grid w-full grid-cols-[4.5rem_1fr_3.2rem] items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs ${onClick ? 'cursor-pointer hover:bg-slate-100' : ''} ${active ? 'bg-blue-50 ring-1 ring-blue-400' : ''}`}>
      <span className="truncate font-semibold tabular-nums text-gray-800" title={u.label}>{u.label}</span>
      <span className="min-w-0">
        <span className="block h-2.5 overflow-hidden rounded-full bg-slate-100">
          <span className="block h-full rounded-full" style={{ width: `${w}%`, background: riskColor(u.smoothRR) }} />
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-gray-500 tabular-nums">
          <span>{u.acq} ราย / {n0(u.susDays)} วัน</span>
          <span>{r1(u.rate)}/1,000</span>
          <SignifTag u={u} />
        </span>
      </span>
      <Tooltip title={`เทียบส่วนที่เหลือของหอ: ${fmtRR(u.vsRest)}`}>
        <span className="text-right font-bold tabular-nums text-gray-800">×{r1(u.smoothRR, 2)}</span>
      </Tooltip>
    </Comp>
  );
};

const ExposureCard = ({ x, hint }: { x: Exposure2x2; hint: string }) => {
  const total = x.expDays + x.unexpDays;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
      <div className="font-semibold text-gray-800">{x.label}</div>
      {total === 0 ? <div className="mt-1 text-gray-500">ไม่มีข้อมูล</div> : (
        <>
          <div className="mt-1.5 grid grid-cols-2 gap-2 tabular-nums">
            <div className="rounded-md bg-red-50 px-2 py-1">
              <div className="text-[10px] text-red-700">สัมผัส</div>
              <div className="font-bold text-red-800">{r1(x.expRate)}<span className="font-normal">/1,000</span></div>
              <div className="text-[10px] text-gray-500">{x.expAcq} ราย / {n0(x.expDays)} วัน</div>
            </div>
            <div className="rounded-md bg-slate-50 px-2 py-1">
              <div className="text-[10px] text-slate-600">ไม่สัมผัส</div>
              <div className="font-bold text-slate-800">{r1(x.unexpRate)}<span className="font-normal">/1,000</span></div>
              <div className="text-[10px] text-gray-500">{x.unexpAcq} ราย / {n0(x.unexpDays)} วัน</div>
            </div>
          </div>
          <div className="mt-1.5 text-gray-600">
            อัตราส่วน <b className="tabular-nums">{fmtRR(x.ci)}</b>{' '}
            {x.ci.signif === 'high' ? <Tag color="red" className="m-0! text-[10px]!">มีนัยสำคัญ</Tag>
              : x.ci.signif === 'low' ? <Tag color="cyan" className="m-0! text-[10px]!">ต่ำกว่า (มีนัยสำคัญ)</Tag>
                : <span className="text-gray-400">ยังไม่มีนัยสำคัญ</span>}
          </div>
          <div className="mt-1 text-[10px] leading-snug text-gray-400">{hint}</div>
        </>
      )}
    </div>
  );
};

interface Props {
  loading: boolean;
  error: string | null;
  data: BedRiskData | null;
  result: BedRiskResult | null;
  months: number;
  onMonths: (m: number) => void;
  layout: Layout;
  selSlot: string | null;
  onSelect: (slot: string | null) => void;
}

export default function BedRiskPanel({ loading, error, data, result, months, onMonths, layout, selSlot, onSelect }: Props) {
  const unit = layout.mode === 'glass' ? 'ห้อง' : 'โซน';
  const sel = selSlot && result ? result.beds.find(b => b.slotId === selSlot) : null;
  const maxRR = result ? Math.max(2, ...result.beds.map(b => b.smoothRR ?? 0), ...result.rooms.map(b => b.smoothRR ?? 0)) : 2;
  const monthMax = result ? Math.max(1, ...result.monthly.map(m => m.acq)) : 1;
  const hdMax = result ? Math.max(1, ...result.hospDay.buckets.map(b => b.n)) : 1;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented size="small" value={months} onChange={v => onMonths(Number(v))}
          options={[{ label: '6 เดือน', value: 6 }, { label: '12 เดือน', value: 12 }, { label: '24 เดือน', value: 24 }, { label: '36 เดือน', value: 36 }]} />
        {data && <span className="text-[11px] text-gray-500 tabular-nums">{data.from} – {data.to}</span>}
      </div>

      {loading && <div className="flex items-center gap-2 py-6 text-sm text-gray-500"><Spin size="small" /> กำลังดึงประวัติเตียงและผลเพาะเชื้อจาก HIS…</div>}
      {error && !loading && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}

      {result && data && !loading && (
        <>
          {/* ตัวเลขสรุป */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: n0(result.ward.acq), l: 'ได้รับเชื้อในหอ (ราย)', t: 'text-red-600' },
              { v: r1(result.ward.rate), l: 'ต่อ 1,000 วันนอนที่ยังไม่มีเชื้อ', t: 'text-gray-900' },
              { v: `${r1(result.ward.pressure, 0)}%`, l: 'วันนอนที่ผู้ป่วยมีเชื้อดื้อยา (แรงกดดันเชื้อ)', t: 'text-orange-600' },
              { v: r1(result.hospDay.median, 0), l: `วันนอนที่ได้รับเชื้อ (มัธยฐาน · IQR ${r1(result.hospDay.q1, 0)}–${r1(result.hospDay.q3, 0)})`, t: 'text-gray-900' },
            ].map(m => (
              <div key={m.l} className="rounded-lg border border-gray-200 bg-white px-3 py-2">
                <div className={`text-xl font-bold leading-tight tabular-nums ${m.t}`}>{m.v}</div>
                <div className="text-[11px] leading-snug text-gray-500">{m.l}</div>
              </div>
            ))}
          </div>

          {/* ข้อค้นพบ */}
          <section aria-label="ข้อค้นพบ">
            <h3 className="m-0 mb-1.5 text-sm font-semibold text-gray-900">ข้อค้นพบ</h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {result.findings.map((f, i) => (
                <li key={i} className={`flex gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed ${TONE[f.tone].box}`}>{TONE[f.tone].icon}<span>{f.text}</span></li>
              ))}
            </ul>
          </section>

          {/* เตียงที่เลือกในผัง */}
          {sel && (
            <section className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-950">
              <div className="flex items-center justify-between">
                <b>เตียง {sel.label}</b>
                <button type="button" className="cursor-pointer text-blue-700 underline" onClick={() => onSelect(null)}>ปิด</button>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
                <span>ผู้ป่วยเข้าเตียง {n0(sel.stays)} ครั้ง</span><span>วันนอน {n0(sel.patientDays)}</span>
                <span>ได้รับเชื้อ {sel.acq} ราย</span><span>{r1(sel.rate)}/1,000 วัน</span>
                <span>×{r1(sel.smoothRR, 2)} ของหอ (ปรับแล้ว)</span><span>แรงกดดันเชื้อ {r1(sel.pressure, 0)}%</span>
              </div>
              <div className="mt-1">เทียบส่วนที่เหลือ: {fmtRR(sel.vsRest)}</div>
              {Object.keys(sel.groups).length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(sel.groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => <Tag key={g} color={colorOfResistance(g)} className="m-0! text-[10px]!">{g} {n}</Tag>)}
                </div>
              )}
            </section>
          )}

          {/* รายห้อง */}
          <section>
            <h3 className="m-0 mb-1 text-sm font-semibold text-gray-900">ราย{unit} <span className="text-[11px] font-normal text-gray-500">(× = เทียบค่าเฉลี่ยหอ หลังปรับให้นิ่ง)</span></h3>
            <div className="flex flex-col gap-0.5">
              {result.rooms.map(u => <UnitRow key={u.key} u={{ ...u, label: u.label.replace(/\s*\(.*\)$/, '') }} max={maxRR} />)}
            </div>
          </section>

          {/* รายเตียง */}
          <section>
            <h3 className="m-0 mb-1 text-sm font-semibold text-gray-900">รายเตียง <span className="text-[11px] font-normal text-gray-500">(แตะเพื่อดูในผัง)</span></h3>
            <div className="flex flex-col gap-0.5">
              {result.beds.map(u => <UnitRow key={u.key} u={u} max={maxRR} active={selSlot === u.slotId} onClick={() => onSelect(selSlot === u.slotId ? null : u.slotId)} />)}
            </div>
            {result.outside.length > 0 && (
              <details className="mt-1.5 text-xs">
                <summary className="cursor-pointer text-gray-600">เตียงนอกผัง {result.outside.length} เตียง (เช่น เตียง 00 / เตียงเสริม)</summary>
                <div className="mt-1 flex flex-col gap-0.5">
                  {result.outside.filter(u => u.patientDays >= 10).map(u => <UnitRow key={u.key} u={u} max={maxRR} />)}
                  <div className="text-[10px] text-gray-400">ไม่แสดงเตียงที่มีวันนอนน้อยกว่า 10 วัน (มักเป็นการบันทึกย้ายข้ามหอ)</div>
                </div>
              </details>
            )}
          </section>

          {/* ปัจจัยสัมผัส */}
          <section className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-semibold text-gray-900">ปัจจัยสัมผัส</h3>
            <ExposureCard x={result.contact} hint={layout.mode === 'glass'
              ? 'นับวันนอนของผู้ป่วยที่ยังไม่มีเชื้อ ตามว่าวันนั้นห้องกระจกเดียวกันมีผู้ป่วยเชื้อดื้อยาหรือไม่ (เฉพาะเตียงในผัง)'
              : 'นับวันนอนของผู้ป่วยที่ยังไม่มีเชื้อ ตามว่าวันนั้นเตียงข้างกันมีผู้ป่วยเชื้อดื้อยาหรือไม่ (เฉพาะเตียงในผัง)'} />
            <ExposureCard x={result.priorOccupant} hint="ผู้ป่วยที่เข้าเตียงภายใน 30 วันหลังคนก่อนออก แบ่งตามว่าคนก่อนมีเชื้อดื้อยาหรือไม่ — สะท้อนการทำความสะอาดเตียง/สิ่งแวดล้อม" />
          </section>

          {/* วันนอนที่ได้รับเชื้อ + เชื้อ */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <h3 className="m-0 mb-1 text-sm font-semibold text-gray-900">วันนอนที่ได้รับเชื้อ</h3>
              {result.hospDay.buckets.map(b => (
                <div key={b.label} className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-2 text-xs">
                  <span className="text-gray-600">{b.label}</span>
                  <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-slate-500" style={{ width: `${(b.n / hdMax) * 100}%` }} /></span>
                  <span className="text-right tabular-nums text-gray-800">{b.n}</span>
                </div>
              ))}
            </div>
            <div>
              <h3 className="m-0 mb-1 text-sm font-semibold text-gray-900">เชื้อที่ได้รับ</h3>
              <div className="flex flex-wrap gap-1">
                {result.groups.map(g => <Tag key={g.group} color={colorOfResistance(g.group)} className="m-0!">{g.group} {g.n}</Tag>)}
              </div>
            </div>
          </section>

          {/* รายเดือน */}
          <section>
            <h3 className="m-0 mb-1 text-sm font-semibold text-gray-900">รายเดือน <span className="text-[11px] font-normal text-gray-500">แท่ง = ราย · ตัวเลขล่าง = แรงกดดันเชื้อ %</span></h3>
            <div className="flex h-24 items-end gap-0.5" role="img" aria-label="จำนวนผู้ป่วยที่ได้รับเชื้อรายเดือน">
              {result.monthly.map(m => (
                <Tooltip key={m.month} title={`${m.month}: ได้รับเชื้อ ${m.acq} ราย · ${r1(m.rate)}/1,000 วัน · แรงกดดันเชื้อ ${r1(m.pressure, 0)}%`}>
                  <div className="flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 self-stretch">
                    <span className="text-[9px] tabular-nums text-gray-500">{m.acq || ''}</span>
                    <span className="w-full rounded-t-sm bg-red-400" style={{ height: `${(m.acq / monthMax) * 70}%`, minHeight: m.acq ? 2 : 0 }} />
                  </div>
                </Tooltip>
              ))}
            </div>
            <div className="flex gap-0.5">
              {result.monthly.map(m => <span key={m.month} className="min-w-0 flex-1 truncate text-center text-[8px] tabular-nums text-gray-400">{m.pressure === null ? '' : Math.round(m.pressure)}</span>)}
            </div>
            <div className="flex justify-between text-[10px] text-gray-400"><span>{result.monthly[0]?.month}</span><span>{result.monthly[result.monthly.length - 1]?.month}</span></div>
          </section>

          {/* วิธีคิด */}
          <details className="rounded-lg bg-slate-100 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            <summary className="flex cursor-pointer items-center gap-1 font-semibold"><PiFlaskBold aria-hidden /> วิธีคิดและข้อจำกัด</summary>
            <ul className="m-0 mt-1 list-disc space-y-0.5 pl-4">
              <li>ไทม์ไลน์เตียงจากประวัติย้ายเตียงใน HIS (iptbedmove) เตียงของแต่ละวัน = เตียงล่าสุดของวันนั้น</li>
              <li>ได้รับเชื้อในหอ = ผลเพาะเชื้อดื้อยาครั้งแรกของการนอน เก็บวันนอนที่ 4 ขึ้นไป และไม่เคยมีผลภายใน 365 วันก่อนรับเข้า (นิยาม NHSN LabID) · เก็บวันที่ย้ายเตียงหรือวันถัดไป นับเป็นของเตียงก่อนย้าย</li>
              <li>อัตรา = ราย ÷ วันนอนที่ผู้ป่วยยังไม่มีเชื้อ × 1,000 · &quot;×&quot; = อัตราหลังปรับให้นิ่ง (empirical Bayes) ÷ อัตราหอ — เตียงที่ใช้น้อยจึงไม่ดูสูงเกินจริง</li>
              <li>* มีนัยสำคัญ = ช่วงความเชื่อมั่น 95% ของอัตราส่วนเทียบส่วนที่เหลือของหอไม่คร่อม 1</li>
              <li>ไม่มีการเพาะเชื้อคัดกรองทุกราย ผู้ป่วยที่ไม่ได้ส่งเพาะเชื้อจะดูเหมือนไม่มีเชื้อ · ผลเป็นความสัมพันธ์ ไม่ใช่การพิสูจน์ว่าติดจากเตียงนั้น</li>
              <li>คุณภาพข้อมูล: ไม่ระบุเตียง {n0(result.quality.daysNoBed)} วัน · เตียงนอกผัง {n0(result.quality.daysOutside)} วัน จาก {n0(result.quality.totalDays)} · ห่วงโซ่ย้ายเตียงขาด {n0(result.quality.chainBreaks)} จุด · ได้รับเชื้อตอนอยู่หออื่น {n0(result.quality.hoOtherWard)} ราย (ไม่นับ)</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
