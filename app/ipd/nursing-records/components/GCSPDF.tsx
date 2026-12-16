import React from 'react';
import { Document, Page, View, StyleSheet, Font, Svg, Polygon, Circle, type Styles } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';
import { GCS_KEYS, GCS_SCALE, getGCSLevel, GCS_LEVEL_LABEL, REACTION_EN, REACTION_TH, pupilText, type GcsLevel } from './gcsData';
import { thDate } from './bradenData';

/**
 * ใบประเมินระดับความรู้สึกตัว (Glasgow Coma Scale) — 1 ใบต่อการประเมิน 1 ครั้ง · 1 หน้าเสมอ
 * หัวกระดาษ แถบผู้ป่วย ท้ายกระดาษ และขนาดตัวอักษร = ชุดเดียวกับใบประเมิน Braden (lib/pdfFormHeader)
 */

Font.register({
  family: 'Sarabun',
  fonts: [
    { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
    { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
    { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
  ],
});
/* ภาษาไทยไม่มีช่องว่างระหว่างคำ: แยกคำด้วย Intl.Segmenter ให้ react-pdf ตัดบรรทัดได้ (แบบเดียวกับใบ Braden) */
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const thaiBreaks = (word: string) => (seg && /[฀-๿]/.test(word)
  ? [...seg.segment(word)].flatMap(x => [x.segment, '']).slice(0, -1)
  : [word]);
Font.registerHyphenationCallback(thaiBreaks);

export interface GCSPrintRecord {
  id: number;
  record_datetime: string;
  shift?: string;
  eye_opening: number;
  verbal_response: number;
  motor_response: number;
  total_score: number;
  pupil_left?: string | null;
  pupil_right?: string | null;
  pupil_reaction_left?: string | null;
  pupil_reaction_right?: string | null;
  additional_notes?: string | null;
  nurse_name?: string | null;
}

const C = { brandDark: '#143d26', muted: '#5f6b66' };
const LINE = '#b9c4be';
const SHADE = '#e3f3e8';

const s = StyleSheet.create({
  page: { fontFamily: 'Sarabun', fontSize: 8, lineHeight: 1.4, paddingTop: HEADER_H, paddingBottom: 42, paddingHorizontal: 28, color: '#1f2a24' },
  info: { flexDirection: 'row', flexWrap: 'wrap', marginTop: -4 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', fontSize: 10, fontWeight: 'bold', marginTop: 6, marginBottom: 3, backgroundColor: '#e9ecef', paddingVertical: 1.5, paddingHorizontal: 3 },
  secSub: { fontSize: 7, fontWeight: 'normal', color: C.muted, marginLeft: 6 },
  table: { borderWidth: 0.8, borderBottomWidth: 0, borderColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 0.8, borderColor: LINE },
  th: { fontSize: 7.5, fontWeight: 'bold', textAlign: 'center', paddingVertical: 1, backgroundColor: '#f3f5f4', borderRightWidth: 0.8, borderColor: LINE },
  td: { paddingVertical: 1.5, paddingHorizontal: 3, borderRightWidth: 0.8, borderColor: LINE, justifyContent: 'flex-start' },
  cellBox: { flexGrow: 0, flexShrink: 0 },
  opt: { fontSize: 7, lineHeight: 1.2 },
  lab: { fontSize: 7, color: C.muted },
  boxRow: { flexDirection: 'row', alignItems: 'flex-start' },
  box: { width: 7.5, height: 7.5, borderWidth: 0.8, borderColor: '#333', marginRight: 4, marginTop: 2.5, alignItems: 'center', justifyContent: 'center' },
  boxOn: { width: 4.5, height: 4.5, backgroundColor: '#1f2a24' },
});

function Box({ on, children, style }: { on: boolean; children: React.ReactNode; style?: Styles[string] }) {
  return (
    <View style={[s.boxRow, style ?? {}]}>
      <View style={s.box}>{on && <View style={s.boxOn} />}</View>
      <Text style={{ flex: 1, fontSize: 8 }}>{children}</Text>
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

/** สีตามระดับ — ชุดเดียวกับแถบบนหน้าบันทึก */
const BAR_HEX: Record<GcsLevel, string> = { coma_deep: '#ef4444', severe: '#f87171', moderate: '#fdba74', mild: '#34d399' };
const LEVEL_TEXT: Record<GcsLevel, string> = { coma_deep: '#b91c1c', severe: '#b91c1c', moderate: '#c2410c', mild: '#047857' };
const LEVEL_SOFT: Record<GcsLevel, string> = { coma_deep: '#fee2e2', severe: '#fee2e2', moderate: '#ffedd5', mild: '#d1fae5' };
const BAR_TICKS = [3, 8, 12, 15];

/** แถบคะแนน 3–15 หนึ่งช่องต่อหนึ่งคะแนน ลูกศรชี้คะแนนนี้ */
function ScoreBar({ score }: { score: number }) {
  const scale = Array.from({ length: 13 }, (_, i) => 3 + i);
  return (
    <View style={{ flexDirection: 'row' }}>
      {scale.map(n => (
        <View key={n} style={{ flex: 1, marginRight: n === 15 ? 0 : 0.8, alignItems: 'center' }}>
          <View style={{ height: 5, justifyContent: 'flex-end' }}>
            {n === score && <Svg width={6} height={4.5} viewBox="0 0 6 4.5"><Polygon points="0,0 6,0 3,4.5" fill="#374151" /></Svg>}
          </View>
          <View style={{
            alignSelf: 'stretch', height: 5, marginTop: 1, backgroundColor: BAR_HEX[getGCSLevel(n)], opacity: n === score ? 1 : 0.6,
            borderTopLeftRadius: n === 3 ? 2.5 : 0, borderBottomLeftRadius: n === 3 ? 2.5 : 0,
            borderTopRightRadius: n === 15 ? 2.5 : 0, borderBottomRightRadius: n === 15 ? 2.5 : 0,
          }} />
          <Text style={{ fontSize: 6.5, color: C.muted, height: 9, lineHeight: 1.3 }}>{BAR_TICKS.includes(n) ? String(n) : ''}</Text>
        </View>
      ))}
    </View>
  );
}

/** มาตรวัดรูม่านตา 1–8 mm (วงกลมขนาดตามจริงโดยประมาณ) + Pinpoint · ทึบ = ขนาดที่ประเมินได้ */
const PUPIL_MM = [1, 2, 3, 4, 5, 6, 7, 8];
function PupilGauge({ size }: { size?: string | null }) {
  const pin = size === 'Pinpoint';
  const mm = size && !pin ? Number(size.replace(' mm', '')) : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      {PUPIL_MM.map(n => {
        const d = 3 + n * 1.55;
        const on = mm === n;
        return (
          <View key={n} style={{ width: 17, alignItems: 'center' }}>
            <Svg width={d + 1} height={d + 1} viewBox={`0 0 ${d + 1} ${d + 1}`}>
              <Circle cx={(d + 1) / 2} cy={(d + 1) / 2} r={d / 2} fill={on ? '#1f2a24' : '#ffffff'} stroke={on ? '#1f2a24' : '#9ca3af'} strokeWidth={0.7} />
            </Svg>
            <Text style={{ fontSize: 6.5, color: on ? '#1f2a24' : C.muted, fontWeight: on ? 'bold' : 'normal', lineHeight: 1.3 }}>{n}</Text>
          </View>
        );
      })}
      <View style={{ width: 17, alignItems: 'center' }}>
        <Svg width={4} height={4} viewBox="0 0 4 4"><Circle cx={2} cy={2} r={1.2} fill={pin ? '#1f2a24' : '#9ca3af'} /></Svg>
        <Text style={{ fontSize: 6.5, color: pin ? '#1f2a24' : C.muted, fontWeight: pin ? 'bold' : 'normal', lineHeight: 1.3 }}>P</Text>
      </View>
    </View>
  );
}

const FOLLOW_ROWS = 8;

/** หน้าใบพิมพ์ 1 หน้า — ใช้ทั้งในใบพิมพ์เดี่ยว (GCSPDF) และในสรุปเวชระเบียน (section = เลขหัวข้อหน้าชื่อฟอร์ม · หัวกระดาษใช้ชื่อสรุปเวชระเบียนเหมือนหน้าอื่นในเล่ม) */
export function GCSPage({ rec, patient, followUps, section }: {
  rec: GCSPrintRecord; patient: PatientData;
  /** การประเมินครั้งถัดไปของ AN เดียวกัน (เติมในตารางติดตาม) */
  followUps: GCSPrintRecord[];
  section?: string;
}) {
  Font.registerHyphenationCallback(thaiBreaks);
  const total = rec.total_score;
  const level = getGCSLevel(total);
  const rows: (GCSPrintRecord | null)[] = [rec, ...followUps].slice(0, FOLLOW_ROWS);
  while (rows.length < FOLLOW_ROWS) rows.push(null);
  const fixedPupil = rec.pupil_reaction_left === 'fixed' || rec.pupil_reaction_right === 'fixed';

  return (
    <>
      <Page size="A4" style={s.page} wrap={false}>
        <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}แบบประเมินระดับความรู้สึกตัว (Glasgow Coma Scale)`}
          {...(section ? {} : { docTitle: "บันทึกทางการพยาบาล", docTitleEn: "IPD NURSING RECORD" })} />
        <FormFooter />
        <View style={s.info}>
          {info('วันเวลาที่ประเมิน', `${thDate(rec.record_datetime, true)}${rec.shift ? ` (เวร${rec.shift})` : ''}`)}
          {info('พยาบาลผู้ประเมิน', rec.nurse_name ?? '')}
        </View>

        {/* 1. GCS */}
        <SecHead n={1} title="Glasgow Coma Scale" sub="(แรเงา = ระดับที่ประเมินได้)" />
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { width: 78 }]}>ด้านที่ประเมิน</Text>
            {[6, 5, 4, 3, 2, 1].map(n => <Text key={n} style={[s.th, { flex: 1 }]}>{n}</Text>)}
            <Text style={[s.th, { width: 34, borderRightWidth: 0 }]}>คะแนน</Text>
          </View>
          {GCS_KEYS.map(k => {
            const it = GCS_SCALE[k];
            const v = rec[k];
            return (
              <View key={k} style={s.tr}>
                <View style={[s.td, { width: 78 }]}>
                  <View style={s.cellBox}>
                    <Text style={{ fontSize: 8, fontWeight: 'bold', lineHeight: 1.2 }}>{it.letter} · {it.label}</Text>
                    <Text style={[s.lab, { lineHeight: 1.2 }]}>{it.en}</Text>
                  </View>
                </View>
                {[6, 5, 4, 3, 2, 1].map(n => {
                  const o = it.options.find(x => x.value === n);
                  const on = v === n;
                  return (
                    <View key={n} style={[s.td, { flex: 1 }, on ? { backgroundColor: SHADE } : {}, !o ? { backgroundColor: '#f3f3f3' } : {}]}>
                      {o ? (
                        <View style={s.cellBox}>
                          <Text style={[s.opt, { fontWeight: 'bold' }, on ? { color: C.brandDark } : {}]}>{o.label}</Text>
                          <Text style={[s.opt, on ? { fontWeight: 'bold', color: C.brandDark } : { color: '#555' }]}>{o.sub}</Text>
                        </View>
                      ) : <Text style={{ textAlign: 'center', color: '#999' }}>—</Text>}
                    </View>
                  );
                })}
                <View style={[s.td, { width: 34, borderRightWidth: 0, alignItems: 'center' }]}>
                  <Text style={{ fontSize: 10, fontWeight: 'bold' }}>{it.letter}{v}</Text>
                </View>
              </View>
            );
          })}
          {/* สรุป */}
          <View style={s.tr}>
            <View style={[s.td, { flexGrow: 1, flexBasis: 0, flexDirection: 'row', alignItems: 'center', borderRightWidth: 0 }]}>
              <View style={{ width: 92, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold', lineHeight: 1.1, color: LEVEL_TEXT[level] }}>{total}</Text>
                <Text style={[s.lab, { lineHeight: 1.2 }]}>E{rec.eye_opening}V{rec.verbal_response}M{rec.motor_response} · คะแนนเต็ม 15</Text>
                <Text style={{ fontSize: 7.5, fontWeight: 'bold', lineHeight: 1.2 }}>{GCS_LEVEL_LABEL[level]}</Text>
              </View>
              <View style={{ flexGrow: 1, flexBasis: 0, paddingLeft: 6 }}>
                <ScoreBar score={total} />
              </View>
            </View>
          </View>
        </View>

        {/* 2. เกณฑ์แปลผล */}
        <SecHead n={2} title="การแปลผล" sub="(แรเงา = ระดับของผู้ป่วยครั้งนี้)" />
        <View style={[s.table, { flexDirection: 'row', borderBottomWidth: 0.8 }]}>
          {(['mild', 'moderate', 'severe'] as GcsLevel[]).map((l, i) => {
            const on = l === level || (l === 'severe' && level === 'coma_deep');
            return (
              <View key={l} style={[s.td, { flex: 1 }, i === 2 ? { borderRightWidth: 0 } : {}, on ? { backgroundColor: LEVEL_SOFT[l] } : {}]}>
                <Text style={{ fontSize: 8, fontWeight: 'bold', color: LEVEL_TEXT[l] }}>{GCS_LEVEL_LABEL[l]}</Text>
                <Text style={[s.opt, { color: '#333' }]}>
                  {l === 'mild' ? 'ความรู้สึกตัวดี–บกพร่องเล็กน้อย' : l === 'moderate' ? 'ความรู้สึกตัวบกพร่องปานกลาง' : 'ความรู้สึกตัวบกพร่องรุนแรง (≤ 8 · 3 = Deep coma)'}
                </Text>
              </View>
            );
          })}
        </View>

        {/* 3. รูม่านตา */}
        <SecHead n={3} title="รูม่านตา (Pupils)" sub="(วงทึบ = ขนาดที่ประเมินได้ หน่วย mm · P = Pinpoint)" />
        <View style={{ flexDirection: 'row' }}>
          {(['left', 'right'] as const).map((side, i) => {
            const size = side === 'left' ? rec.pupil_left : rec.pupil_right;
            const react = side === 'left' ? rec.pupil_reaction_left : rec.pupil_reaction_right;
            return (
              <View key={side} style={{ width: '50%', paddingRight: i === 0 ? 6 : 0, paddingLeft: i === 1 ? 6 : 0 }}>
                <View style={{ borderWidth: 0.8, borderColor: LINE, padding: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                    <Text style={{ fontSize: 8, fontWeight: 'bold' }}>{side === 'left' ? 'ซ้าย (L)' : 'ขวา (R)'}</Text>
                    <Text style={{ fontSize: 8, fontWeight: 'bold', color: react === 'fixed' ? '#b91c1c' : '#1f2a24' }}>{pupilText(size, react)}</Text>
                  </View>
                  <PupilGauge size={size} />
                  <View style={{ flexDirection: 'row', marginTop: 3 }}>
                    {['brisk', 'sluggish', 'fixed'].map(r => (
                      <Box key={r} on={react === r} style={{ width: '33%' }}>{REACTION_TH[r]} ({REACTION_EN[r]})</Box>
                    ))}
                  </View>
                </View>
              </View>
            );
          })}
        </View>
        {fixedPupil && <Text style={{ fontSize: 7.5, color: '#b91c1c', marginTop: 2 }}>* มีรูม่านตาไม่หดต่อแสง (Fixed)</Text>}

        {/* 4. บันทึกเพิ่มเติม */}
        <SecHead n={4} title="บันทึกเพิ่มเติม / การพยาบาล" />
        <View style={{ borderWidth: 0.8, borderColor: LINE, minHeight: 34, padding: 4 }}>
          <Text style={{ fontSize: 8 }}>{rec.additional_notes || ''}</Text>
        </View>

        {/* 5. ติดตามต่อเนื่อง */}
        <SecHead n={5} title="บันทึกการประเมินต่อเนื่อง" sub="(แถวแรก = ครั้งนี้ · แถวว่างสำหรับบันทึกด้วยมือ)" />
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { width: 96 }]}>วัน/เวลา</Text>
            <Text style={[s.th, { width: 22 }]}>E</Text>
            <Text style={[s.th, { width: 22 }]}>V</Text>
            <Text style={[s.th, { width: 22 }]}>M</Text>
            <Text style={[s.th, { width: 30 }]}>รวม</Text>
            <Text style={[s.th, { width: 70 }]}>ระดับ</Text>
            <Text style={[s.th, { width: 52 }]}>Pupil L</Text>
            <Text style={[s.th, { width: 52 }]}>Pupil R</Text>
            <Text style={[s.th, { flexGrow: 1, flexBasis: 0, borderRightWidth: 0 }]}>ผู้ประเมิน</Text>
          </View>
          {rows.map((r, i) => {
            const lv = r ? getGCSLevel(r.total_score) : null;
            const cur = i === 0;
            return (
              <View key={r?.id ?? `blank${i}`} style={[s.tr, { minHeight: 13 }, cur ? { backgroundColor: SHADE } : {}]}>
                <Text style={[s.td, { width: 96, fontWeight: cur ? 'bold' : 'normal' }]}>{r ? thDate(r.record_datetime, true) : ''}</Text>
                <Text style={[s.td, { width: 22, textAlign: 'center' }]}>{r ? r.eye_opening : ''}</Text>
                <Text style={[s.td, { width: 22, textAlign: 'center' }]}>{r ? r.verbal_response : ''}</Text>
                <Text style={[s.td, { width: 22, textAlign: 'center' }]}>{r ? r.motor_response : ''}</Text>
                <Text style={[s.td, { width: 30, textAlign: 'center', fontWeight: 'bold', color: lv ? LEVEL_TEXT[lv] : undefined }]}>{r ? r.total_score : ''}</Text>
                <Text style={[s.td, { width: 70 }]}>{lv ? GCS_LEVEL_LABEL[lv] : ''}</Text>
                <Text style={[s.td, { width: 52 }]}>{r ? pupilText(r.pupil_left, r.pupil_reaction_left) : ''}</Text>
                <Text style={[s.td, { width: 52 }]}>{r ? pupilText(r.pupil_right, r.pupil_reaction_right) : ''}</Text>
                <Text style={[s.td, { flexGrow: 1, flexBasis: 0, borderRightWidth: 0 }]}>{r?.nurse_name ?? ''}</Text>
              </View>
            );
          })}
        </View>

        {/* ลงนาม */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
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

export default function GCSPDF({ printedBy, ...props }: {
  rec: GCSPrintRecord; patient: PatientData; followUps: GCSPrintRecord[]; printedBy: string;
}) {
  return (
    <Document title={`แบบประเมินระดับความรู้สึกตัว HN ${props.patient.hn}`} author={printedBy}>
      <GCSPage {...props} />
    </Document>
  );
}
