import React from 'react';
import { Page, View, Image, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';
import type { WoundMark } from './WoundBodyMap';
import type { WoundMapPng } from './woundMapImage';

/**
 * บันทึกการทำแผลในสรุปเวชระเบียน
 * 1. แผลทั้งหมดของ AN: แผนผังตำแหน่ง (หมุดเลขเดียวกับรายการ) + สถานะล่าสุดของแต่ละแผล
 * 2. การทำแผลทุกครั้ง เรียงเก่าไปใหม่ — ต่อหลายหน้าได้
 * หัวกระดาษ ท้ายกระดาษ ขนาดตัวอักษร = ชุดเดียวกับใบประเมิน Braden/GCS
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

type TL = string | string[] | null | undefined;
/** บันทึกการทำแผลจาก /api/v1/nursing-records/wound-care/:an (ค่าข้อความบางตัวเป็นรายการในบันทึกเก่า) */
export interface WoundPrintRecord {
  id: number;
  record_datetime: string;
  shift?: string | null;
  wound_type: TL;
  wound_location: TL;
  wound_size?: string | null;
  wound_stage?: string | null;
  wound_appearance: TL;
  exudate_type?: TL;
  exudate_amount?: string | null;
  surrounding_skin?: TL;
  odor?: string | null;
  pain_score?: number | null;
  cleansing_solution: TL;
  dressing_type: TL;
  procedure_detail?: string | null;
  wound_status: string;
  next_dressing?: string | null;
  wound_map?: WoundMark[] | null;
  nurse_name?: string | null;
}

const z = (n: number) => String(n).padStart(2, '0');
/** วันที่แบบสั้น: 15/12/69 หรือ 15/12/69 20:29 (พ.ศ. 2 หลัก) — แบบเดียวกับตารางต่อเนื่องของใบการผูกยึด */
const shortDate = (iso: string, time = false) => {
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${z((d.getFullYear() + 543) % 100)}${time ? ` ${z(d.getHours())}:${z(d.getMinutes())}` : ''}`;
};
const txt = (v: TL) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
const at = (r: WoundPrintRecord) => new Date(r.record_datetime).getTime();

/** ชุดเดียวกับหน้าบันทึก (WoundCareRecord) */
const APPEAR_TH: Record<string, string> = {
  clean: 'สะอาด', granulation: 'Granulation (แดง)', slough: 'Slough (เหลือง)', necrotic: 'Necrotic (ดำ)',
  epithelializing: 'Epithelializing (ชมพู)', infected: 'ติดเชื้อ', mixed: 'แบบผสม',
};
const STATUS: Record<string, { th: string; hex: string }> = {
  improving: { th: 'ดีขึ้น', hex: '#047857' }, stable: { th: 'คงที่', hex: '#0369a1' },
  worsening: { th: 'แย่ลง', hex: '#b91c1c' }, healed: { th: 'หายแล้ว', hex: '#0e7490' },
};
const statusOf = (v: string) => STATUS[v] ?? { th: v || '-', hex: '#1f2a24' };
const appear = (v: TL) => { const t = txt(v); return APPEAR_TH[t] ?? t; };

export interface WoundSummary {
  key: string; loc: string; type: string; first: WoundPrintRecord; last: WoundPrintRecord; count: number;
  /** เลขหมุดบนแผนผังรวม */
  nos: number[];
}

/**
 * แผลทั้งหมด (แยกตามตำแหน่ง + ชนิด แบบเดียวกับหน้าบันทึก) และแผนผังรวม: ใช้หมุดของครั้งล่าสุดของแต่ละแผล
 * เลขหมุดเรียงใหม่ต่อเนื่องทั้งเล่ม · รวมแผลที่หายแล้วด้วย (สรุปทั้ง admission)
 */
export function woundOverview(records: WoundPrintRecord[]) {
  const m = new Map<string, Omit<WoundSummary, 'nos'>>();
  for (const r of [...records].sort((a, b) => at(a) - at(b))) {
    const loc = txt(r.wound_location), type = txt(r.wound_type), key = `${loc}|${type}`;
    const cur = m.get(key);
    m.set(key, { key, loc, type, first: cur?.first ?? r, last: r, count: (cur?.count ?? 0) + 1 });
  }
  const marks: WoundMark[] = [];
  const wounds: WoundSummary[] = [...m.values()].sort((a, b) => at(a.first) - at(b.first)).map(w => {
    const nos: number[] = [];
    for (const mk of w.last.wound_map ?? []) { const no = marks.length + 1; marks.push({ ...mk, no }); nos.push(no); }
    return { ...w, nos };
  });
  return { wounds, marks };
}

const C = { muted: '#5f6b66', pin: '#e11d48' };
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
  pin: { width: 11, height: 11, borderRadius: 5.5, backgroundColor: C.pin, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
});

function SecHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <View style={s.secHead} minPresenceAhead={40}>
      <Text>{n}. {title}</Text>
      {sub && <Text style={s.secSub}>{sub}</Text>}
    </View>
  );
}
const Pin = ({ no }: { no: number }) => (
  <View style={s.pin}><Text style={{ fontSize: 6.5, fontWeight: 'bold', color: '#fff', lineHeight: 1 }}>{no}</Text></View>
);

/* ความกว้างคอลัมน์ตารางการทำแผล */
const COL = { at: 62, wound: 92, size: 52, care: 92, status: 36, pain: 22, nurse: 70 };

export function WoundCarePage({ records, patient, maps, section }: {
  records: WoundPrintRecord[]; patient: PatientData;
  /** แผนผังรวมที่แปลงเป็นรูปแล้ว (renderWoundMapPngs ของ woundOverview().marks) */
  maps: WoundMapPng[];
  section?: string;
}) {
  Font.registerHyphenationCallback(thaiBreaks);
  const { wounds } = woundOverview(records);
  const rows = [...records].sort((a, b) => at(a) - at(b));
  const mapH = maps.length > 2 ? 150 : 180;

  return (
    <Page size="A4" style={s.page} wrap>
      <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}บันทึกการทำแผล (Wound Care Record)`}
        {...(section ? {} : { docTitle: 'บันทึกทางการพยาบาล', docTitleEn: 'IPD NURSING RECORD' })} />
      <FormFooter />

      <SecHead n={1} title="แผลทั้งหมด" sub={`${wounds.length} แผล · ทำแผล ${records.length} ครั้ง · หมุดบนแผนผัง = เลขในรายการ (ตำแหน่งจากครั้งล่าสุด)`} />
      <View style={{ flexDirection: 'row' }} wrap={false}>
        {maps.length > 0 && (
          <View style={{ flexDirection: 'row', marginRight: 8 }}>
            {maps.map(m => (
              <View key={m.view} style={{ alignItems: 'center', marginRight: 4 }}>
                {/* react-pdf Image ไม่มี alt — คำอธิบายอยู่ในรายการแผลข้างกัน */}
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image src={m.dataUrl} style={{ height: mapH, width: mapH * m.width / m.height }} />
                <Text style={s.lab}>{m.label}</Text>
              </View>
            ))}
          </View>
        )}
        <View style={[s.table, { flexGrow: 1, flexBasis: 0, alignSelf: 'flex-start' }]}>
          <View style={s.tr}>
            <Text style={[s.th, { width: 30 }]}>หมุด</Text>
            <Text style={[s.th, { flexGrow: 1, flexBasis: 0 }]}>ตำแหน่ง / ชนิดแผล</Text>
            <Text style={[s.th, { width: 80 }]}>ช่วงที่ทำแผล</Text>
            <Text style={[s.th, { width: 44, borderRightWidth: 0 }]}>ล่าสุด</Text>
          </View>
          {wounds.map(w => {
            const st = statusOf(w.last.wound_status);
            return (
              <View key={w.key} style={s.tr} wrap={false}>
                <View style={[s.td, { width: 30, flexDirection: 'row', flexWrap: 'wrap', paddingTop: 2.5 }]}>
                  {w.nos.length ? w.nos.map(n => <Pin key={n} no={n} />) : <Text style={s.lab}>-</Text>}
                </View>
                <View style={[s.td, { flexGrow: 1, flexBasis: 0 }]}>
                  <Text style={{ fontWeight: 'bold' }}>{w.loc || '-'}</Text>
                  <Text style={s.lab}>{w.type || '-'}{w.last.wound_stage ? ` · ${w.last.wound_stage}` : ''}{w.last.wound_size ? ` · ${w.last.wound_size}` : ''}</Text>
                  {w.last.wound_status !== 'healed' && w.last.next_dressing ? <Text style={s.lab}>ทำแผลครั้งต่อไป: {w.last.next_dressing}</Text> : null}
                </View>
                <View style={[s.td, { width: 80 }]}>
                  <Text>{shortDate(w.first.record_datetime)}{w.count > 1 ? ` – ${shortDate(w.last.record_datetime)}` : ''}</Text>
                  <Text style={s.lab}>{w.count} ครั้ง</Text>
                </View>
                <Text style={[s.td, { width: 44, borderRightWidth: 0, fontWeight: 'bold', color: st.hex, textAlign: 'center' }]}>{st.th}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <SecHead n={2} title="การทำแผลแต่ละครั้ง" sub="(เรียงจากครั้งแรกถึงครั้งล่าสุด)" />
      <View style={s.table}>
        <View style={s.tr} wrap={false}>
          <Text style={[s.th, { width: COL.at }]}>วัน/เวลา · เวร</Text>
          <Text style={[s.th, { width: COL.wound }]}>แผล</Text>
          <Text style={[s.th, { width: COL.size }]}>ขนาด / Stage</Text>
          <Text style={[s.th, { flexGrow: 1, flexBasis: 0 }]}>ลักษณะแผล · สารคัดหลั่ง · ผิวรอบแผล · การทำแผล</Text>
          <Text style={[s.th, { width: COL.care }]}>น้ำยา / วัสดุปิดแผล</Text>
          <Text style={[s.th, { width: COL.status }]}>สถานะ</Text>
          <Text style={[s.th, { width: COL.pain }]}>ปวด</Text>
          <Text style={[s.th, { width: COL.nurse, borderRightWidth: 0 }]}>ผู้ทำแผล</Text>
        </View>
        {rows.map(r => {
          const st = statusOf(r.wound_status);
          const exudate = [txt(r.exudate_type), r.exudate_amount].filter(Boolean).join(' ');
          const detail = [
            exudate && `สารคัดหลั่ง ${exudate}`,
            r.odor && r.odor !== 'ไม่มี' ? `กลิ่น${r.odor.replace(/^มีกลิ่น/, '')}` : '',
            txt(r.surrounding_skin) && `ผิวรอบแผล ${txt(r.surrounding_skin)}`,
          ].filter(Boolean).join(' · ');
          return (
            <View key={r.id} style={s.tr} wrap={false}>
              <View style={[s.td, { width: COL.at }]}>
                <Text>{shortDate(r.record_datetime, true)}</Text>
                {r.shift ? <Text style={s.lab}>เวร{r.shift}</Text> : null}
              </View>
              <View style={[s.td, { width: COL.wound }]}>
                <Text style={{ fontWeight: 'bold' }}>{txt(r.wound_location) || '-'}</Text>
                <Text style={s.lab}>{txt(r.wound_type)}</Text>
              </View>
              <View style={[s.td, { width: COL.size }]}>
                <Text>{r.wound_size || '-'}</Text>
                {r.wound_stage ? <Text style={s.lab}>{r.wound_stage}</Text> : null}
              </View>
              <View style={[s.td, { flexGrow: 1, flexBasis: 0 }]}>
                <Text style={{ fontWeight: 'bold' }}>{appear(r.wound_appearance) || '-'}</Text>
                {detail ? <Text>{detail}</Text> : null}
                {r.procedure_detail ? <Text style={{ color: '#344054' }}>การทำแผล: {r.procedure_detail}</Text> : null}
              </View>
              <View style={[s.td, { width: COL.care }]}>
                <Text>{txt(r.cleansing_solution) || '-'}</Text>
                <Text style={s.lab}>{txt(r.dressing_type)}</Text>
              </View>
              <Text style={[s.td, { width: COL.status, fontWeight: 'bold', color: st.hex, textAlign: 'center' }]}>{st.th}</Text>
              <Text style={[s.td, { width: COL.pain, textAlign: 'center', color: (r.pain_score ?? 0) >= 7 ? '#b91c1c' : undefined }]}>{r.pain_score ?? '-'}</Text>
              <Text style={[s.td, { width: COL.nurse, borderRightWidth: 0 }]}>{r.nurse_name || '-'}</Text>
            </View>
          );
        })}
      </View>
    </Page>
  );
}
