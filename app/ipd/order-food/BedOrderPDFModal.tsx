'use client';

import { useState } from 'react';
import { Modal, Button } from 'antd';
import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import { PiDownloadSimpleBold } from 'react-icons/pi';
import dayjs from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import BedOrderPDF, { type BedOrderRow } from './BedOrderPDF';

dayjs.extend(buddhistEra);

/*
  กล่องแสดง/ดาวน์โหลดใบรายการอาหารรายเตียง
  ตึก · วันที่ · มื้อ เลือกที่หน้าสั่งอาหาร กล่องนี้ไม่มีตัวเลือกของตัวเอง
  หน้าที่เรียกต้อง mount ใหม่ทุกครั้งที่เปิด และโหลดด้วย next/dynamic แบบปิด ssr (@react-pdf ทำงานเฉพาะเบราว์เซอร์)
*/

interface Props {
    open: boolean;
    onClose: () => void;
    wardName: string;
    date: dayjs.Dayjs;
    mealName: string;
    rows: BedOrderRow[];
    printedBy: string;
}

export default function BedOrderPDFModal({ open, onClose, wardName, date, mealName, rows, printedBy }: Props) {
    /* เวลาพิมพ์คงที่ตอนเปิดกล่อง ไม่ให้ PDF สร้างใหม่ทุกครั้งที่ render */
    const [printedAt] = useState(() => dayjs().format('DD/MM/BBBB HH:mm น.'));

    const props = {
        wardName,
        dateLabel: date.format('D MMMM BBBB'),
        scopeLabel: mealName,
        rows,
        printedBy,
        printedAt,
    };
    const fileName = `ใบรายการอาหารรายเตียง_${wardName}_${date.format('YYYY-MM-DD')}_${mealName}.pdf`;

    return (
        <Modal
            open={open}
            onCancel={onClose}
            width="90%"
            style={{ top: 24 }}
            styles={{ body: { height: 'calc(100vh - 220px)', padding: 0 } }}
            destroyOnHidden
            title={`ใบรายการอาหารรายเตียง · ${wardName} · ${date.format('D MMM BBBB')} · ${mealName}`}
            footer={[
                <Button key="close" onClick={onClose}>ปิด</Button>,
                ...(rows.length > 0 ? [
                    <PDFDownloadLink key="dl" document={<BedOrderPDF {...props} />} fileName={fileName}>
                        {({ loading }) => (
                            <Button type="primary" icon={<PiDownloadSimpleBold className="text-lg" />} loading={loading}
                                className="bg-[#006b5f] hover:bg-[#005a50] border-none shadow-md ml-2">
                                ดาวน์โหลด PDF
                            </Button>
                        )}
                    </PDFDownloadLink>,
                ] : []),
            ]}
        >
            {rows.length > 0
                ? <PDFViewer width="100%" height="100%" showToolbar><BedOrderPDF {...props} /></PDFViewer>
                : <div className="flex h-full items-center justify-center text-gray-500">
                    ยังไม่มีรายการอาหาร{mealName}ของ {wardName} วันที่ {date.format('D MMM BBBB')}
                </div>}
        </Modal>
    );
}
