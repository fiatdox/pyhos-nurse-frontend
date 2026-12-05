'use client';

import React, { useMemo, useState } from 'react';
import Navbar from '../../components/Navbar';
import NestPie from '@/app/components/ic/NestPie';
import LineSmooth from '@/app/components/ic/LineSmooth';
import MdroSankey from '@/app/components/ic/MdroSankey';
import IcAnalytics from '@/app/components/ic/IcAnalytics';
import SpecimenOrganisms from '@/app/components/ic/SpecimenOrganisms';
import { currentFiscalYear, fiscalYearOptions } from '@/app/lib/fiscalYear';
import { PERIOD_MAX_DAYS, RANGE_PRESETS, beDay, type IcPeriod } from '@/app/lib/icPeriod';
import { Card, DatePicker, Segmented, Select } from 'antd';
import { PiCalendarBlankBold } from 'react-icons/pi';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';

dayjs.extend(buddhistEra);

/** ย้อนหลังได้กี่ปีงบ นับรวมปีปัจจุบัน */
const FY_SPAN = 6;

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const DashboardPage = () => {
  const current = useMemo(() => currentFiscalYear(), []);
  const [kind, setKind] = useState<'fy' | 'range'>('fy');
  const [fy, setFy] = useState(current);
  /* ค่าเริ่มต้นของช่วงกำหนดเอง = 3 เดือนล่าสุด */
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => RANGE_PRESETS[1].range());

  const options = useMemo(() => fiscalYearOptions(FY_SPAN, current), [current]);

  const period: IcPeriod = useMemo(
    () => (kind === 'fy' ? { kind: 'fy', fy } : { kind: 'range', from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD') }),
    [kind, fy, range],
  );

  /* ช่วงวันที่ที่ใช้นับ บอกไว้ตรงหัวหน้า ให้รู้ว่าตัวเลขทุกกราฟนับจากช่วงไหน */
  const rangeText = useMemo(() => {
    if (period.kind === 'range') {
      const days = range[1].startOf('day').diff(range[0].startOf('day'), 'day') + 1;
      return `${beDay(period.from)} – ${beDay(period.to)} (${days} วัน) · เทียบกับช่วงเดียวกันของปีก่อน`;
    }
    const start = `1 ${TH_MONTH[9]} ${fy - 1}`;
    if (fy !== current) return `${start} – 30 ${TH_MONTH[8]} ${fy}`;
    const d = new Date();
    return `${start} – ${d.getDate()} ${TH_MONTH[d.getMonth()]} ${d.getFullYear() + 543} (ถึงวันนี้)`;
  }, [period, fy, current, range]);

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-full mx-auto space-y-6">
        {/* ช่วงเวลา — ใช้กับทุกกราฟในหน้านี้ */}
        <div className="flex flex-wrap items-center gap-3">
          <Segmented value={kind} onChange={v => setKind(v as 'fy' | 'range')}
            options={[{ value: 'fy', label: 'ปีงบประมาณ' }, { value: 'range', label: 'กำหนดช่วงเอง' }]} aria-label="รูปแบบช่วงเวลา" />
          {kind === 'fy' ? (
            <Select
              value={fy}
              onChange={setFy}
              options={options}
              className="min-w-56"
              suffixIcon={<PiCalendarBlankBold />}
              aria-label="เลือกปีงบประมาณ"
            />
          ) : (
            <DatePicker.RangePicker
              value={range}
              onChange={v => { if (v?.[0] && v[1]) setRange([v[0], v[1]]); }}
              format="DD/MM/BBBB"
              allowClear={false}
              maxDate={dayjs()}
              presets={RANGE_PRESETS.map(p => ({ label: p.label, value: p.range() as [Dayjs, Dayjs] }))}
              /* ยาวได้ไม่เกิน 366 วัน — การเทียบ "ช่วงเดียวกันของปีก่อน" จะไม่ซ้อนกับช่วงที่เลือก */
              disabledDate={(d, info) => {
                if (d.isAfter(dayjs(), 'day')) return true;
                const from = info?.from;
                return !!from && Math.abs(d.startOf('day').diff(from.startOf('day'), 'day')) >= PERIOD_MAX_DAYS;
              }}
              aria-label="ช่วงวันที่"
            />
          )}
          <span className="text-sm text-gray-500">{rangeText}</span>
        </div>

        {/* วิเคราะห์เชิงลึก: เทียบปีก่อน อัตราต่อวันนอน ติดในโรงพยาบาล กลุ่มก้อน ใช้ช่วงเดียวกับกราฟด้านล่าง */}
        <IcAnalytics period={period} />

        {/* เชื้อที่พบตามสิ่งส่งตรวจ — นับทุกเชื้อที่เพาะขึ้น ไม่ใช่เฉพาะดื้อยา */}
        <Card
          className="shadow-xl rounded-2xl border-none"
          title={
            <div className="flex flex-col py-1">
              <span className="text-lg font-bold text-teal-700">เชื้อที่พบตามสิ่งส่งตรวจ</span>
              <span className="text-xs font-normal text-slate-500 whitespace-normal">นับทุกเชื้อที่เพาะขึ้น (ผลเชื้อ ไม่ใช่คน) · Blood I/II/III รวมเป็น Blood · ชี้ที่แท่งเพื่อดูจำนวนแต่ละกลุ่มดื้อยา</span>
            </div>
          }
        >
          <SpecimenOrganisms period={period} />
        </Card>

        {/* Container สำหรับแบ่ง 50/50 */}
        <div className="flex flex-col lg:flex-row gap-6">

          {/* Chart ที่ 1 (50%) */}
          <div className="w-full lg:w-1/2">
            <Card
              className="shadow-xl rounded-2xl border-none"
              title={<span className="text-lg font-bold text-emerald-700">Infection Trends</span>}
            >
              <div style={{ width: '100%', height: '450px' }}>
                <LineSmooth period={period} />
              </div>
            </Card>
          </div>

          {/* Chart ที่ 2 (50%) */}
          <div className="w-full lg:w-1/2">
            <Card
              className="shadow-xl rounded-2xl border-none bg-white"
              title={<span className="text-lg font-bold text-blue-700">ผลเพาะเชื้อดื้อยาตามหน่วยงานที่ส่งตรวจ</span>}
            >
              <div className="flex items-center justify-center text-gray-400" style={{ width: '100%', height: '450px' }}>
                <NestPie period={period} />
              </div>
            </Card>
          </div>

        </div>

        {/* กราฟเส้นทางเชื้อดื้อยา วางเต็มความกว้าง เพราะมีสามคอลัมน์และป้ายชื่อเชื้อยาว */}
        <Card
          className="shadow-xl rounded-2xl border-none"
          title={<span className="text-lg font-bold text-rose-700">เส้นทางเชื้อดื้อยา (MDRO Pathway)</span>}
        >
          <div style={{ width: '100%', height: '560px' }}>
            <MdroSankey period={period} />
          </div>
        </Card>
      </div>
    </div>
  );
};

export default DashboardPage;
