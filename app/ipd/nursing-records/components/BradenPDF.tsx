import React from 'react';
import { Document, Page, View, StyleSheet, Font, Svg, Polygon, type Styles } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';
import {
  BRADEN_KEYS, bradenItems, RISK_FACTORS, isRiskFactor, carePlanItems, ivLine, ALERTS, ALERT_ORDER,
  RISK_LABEL, getRiskLevel, MIN_SCORE, MAX_SCORE, type Risk, reassessText, piStageLabel, patientTypeLabel, PI_STAGES, thDate,
  type AlertLevel, type BradenKey,
} from './bradenData';

/**
 * ใบประเมินความเสี่ยงแผลกดทับ (Braden Scale) และแผนการพยาบาลเฝ้าระวัง — 1 ใบต่อการประเมิน 1 ครั้ง · 1 หน้าเสมอ
 *
 * หัวกระดาษ แถบผู้ป่วย แถบชื่อฟอร์ม ท้ายกระดาษ = ชุดเดียวกับสรุปเวชระเบียน (lib/pdfFormHeader) · ขนาดตัวอักษรตามสรุปเวชระเบียน
 * เนื้อหาตามแบบฟอร์ม PI ของโรงพยาบาล
 */

Font.register({
  family: 'Sarabun',
  fonts: [
    { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
    { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
    { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
  ],
});
/*
 * ภาษาไทยไม่มีช่องว่างระหว่างคำ react-pdf จึงตัดบรรทัดไม่ได้ ข้อความยาวล้นช่องตาราง
 * แยกคำด้วย Intl.Segmenter แล้วคั่นด้วยสตริงว่าง = จุดตัดบรรทัดที่ไม่เติมขีด (-) ท้ายบรรทัด
 * (callback เป็นค่ารวมของ react-pdf — ตั้งซ้ำทุกครั้งที่สร้างเอกสาร ให้ใบนี้ใช้ตัวนี้เสมอ)
 */
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const thaiBreaks = (word: string) => (seg && /[฀-๿]/.test(word)
  ? [...seg.segment(word)].flatMap(x => [x.segment, '']).slice(0, -1)
  : [word]);
Font.registerHyphenationCallback(thaiBreaks);

export interface BradenPrintRecord {
  id: number;
  record_datetime: string;
  shift?: string;
  total_score: number;
  interventions?: string | null;
  nurse_name?: string | null;
  patient_type?: string | null;
  pi_found?: boolean;
  pi_stage?: string | null;
  pi_location?: string | null;
  risk_other?: string | null;
  alert_level?: string | null;
  sensory_perception: number; moisture: number; activity: number; mobility: number; nutrition: number; friction_shear: number;
}

/** สีชุดเดียวกับสรุปเวชระเบียน */
const C = { brand: '#0b6b37', brandDark: '#143d26', brandLight: '#eefaf2', muted: '#5f6b66', line: '#cfdad3' };
const LINE = '#b9c4be';
const SHADE = '#e3f3e8';

/* ขนาดตัวอักษรตามสรุปเวชระเบียน: เนื้อหา 8 · หัวข้อ 10 · ชื่อฟอร์ม 10.5 · ป้าย/แถบผู้ป่วย 7.5 · ตารางเล็ก 7 · ท้ายกระดาษ 6.5 */
const s = StyleSheet.create({
  page: { fontFamily: 'Sarabun', fontSize: 8, lineHeight: 1.4, paddingTop: HEADER_H, paddingBottom: 42, paddingHorizontal: 28, color: '#1f2a24' },
  /* ข้อมูลการประเมิน (ใต้หัวกระดาษ) */
  info: { flexDirection: 'row', flexWrap: 'wrap', marginTop: -4 },
  /* หัวข้อ — subHeader ของสรุปเวชระเบียน */
  secHead: { flexDirection: 'row', alignItems: 'baseline', fontSize: 10, fontWeight: 'bold', marginTop: 6, marginBottom: 3, backgroundColor: '#e9ecef', paddingVertical: 1.5, paddingHorizontal: 3 },
  secSub: { fontSize: 7, fontWeight: 'normal', color: C.muted, marginLeft: 6 },
  /* ตาราง */
  table: { borderWidth: 0.8, borderBottomWidth: 0, borderColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 0.8, borderColor: LINE },
  th: { fontSize: 7.5, fontWeight: 'bold', textAlign: 'center', paddingVertical: 1, backgroundColor: '#f3f5f4', borderRightWidth: 0.8, borderColor: LINE },
  td: { paddingVertical: 1.5, paddingHorizontal: 3, borderRightWidth: 0.8, borderColor: LINE, justifyContent: 'flex-start' },
  cellBox: { flexGrow: 0, flexShrink: 0 },
  /* ข้อความที่ตัดหลายบรรทัดต้องระบุ fontSize เอง — ถ้ารับต่อจาก Page react-pdf วัดบรรทัดด้วยขนาดตั้งต้น (ใหญ่กว่า) บรรทัดจึงห่าง */
  opt: { fontSize: 7, lineHeight: 1.2 },
  lab: { fontSize: 7, color: C.muted },
  /* กล่องเลือก */
  boxRow: { flexDirection: 'row', alignItems: 'flex-start' },
  box: { width: 7.5, height: 7.5, borderWidth: 0.8, borderColor: '#333', marginRight: 4, marginTop: 2.5, alignItems: 'center', justifyContent: 'center' },
  boxOn: { width: 4.5, height: 4.5, backgroundColor: '#1f2a24' },
});

const COLS = { dom: 86, opt: 105, pt: 33 };

function Box({ on, children, style }: { on: boolean; children: React.ReactNode; style?: Styles[string] }) {
  return (
    <View style={[s.boxRow, style ?? {}]}>
      <View style={s.box}>{on && <View style={s.boxOn} />}</View>
      <Text style={{ flex: 1, fontSize: 8 }}>{children}</Text>
    </View>
  );
}
/** สีช่องคะแนนตามระดับ — ชุดเดียวกับแถบบนหน้าบันทึก (red-500 · orange-400 · amber-300 · yellow-200 · emerald-400) */
const BAR_HEX: Record<Risk, string> = { very_high: '#ef4444', high: '#fb923c', moderate: '#fcd34d', mild: '#fef08a', no_risk: '#34d399' };
const BAR_TICKS = [6, 9, 12, 14, 18, 23];
/** สีตัวเลขคะแนน (text-*-700 ของหน้าบันทึก) */
const BAR_TEXT: Record<Risk, string> = { very_high: '#b91c1c', high: '#c2410c', moderate: '#b45309', mild: '#a16207', no_risk: '#047857' };
/** แถบคะแนน 6–23 หนึ่งช่องต่อหนึ่งคะแนน สีตามระดับ ลูกศรชี้คะแนนนี้ ช่องอื่นจางลง (แบบเดียวกับหน้าบันทึก) */
function ScoreBar({ score }: { score: number }) {
  const scale = Array.from({ length: MAX_SCORE - MIN_SCORE + 1 }, (_, i) => MIN_SCORE + i);
  return (
    <View style={{ flexDirection: 'row' }}>
      {scale.map(n => (
        <View key={n} style={{ flex: 1, marginRight: n === MAX_SCORE ? 0 : 0.8, alignItems: 'center' }}>
          <View style={{ height: 5, justifyContent: 'flex-end' }}>
            {n === score && <Svg width={6} height={4.5} viewBox="0 0 6 4.5"><Polygon points="0,0 6,0 3,4.5" fill="#374151" /></Svg>}
          </View>
          <View style={{
            alignSelf: 'stretch', height: 5, marginTop: 1, backgroundColor: BAR_HEX[getRiskLevel(n)], opacity: n === score ? 1 : 0.6,
            borderTopLeftRadius: n === MIN_SCORE ? 2.5 : 0, borderBottomLeftRadius: n === MIN_SCORE ? 2.5 : 0,
            borderTopRightRadius: n === MAX_SCORE ? 2.5 : 0, borderBottomRightRadius: n === MAX_SCORE ? 2.5 : 0,
          }} />
          <Text style={{ fontSize: 6.5, color: C.muted, height: 9, lineHeight: 1.3 }}>{BAR_TICKS.includes(n) ? String(n) : ''}</Text>
        </View>
      ))}
    </View>
  );
}
function SecHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <View style={s.secHead}>
      <Text>{n}. {title}</Text>
      {sub && <Text style={s.secSub}>{sub}</Text>}
    </View>
  );
}
const info = (label: string, value: string) => (
  <Text style={{ marginRight: 14, fontSize: 8 }}><Text style={{ color: C.muted }}>{label}: </Text><Text style={{ fontWeight: 'bold' }}>{value || '-'}</Text></Text>
);

/** หน้าใบพิมพ์ 1 หน้า — ใช้ทั้งในใบพิมพ์เดี่ยว (BradenPDF) และในสรุปเวชระเบียน (section = เลขหัวข้อหน้าชื่อฟอร์ม · หัวกระดาษใช้ชื่อสรุปเวชระเบียนเหมือนหน้าอื่นในเล่ม) */
export function BradenPage({ rec, patient, followUps, section }: {
  rec: BradenPrintRecord; patient: PatientData;
  /** การประเมินครั้งถัดไปของ AN เดียวกัน (เติมในตารางติดตาม 2 แถว) */
  followUps: BradenPrintRecord[];
  section?: string;
}) {
  Font.registerHyphenationCallback(thaiBreaks);
  const total = rec.total_score;
  const risk = getRiskLevel(total);
  const alert = (ALERT_ORDER.includes(rec.alert_level as AlertLevel) ? rec.alert_level : 'GREEN') as AlertLevel;
  const plan = carePlanItems(total, !!rec.pi_found);
  const done = new Set((rec.interventions ?? '').split('\n').map(ivLine).filter(Boolean));
  const items = [...plan, ...[...done].filter(l => !plan.includes(l))];
  const half = Math.ceil(items.length / 2);
  const stage = PI_STAGES.find(x => x.value === rec.pi_stage);
  const rows = [followUps[0] ?? null, followUps[1] ?? null];

  return (
    <>
      {/* wrap={false} = หน้าเดียวเสมอ ไม่ล้นไปหน้าใหม่ */}
      <Page size="A4" style={s.page} wrap={false}>
        <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}แบบประเมินความเสี่ยงแผลกดทับและแผนการพยาบาลเฝ้าระวัง (Braden Scale)`}
          {...(section ? {} : { docTitle: "บันทึกทางการพยาบาล", docTitleEn: "IPD NURSING RECORD" })} />
        <FormFooter />
        <View style={s.info}>
          {info('วันเวลาที่ประเมิน', `${thDate(rec.record_datetime, true)}${rec.shift ? ` (เวร${rec.shift})` : ''}`)}
          {info('ประเภทผู้ป่วย', patientTypeLabel(rec.patient_type))}
          {info('พยาบาลผู้ประเมิน', rec.nurse_name ?? '')}
        </View>

        {/* 1. Braden */}
        <SecHead n={1} title="ประเมินความเสี่ยงด้วย Braden Scale" sub="(แรเงา = ระดับที่ประเมินได้)" />
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { width: COLS.dom }]}>ด้านที่ประเมิน</Text>
            {[1, 2, 3, 4].map(n => <Text key={n} style={[s.th, { width: COLS.opt }]}>{n}</Text>)}
            <Text style={[s.th, { flexGrow: 1, borderRightWidth: 0 }]}>คะแนน</Text>
          </View>
          {BRADEN_KEYS.map((k: BradenKey) => {
            const it = bradenItems[k];
            const v = rec[k];
            return (
              <View key={k} style={s.tr}>
                <View style={[s.td, { width: COLS.dom, justifyContent: 'flex-start' }]}>
                  <View style={s.cellBox}>
                    <Text style={{ fontSize: 8, fontWeight: 'bold', lineHeight: 1.2 }}>{it.label}</Text>
                    <Text style={[s.lab, { lineHeight: 1.2 }]}>{it.en}</Text>
                  </View>
                </View>
                {[1, 2, 3, 4].map(n => {
                  const o = it.options.find(x => x.value === n);
                  const on = v === n;
                  return (
                    <View key={n} style={[s.td, { width: COLS.opt }, on ? { backgroundColor: SHADE } : {}, !o ? { backgroundColor: '#f3f3f3' } : {}]}>
                      {o ? (
                        <View style={s.cellBox}>
                          <Text style={[s.opt, { fontWeight: 'bold' }, on ? { color: C.brandDark } : {}]}>{n} {o.title}</Text>
                          <Text style={[s.opt, on ? { fontWeight: 'bold', color: C.brandDark } : { color: '#333' }]}>{o.desc}</Text>
                        </View>
                      ) : <Text style={{ textAlign: 'center', color: '#999' }}>—</Text>}
                    </View>
                  );
                })}
                <View style={[s.td, { flexGrow: 1, borderRightWidth: 0, alignItems: 'center' }]}>
                  <Text style={{ fontSize: 10, fontWeight: 'bold' }}>{v}</Text>
                </View>
              </View>
            );
          })}
          {/* สรุป */}
          <View style={s.tr}>
            <View style={[s.td, { width: COLS.dom + COLS.opt, flexDirection: 'row', alignItems: 'center' }]}>
              <View style={{ width: 58, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold', lineHeight: 1.1, color: BAR_TEXT[risk] }}>{total}</Text>
                <Text style={[s.lab, { lineHeight: 1.2 }]}>คะแนน / 23</Text>
                <Text style={{ fontSize: 7.5, fontWeight: 'bold', lineHeight: 1.2 }}>{RISK_LABEL[risk]}</Text>
              </View>
              <View style={{ flexGrow: 1, flexBasis: 0, paddingLeft: 4 }}>
                <ScoreBar score={total} />
              </View>
            </View>
            <View style={[s.td, { width: COLS.opt, backgroundColor: ALERTS[alert].soft }]}>
              <Text style={s.lab}>ระดับ Alert</Text>
              <Text style={{ fontSize: 10, fontWeight: 'bold', color: ALERTS[alert].hex }}>{ALERTS[alert].name} ({ALERTS[alert].meaning})</Text>
            </View>
            <View style={[s.td, { flexGrow: 1, flexBasis: 0, borderRightWidth: 0 }]}>
              <View style={s.cellBox}>
                <Text style={s.lab}>การประเมินซ้ำ (ตามเกณฑ์หัวข้อ 4)</Text>
                <Text style={{ fontSize: 8, fontWeight: 'bold', lineHeight: 1.25 }}>{reassessText(alert)}</Text>
              </View>
            </View>
          </View>
          <View style={[s.tr, { paddingVertical: 1.5, paddingHorizontal: 3 }]}>
            <Text style={{ fontSize: 8 }}>
              <Text style={{ fontWeight: 'bold' }}>แผลกดทับ: </Text>
              {rec.pi_found
                ? `พบ · ${stage ? `${stage.label} — ${stage.desc}` : piStageLabel(rec.pi_stage)}${rec.pi_location ? ` · ตำแหน่ง ${rec.pi_location}` : ''}`
                : 'ไม่พบ'}
            </Text>
          </View>
        </View>

        {/* 2. ปัจจัยเสี่ยง */}
        <SecHead n={2} title="ปัจจัยเสี่ยงที่พบ" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 3 }}>
          {RISK_FACTORS.map(f => (
            <Box key={f.key} on={isRiskFactor(f.key, rec[f.key])} style={{ width: '50%' }}>{f.label}</Box>
          ))}
          <Box on={!!rec.risk_other} style={{ width: '100%' }}>อื่นๆ (จากการประเมินทางการพยาบาล): {rec.risk_other || '.......................................................................................'}</Box>
        </View>

        {/* 3. แผนการพยาบาล — 2 คอลัมน์ */}
        <SecHead n={3} title="แผนการพยาบาลเฝ้าระวังและป้องกันแผลกดทับ" sub="(กล่องทึบ = ปฏิบัติแล้ว)" />
        <View style={{ flexDirection: 'row', paddingHorizontal: 3 }}>
          {[items.slice(0, half), items.slice(half)].map((col, ci) => (
            <View key={ci} style={{ width: '50%', paddingRight: ci === 0 ? 8 : 0 }}>
              {col.map(item => <Box key={item} on={done.has(item)}>{item}</Box>)}
            </View>
          ))}
        </View>

        {/* 4. เกณฑ์ประเมินซ้ำ + ติดตาม */}
        <SecHead n={4} title="เกณฑ์การประเมินซ้ำและบันทึกการติดตาม" sub="(แรเงา = ระดับของผู้ป่วยรายนี้)" />
        <View style={[s.table, { flexDirection: 'row', borderBottomWidth: 0.8 }]}>
          {ALERT_ORDER.map((a, i) => (
            <View key={a} style={[s.td, { flex: 1 }, i === 4 ? { borderRightWidth: 0 } : {}, a === alert ? { backgroundColor: ALERTS[a].soft } : {}]}>
              <View style={s.cellBox}>
                <Text style={{ fontSize: 8, fontWeight: 'bold', color: ALERTS[a].hex, lineHeight: 1.2 }}>{ALERTS[a].name} · {ALERTS[a].reassess}</Text>
                <Text style={[s.opt, { color: '#333' }]}>{ALERTS[a].criteria}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={[s.table, { marginTop: 3 }]}>
          <View style={s.tr}>
            <Text style={[s.th, { width: 92 }]}>วัน/เวลา</Text>
            <Text style={[s.th, { width: 40 }]}>Braden</Text>
            <Text style={[s.th, { width: 48 }]}>Alert</Text>
            <Text style={[s.th, { flexGrow: 1, flexBasis: 0 }]}>สภาพผิวหนัง / จุดกดทับ · การเปลี่ยนแปลง / ปรับแผน</Text>
            <Text style={[s.th, { width: 110, borderRightWidth: 0 }]}>ผู้ประเมิน</Text>
          </View>
          {rows.map((r, i) => {
            const a = r ? ((r.alert_level ?? 'GREEN') as AlertLevel) : null;
            return (
              <View key={r?.id ?? `blank${i}`} style={[s.tr, { minHeight: 14 }]}>
                <Text style={[s.td, { width: 92 }]}>{r ? thDate(r.record_datetime, true) : ''}</Text>
                <Text style={[s.td, { width: 40, textAlign: 'center', fontWeight: 'bold' }]}>{r ? r.total_score : ''}</Text>
                <Text style={[s.td, { width: 48, color: a ? ALERTS[a].hex : undefined }]}>{a ? ALERTS[a].name : ''}</Text>
                <Text style={[s.td, { flexGrow: 1, flexBasis: 0 }]}>{r?.pi_found ? `แผล ${piStageLabel(r.pi_stage)}${r.pi_location ? ` ${r.pi_location}` : ''}` : ''}</Text>
                <Text style={[s.td, { width: 110, borderRightWidth: 0 }]}>{r?.nurse_name ?? ''}</Text>
              </View>
            );
          })}
        </View>

        {/* 5. ผลลัพธ์ */}
        <SecHead n={5} title="ผลลัพธ์การพยาบาล" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 3 }}>
          <Box on={false} style={{ width: '22%' }}>ผิวหนังคงสภาพปกติ</Box>
          <Box on={false} style={{ width: '22%' }}>ไม่เกิดแผลกดทับใหม่</Box>
          <Box on={false} style={{ width: '56%' }}>พบแผลกดทับใหม่ ระดับ ....... ตำแหน่ง ..............................</Box>
          <Box on={false} style={{ width: '100%' }}>ส่งต่อ/ติดตาม COC หรือทีมที่เกี่ยวข้อง</Box>
        </View>

        {/* ลงนาม */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
          <View style={{ width: '48%', alignItems: 'center' }}>
            <Text style={{ fontSize: 8 }}>ลงชื่อ ............................................ พยาบาลผู้ประเมิน</Text>
            <Text style={{ fontSize: 8 }}>( {rec.nurse_name || '............................................'} )</Text>
            <Text style={{ fontSize: 8 }}>วันที่ {thDate(rec.record_datetime, true)}</Text>
          </View>
          <View style={{ width: '48%', alignItems: 'center' }}>
            <Text style={{ fontSize: 8 }}>ลงชื่อ ............................................ ผู้ตรวจสอบ</Text>
            <Text style={{ fontSize: 8 }}>( ............................................ )</Text>
            <Text style={{ fontSize: 8 }}>หัวหน้าหอผู้ป่วย / ผู้ได้รับมอบหมาย · วันที่ ......../......../..........</Text>
          </View>
        </View>

      </Page>
    </>
  );
}

export default function BradenPDF({ printedBy, ...props }: {
  rec: BradenPrintRecord; patient: PatientData; followUps: BradenPrintRecord[]; printedBy: string;
}) {
  return (
    <Document title={`แบบประเมินความเสี่ยงแผลกดทับ HN ${props.patient.hn}`} author={printedBy}>
      <BradenPage {...props} />
    </Document>
  );
}
