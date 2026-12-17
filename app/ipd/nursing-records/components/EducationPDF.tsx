import React from 'react';
import { Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';
import { EDU_CATEGORIES, categoryOf, understandingOf, methodLabel, asList } from './educationData';

/**
 * บันทึกการให้ความรู้ในสรุปเวชระเบียน
 * 1. ความครอบคลุม: หมวดที่สอนแล้ว/ยังไม่ได้สอน และหัวข้อที่ยังต้องติดตาม (ครั้งล่าสุดของหัวข้อยังเข้าใจไม่ดีพอ)
 * 2. การให้ความรู้ทุกครั้ง เรียงเก่าไปใหม่ — ต่อหลายหน้าได้
 * หัวกระดาษ ท้ายกระดาษ ขนาดตัวอักษร = ชุดเดียวกับใบการทำแผล/Braden
 */

Font.register({
  family: 'Sarabun',
  fonts: [
    { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
    { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
    { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
  ],
});
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const thaiBreaks = (word: string) => (seg && /[฀-๿]/.test(word)
  ? [...seg.segment(word)].flatMap(x => [x.segment, '']).slice(0, -1)
  : [word]);

type TL = string | string[] | null | undefined;
/** บันทึกจาก /api/v1/nursing-records/education/:an (ผู้เรียน/วิธี/สื่อ/อุปสรรค เป็นข้อความในบันทึกเก่า) */
export interface EducationPrintRecord {
  id: number;
  record_datetime: string;
  shift?: string | null;
  topic: string;
  category: string;
  target_audience?: TL;
  teaching_method?: TL;
  content_taught?: string | null;
  materials_used?: TL;
  learner_response?: string | null;
  understanding_level?: string | null;
  barriers?: TL;
  follow_up_plan?: string | null;
  nurse_name?: string | null;
}

const z = (n: number) => String(n).padStart(2, '0');
const shortDate = (iso: string, time = false) => {
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${z((d.getFullYear() + 543) % 100)}${time ? ` ${z(d.getHours())}:${z(d.getMinutes())}` : ''}`;
};
const at = (r: EducationPrintRecord) => new Date(r.record_datetime.replace(' ', 'T')).getTime();

const C = { muted: '#5f6b66', ok: '#047857', none: '#98a2b3' };
const LINE = '#b9c4be';
const s = StyleSheet.create({
  page: { fontFamily: 'Sarabun', fontSize: 8, lineHeight: 1.4, paddingTop: HEADER_H, paddingBottom: 42, paddingHorizontal: 28, color: '#1f2a24' },
  secHead: { flexDirection: 'row', alignItems: 'baseline', fontSize: 10, fontWeight: 'bold', marginTop: 6, marginBottom: 3, backgroundColor: '#e9ecef', paddingVertical: 1.5, paddingHorizontal: 3 },
  secSub: { fontSize: 7, fontWeight: 'normal', color: C.muted, marginLeft: 6 },
  table: { borderWidth: 0.8, borderBottomWidth: 0, borderColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 0.8, borderColor: LINE },
  th: { fontSize: 7.5, fontWeight: 'bold', textAlign: 'center', paddingVertical: 1, backgroundColor: '#f3f5f4', borderRightWidth: 0.8, borderColor: LINE },
  td: { fontSize: 7.5, lineHeight: 1.3, paddingVertical: 1.5, paddingHorizontal: 3, borderRightWidth: 0.8, borderColor: LINE },
  lab: { fontSize: 7, color: C.muted },
  chip: { flexDirection: 'row', alignItems: 'center', width: '20%', paddingVertical: 1.5, paddingHorizontal: 3 },
  box: { width: 7, height: 7, borderWidth: 0.8, borderColor: '#667085', marginRight: 3, alignItems: 'center', justifyContent: 'center' },
});

function SecHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <View style={s.secHead} minPresenceAhead={40}>
      <Text>{n}. {title}</Text>
      {sub && <Text style={s.secSub}>{sub}</Text>}
    </View>
  );
}

/* ความกว้างคอลัมน์ตาราง */
const COL = { at: 56, topic: 100, who: 86, result: 120, nurse: 64 };

export function EducationPage({ records, patient, section }: { records: EducationPrintRecord[]; patient: PatientData; section?: string }) {
  Font.registerHyphenationCallback(thaiBreaks);
  const rows = [...records].sort((a, b) => at(a) - at(b));
  const perCat = new Map<string, number>();
  for (const r of rows) perCat.set(r.category, (perCat.get(r.category) ?? 0) + 1);
  /* ครั้งล่าสุดของแต่ละหัวข้อ → ยังต้องติดตาม */
  const lastByTopic = new Map<string, EducationPrintRecord>();
  for (const r of rows) lastByTopic.set(`${r.category}|${r.topic.trim()}`, r);
  const pending = [...lastByTopic.values()].filter(r => understandingOf(r.understanding_level)?.needsFollow);
  const cats = EDU_CATEGORIES.filter(c => c.value !== 'other' || perCat.has('other'));

  return (
    <Page size="A4" style={s.page} wrap>
      <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}บันทึกการให้ความรู้ (Patient Education)`}
        {...(section ? {} : { docTitle: 'บันทึกทางการพยาบาล', docTitleEn: 'IPD NURSING RECORD' })} />
      <FormFooter />

      {rows.length === 0 ? (
        <Text style={{ marginTop: 20, textAlign: 'center', color: C.muted }}>ยังไม่มีบันทึกการให้ความรู้ของผู้ป่วย AN นี้</Text>
      ) : <>
      <SecHead n={1} title="ความครอบคลุมการให้ความรู้" sub={`สอน ${rows.length} ครั้ง · ${perCat.size} หมวด · ช่องทึบ = สอนแล้ว (จำนวนครั้ง)`} />
      <View style={[s.table, { flexDirection: 'row', flexWrap: 'wrap', borderBottomWidth: 0.8 }]} wrap={false}>
        {cats.map(c => {
          const n = perCat.get(c.value) ?? 0;
          return (
            <View key={c.value} style={s.chip}>
              <View style={[s.box, n ? { backgroundColor: C.ok, borderColor: C.ok } : {}]} />
              <Text style={{ color: n ? '#1f2a24' : C.none, fontWeight: n ? 'bold' : 'normal' }}>{c.label}{n ? ` (${n})` : ''}</Text>
            </View>
          );
        })}
      </View>
      {pending.length > 0 && (
        <View style={{ marginTop: 3 }} wrap={false}>
          <Text style={{ fontWeight: 'bold', color: '#b91c1c' }}>หัวข้อที่ยังต้องสอนซ้ำ/ติดตาม ({pending.length})</Text>
          {pending.map(r => (
            <Text key={r.id}>
              • {r.topic} — {understandingOf(r.understanding_level)?.label} ({shortDate(r.record_datetime)}){r.follow_up_plan ? ` · แผน: ${r.follow_up_plan}` : ''}
            </Text>
          ))}
        </View>
      )}

      <SecHead n={2} title="การให้ความรู้แต่ละครั้ง" sub="(เรียงจากครั้งแรกถึงครั้งล่าสุด)" />
      <View style={s.table}>
        <View style={s.tr} wrap={false}>
          <Text style={[s.th, { width: COL.at }]}>วัน/เวลา · เวร</Text>
          <Text style={[s.th, { width: COL.topic }]}>หัวข้อ</Text>
          <Text style={[s.th, { width: COL.who }]}>ผู้เรียน · วิธี · สื่อ</Text>
          <Text style={[s.th, { flexGrow: 1, flexBasis: 0 }]}>เนื้อหาที่สอน</Text>
          <Text style={[s.th, { width: COL.result }]}>ผลการสอน · แผนติดตาม</Text>
          <Text style={[s.th, { width: COL.nurse, borderRightWidth: 0 }]}>ผู้สอน</Text>
        </View>
        {rows.map(r => {
          const u = understandingOf(r.understanding_level);
          const who = asList(r.target_audience).join(', ');
          const how = asList(r.teaching_method).map(methodLabel).join(', ');
          const mat = asList(r.materials_used).join(', ');
          const bar = asList(r.barriers).filter(b => b !== 'ไม่มี').join(', ');
          return (
            <View key={r.id} style={s.tr} wrap={false}>
              <View style={[s.td, { width: COL.at }]}>
                <Text>{shortDate(r.record_datetime, true)}</Text>
                {r.shift ? <Text style={s.lab}>เวร{r.shift}</Text> : null}
              </View>
              <View style={[s.td, { width: COL.topic }]}>
                <Text style={{ fontWeight: 'bold' }}>{r.topic}</Text>
                <Text style={s.lab}>{categoryOf(r.category)?.label ?? r.category}</Text>
              </View>
              <View style={[s.td, { width: COL.who }]}>
                <Text>{who || '-'}</Text>
                {how ? <Text style={s.lab}>{how}</Text> : null}
                {mat ? <Text style={s.lab}>สื่อ: {mat}</Text> : null}
              </View>
              <Text style={[s.td, { flexGrow: 1, flexBasis: 0 }]}>{r.content_taught || '-'}</Text>
              <View style={[s.td, { width: COL.result }]}>
                {u ? <Text style={{ fontWeight: 'bold', color: u.hex }}>{u.label}</Text> : <Text style={s.lab}>ไม่ได้ประเมิน</Text>}
                {r.learner_response ? <Text>{r.learner_response}</Text> : null}
                {bar ? <Text style={s.lab}>อุปสรรค: {bar}</Text> : null}
                {r.follow_up_plan ? <Text style={{ color: '#344054' }}>ติดตาม: {r.follow_up_plan}</Text> : null}
              </View>
              <Text style={[s.td, { width: COL.nurse, borderRightWidth: 0 }]}>{r.nurse_name || '-'}</Text>
            </View>
          );
        })}
      </View>
      </>}
    </Page>
  );
}
