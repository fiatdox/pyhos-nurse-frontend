'use client';

import { PDFViewer, PDFDownloadLink } from '@react-pdf/renderer';
import { Button } from 'antd';
import { PiDownloadSimpleBold } from 'react-icons/pi';
import PaymentReportPDF, { type PaymentReportPDFProps } from './PaymentReportPDF';

/* @react-pdf/renderer ทำงานเฉพาะฝั่งเบราว์เซอร์ หน้าหลักโหลดไฟล์นี้ด้วย next/dynamic แบบปิด ssr */

export function PaymentPDFViewer(props: PaymentReportPDFProps) {
    return (
        <PDFViewer width="100%" height="100%" showToolbar>
            <PaymentReportPDF {...props} />
        </PDFViewer>
    );
}

export function PaymentPDFDownloadBtn({ fileName, ...props }: PaymentReportPDFProps & { fileName: string }) {
    return (
        <PDFDownloadLink document={<PaymentReportPDF {...props} />} fileName={fileName}>
            {({ loading }) => (
                <Button type="primary" icon={<PiDownloadSimpleBold className="text-lg" />} loading={loading}
                    className="bg-[#006b5f] hover:bg-[#005a50] border-none shadow-md">
                    ดาวน์โหลด PDF
                </Button>
            )}
        </PDFDownloadLink>
    );
}
