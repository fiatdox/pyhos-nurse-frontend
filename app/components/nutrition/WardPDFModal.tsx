'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import dayjs from 'dayjs';
import { Modal, Button, Select, Checkbox } from 'antd';
import type { WardMealRow, BillContractRow, SnackContractRow } from './FoodBillingTables';

const WardPDFViewer = dynamic(() => import('./WardPDFClient').then(m => m.WardPDFViewer), {
    ssr: false, loading: () => <div className="flex h-full items-center justify-center text-gray-500">กำลังสร้าง PDF…</div>,
});
const WardPDFDownloadBtn = dynamic(() => import('./WardPDFClient').then(m => m.WardPDFDownloadBtn), { ssr: false });

interface Props {
    open: boolean;
    onClose: () => void;
    /** ยอดมื้อรายตึก × วัน × ประเภท (ต้องมี order_date) */
    rows: WardMealRow[];
    /** หัวรายงาน เช่น ชื่อบริษัท / งานโภชนาการ */
    issuer: string;
    range: [dayjs.Dayjs, dayjs.Dayjs];
    printedBy: string;
    /** ยอดเงินตามสัญญา (รวมทุกตึก) แสดงท้ายหน้าสรุปเมื่อพิมพ์ทุกตึก */
    contracts?: BillContractRow[];
    /** ค่าของว่างผู้บริจาคโลหิต (จำนวนชุด × ราคาต่อชุด) */
    snacks?: SnackContractRow[];
}

/** กล่องพิมพ์รายงานตามตึก (PDF): เลือกทุกตึกหรือตึกเดียว · หน้าสรุป + ตึกละหน้า */
export default function WardPDFModal({ open, onClose, rows, issuer, range, printedBy, contracts, snacks }: Props) {
    const [ward, setWard] = useState<string | null>(null);
    const [perWard, setPerWard] = useState(true);
    const wards = useMemo(() => [...new Map(rows.filter(r => r.meals > 0).map(r => [r.ward, r.ward_name])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1], 'th')), [rows]);
    const sel = ward && wards.some(w => w[0] === ward) ? ward : null;

    /* เวลาพิมพ์คงที่ตอนเปิดกล่อง ไม่ให้ PDF สร้างใหม่ทุกครั้งที่ render */
    const printedAt = useMemo(() => (open ? dayjs().format('DD/MM/BBBB HH:mm น.') : ''), [open]);
    const props = {
        issuer,
        periodLabel: `${range[0].format('D MMMM BBBB')} – ${range[1].format('D MMMM BBBB')}`,
        rows, onlyWard: sel, perWardPages: perWard, printedBy, printedAt, contracts, snacks,
    };
    const wardName = sel ? wards.find(w => w[0] === sel)?.[1] : 'ทุกตึก';

    return (
        <Modal
            open={open}
            onCancel={onClose}
            width="90%"
            style={{ top: 24 }}
            styles={{ body: { height: 'calc(100vh - 220px)', padding: 0 } }}
            destroyOnHidden
            title={(
                <div className="flex flex-wrap items-center gap-3 pr-8">
                    <span className="font-semibold">รายงานยอดอาหารตามตึก (PDF)</span>
                    <Select size="small" className="min-w-56" value={sel ?? '__all'} showSearch optionFilterProp="label"
                        onChange={v => setWard(v === '__all' ? null : v)}
                        options={[{ value: '__all', label: `ทุกตึก (${wards.length})` }, ...wards.map(([id, name]) => ({ value: id, label: name }))]} />
                    <Checkbox checked={perWard} onChange={e => setPerWard(e.target.checked)} className="text-sm font-normal">
                        แจกแจงรายวัน ตึกละหน้า
                    </Checkbox>
                </div>
            )}
            footer={[
                <Button key="close" onClick={onClose}>ปิด</Button>,
                ...(rows.length > 0 ? [<WardPDFDownloadBtn key="dl" {...props}
                    fileName={`ยอดอาหารตามตึก_${wardName}_${range[0].format('YYYY-MM-DD')}_${range[1].format('YYYY-MM-DD')}.pdf`} />] : []),
            ]}
        >
            {open && (rows.length > 0
                ? <WardPDFViewer {...props} />
                : <div className="flex h-full items-center justify-center text-gray-500">ไม่มียอดอาหารในช่วงที่เลือก</div>)}
        </Modal>
    );
}
