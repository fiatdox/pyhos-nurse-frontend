'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, DatePicker, Segmented, Spin } from 'antd';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import { useStoredChoice } from '../../lib/useStoredChoice';
import { PiCaretLeftBold, PiCaretRightBold, PiHospitalBold, PiUserGearBold } from 'react-icons/pi';
import { headers, loadMap, type Booking, type Setup } from './orLogic';
import ScheduleTab from './ScheduleTab';
import MonitorTab from './MonitorTab';
import StaffTab from './StaffTab';
import SettingsTab from './SettingsTab';
import PlanTab from './PlanTab';
import FindTab, { type Preset } from './FindTab';
import LoadTab from './LoadTab';
import DoctorTab from './DoctorTab';

dayjs.extend(buddhistEra);

/**
 * ระบบจองห้องผ่าตัด
 * ตารางจอง (ลากเลือกช่วงเวลา + ตรวจอุปกรณ์/กำลังคน) · ตารางแพทย์ (แพทย์ว่าง × ห้องว่าง) · แผนล่วงหน้า (% ใช้ห้อง/ช่องว่าง/บล็อก) · หาเวลาจองที่ดีที่สุด
 * มอนิเตอร์ห้องว่าง · ภาระงานบุคลากร · บุคลากร/ทีม · ตั้งค่าห้อง/อุปกรณ์/ประเภทเคส/บล็อก
 * เซิร์ฟเวอร์ตรวจซ้ำทุกข้อตอนบันทึก (src/utils/orBooking.ts)
 */
type View = 'sched' | 'doc' | 'plan' | 'find' | 'mon' | 'load' | 'staff' | 'rooms';
const VIEWS: { value: View; label: string }[] = [
    { value: 'sched', label: 'ตารางจอง' },
    { value: 'doc', label: 'ตารางแพทย์' },
    { value: 'plan', label: 'แผนล่วงหน้า' },
    { value: 'find', label: 'หาเวลาจอง' },
    { value: 'mon', label: 'มอนิเตอร์ห้องว่าง' },
    { value: 'load', label: 'ภาระงานบุคลากร' },
    { value: 'staff', label: 'บุคลากร/ทีม' },
    { value: 'rooms', label: 'ตั้งค่าห้อง/อุปกรณ์' },
];
const VIEW_KEY = 'or-booking.view';
const DAYS_KEY = 'or-booking.days';
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

export default function OrBookingPage() {
    const [view, pickView] = useStoredChoice<View>(VIEW_KEY, 'sched', VIEWS.map(v => v.value));
    const [date, setDate] = useState<Dayjs>(() => dayjs().startOf('day'));
    const [setup, setSetup] = useState<{ st: Setup; canManage: boolean } | null>(null);
    const [err, setErr] = useState<{ status: number | null; message: string } | null>(null);
    const [days, pickDays] = useStoredChoice<'7' | '14' | '28'>(DAYS_KEY, '7', ['7', '14', '28']);
    const [range, setRange] = useState<Booking[]>([]);
    const [rangeKey, setRangeKey] = useState('');
    const [preset, setPreset] = useState<Preset | null>(null);
    const [reloadN, setReloadN] = useState(0);
    const ymd = date.format('YYYY-MM-DD');
    const isToday = date.isSame(dayjs(), 'day');
    /* โหลดครั้งเดียวทั้งช่วง: สัปดาห์ของวันที่เลือก (เกลี่ยงานรายสัปดาห์) + จำนวนวันของแผนล่วงหน้า */
    const weekStart = date.subtract((date.day() + 6) % 7, 'day');
    const from = weekStart.format('YYYY-MM-DD');
    const wkEnd = weekStart.add(6, 'day'), planEnd = date.add(Number(days) - 1, 'day');
    const to = (planEnd.isAfter(wkEnd) ? planEnd : wkEnd).format('YYYY-MM-DD');
    const day = useMemo(() => range.filter(b => b.op_date === ymd), [range, ymd]);
    const wkEndYmd = wkEnd.format('YYYY-MM-DD');
    const weekLoad = useMemo(() => loadMap(range.filter(b => b.op_date >= from && b.op_date <= wkEndYmd)), [range, from, wkEndYmd]);


    const reload = useCallback(() => setReloadN(n => n + 1), []);
    useEffect(() => {
        let alive = true;
        axios.get('/api/v1/or/setup', { headers: headers() })
            .then(res => { if (alive) { setSetup({ st: { ...res.data.data, blocks: res.data.data.blocks ?? [], today: res.data.today ?? dayjs().format('YYYY-MM-DD') }, canManage: !!res.data.can_manage }); setErr(null); } })
            .catch(e => { if (alive) setErr({ status: axios.isAxiosError(e) ? e.response?.status ?? null : null, message: (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'โหลดข้อมูลไม่สำเร็จ' }); });
        return () => { alive = false; };
    }, [reloadN]);
    useEffect(() => {
        let alive = true;
        const k = `${from}:${to}:${reloadN}`;
        axios.get('/api/v1/or/bookings', { params: { from, to }, headers: headers() })
            .then(res => { if (alive) { setRange(res.data.data ?? []); setRangeKey(k); } })
            .catch(() => { if (alive) { setRange([]); setRangeKey(k); } });
        return () => { alive = false; };
    }, [from, to, reloadN]);
    const dayLoading = rangeKey !== `${from}:${to}:${reloadN}`;
    /** ไปตารางจองของวันนั้น (พร้อมช่วงที่เลือกไว้ ถ้ามี) */
    const openDay = (d: string, p: Preset | null = null) => { setDate(dayjs(d).startOf('day')); setPreset(p); pickView('sched'); };

    return (
        <div className="min-h-screen bg-slate-50 font-sans dark:bg-[#141414]">
            <Navbar />
            <div className="mx-auto max-w-[1600px] space-y-3 p-3 sm:p-4">
                <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm">
                    <div className="rounded-xl bg-teal-700 p-2.5 shadow-md"><PiHospitalBold className="h-6 w-6 text-white" /></div>
                    <h1 className="m-0 text-lg font-bold">ระบบจองห้องผ่าตัด</h1>
                    <Segmented value={view} onChange={v => pickView(v as View)} options={VIEWS} className="max-w-full overflow-x-auto" />
                    {view !== 'rooms' && view !== 'find' ? (
                        <div className="ml-auto flex flex-wrap items-center gap-1.5">
                            <Button aria-label="วันก่อนหน้า" icon={<PiCaretLeftBold />} onClick={() => setDate(d => d.subtract(1, 'day'))} />
                            <span className="min-w-52 text-center font-semibold">วัน{DAYS[date.day()]}ที่ {date.locale('th').format('D MMM BBBB')}</span>
                            <Button aria-label="วันถัดไป" icon={<PiCaretRightBold />} onClick={() => setDate(d => d.add(1, 'day'))} />
                            <DatePicker value={date} onChange={d => d && setDate(d.startOf('day'))} format="DD/MM/BBBB" allowClear={false} style={{ width: 130 }} />
                            <Button onClick={() => setDate(dayjs().startOf('day'))} disabled={isToday}>วันนี้</Button>
                        </div>
                    ) : null}
                    {setup?.canManage && (
                        <Link href="/or/managers" className="text-xs text-gray-500 hover:text-(--brand-text) flex items-center gap-1"><PiUserGearBold /> ผู้ดูแลห้องผ่าตัด</Link>
                    )}
                </div>

                {err ? (
                    <Alert type={err.status === 403 || err.status === 503 ? 'warning' : 'error'} showIcon
                        title={err.status === 403 ? 'ไม่มีสิทธิ์ใช้ระบบจองห้องผ่าตัด' : err.status === 503 ? 'ระบบจองห้องผ่าตัดยังไม่พร้อม' : 'โหลดข้อมูลไม่สำเร็จ'}
                        description={err.status === 503 ? 'ยังไม่ได้สร้างตารางในฐานข้อมูล (sql/2026-12-15_or_booking.sql)' : err.message} />
                ) : !setup ? (
                    <div className="py-20 text-center"><Spin /></div>
                ) : (
                    <Spin spinning={dayLoading && view !== 'rooms' && view !== 'find'}>
                        {view === 'sched' && <ScheduleTab key={`${ymd}:${preset?.id ?? 0}`} st={setup.st} date={ymd} day={day} weekLoad={weekLoad} preset={preset?.date === ymd ? preset : null} reload={reload} isToday={isToday} />}
                        {view === 'doc' && <DoctorTab st={setup.st} date={ymd} bookings={range} weekLoad={weekLoad} setDate={d => setDate(dayjs(d).startOf('day'))} openDay={openDay} />}
                        {view === 'plan' && <PlanTab st={setup.st} from={ymd} days={Number(days)} setDays={n => pickDays(String(n) as '7' | '14' | '28')} bookings={range} canManage={setup.canManage} reload={reload} openDay={openDay} />}
                        {view === 'find' && <FindTab st={setup.st} onPick={p => openDay(p.date, p)} />}
                        {view === 'mon' && <MonitorTab st={setup.st} date={ymd} day={day} isToday={isToday} />}
                        {view === 'load' && <LoadTab st={setup.st} from={ymd} days={Number(days)} setDays={n => pickDays(String(n) as '7' | '14' | '28')} bookings={range} openDay={openDay} />}
                        {view === 'staff' && <StaffTab st={setup.st} date={ymd} day={day} canManage={setup.canManage} reload={reload} />}
                        {view === 'rooms' && <SettingsTab st={setup.st} canManage={setup.canManage} reload={reload} />}
                    </Spin>
                )}
            </div>
        </div>
    );
}
