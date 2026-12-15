/* eslint-disable jsx-a11y/alt-text -- Image ของ @react-pdf ไม่ใช่ <img> ของ HTML ไม่มี prop alt */
import React from 'react';
import { View, Image, StyleSheet } from '@react-pdf/renderer';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import { Text } from './pdfThai';

/**
 * หัวกระดาษ · แถบผู้ป่วย · แถบชื่อฟอร์ม · ท้ายกระดาษ ของเอกสารเวชระเบียน (PDF)
 * ย้ายมาจากสรุปเวชระเบียน (SummaryIPDbyAN) ให้ใบพิมพ์รายแบบบันทึก (เช่น Braden) ใช้ชุดเดียวกัน
 * หน้าที่ใช้ต้องเว้นที่บน HEADER_H และล่าง 42 (หัว/ท้ายวางแบบ absolute และ fixed)
 */

dayjs.extend(buddhistEra);

/**
 * หัวกระดาษของโรงพยาบาล — รูปแบบเดียวกับ "ใบรายงานผลการตรวจสุขภาพ" (pyhosweb lib/checkup-results/pdf.tsx)
 * ชื่อ สังกัด ที่อยู่ และเบอร์โทร ใช้ชุดเดียวกับใบนั้น ให้เอกสารของโรงพยาบาลหน้าตาเดียวกัน
 * รวมไว้ที่เดียว ถ้าที่อยู่หรือเบอร์เปลี่ยน แก้จุดเดียวแล้วทุกหน้าเปลี่ยนตาม
 */
export const HOSPITAL = {
    nameTh: 'โรงพยาบาลพะเยา',
    nameEn: 'Phayao Hospital',
    affiliation: 'สำนักงานปลัดกระทรวงสาธารณสุข',
    address: '269 หมู่ 11 ต.บ้านต๋อม อ.เมืองพะเยา จ.พะเยา 56000',
    phone: 'โทร 054-409-300',
    docTitle: 'สรุปเวชระเบียนผู้ป่วยใน',
    docTitleEn: 'IPD NURSING RECORD SUMMARY',
    /* ไฟล์อยู่ที่ public/assets/images/ Next เสิร์ฟโฟลเดอร์ public ที่รากของเว็บ
       เขียนตามชื่อไฟล์จริงรวมช่องว่าง เบราว์เซอร์เข้ารหัสให้เองตอนร้องขอ */
    logo: '/assets/images/logo MOPH.png',
};

/**
 * สระอำ → นิคหิต + สระอา (วิธีเดียวกับ pyhosweb prepThai)
 * ฟอนต์แยกสระอำเป็นสองรูปตอนวาด react-pdf นับตัวอักษรไม่ตรงแล้วตัวท้ายบรรทัดหาย ("สาธารณสุข" เหลือ "สาธารณสุ")
 */
export const prepThai = (text: string) => text.replace(/([่-๋]?)ำ/g, 'ํ$1า');

/** สีของหัวกระดาษ — ชุดเดียวกับใบรายงานผลการตรวจสุขภาพ */
export const C = { brand: '#0b6b37', brandDark: '#143d26', brandLight: '#eefaf2', muted: '#5f6b66', line: '#cfdad3' };

/*
  ความสูงหัวกระดาษ = ขอบบน 22 + แถวโลโก้ 46 + แถบผู้ป่วย 31 + แถบชื่อฟอร์ม 23 + ช่องว่าง 12
  ใช้ร่วมกับพื้นที่วางภาพฟอร์มปรอท แก้ที่เดียว
*/
export const HEADER_H = 134;

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  /*
    ระบุความกว้างตรง ๆ ไม่ใช้ left คู่กับ right
    กระดาษ A4 กว้าง 595.28 pt หักขอบซ้ายขวาข้างละ 28 เหลือ 539.28
  */
  formHeader: {
    position: 'absolute',
    top: 22,
    left: 28,
    width: 539.28,
  },
  /*
    ต้องกำหนดความสูงตรง ๆ

    กล่องหัวกระดาษวางแบบ absolute จึงไม่มีความสูงของพ่อแม่มาจำกัด
    แถวข้างในเลยยืดเต็มพื้นที่ที่เหลือของหน้า สูงราวสามพันจุด
    พอสั่ง alignItems center ลูกทุกตัวก็ไปอยู่กึ่งกลางของสามพันจุดนั้น
    คือหลุดใต้กระดาษไปไกล ส่วนเส้นคั่นใต้แถวก็ไปอยู่ที่ก้นกล่องเช่นกัน
    เหลือแต่คอลัมน์ขวาที่กำหนดความกว้างไว้เองเลยยังพอเห็น
    จึงดูเหมือนหัวกระดาษหายไปครึ่งเดียว

    ล็อกความสูงไว้ แถวจึงสูงเท่าโลโก้ ลูกทุกตัวกลับมาอยู่ในกรอบ
  */
  formHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderBottomWidth: 1.5,
    borderBottomColor: C.brand,
    borderBottomStyle: 'solid',
    paddingBottom: 6,
  },
  logo: { width: 40, height: 40, marginRight: 9 },
  hospitalTh: { fontSize: 14, fontWeight: 'bold', color: C.brand, lineHeight: 1.25, marginBottom: 1 },
  hospitalMeta: { fontSize: 7.5, color: C.muted, lineHeight: 1.45 },
  headerRight: { width: 170, alignItems: 'flex-end' },
  docTitle: { fontSize: 12.5, fontWeight: 'bold', color: C.brandDark, textAlign: 'right', marginBottom: 4 },
  docTitleEn: { fontSize: 7.5, color: C.muted, textAlign: 'right', letterSpacing: 1 },
  docCode: { fontSize: 6.5, color: C.muted, lineHeight: 1.4 },
  /*
    ชื่อฟอร์มเป็นแถบชิดซ้าย มีขีดเขียวนำหน้า
    แบบฟอร์มกระดาษของโรงพยาบาลวางชื่อฟอร์มชิดซ้ายเหมือนกัน
    และสายตาที่ไล่จากซ้ายลงมาอ่านบล็อกผู้ป่วยต่อ จะได้ไม่ต้องวิ่งกลับไปกลางหน้า

    ต้องกำหนดความสูงให้ทั้งแถบและขีด ด้วยเหตุผลเดียวกับ formHeaderRow
    กล่อง absolute ไม่มีความสูงของพ่อแม่มาจำกัด ลูกจะยืดจนหลุดกระดาษ
  */
  /*
    ผู้ป่วยอยู่บนหัวกระดาษก่อนชื่อฟอร์ม ซ้ำทุกหน้ารวมหน้าที่ล้นต่อ
    แผ่นที่หลุดจากแฟ้มต้องรู้ว่าของใครทันทีที่หยิบขึ้นมา — ล็อกความสูงเหตุผลเดียวกับ formHeaderRow
  */
  /* หน้าตาเดียวกับแถบชื่อฟอร์ม — พื้นเขียวอ่อน ขีดเขียวนำหน้า */
  patientStrip: {
    flexDirection: 'row',
    height: 31,
    marginTop: 5,
    backgroundColor: C.brandLight,
  },
  patientBar: { width: 3, height: 31, backgroundColor: C.brand, marginRight: 7 },
  patientBody: { height: 31, paddingVertical: 3.5, flexGrow: 1 },
  patientLine: { height: 12, fontSize: 7.5, lineHeight: 1.45, color: C.muted },
  patientValue: { color: C.brandDark, fontWeight: 'bold' },
  titleBand: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 17,
    marginTop: 6,
    backgroundColor: C.brandLight,
  },
  titleBar: { width: 3, height: 17, backgroundColor: C.brand, marginRight: 7 },
  titleText: { fontSize: 10.5, fontWeight: 'bold', color: C.brandDark, flexGrow: 1 },
  /* ผู้ป่วยบนแถบชื่อฟอร์มทุกหน้า — หน้าที่ล้นต่อไม่มีบล็อกผู้ป่วย แผ่นที่หลุดจากแฟ้มต้องรู้ว่าของใคร */
  titlePatient: { fontSize: 7, color: C.muted, paddingRight: 6 },
  /* ล็อกความสูงด้วยเหตุผลเดียวกับหัวกระดาษ */
  formFooter: {
    position: 'absolute',
    bottom: 14,
    left: 28,
    width: 539.28,
    height: 20,
    flexDirection: 'row',
    fontSize: 6.5,
    color: C.muted,
    borderTopWidth: 0.6,
    borderTopColor: C.line,
    borderTopStyle: 'solid',
    paddingTop: 3,
  },
});

export interface PatientData {
  hn: string;
  an: string;
  name: string;
  age: number | null;
  gender: string;
  rights: string;
  admitDate: string;
  ward: string;
  bed: string;
  doctor: string;
  /** จาก HIS (ipt.dchdate/dchtime) — ยังไม่จำหน่าย = 'ยังไม่จำหน่าย' */
  dischargeDate: string;
  /** วันนอน = วันที่จำหน่าย − วันที่รับ (ตามที่ HIS คิด) ยังไม่จำหน่ายนับถึงวันนี้ */
  los: string;
  /** ประเภทการจำหน่าย (ชื่อจากตาราง dchtype ของ HIS) */
  dischargeType: string;
}

/** ข้อมูลดิบจาก /api/v1/patients/patient-by-an */
export interface PatientRow {
  hn?: string;
  an?: string;
  ptname?: string;
  birthday?: string;
  sex?: string;
  ward?: string;
  ward_name?: string;
  bedno?: string;
  doctor_name?: string;
  regdate?: string;
  pttype_name?: string;
  dchdate?: string | null;
  dchtype?: string | null;
  /** ชื่อประเภทการจำหน่ายตามตาราง dchtype ของ HIS — แสดงตามนั้น ไม่แปล */
  dchtype_name?: string | null;
  los_days?: number | null;
}

const SEX_LABEL: Record<string, string> = { '1': 'ชาย', '2': 'หญิง' };

/**
 * วันนอน = ตามที่ HIS คิด (วันที่จำหน่าย − วันที่รับ นับตามวันปฏิทิน)
 * ยกเว้นรับและจำหน่ายวันเดียวกัน (HIS ได้ 0) แต่อยู่เกิน 6 ชม. นับเป็น 1 วัน
 * ยังไม่จำหน่ายใช้กฎเดียวกันโดยนับถึงตอนนี้
 */
export const losText = (row: PatientRow | null): string => {
  if (!row?.regdate) return '-';
  const reg = dayjs(row.regdate);
  const end = row.dchdate ? dayjs(row.dchdate) : dayjs();
  let days = row.dchdate && row.los_days !== null && row.los_days !== undefined
    ? Number(row.los_days)
    : end.startOf('day').diff(reg.startOf('day'), 'day');
  if (days === 0 && end.diff(reg, 'minute') > 6 * 60) days = 1;
  return `${days} วัน${row.dchdate ? '' : ' (ถึงวันนี้)'}`;
};

export const toPatientData = (row: PatientRow | null, an: string): PatientData => ({
  hn: row?.hn ?? '-',
  an: row?.an ?? an,
  name: row?.ptname ?? '-',
  age: row?.birthday ? dayjs().diff(dayjs(row.birthday), 'year') : null,
  gender: SEX_LABEL[String(row?.sex ?? '')] ?? '-',
  rights: row?.pttype_name ?? '-',
  admitDate: row?.regdate ? dayjs(row.regdate).locale('th').format('D MMM BBBB HH:mm น.') : '-',
  ward: row?.ward_name ?? row?.ward ?? '-',
  bed: row?.bedno ?? '-',
  doctor: row?.doctor_name ?? '-',
  dischargeDate: row?.dchdate ? dayjs(row.dchdate).locale('th').format('D MMM BBBB HH:mm น.') : 'ยังไม่จำหน่าย',
  los: losText(row),
  dischargeType: row?.dchtype_name ?? row?.dchtype ?? '-',
});

/**
 * หัวกระดาษมาตรฐานของโรงพยาบาล ใช้ทุกหน้าของรายงานนี้
 *
 * สั่ง fixed เพื่อให้ซ้ำในหน้าที่ล้นออกไปเองด้วย เช่น ตารางสัญญาณชีพที่ยาวหลายหน้า
 * ถ้าไม่ซ้ำ หน้าที่สองของตารางจะเป็นกระดาษเปล่าไม่มีชื่อโรงพยาบาล
 * ซึ่งใช้เป็นเอกสารในแฟ้มเวชระเบียนไม่ได้ เพราะแผ่นที่หลุดออกมาจะไม่รู้ว่าของที่ไหน
 */
export const FormHeader = ({ title, docCode, patient, docTitle = HOSPITAL.docTitle, docTitleEn = HOSPITAL.docTitleEn }: {
  title: string; docCode?: string; patient?: PatientData;
  /** ชื่อเอกสารมุมขวาบน — ค่าตั้งต้น = สรุปเวชระเบียน */
  docTitle?: string; docTitleEn?: string;
}) => (
  <View style={styles.formHeader} fixed>
    <View style={styles.formHeaderRow}>
      {/* Image ตัวนี้ของ @react-pdf ไม่ใช่ <img> ของ HTML จึงไม่มี prop alt ให้ใส่ */}
      <Image src={HOSPITAL.logo} style={styles.logo} />
      <View style={styles.flex1}>
        <Text style={styles.hospitalTh}>{HOSPITAL.nameTh}</Text>
        <Text style={styles.hospitalMeta}>{prepThai(`${HOSPITAL.nameEn} · ${HOSPITAL.affiliation}`)}</Text>
        <Text style={styles.hospitalMeta}>{prepThai(`${HOSPITAL.address} · ${HOSPITAL.phone}`)}</Text>
      </View>
      <View style={styles.headerRight}>
        <Text style={styles.docTitle}>{docTitle}</Text>
        <Text style={styles.docTitleEn}>{docTitleEn}</Text>
        {/* เลขหน้าแบบ render ของ react-pdf 4.3 ไม่วาดออกมา (4.9 ใช้ในเบราว์เซอร์ไม่ได้) — ผู้ป่วยและชื่อฟอร์มอยู่บนแถบทุกหน้าแทน */}
      </View>
    </View>
    {patient && <PatientStrip patient={patient} />}
    <View style={styles.titleBand}>
      <View style={styles.titleBar} />
      <Text style={styles.titleText}>{prepThai(title)}</Text>
      {!!docCode && <Text style={styles.titlePatient}>{docCode}</Text>}
    </View>
  </View>
);

/*
  เวลาที่พิมพ์ต้องอยู่บนกระดาษ เพราะข้อมูลในระบบเปลี่ยนได้ตลอด
  ใบที่ถืออยู่ในมือจึงต้องบอกได้ว่าเป็นภาพของข้อมูล ณ เวลาไหน

  คิดเวลาเองตอนวาด ไม่ส่งผ่าน prop ลงไปทีละหน้า ทั้งสิบหน้าวาดในจังหวะเดียวกัน
  พอตัดที่หน่วยนาทีจึงได้ค่าเท่ากันหมด และไม่ต้องร้อย prop ผ่านทุกคอมโพเนนต์
*/
export const FormFooter = () => (
  <View style={styles.formFooter} fixed>
    <View style={styles.flex1}>
      <Text>เอกสารพิมพ์จากระบบบันทึกทางการพยาบาล {HOSPITAL.nameTh} · เป็นส่วนหนึ่งของเวชระเบียน · ข้อมูลส่วนบุคคล</Text>
      <Text>พิมพ์เมื่อ {dayjs().locale('th').format('D MMMM BBBB HH:mm')} น.</Text>
    </View>
  </View>
);

// ข้อมูลผู้ป่วยบนหัวกระดาษ — สองบรรทัด ป้ายสีเทา ค่าตัวหนา
//    ไม่ใส่อายุ เพศ สิทธิ — ผู้ใช้ไม่ต้องการให้ซ้ำทุกหน้า หัวกระดาษมีไว้ระบุตัวผู้ป่วยเท่านั้น
export const PatientStrip = ({ patient }: { patient: PatientData }) => {
  const item = (label: string, value: string, last = false) => (
    <>
      {label}: <Text style={styles.patientValue}>{prepThai(value || '-')}</Text>{last ? '' : '    '}
    </>
  );
  return (
    <View style={styles.patientStrip}>
      <View style={styles.patientBar} />
      <View style={styles.patientBody}>
      <Text style={styles.patientLine}>
        {item('ชื่อ-สกุล', patient.name)}
        {item('HN', patient.hn)}
        {item('AN', patient.an)}
        {item('หอผู้ป่วย', patient.ward)}
        {item('เตียง', patient.bed)}
        {item('แพทย์ผู้ดูแล', patient.doctor, true)}
      </Text>
      <Text style={styles.patientLine}>
        {item('วันที่ Admit', patient.admitDate)}
        {item('วันที่จำหน่าย', patient.dischargeDate)}
        {item('วันนอน', patient.los)}
        {item('ประเภทการจำหน่าย', patient.dischargeType, true)}
      </Text>
      </View>
    </View>
  );
};


