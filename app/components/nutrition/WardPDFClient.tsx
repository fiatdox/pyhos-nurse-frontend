'use client';

import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import { Button } from 'antd';
import { PiDownloadSimpleBold } from 'react-icons/pi';
import WardReportPDF, { type WardReportPDFProps } from './WardReportPDF';

/* @react-pdf/renderer ทำงานเฉพาะฝั่งเบราว์เซอร์ หน้าที่ใช้โหลดไฟล์นี้ด้วย next/dynamic แบบปิด ssr */

export function WardPDFViewer(props: WardReportPDFProps) {
    return (
        <PDFViewer width="100%" height="100%" showToolbar>
            <WardReportPDF {...props} />
        </PDFViewer>
    );
}

export function WardPDFDownloadBtn({ fileName, ...props }: WardReportPDFProps & { fileName: string }) {
    return (
        <PDFDownloadLink document={<WardReportPDF {...props} />} fileName={fileName}>
            {({ loading }) => (
                <Button type="primary" icon={<PiDownloadSimpleBold className="text-lg" />} loading={loading}
                    className="bg-[#006b5f] hover:bg-[#005a50] border-none shadow-md">
                    ดาวน์โหลด PDF
                </Button>
            )}
        </PDFDownloadLink>
    );
}
