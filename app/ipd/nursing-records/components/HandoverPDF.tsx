import React from 'react';
import { Document, Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';

/**
 * บันทึกการส่งเวร (SBAR) — ใช้ทั้งในสรุปเวชระเบียน (ข้อ 9) และพิมพ์จากหน้าส่งเวร
 * หัวกระดาษ ท้ายกระดาษ ขนาดตัวอักษร เส้นตาราง = ชุดเดียวกับใบ Braden / การให้ความรู้ / การทำแผล
 *
 * ใบละหนึ่งบล็อก เรียงเก่าไปใหม่ บล็อกไม่ขาดกลางหน้า
 * พิมพ์ S B A R และข้อมูลเพิ่มเติมครบทุกช่องเสมอ (ช่องว่างขึ้น "-") ผู้ตรวจเวชระเบียนเห็นว่าช่องไหนไม่ได้กรอก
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

/** บันทึกจาก /api/v1/nursing-records/handover/:an */
export interface HandoverPrintRecord {
  id: number;
  handover_datetime: string;
  shift_from: string;
  shift_to: string;
  nurse_from?: string | null;
  nurse_to?: string | null;
  situation?: string | null;
  background?: string | null;
  assessment?: string | null;
  recommendation?: string | null;
  iv_fluid_status?: string | null;
  diet?: string | null;
  activity?: string | null;
  safety_concerns?: string | null;
  pending_orders?: string | null;
  family_issues?: string | null;
  ward_code?: string | null;
  ward_name?: string | null;
  signed_name?: string | null;
  signed_position?: string | null;
  signed_at?: string | null;
}

const z = (n: number) => String(n).padStart(2, '0');
/** 24/12/69 16:00 */
const shortDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${z((d.getFullYear() + 543) % 100)} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const at = (r: HandoverPrintRecord) => new Date(r.handover_datetime.replace(' ', 'T')).getTime();
const val = (v?: string | null) => {
  const s = String(v ?? '').trim();
  return s && s !== '-' ? s : '';
};
/** ชื่อแบบที่พยาบาลลงชื่อบนกระดาษ "พว.ชื่อ นามสกุล" */
const nurseSign = (name?: string | null) => {
  const n = (name ?? '').trim();
  if (!n) return '';
  return n.startsWith('พว.') ? n : `พว.${n.replace(/^(นางสาว|นาง|นาย|น\.ส\.)\s*/, '')}`;
};

const C = { muted: '#5f6b66', none: '#98a2b3', danger: '#b42318' };
const LINE = '#b9c4be';
const s = StyleSheet.create({
  page: { fontFamily: 'Sarabun', fontSize: 8, lineHeight: 1.4, paddingTop: HEADER_H, paddingBottom: 42, paddingHorizontal: 28, color: '#1f2a24' },
  secHead: { flexDirection: 'row', alignItems: 'baseline', fontSize: 10, fontWeight: 'bold', marginTop: 6, marginBottom: 3, backgroundColor: '#e9ecef', paddingVertical: 1.5, paddingHorizontal: 3 },
  secSub: { fontSize: 7, fontWeight: 'normal', color: C.muted, marginLeft: 6, flexGrow: 1 },
  table: { borderWidth: 0.8, borderBottomWidth: 0, borderColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 0.8, borderColor: LINE },
  lab: { width: 88, paddingVertical: 1.5, paddingHorizontal: 3, backgroundColor: '#f3f5f4', borderRightWidth: 0.8, borderColor: LINE },
  td: { flexGrow: 1, flexBasis: 0, fontSize: 8, lineHeight: 1.35, paddingVertical: 1.5, paddingHorizontal: 4 },
  cell: { width: '33.333%', flexDirection: 'row', paddingVertical: 1.5, paddingHorizontal: 4, borderColor: LINE },
  cellLab: { fontSize: 7, color: C.muted, width: 50 },
  sign: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, paddingHorizontal: 2, fontSize: 7.5 },
});

const SBAR = [
  { key: 'situation', letter: 'S', en: 'Situation', th: 'สถานการณ์' },
  { key: 'background', letter: 'B', en: 'Background', th: 'ภูมิหลัง' },
  { key: 'assessment', letter: 'A', en: 'Assessment', th: 'การประเมิน' },
  { key: 'recommendation', letter: 'R', en: 'Recommendation', th: 'ข้อเสนอแนะ' },
] as const;
const EXTRA = [
  { key: 'iv_fluid_status', label: 'IV Fluid' },
  { key: 'diet', label: 'อาหาร' },
  { key: 'activity', label: 'กิจกรรม' },
  { key: 'safety_concerns', label: 'ความปลอดภัย' },
  { key: 'pending_orders', label: 'คำสั่งค้าง' },
  { key: 'family_issues', label: 'ญาติ/ครอบครัว' },
] as const;

function HandoverBlock({ r, n }: { r: HandoverPrintRecord; n: number }) {
  const sender = nurseSign(r.signed_name || r.nurse_from);
  return (
    /* หนึ่งใบไม่ขาดกลางหน้า */
    <View wrap={false}>
      <View style={s.secHead}>
        <Text>{n}. {shortDate(r.handover_datetime)} น. · เวร{r.shift_from} → เวร{r.shift_to}</Text>
        <Text style={s.secSub}>{val(r.ward_name) || (r.ward_code ? `หอ ${r.ward_code}` : '')}</Text>
      </View>
      <View style={s.table}>
        {SBAR.map(f => {
          const v = val(r[f.key]);
          return (
            <View key={f.key} style={s.tr}>
              <View style={s.lab}>
                <Text style={{ fontWeight: 'bold', fontSize: 8 }}>{f.letter} <Text style={{ fontWeight: 'normal' }}>{f.en}</Text></Text>
                <Text style={{ fontSize: 6.5, color: C.muted }}>{f.th}</Text>
              </View>
              <Text style={[s.td, v ? {} : { color: C.none }]}>{v || '-'}</Text>
            </View>
          );
        })}
        {/* ข้อมูลเพิ่มเติม 3 คอลัมน์ × 2 แถว */}
        <View style={[s.tr, { flexWrap: 'wrap' }]}>
          {EXTRA.map((f, i) => {
            const v = val(r[f.key]);
            return (
              <View key={f.key} style={[s.cell, { borderRightWidth: i % 3 === 2 ? 0 : 0.8, borderBottomWidth: i < 3 ? 0.8 : 0 }]}>
                <Text style={[s.cellLab, f.key === 'safety_concerns' && v ? { color: C.danger } : {}]}>{f.label}</Text>
                <Text style={{ flexGrow: 1, flexBasis: 0, fontSize: 7.5, color: v ? '#1f2a24' : C.none }}>{v || '-'}</Text>
              </View>
            );
          })}
        </View>
      </View>
      <View style={s.sign}>
        <Text>
          ผู้ส่งเวร <Text style={{ fontWeight: 'bold' }}>{sender || '............................................'}</Text>
          {r.signed_position ? ` (${r.signed_position})` : ''}
          {r.signed_at ? <Text style={{ color: C.muted }}> · ลงนามในระบบ {shortDate(r.signed_at)} น.</Text> : null}
        </Text>
        <Text>ผู้รับเวร <Text style={{ fontWeight: 'bold' }}>{nurseSign(r.nurse_to) || '............................................'}</Text></Text>
      </View>
    </View>
  );
}

export function HandoverPage({ records, patient, section }: { records: HandoverPrintRecord[]; patient: PatientData; section?: string }) {
  Font.registerHyphenationCallback(thaiBreaks);
  const rows = [...records].sort((a, b) => at(a) - at(b));
  return (
    <Page size="A4" style={s.page} wrap>
      <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}บันทึกการส่งเวร (Nursing Handover / SBAR)`}
        {...(section ? {} : { docTitle: 'บันทึกทางการพยาบาล', docTitleEn: 'IPD NURSING RECORD' })} />
      <FormFooter />
      {rows.length === 0
        ? <Text style={{ marginTop: 20, textAlign: 'center', color: C.muted }}>ยังไม่มีบันทึกการส่งเวรของผู้ป่วย AN นี้</Text>
        : rows.map((r, i) => <HandoverBlock key={r.id} r={r} n={i + 1} />)}
    </Page>
  );
}

export default function HandoverPDF({ printedBy, ...props }: { records: HandoverPrintRecord[]; patient: PatientData; printedBy: string }) {
  return (
    <Document title={`บันทึกการส่งเวร HN ${props.patient.hn}`} author={printedBy}>
      <HandoverPage {...props} />
    </Document>
  );
}
