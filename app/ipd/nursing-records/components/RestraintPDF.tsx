import React from 'react';
import { Document, Page, View, StyleSheet, Font, Svg, Polyline, type Styles } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { FormHeader, FormFooter, HEADER_H, type PatientData } from '@/app/lib/pdfFormHeader';
import { restraintTypes, restraintSites, indications, MONITOR, STATUS_LABEL, shiftOfHour, spanText, type RestraintStatus } from './restraintData';
import { thDate } from './bradenData';

/**
 * ใบบันทึกการผูกยึด (Restraint) — 1 ใบต่อบันทึก 1 ครั้ง · 1 หน้าเสมอ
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

export interface RestraintPrintRecord {
  id: number;
  record_datetime: string;
  shift?: string;
  restraint_type: string;
  restraint_site: string[];
  indication: string;
  physician_order: boolean;
  start_time?: string | null;
  release_time?: string | null;
  duration?: string | null;
  circulation_check: boolean; skin_check: boolean; rom_exercise: boolean;
  repositioning: boolean; nutrition_hydration: boolean; toileting: boolean;
  patient_response?: string | null;
  complications?: string | null;
  status: RestraintStatus;
  nurse_name?: string | null;
}

const C = { muted: '#5f6b66' };
const LINE = '#b9c4be';
const SHADE = '#e3f3e8';
const STATUS_HEX: Record<RestraintStatus, string> = { active: '#b91c1c', released: '#c2410c', discontinued: '#047857' };

const s = StyleSheet.create({
  page: { fontFamily: 'Sarabun', fontSize: 8, lineHeight: 1.4, paddingTop: HEADER_H, paddingBottom: 42, paddingHorizontal: 28, color: '#1f2a24' },
  info: { flexDirection: 'row', flexWrap: 'wrap', marginTop: -4 },
  secHead: { flexDirection: 'row', alignItems: 'baseline', fontSize: 10, fontWeight: 'bold', marginTop: 6, marginBottom: 3, backgroundColor: '#e9ecef', paddingVertical: 1.5, paddingHorizontal: 3 },
  secSub: { fontSize: 7, fontWeight: 'normal', color: C.muted, marginLeft: 6 },
  table: { borderWidth: 0.8, borderBottomWidth: 0, borderColor: LINE },
  tr: { flexDirection: 'row', borderBottomWidth: 0.8, borderColor: LINE },
  th: { fontSize: 7, fontWeight: 'bold', textAlign: 'center', paddingVertical: 1, paddingHorizontal: 1, lineHeight: 1.2, backgroundColor: '#f3f5f4', borderRightWidth: 0.8, borderColor: LINE },
  td: { paddingVertical: 1.5, paddingHorizontal: 3, borderRightWidth: 0.8, borderColor: LINE, justifyContent: 'center' },
  lab: { fontSize: 7, color: C.muted },
  boxRow: { flexDirection: 'row', alignItems: 'flex-start' },
  box: { width: 7.5, height: 7.5, borderWidth: 0.8, borderColor: '#333', marginRight: 4, marginTop: 2.5, alignItems: 'center', justifyContent: 'center' },
  boxOn: { width: 4.5, height: 4.5, backgroundColor: '#1f2a24' },
  /* กล่องหัวข้อย่อยในตารางข้อมูลการผูกยึด */
  group: { borderWidth: 0.8, borderColor: LINE, padding: 4 },
  groupTitle: { fontSize: 8, fontWeight: 'bold', marginBottom: 1 },
});

function Box({ on, children, style }: { on: boolean; children: React.ReactNode; style?: Styles[string] }) {
  return (
    <View style={[s.boxRow, style ?? {}]}>
      <View style={s.box}>{on && <View style={s.boxOn} />}</View>
      <Text style={{ flex: 1, fontSize: 8, fontWeight: on ? 'bold' : 'normal' }}>{children}</Text>
    </View>
  );
}
/** เครื่องหมายถูกวาดเอง (ฟอนต์ไทยไม่มี ✓) */
const Tick = () => (
  <Svg width={8} height={7} viewBox="0 0 8 7"><Polyline points="1,3.6 3.1,5.7 7,1.2" stroke="#047857" strokeWidth={1.4} fill="none" /></Svg>
);
function SecHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <View style={s.secHead}>
      <Text>{n}. {title}</Text>
      {sub && <Text style={s.secSub}>{sub}</Text>}
    </View>
  );
}
const info = (label: string, value: string, color?: string) => (
  <Text style={{ marginRight: 14, fontSize: 8 }}><Text style={{ color: C.muted }}>{label}: </Text><Text style={{ fontWeight: 'bold', color }}>{value || '-'}</Text></Text>
);
/** ค่า "อื่นๆ" ที่ไม่ตรงกับตัวเลือก (บันทึกเก่า) ให้ติ๊ก อื่นๆ และแสดงข้อความ */
const pick = (options: string[], value: string) => ({ on: (o: string) => o === value || (o === 'อื่นๆ' && !!value && !options.includes(value)), other: value && !options.includes(value) ? value : '' });

const FOLLOW_ROWS = 8;
const z = (n: number) => String(n).padStart(2, '0');
/** วันที่แบบสั้นในตารางต่อเนื่อง: 15/12/69 20:29 (พ.ศ. 2 หลัก) */
const shortDate = (iso: string) => { const d = new Date(iso); return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${z((d.getFullYear() + 543) % 100)} ${z(d.getHours())}:${z(d.getMinutes())}`; };

/** หน้าใบพิมพ์ 1 หน้า — ใช้ทั้งในใบพิมพ์เดี่ยว (RestraintPDF) และในสรุปเวชระเบียน (section = เลขหัวข้อหน้าชื่อฟอร์ม · หัวกระดาษใช้ชื่อสรุปเวชระเบียนเหมือนหน้าอื่นในเล่ม) */
export function RestraintPage({ rec, patient, followUps, section }: {
  rec: RestraintPrintRecord; patient: PatientData;
  /** บันทึกครั้งถัดไปของ AN เดียวกัน (เติมในตารางเฝ้าระวังต่อเนื่อง) */
  followUps: RestraintPrintRecord[];
  section?: string;
}) {
  Font.registerHyphenationCallback(thaiBreaks);
  const at = new Date(rec.record_datetime);
  const shift = rec.shift || shiftOfHour(at.getHours());
  const start = rec.start_time ? new Date(rec.start_time) : null;
  const release = rec.release_time ? new Date(rec.release_time) : null;
  const spanMin = start ? ((release ?? at).getTime() - start.getTime()) / 60000 : null;
  const type = pick(restraintTypes, rec.restraint_type);
  const ind = pick(indications, rec.indication);
  const sites = new Set(rec.restraint_site ?? []);
  const rows: (RestraintPrintRecord | null)[] = [rec, ...followUps].slice(0, FOLLOW_ROWS);
  while (rows.length < FOLLOW_ROWS) rows.push(null);
  const mustMissing = rec.status === 'active' ? MONITOR.filter(m => m.must && !rec[m.key]) : [];

  return (
    <>
      <Page size="A4" style={s.page} wrap={false}>
        <FormHeader patient={patient} title={`${section ? `${section}. ` : ''}บันทึกการผูกยึดผู้ป่วย (Restraint Record)`}
          {...(section ? {} : { docTitle: "บันทึกทางการพยาบาล", docTitleEn: "IPD NURSING RECORD" })} />
        <FormFooter />
        <View style={s.info}>
          {info('วันเวลาที่บันทึก', `${thDate(rec.record_datetime, true)} (เวร${shift})`)}
          {info('สถานะ', `${STATUS_LABEL[rec.status]?.th ?? rec.status} (${STATUS_LABEL[rec.status]?.en ?? ''})`, STATUS_HEX[rec.status])}
          {info('พยาบาลผู้บันทึก', rec.nurse_name ?? '')}
        </View>

        {/* 1. ข้อมูลการผูกยึด */}
        <SecHead n={1} title="ข้อมูลการผูกยึด" sub="(กล่องทึบ = ที่เลือก)" />
        <View style={{ flexDirection: 'row' }}>
          <View style={[s.group, { width: '50%', borderRightWidth: 0 }]}>
            <Text style={s.groupTitle}>ชนิดอุปกรณ์</Text>
            {restraintTypes.map(o => <Box key={o} on={type.on(o)}>{o}{o === 'อื่นๆ' && type.other ? `: ${type.other}` : ''}</Box>)}
            <Text style={[s.groupTitle, { marginTop: 4 }]}>ตำแหน่งที่ผูกยึด</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {restraintSites.map(o => <Box key={o} on={sites.has(o)} style={{ width: '50%' }}>{o}</Box>)}
            </View>
          </View>
          <View style={[s.group, { width: '50%' }]}>
            <Text style={s.groupTitle}>ข้อบ่งชี้</Text>
            {indications.map(o => <Box key={o} on={ind.on(o)}>{o}{o === 'อื่นๆ' && ind.other ? `: ${ind.other}` : ''}</Box>)}
            <Text style={[s.groupTitle, { marginTop: 4 }]}>คำสั่งแพทย์ (Physician order)</Text>
            <View style={{ flexDirection: 'row' }}>
              <Box on={!!rec.physician_order} style={{ width: '40%' }}>มี</Box>
              <Box on={!rec.physician_order} style={{ width: '60%' }}>ไม่มี</Box>
            </View>
          </View>
        </View>

        {/* 2. เวลา */}
        <SecHead n={2} title="เวลาผูก / ปลด" />
        <View style={[s.table, { flexDirection: 'row', borderBottomWidth: 0.8 }]}>
          {[
            ['เวลาเริ่มผูก', start ? thDate(rec.start_time!, true) : '-'],
            ['เวลาปลด', release ? thDate(rec.release_time!, true) : '-'],
            [release ? 'ระยะเวลาผูกรวม' : 'ผูกมาแล้ว (ถึงเวลาบันทึก)', spanMin != null ? spanText(spanMin) : '-'],
            ['การปลดเป็นระยะ', rec.duration || '-'],
          ].map(([l, v], i) => (
            <View key={l} style={[s.td, { flex: 1 }, i === 3 ? { borderRightWidth: 0 } : {}]}>
              <Text style={s.lab}>{l}</Text>
              <Text style={{ fontSize: 8.5, fontWeight: 'bold' }}>{v}</Text>
            </View>
          ))}
        </View>

        {/* 3. เฝ้าระวัง */}
        <SecHead n={3} title="การเฝ้าระวังในเวรนี้" sub="(* = ต้องตรวจทุกเวรขณะผูกยึด)" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 3 }}>
          {MONITOR.map(m => <Box key={m.key} on={!!rec[m.key]} style={{ width: '33.3%' }}>{m.label}{m.must ? ' *' : ''}</Box>)}
        </View>
        {mustMissing.length > 0 && (
          <Text style={{ fontSize: 7.5, color: '#b91c1c', marginTop: 2, paddingHorizontal: 3 }}>
            * ยังผูกยึดอยู่ แต่ไม่ได้บันทึก: {mustMissing.map(m => m.label).join(' · ')}
          </Text>
        )}

        {/* 4. การตอบสนอง */}
        <SecHead n={4} title="การตอบสนองและภาวะแทรกซ้อน" />
        <View style={{ flexDirection: 'row' }}>
          <View style={[s.group, { width: '50%', borderRightWidth: 0, minHeight: 34 }]}>
            <Text style={s.lab}>การตอบสนองของผู้ป่วย</Text>
            <Text style={{ fontSize: 8 }}>{rec.patient_response || ''}</Text>
          </View>
          <View style={[s.group, { width: '50%', minHeight: 34 }]}>
            <Text style={s.lab}>ภาวะแทรกซ้อน</Text>
            <Text style={{ fontSize: 8, color: rec.complications ? '#b91c1c' : C.muted }}>{rec.complications || 'ไม่มี'}</Text>
          </View>
        </View>

        {/* 5. ต่อเนื่อง */}
        <SecHead n={5} title="บันทึกการเฝ้าระวังต่อเนื่อง" sub="(แถวแรก = ครั้งนี้ · แถวว่างสำหรับบันทึกด้วยมือ)" />
        <View style={s.table}>
          <View style={s.tr}>
            <Text style={[s.th, { width: 92 }]}>วัน/เวลา · เวร</Text>
            <Text style={[s.th, { width: 52 }]}>สถานะ</Text>
            {MONITOR.map(m => <Text key={m.key} style={[s.th, { width: 40 }]}>{m.label}{m.must ? '*' : ''}</Text>)}
            <Text style={[s.th, { flexGrow: 1, flexBasis: 0, borderRightWidth: 0 }]}>ผู้บันทึก</Text>
          </View>
          {rows.map((r, i) => {
            const cur = i === 0;
            return (
              <View key={r?.id ?? `blank${i}`} style={[s.tr, { minHeight: 13 }, cur ? { backgroundColor: SHADE } : {}]}>
                <Text style={[s.td, { width: 92, fontSize: 7.5, fontWeight: cur ? 'bold' : 'normal' }]}>
                  {r ? `${shortDate(r.record_datetime)} ${r.shift || shiftOfHour(new Date(r.record_datetime).getHours())}` : ''}
                </Text>
                <Text style={[s.td, { width: 52, fontSize: 7.5, color: r ? STATUS_HEX[r.status] : undefined }]}>{r ? STATUS_LABEL[r.status]?.th ?? r.status : ''}</Text>
                {MONITOR.map(m => {
                  const miss = r && !r[m.key] && m.must && r.status === 'active';
                  return (
                    <View key={m.key} style={[s.td, { width: 40, alignItems: 'center' }]}>
                      {r ? (r[m.key] ? <Tick /> : <Text style={{ fontSize: 7.5, color: miss ? '#b91c1c' : '#aaa', fontWeight: miss ? 'bold' : 'normal' }}>{miss ? '!' : '–'}</Text>) : null}
                    </View>
                  );
                })}
                <Text style={[s.td, { flexGrow: 1, flexBasis: 0, borderRightWidth: 0, fontSize: 7.5 }]}>{r?.nurse_name ?? ''}</Text>
              </View>
            );
          })}
        </View>

        {/* ลงนาม */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
          <View style={{ width: '48%', alignItems: 'center' }}>
            <Text style={{ fontSize: 8 }}>ลงชื่อ ............................................ พยาบาลผู้บันทึก</Text>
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

export default function RestraintPDF({ printedBy, ...props }: {
  rec: RestraintPrintRecord; patient: PatientData; followUps: RestraintPrintRecord[]; printedBy: string;
}) {
  return (
    <Document title={`บันทึกการผูกยึด HN ${props.patient.hn}`} author={printedBy}>
      <RestraintPage {...props} />
    </Document>
  );
}
