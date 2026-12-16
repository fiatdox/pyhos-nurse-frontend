'use client';

import { useState } from 'react';
import { Modal, Button } from 'antd';
import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import { PiDownloadSimpleBold } from 'react-icons/pi';
import dayjs from 'dayjs';
import RestraintPDF, { type RestraintPrintRecord } from './RestraintPDF';
import { toPatientData, type PatientRow } from '@/app/lib/pdfFormHeader';
import { thDate } from './bradenData';

/*
  กล่องแสดง/ดาวน์โหลดใบบันทึกการผูกยึด 1 ครั้ง (แบบเดียวกับ BradenPrintModal)
  โหลดด้วย next/dynamic แบบปิด ssr (@react-pdf ทำงานเฉพาะเบราว์เซอร์) และ mount ใหม่ทุกครั้งที่เปิด
*/
export default function RestraintPrintModal({ open, onClose, rec, an, patient: row, followUps, printedBy }: {
  open: boolean; onClose: () => void;
  rec: RestraintPrintRecord; an: string; patient: PatientRow | null; followUps: RestraintPrintRecord[]; printedBy: string;
}) {
  const [patient] = useState(() => toPatientData(row, an));
  const doc = <RestraintPDF rec={rec} patient={patient} followUps={followUps} printedBy={printedBy} />;
  const d = dayjs(rec.record_datetime);
  const stamp = `${d.year() + 543}${d.format('MMDD_HHmm')}`;

  return (
    <Modal open={open} onCancel={onClose} width="90%" style={{ top: 24 }} destroyOnHidden
      styles={{ body: { height: 'calc(100vh - 220px)', padding: 0 } }}
      title={`ใบบันทึกการผูกยึด · ${thDate(rec.record_datetime, true)}`}
      footer={[
        <Button key="close" onClick={onClose}>ปิด</Button>,
        <PDFDownloadLink key="dl" document={doc} fileName={`Restraint_HN${patient.hn}_${stamp}.pdf`}>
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
