'use client';

import { useState } from 'react';
import { Modal, Button } from 'antd';
import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import { PiDownloadSimpleBold } from 'react-icons/pi';
import dayjs from 'dayjs';
import HandoverPDF, { type HandoverPrintRecord } from './HandoverPDF';
import { toPatientData, type PatientRow } from '@/app/lib/pdfFormHeader';

/*
  กล่องแสดง/ดาวน์โหลดบันทึกการส่งเวร — ใบเดียว หรือทุกใบของ AN (แบบเดียวกับใบ Braden / GCS)
  โหลดด้วย next/dynamic แบบปิด ssr (@react-pdf ทำงานเฉพาะเบราว์เซอร์) และ mount ใหม่ทุกครั้งที่เปิด
*/
export default function HandoverPrintModal({ open, onClose, records, an, patient: row, printedBy }: {
  open: boolean; onClose: () => void;
  records: HandoverPrintRecord[]; an: string;
  /** ข้อมูลดิบจาก /patients/patient-by-an — แปลงแบบเดียวกับสรุปเวชระเบียน */
  patient: PatientRow | null; printedBy: string;
}) {
  /* แปลงครั้งเดียวตอนเปิดกล่อง ไม่ให้ PDF สร้างใหม่ทุกครั้งที่ render */
  const [patient] = useState(() => toPatientData(row, an));
  const doc = <HandoverPDF records={records} patient={patient} printedBy={printedBy} />;
  const one = records.length === 1 ? records[0] : null;
  const d = dayjs(one ? one.handover_datetime : undefined);
  const stamp = `${d.year() + 543}${d.format('MMDD_HHmm')}`;

  return (
    <Modal open={open} onCancel={onClose} width="90%" style={{ top: 24 }} destroyOnHidden
      styles={{ body: { height: 'calc(100vh - 220px)', padding: 0 } }}
      title={one
        ? `บันทึกการส่งเวร · ${d.format('DD/MM/')}${d.year() + 543} ${d.format('HH:mm')} น. เวร${one.shift_from} → เวร${one.shift_to}`
        : `บันทึกการส่งเวรทั้งหมด (${records.length} ใบ)`}
      footer={[
        <Button key="close" onClick={onClose}>ปิด</Button>,
        <PDFDownloadLink key="dl" document={doc} fileName={`Handover_HN${patient.hn}_${one ? stamp : 'all'}.pdf`}>
          {({ loading }) => (
            <Button type="primary" icon={<PiDownloadSimpleBold className="text-lg" />} loading={loading} className="ml-2">
              ดาวน์โหลด PDF
            </Button>
          )}
        </PDFDownloadLink>,
      ]}>
      <PDFViewer width="100%" height="100%" showToolbar>{doc}</PDFViewer>
    </Modal>
  );
}
