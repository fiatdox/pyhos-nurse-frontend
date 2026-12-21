'use client';

import type { EChartsOption } from 'echarts';
import { App, Button, Dropdown } from 'antd';
import { PiDownloadSimpleBold, PiImageBold, PiMicrosoftExcelLogoBold } from 'react-icons/pi';
import { Section, useChart } from '../../lib/dashboardKit';
import { exportChartExcel, exportChartImage, type Scope, type Sheet } from './exports';

function Plot({ option, height, deps }: { option: EChartsOption; height: number; deps: unknown[] }) {
    const ref = useChart(option, deps);
    return <div ref={ref} style={{ height }} />;
}

/**
 * การ์ดกราฟที่ส่งออกได้ เป็นรูปภาพ (PNG) หรือข้อมูลของกราฟ (Excel)
 * ส่ง children มาแทนเมื่อบนจอแสดงแบบอื่น (ตาราง / รายการ) โดยไฟล์ที่ส่งออกยังเป็นกราฟเดิม
 */
export default function ChartSection({ title, exportTitle = title, hint, note, extra, chart, height, deps, dark, sheet, scope, disabled, children }: {
    title: string; exportTitle?: string; hint?: string;
    /** ข้อความกำกับในไฟล์ที่ส่งออก เช่น ชนิดวัน หรือแสดงแค่บางหอ */
    note?: string;
    extra?: React.ReactNode;
    chart: (dark: boolean) => EChartsOption; height: number;
    /** กราฟบนจอวาดใหม่เมื่อค่าเหล่านี้เปลี่ยน จำนวนต้องคงที่ */
    deps: unknown[];
    dark: boolean; sheet: () => Sheet; scope: Scope;
    /** ระหว่างโหลดหรือโหลดไม่สำเร็จ ข้อมูลบนจอยังเป็นของตัวกรองเดิม ห้ามส่งออก */
    disabled?: boolean; children?: React.ReactNode;
}) {
    const { message } = App.useApp();
    const run = async (kind: string) => {
        try {
            if (kind === 'png') await exportChartImage(exportTitle, scope, chart(false), height, note);
            else exportChartExcel(exportTitle, scope, sheet(), note);
        } catch {
            message.error('ส่งออกไม่สำเร็จ ลองอีกครั้ง');
        }
    };
    return (
        <Section title={title} hint={hint} extra={
            <div className="flex flex-wrap items-center justify-end gap-2 py-1">
                {extra && <div className="hidden sm:flex flex-wrap justify-end gap-2">{extra}</div>}
                <Dropdown trigger={['click']} disabled={disabled} menu={{
                    onClick: ({ key }) => run(key),
                    items: [
                        { key: 'png', icon: <PiImageBold size={16} />, label: 'รูปภาพ (PNG)' },
                        { key: 'xlsx', icon: <PiMicrosoftExcelLogoBold size={16} />, label: 'ข้อมูล (Excel)' },
                    ],
                }}>
                    <Button size="small" icon={<PiDownloadSimpleBold />} aria-label={`ส่งออก ${title}`}>
                        <span className="hidden sm:inline">ส่งออก</span>
                    </Button>
                </Dropdown>
            </div>
        }>
            {/* จอแคบ: ตัวเลือกลงมาอยู่เหนือกราฟ ไม่งั้นเบียดหัวเรื่องจนอ่านไม่ได้ */}
            {extra && <div className="flex sm:hidden flex-wrap gap-2 mb-3">{extra}</div>}
            {children ?? <Plot option={chart(dark)} height={height} deps={[...deps, dark]} />}
        </Section>
    );
}
