'use client';

import React, { useState, useEffect } from 'react';
import { Card, Modal, DatePicker, Select, message, Spin, Button, Tooltip, Alert } from 'antd';
import { TableSkeleton } from '@/app/components/Skeletons';
import { PiMagicWandBold, PiCalendarCheckBold, PiCaretLeftBold, PiCaretRightBold, PiUsersThreeBold, PiClockBold, PiWarningBold } from 'react-icons/pi';
import dayjs from 'dayjs';
import 'dayjs/locale/th';
import axios from 'axios';
import Navbar from '@/app/components/Navbar';
import { WardGroupNote, type WardGroupInfo } from '@/app/lib/wardGroup';

const { Option } = Select;

/** ร่างที่ตัวจัดเวรอัตโนมัติคืนมา — ยังไม่ได้บันทึกลงฐานข้อมูล */
interface AutoDraft {
  month: string;
  days_in_month: number;
  assignments: { staff_id: number; shift_date: string; shift_code: string; nurse_shift_type_id: number | null }[];
  summary: { assigned: number; needed: number; locked: number; gap_shifts: number };
  impossible_positions: { staff_position_id: number; shifts_per_day: number }[];
  per_staff: { staff_id: number; fullname: string; code: string; total: number; nights: number; days_off: number }[];
  rules: { maxConsecutiveDays: number; minDaysOffPerMonth: number; forbidNightThenMorning: boolean };
  notes: string[];
}

const HOLIDAY_TYPE_LABEL: Record<string, string> = {
  public: 'วันหยุดราชการ',
  substitution: 'วันหยุดชดเชย',
  special: 'มติ ครม.',
  organization: 'เฉพาะโรงพยาบาล',
};
dayjs.locale('th');

interface StaffRecord {
  id: number;
  name: string;
  position: string;
}

interface NurseShiftType {
  nurse_shift_type_id: number;
  code: string;
  name: string;
  description: string;
  admission_change_shift_type_id: number;
  display_order: number;
}

interface DutyState {
  [empId: number]: {
    [day: number]: string[];
  };
}

export default function ShiftMatrix() {
  const [messageApi, contextHolder] = message.useMessage();
  const [currentDate, setCurrentDate] = useState(dayjs());
  const daysInMonth = currentDate.daysInMonth();
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  /*
    ตัวเลือกเป็น "หน่วย" ไม่ใช่หอ — หอที่ใช้พยาบาลทีมเดียวกัน (เช่น Nursery + NICU) เป็นตัวเลือกเดียว
    ค่าที่เลือกคือรหัสหอหลัก เวรจึงลงที่หอหลักที่เดียว ไม่แตกเป็นสองตารางที่ต้องคอยดูไม่ให้ชนกัน
  */
  const [wards, setWards] = useState<WardGroupInfo[]>([]);
  const [selectedWard, setSelectedWard] = useState<string | null>(null);
  const selectedUnit = wards.find(w => w.primary_code === selectedWard) ?? null;
  const [dataSource, setDataSource] = useState<StaffRecord[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  const [dutyData, setDutyData] = useState<DutyState>({});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{ empId: number; day: number } | null>(null);
  const [tempShifts, setTempShifts] = useState<string[]>([]);
  // เจ้าหน้าที่ที่กำลังจัดเวรให้ — ต้องโชว์ชื่อบนหัว modal ไม่งั้นคลิกผิดแถวแล้วไม่รู้ตัว
  const [editingStaff, setEditingStaff] = useState<StaffRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingShift, setSavingShift] = useState(false);
  // id ของเวรที่มีอยู่จริงในฐานข้อมูล ใช้ตอนล้างเวรทั้งวัน
  const [existingIds, setExistingIds] = useState<number[]>([]);
  // ผู้ใช้แตะตัวเลือกไปแล้วหรือยัง — กันข้อมูลที่โหลดมาทีหลังทับสิ่งที่เพิ่งเลือก
  const [touched, setTouched] = useState(false);
  const [shiftTypes, setShiftTypes] = useState<NurseShiftType[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  // วันหยุดที่ประกาศไว้ เก็บเป็น map ของ 'YYYY-MM-DD' เพื่อค้นทีละวันได้เร็ว
  const [holidays, setHolidays] = useState<Record<string, { name: string; type: string }>>({});
  // ร่างตารางเวรที่ตัวจัดอัตโนมัติเสนอมา — ยังไม่ได้บันทึกจนกว่าจะกดยืนยัน
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [draft, setDraft] = useState<AutoDraft | null>(null);

  // โหลด ward list และชั่วโมงเวร
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        const headers = token ? { Authorization: `Bearer ${token}` } : {};

        try {
          const parts = token?.split('.');
          if (parts && parts.length === 3) {
            const decoded = JSON.parse(atob(parts[1]));
            if (decoded.id) setUserId(String(decoded.id));
          }
        } catch { /* ignore decode error */ }

        const response = await axios.get('/api/v1/system/ward-units', { headers });
        const wardList = Array.isArray(response.data) ? response.data : response.data?.data || [];
        setWards(wardList);

        const shiftsRes = await axios.get('/api/v1/nurse/nurse-shift-types', { headers });
        if (shiftsRes.data?.success) {
          setShiftTypes(shiftsRes.data.data.sort((a: any, b: any) => a.display_order - b.display_order));
        }
      } catch (error) {
        // console.error("Error fetching initial data:", error);
        messageApi.error("เกิดข้อผิดพลาดในการโหลดข้อมูลเบื้องต้น");
      }
    };
    fetchInitialData();
  }, [messageApi]);

  // วันหยุดผูกกับปี ไม่ใช่หอผู้ป่วย จึงโหลดใหม่เฉพาะตอนข้ามปี ไม่ใช่ทุกครั้งที่เปลี่ยนเดือน
  const viewYear = currentDate.year();
  useEffect(() => {
    const year = viewYear;
    const fetchHolidays = async () => {
      try {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await axios.get('/api/v1/holidays/', { headers, params: { year } });
        const map: Record<string, { name: string; type: string }> = {};
        for (const h of res.data?.data ?? []) {
          map[h.holiday_date] = { name: h.name_th, type: h.holiday_type };
        }
        setHolidays(map);
      } catch {
        // ไม่มีวันหยุดก็ยังจัดเวรได้ ไม่ต้องรบกวนผู้ใช้ด้วย error
        setHolidays({});
      }
    };
    fetchHolidays();
  }, [viewYear]);

  // โหลดข้อมูลตารางเวรภาพรวมทั้งหมดเมื่อเลือก Ward หรือเปลี่ยนเดือน/ปี
  useEffect(() => {
    const fetchShiftData = async () => {
      if (!selectedWard) return;

      try {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        const headers = token ? { Authorization: `Bearer ${token}` } : {};

        const response = await axios.post('/api/v1/nurse/nurse-schedule-by-date', {
          ward: selectedWard,
          date: currentDate.format('YYYY-MM')
        }, { headers });

        const resData = response.data?.data || response.data || [];

        const newDutyData: DutyState = {};
        resData.forEach((item: any) => {
          const empId = item.staff_id;
          const day = dayjs(item.shift_date).date(); // แปลงเวลาจาก ISO เป็นตัวเลขวันที่ 1-31
          const shiftStr = item.shift_code; // ใช้ค่า code ตรงๆ

          if (!newDutyData[empId]) newDutyData[empId] = {};
          if (!newDutyData[empId][day]) newDutyData[empId][day] = [];
          newDutyData[empId][day].push(shiftStr);
        });

        setDutyData(newDutyData);
      } catch (error) {
        // console.error("Error fetching shift data by date:", error);
      }
    };

    fetchShiftData();
  }, [selectedWard, currentDate]);

  // โหลดรายชื่อเจ้าหน้าที่เมื่อเลือก ward
  const handleWardChange = async (value: string) => {
    setSelectedWard(value);
    setDataSource([]);
    setDutyData({});
    setLoadingStaff(true);
    try {
      const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const response = await axios.get(`/api/v1/staffs/ward-staffs/${value}`, { headers, params: { unit: 1 } });
      const resData = Array.isArray(response.data) ? response.data : response.data?.data || [];

      const staffRecords: StaffRecord[] = resData.map((s: any) => ({
        id: s.staff_id,
        name: s.fullname,
        position: s.position_name,
      }));

      setDataSource(staffRecords);
    } catch (error) {
      // console.error("Error fetching ward staffs:", error);
      messageApi.error("ไม่สามารถดึงรายชื่อเจ้าหน้าที่ได้");
    } finally {
      setLoadingStaff(false);
    }
  };

  const handleCellClick = async (record: StaffRecord, day: number) => {
    // 1. นำข้อมูลเก่าใน state มาแสดงทันทีก่อน เพื่อให้ UI ตอบสนองได้รวดเร็ว (ไม่มีดีเลย์)
    const currentShifts = dutyData[record.id]?.[day] || [];
    setEditingCell({ empId: record.id, day });
    setEditingStaff(record);
    setTempShifts(currentShifts);
    setExistingIds([]);
    setTouched(false);
    setLoadingDetail(true);
    setIsModalOpen(true);

    // 2. เรียก API ดึงข้อมูลล่าสุดจากฐานข้อมูล
    try {
      const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const shift_date = currentDate.date(day).format('YYYY-MM-DD');

      // เปลี่ยนจาก GET เป็น POST และแนบข้อมูลไปกับ Body แทน Params
      const response = await axios.post('/api/v1/nurse/nurse-schedule-detail', {
        ward: selectedWard,
        shift_date: shift_date,
        staff_id: record.id
      }, { headers });

      const resData = Array.isArray(response.data) ? response.data : response.data?.data || [];
      
      // 3. เลิกแมปเป็นภาษาไทย ใช้รหัสตรงไปเลยได้เลย
      const fetchedShifts = resData
        .map((s: any) => s.shift_code)
        .filter(Boolean); // กรองค่าว่างออก

      // เก็บ id ไว้ใช้ตอนล้างเวรทั้งวัน — API ลบรับเป็น id เท่านั้น
      setExistingIds(resData.map((s: any) => s.shift_assignment_id).filter(Boolean));

      // 4. อัปเดตตัวเลือกให้สถานะ Checked ตรงกับข้อมูลที่ดึงมา
      //    ข้ามถ้าผู้ใช้กดเลือกไปแล้วระหว่างรอ ไม่งั้นสิ่งที่เพิ่งกดจะถูกทับหายไป
      setTouched(prevTouched => {
        if (!prevTouched) setTempShifts(fetchedShifts);
        return prevTouched;
      });

      // 5. (ทางเลือก) อัปเดตตารางหลักไปพร้อมๆ กัน เผื่อข้อมูลในตารางยังไม่อัปเดต
      setDutyData((prev) => ({
        ...prev,
        [record.id]: {
          ...(prev[record.id] || {}),
          [day]: fetchedShifts,
        },
      }));
    } catch (error: any) {
      if (error.response?.status === 404) {
      } else {
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  /**
   * ล้างเวรของวันนั้นออกทั้งหมด
   *
   * เดิมทำไม่ได้เลย เพราะปุ่มบันทึกบังคับว่าต้องเลือกอย่างน้อย 1 รายการ
   * พอจัดเวรผิดคนหรือผิดวัน จึงได้แค่เปลี่ยนเป็นเวรอื่น เอาออกไม่ได้
   * ต้องใช้ API ลบแยก เพราะ API บันทึกไม่รับรายการว่าง
   */
  const handleClearDay = async () => {
    if (!editingCell) return;
    if (existingIds.length === 0) {
      // ยังไม่เคยบันทึกลงฐานข้อมูล ล้างแค่ตัวเลือกบนจอก็พอ
      setTempShifts([]);
      setTouched(true);
      return;
    }
    setSavingShift(true);
    try {
      const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      await axios.delete('/api/v1/nurse/nurse-schedules-delete', { headers, data: existingIds });
      setDutyData((prev) => ({
        ...prev,
        [editingCell.empId]: { ...prev[editingCell.empId], [editingCell.day]: [] },
      }));
      messageApi.success('ล้างเวรของวันนี้แล้ว');
      setIsModalOpen(false);
      setEditingCell(null);
    } catch {
      messageApi.error('ล้างเวรไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSavingShift(false);
    }
  };

  const handleModalOk = async () => {
    if (editingCell) {
      // ไม่เลือกอะไรเลย = ตั้งใจจะเอาเวรออก ส่งไปทางเดียวกับปุ่มล้างเวร
      // API บันทึกไม่รับรายการว่าง เดิมจึงขึ้นเตือนแล้วตัน ทำอะไรต่อไม่ได้
      if (tempShifts.length === 0) {
        await handleClearDay();
        return;
      }
      setSavingShift(true);

      // 1. จัดเตรียมข้อมูล JSON Payload
      const payload = tempShifts.map(shiftCode => {
        const shiftType = shiftTypes.find(t => t.code === shiftCode);
        return {
          staff_id: editingCell.empId,
          shift_date: currentDate.date(editingCell.day).format('YYYY-MM-DD'),
          shift_code: shiftCode,
          nurse_shift_type_id: shiftType?.nurse_shift_type_id ?? 0,
          admission_change_shift_type_id: shiftType?.admission_change_shift_type_id ?? 0,
          description: shiftType?.description ?? '',
          ward: selectedWard,
          created_by: userId
        };
      });

      // 2. การยิง API เพื่อบันทึกข้อมูล
      try {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        await axios.post('/api/v1/nurse/nurse-schedules', payload, { headers });
        messageApi.success('บันทึกเวรสำเร็จ');
      } catch (error: any) {
        if (error.response?.status === 404) {
          messageApi.error(`ไม่พบ API (404): ${error.config?.url}`);
        } else {
          messageApi.error('เกิดข้อผิดพลาดในการบันทึกเวร');
        }
        return; // หาก API Error จะไม่อัปเดตตารางและไม่ปิด Modal
      } finally {
        setSavingShift(false);
      }

      // 3. อัปเดตข้อมูลบนหน้าจอ (UI) เมื่อบันทึกสำเร็จ
      setDutyData((prev) => ({
        ...prev,
        [editingCell.empId]: {
          ...prev[editingCell.empId],
          [editingCell.day]: tempShifts,
        },
      }));
    }
    setIsModalOpen(false);
    setEditingCell(null);
  };

  /*
    ขอร่างตารางเวรจากเซิร์ฟเวอร์ — endpoint นี้อ่านอย่างเดียว ไม่เขียนอะไรลงฐาน
    แยกขั้นตอน "เสนอ" กับ "บันทึก" ออกจากกัน เพราะตารางเวรกระทบรายได้และชีวิตคน
    ไม่ควรมีอะไรลงฐานข้อมูลโดยที่หัวหน้าเวรยังไม่เห็นว่าจะได้อะไร
  */
  const handleGenerate = async () => {
    if (!selectedWard) return;
    setGenerating(true);
    try {
      const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post('/api/v1/nurse/auto-schedule', {
        ward: selectedWard,
        month: currentDate.format('YYYY-MM'),
      }, { headers });
      setDraft(res.data?.data ?? null);
    } catch (error) {
      const msg = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      messageApi.error(msg ?? 'สร้างร่างตารางเวรไม่สำเร็จ');
    } finally {
      setGenerating(false);
    }
  };

  /** บันทึกร่างผ่านเส้นทางบันทึกเดิม ไม่ได้เขียนฐานข้อมูลด้วยทางลัดของตัวเอง */
  const handleApplyDraft = async () => {
    if (!draft || !selectedWard) return;
    setApplying(true);
    try {
      const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const payload = draft.assignments.map(a => ({
        staff_id: a.staff_id,
        shift_date: a.shift_date,
        shift_code: a.shift_code,
        nurse_shift_type_id: a.nurse_shift_type_id ?? 0,
        ward: selectedWard,
        created_by: userId,
      }));
      await axios.post('/api/v1/nurse/nurse-schedules', payload, { headers });

      // วาดลงตารางทันที ไม่ต้องรอโหลดใหม่ทั้งเดือน
      setDutyData(prev => {
        const next: DutyState = { ...prev };
        for (const a of draft.assignments) {
          const day = Number(a.shift_date.slice(-2));
          next[a.staff_id] = { ...(next[a.staff_id] ?? {}), [day]: [a.shift_code] };
        }
        return next;
      });
      setDraft(null);
      messageApi.success(`บันทึกตารางเวรแล้ว ${payload.length} เวร`);
    } catch {
      messageApi.error('บันทึกร่างไม่สำเร็จ');
    } finally {
      setApplying(false);
    }
  };

  const isWeekend = (day: number) => {
    const dayOfWeek = currentDate.date(day).day();
    return dayOfWeek === 0 || dayOfWeek === 6; // 0 = วันอาทิตย์, 6 = วันเสาร์
  };

  /*
    วันหยุดที่ประกาศ ต่างจากเสาร์–อาทิตย์ตรงที่มองจากปฏิทินไม่ออก
    จึงต้องเน้นให้เห็นชัดกว่า และวันหยุดที่ตรงกับเสาร์–อาทิตย์ให้สีวันหยุดชนะ
    เพราะเป็นข้อมูลที่ผู้จัดเวรยังไม่รู้ ส่วนเสาร์อาทิตย์เขารู้อยู่แล้ว
  */
  const holidayOf = (day: number) => holidays[currentDate.date(day).format('YYYY-MM-DD')];

  /* ---------------- ตารางเวร: ทุกช่องกว้าง/สูงเท่ากัน (table-fixed + colgroup) ---------------- */
  type Kind = 'M' | 'A' | 'N' | 'OFF' | 'X';
  /** ชนิดของรหัสเวร: เวรหลัก (จากตัวอักษรแรก) และเป็น OT8 / OT4 / ปกติ — นับแบบเดียวกับตัวเลขสรุปเดิม */
  const kindOf = (code: string): { kind: Kind; ot: 'OT8' | 'OT4' | null } => ({
    kind: code === 'OFF' ? 'OFF' : code.startsWith('M') ? 'M' : code.startsWith('A') ? 'A' : code.startsWith('N') ? 'N' : 'X',
    ot: code.includes('OT4') ? 'OT4' : code.includes('_OT') ? 'OT8' : null,
  });
  /**
   * สีป้ายเวรในช่อง: เวรปกติ = พื้นอ่อน · OT8 = พื้นทึบ · OT4 = ขอบสี พื้นขาว
   * เขียน class เต็มทุกตัว (Tailwind หา class จากข้อความ) · ไม่ใส่ dark: (globals.css สลับสีให้แล้ว)
   */
  const PILL: Record<Kind, { base: string; ot8: string; ot4: string }> = {
    M: { base: 'bg-sky-100 text-sky-800', ot8: 'bg-sky-600 text-white', ot4: 'border border-sky-500 bg-white text-sky-700' },
    A: { base: 'bg-orange-100 text-orange-800', ot8: 'bg-orange-500 text-white', ot4: 'border border-orange-500 bg-white text-orange-700' },
    N: { base: 'bg-violet-100 text-violet-800', ot8: 'bg-violet-600 text-white', ot4: 'border border-violet-500 bg-white text-violet-700' },
    OFF: { base: 'bg-gray-100 text-gray-400', ot8: 'bg-gray-100 text-gray-400', ot4: 'bg-gray-100 text-gray-400' },
    X: { base: 'bg-gray-100 text-gray-600', ot8: 'bg-gray-500 text-white', ot4: 'border border-gray-400 bg-white text-gray-600' },
  };
  const pillClass = (code: string) => { const k = kindOf(code); return k.ot ? PILL[k.kind][k.ot === 'OT8' ? 'ot8' : 'ot4'] : PILL[k.kind].base; };
  const shiftName = (code: string) => (code === 'OFF' ? '×' : shiftTypes.find(t => t.code === code)?.name ?? code);
  /** เรียงป้ายในช่องตามลำดับเวรของวัน (ดึก → เช้า → บ่าย) ไม่ใช่ตามลำดับที่กด */
  const ORDER: Record<Kind, number> = { N: 0, M: 1, A: 2, X: 3, OFF: 4 };
  const sortShifts = (list: string[]) => [...list].sort((a, b) => ORDER[kindOf(a).kind] - ORDER[kindOf(b).kind]);

  type Tot = { M: number; A: number; N: number; OFF: number; OT8: number; OT4: number; total: number };
  const zero = (): Tot => ({ M: 0, A: 0, N: 0, OFF: 0, OT8: 0, OT4: 0, total: 0 });
  /** นับเหมือนเดิม: M/A/N นับเฉพาะเวรปกติ (รหัสตรงตัว) · OT แยกนับ · รวม = จำนวนวันที่ขึ้นเวร (ไม่ใช่ OFF) */
  const addDay = (t: Tot, shifts: string[]) => {
    for (const s of shifts) {
      if (s === 'M') t.M++; else if (s === 'A') t.A++; else if (s === 'N') t.N++; else if (s === 'OFF') t.OFF++;
      if (s.includes('OT4')) t.OT4++; else if (s.includes('_OT')) t.OT8++;
    }
    if (shifts.some(s => s !== 'OFF')) t.total++;
    return t;
  };
  const staffTot = (id: number) => daysArray.reduce((t, d) => addDay(t, dutyData[id]?.[d] ?? []), zero());
  const dayTot = daysArray.map(d => dataSource.reduce((t, r) => addDay(t, dutyData[r.id]?.[d] ?? []), zero()));
  const grand = dataSource.reduce((t, r) => { const s = staffTot(r.id); (Object.keys(t) as (keyof Tot)[]).forEach(k => { t[k] += s[k]; }); return t; }, zero());
  /** มีการจัดเวรในเดือนนี้แล้วหรือยัง — ยังไม่จัดเลย ไม่ต้องเตือน "ไม่มีคนเวรนี้" ทุกวัน */
  const anyScheduled = grand.total > 0;
  const today = dayjs();
  const isToday = (day: number) => currentDate.date(day).isSame(today, 'day');

  /** คอลัมน์สรุปท้ายแถว: ชื่อ · คีย์ · สีหัว · สีตัวเลข */
  const SUM_COLS: { key: keyof Tot; label: string; head: string; ink: string }[] = [
    { key: 'M', label: 'เช้า', head: 'bg-sky-100 text-sky-800', ink: 'text-sky-700' },
    { key: 'A', label: 'บ่าย', head: 'bg-orange-100 text-orange-800', ink: 'text-orange-700' },
    { key: 'N', label: 'ดึก', head: 'bg-violet-100 text-violet-800', ink: 'text-violet-700' },
    { key: 'OFF', label: 'OFF', head: 'bg-gray-100 text-gray-600', ink: 'text-gray-500' },
    { key: 'OT8', label: 'OT8', head: 'bg-red-100 text-red-800', ink: 'text-red-600' },
    { key: 'OT4', label: 'OT4', head: 'bg-red-50 text-red-700', ink: 'text-red-500' },
    { key: 'total', label: 'รวม', head: 'bg-teal-100 text-teal-900', ink: 'text-teal-800' },
  ];
  /** แถวสรุปท้ายตาราง (รายวัน) — แถวเวรหลักเตือนสีแดงเมื่อวันนั้นไม่มีคนขึ้นเวรนั้นเลย */
  const FOOT_ROWS: { key: keyof Tot; label: string; ink: string; warnEmpty?: boolean }[] = [
    { key: 'M', label: 'เช้า (M)', ink: 'text-sky-700', warnEmpty: true },
    { key: 'A', label: 'บ่าย (A)', ink: 'text-orange-700', warnEmpty: true },
    { key: 'N', label: 'ดึก (N)', ink: 'text-violet-700', warnEmpty: true },
    { key: 'OFF', label: 'OFF', ink: 'text-gray-500' },
    { key: 'OT8', label: 'OT8', ink: 'text-red-600' },
    { key: 'OT4', label: 'OT4', ink: 'text-red-500' },
    { key: 'total', label: 'คนขึ้นเวร', ink: 'text-teal-800' },
  ];
  const NAME_W = 196, DAY_W = 42, SUM_W = 44;
  const dayBg = (day: number) => (holidayOf(day) ? 'bg-rose-50' : isWeekend(day) ? 'bg-slate-50' : '');
  const initials = (name: string) => name.replace(/^(นาย|นางสาว|นาง|น\.ส\.)\s*/, '').trim().charAt(0) || '?';

  // icon ตาม prefix ของ shift code
  const getShiftIcon = (code: string) => {
    if (code === 'OFF') return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm-1.72 6.97a.75.75 0 10-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 101.06 1.06L12 13.06l1.72 1.72a.75.75 0 101.06-1.06L13.06 12l1.72-1.72a.75.75 0 10-1.06-1.06L12 10.94l-1.72-1.72z" clipRule="evenodd" /></svg>;
    if (code.startsWith('M')) return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.166a.75.75 0 00-1.06-1.06l-1.591 1.59a.75.75 0 101.06 1.061l1.591-1.59zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5H21a.75.75 0 01.75.75zM17.834 18.894a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 10-1.061 1.06l1.59 1.591zM12 18a.75.75 0 01.75.75V21a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM7.758 17.303a.75.75 0 00-1.061-1.06l-1.591 1.59a.75.75 0 001.06 1.061l1.591-1.59zM6 12a.75.75 0 01-.75.75H3a.75.75 0 010-1.5h2.25A.75.75 0 016 12zM6.697 7.757a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 00-1.061 1.06l1.59 1.591z" /></svg>;
    return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path fillRule="evenodd" d="M9.528 1.718a.75.75 0 01.162.819A8.97 8.97 0 009 6a9 9 0 009 9 8.97 8.97 0 003.463-.69.75.75 0 01.981.98 10.503 10.503 0 01-9.694 6.46c-5.799 0-10.5-4.701-10.5-10.5 0-4.368 2.667-8.112 6.46-9.694a.75.75 0 01.818.162z" clipRule="evenodd" /></svg>;
  };

  /**
   * เลือก/ยกเลิกเวรหนึ่งตัว
   *
   * เดิมถ้ากดตัวที่ชนกัน (เช่น ช อยู่แล้วกด ช8) จะขึ้นเตือนแล้วไม่ทำอะไร
   * ผู้ใช้ต้องกดยกเลิกตัวเดิมก่อนแล้วค่อยกดตัวใหม่ ซึ่งเสียเวลาโดยไม่จำเป็น
   * เปลี่ยนเป็นสลับให้เลย เพราะในเวรเดียวกันเลือกได้แบบเดียวอยู่แล้ว
   * ส่วน OFF คือไม่ขึ้นเวร จึงอยู่ร่วมกับเวรอื่นไม่ได้ — เดิมเลือกพร้อมกันได้ซึ่งไม่ถูก
   */
  const toggleShift = (code: string) => {
    setTouched(true);
    const target = shiftTypes.find(t => t.code === code);
    setTempShifts(prev => {
      if (prev.includes(code)) return prev.filter(c => c !== code);
      if (code === 'OFF') return ['OFF'];
      const sameShift = shiftTypes
        .filter(t => t.admission_change_shift_type_id === target?.admission_change_shift_type_id)
        .map(t => t.code);
      return [...prev.filter(c => c !== 'OFF' && !sameShift.includes(c)), code];
    });
  };

  /** จัดกลุ่มตัวเลือกตามเวร (เช้า/บ่าย/ดึก) ให้กวาดตาหาได้เร็วกว่ารายการ 10 ช่องเรียงกันรวด */
  const shiftGroups = (() => {
    const sorted = [...shiftTypes].sort((a, b) => a.display_order - b.display_order);
    const groups: { id: number; label: string; items: NurseShiftType[] }[] = [];
    const labelOf: Record<number, string> = { 1: 'เวรดึก', 2: 'เวรเช้า', 3: 'เวรบ่าย', 0: 'ไม่ขึ้นเวร' };
    sorted.forEach(t => {
      const id = t.admission_change_shift_type_id;
      const found = groups.find(g => g.id === id);
      if (found) found.items.push(t);
      else groups.push({ id, label: labelOf[id] ?? 'อื่นๆ', items: [t] });
    });
    return groups;
  })();

  // derive สี/สไตล์จาก code prefix
  const getShiftStyle = (code: string) => {
    if (code === 'OFF') return { colorText: 'text-gray-500', bgCard: 'bg-slate-50', borderCard: 'border-slate-200', bgIcon: 'bg-gray-500' };
    const isOT = code.includes('_OT');
    if (code.startsWith('M')) return isOT
      ? { colorText: 'text-blue-600', bgCard: 'bg-blue-50/70', borderCard: 'border-blue-300', bgIcon: 'bg-blue-400' }
      : { colorText: 'text-blue-600', bgCard: 'bg-blue-50', borderCard: 'border-blue-200', bgIcon: 'bg-blue-500' };
    if (code.startsWith('A')) return isOT
      ? { colorText: 'text-orange-500', bgCard: 'bg-orange-50/70', borderCard: 'border-orange-300', bgIcon: 'bg-orange-400' }
      : { colorText: 'text-orange-500', bgCard: 'bg-orange-50', borderCard: 'border-orange-200', bgIcon: 'bg-orange-500' };
    if (code.startsWith('N')) return isOT
      ? { colorText: 'text-purple-600', bgCard: 'bg-purple-50/70', borderCard: 'border-purple-300', bgIcon: 'bg-purple-400' }
      : { colorText: 'text-purple-600', bgCard: 'bg-purple-50', borderCard: 'border-purple-200', bgIcon: 'bg-purple-500' };
    return { colorText: 'text-gray-500', bgCard: 'bg-gray-50', borderCard: 'border-gray-200', bgIcon: 'bg-gray-400' };
  };

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      {contextHolder}
      <Navbar />
      <div className="p-4 sm:p-6 max-w-[1920px] mx-auto">
        {/* หัวหน้า: ชื่อ · หอ · เดือน (ปุ่มเลื่อนเดือน) · จัดเวรอัตโนมัติ */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 min-w-0 mr-auto">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiCalendarCheckBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ตารางเวรเจ้าหน้าที่</h1>
              <div className="text-white/80 text-sm">{selectedUnit?.label ?? 'เลือกหอผู้ป่วย'} · {currentDate.format('MMMM')} {currentDate.year() + 543}</div>
            </div>
          </div>
          <Select
            placeholder="เลือกหอผู้ป่วย"
            className="w-full sm:w-64"
            size="large"
            value={selectedWard}
            onChange={handleWardChange}
            showSearch
            optionFilterProp="children"
            aria-label="หอผู้ป่วย"
          >
            {wards.map(w => <Option key={w.primary_code} value={w.primary_code}>{w.label}</Option>)}
          </Select>
          <div className="flex items-center rounded-lg bg-white/15 p-1">
            <button type="button" aria-label="เดือนก่อน" onClick={() => setCurrentDate(d => d.subtract(1, 'month'))}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white hover:bg-white/20"><PiCaretLeftBold /></button>
            <DatePicker picker="month" value={currentDate} onChange={(date) => date && setCurrentDate(date)} allowClear={false}
              format={v => `${v.format('MMM')} ${v.year() + 543}`} variant="borderless" suffixIcon={null}
              className="w-28 [&_input]:text-center! [&_input]:font-semibold! [&_input]:text-white!" aria-label="เดือน" />
            <button type="button" aria-label="เดือนถัดไป" onClick={() => setCurrentDate(d => d.add(1, 'month'))}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white hover:bg-white/20"><PiCaretRightBold /></button>
          </div>
          <Tooltip title={selectedWard ? 'สร้างร่างตารางเวรจากอัตรากำลังที่ตั้งไว้ (ยังไม่บันทึกจนกว่าจะยืนยัน)' : 'เลือกหอผู้ป่วยก่อน'}>
            <Button size="large" icon={<PiMagicWandBold />} disabled={!selectedWard || generating} loading={generating} onClick={handleGenerate}>
              จัดเวรอัตโนมัติ
            </Button>
          </Tooltip>
        </div>

        <WardGroupNote
          group={selectedUnit}
          what="ตารางเวรนี้"
          detail={`ใช้พยาบาลทีมเดียวกัน รายชื่อรวมคนประจำทุกหอในหน่วย · เวรที่เคยลงไว้ที่ ${selectedUnit?.members.slice(1).map(m => m.ward_name).join(', ')} ก็แสดงและแก้ได้ที่นี่`}
        />

        {/* สรุปเดือน */}
        {selectedWard && dataSource.length > 0 && (
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: 'เจ้าหน้าที่ในตาราง', value: dataSource.length, unit: 'คน', icon: <PiUsersThreeBold />, tone: 'bg-teal-100 text-teal-700' },
              { label: 'เวรที่จัดแล้ว (ช/บ/ด)', value: grand.M + grand.A + grand.N, unit: 'เวร', icon: <PiCalendarCheckBold />, tone: 'bg-sky-100 text-sky-700' },
              { label: 'OT ทั้งเดือน (8 / 4 ชม.)', value: `${grand.OT8} / ${grand.OT4}`, unit: 'เวร', icon: <PiClockBold />, tone: 'bg-red-100 text-red-700' },
              { label: 'วันที่ยังไม่มีคนบางเวร', value: anyScheduled ? dayTot.filter(t => !t.M || !t.A || !t.N).length : '–', unit: 'วัน', icon: <PiWarningBold />, tone: 'bg-amber-100 text-amber-700' },
            ].map(t => (
              <div key={t.label} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xl ${t.tone}`} aria-hidden>{t.icon}</span>
                <span className="min-w-0">
                  <span className="block text-2xl font-bold leading-tight tabular-nums">{t.value} <span className="text-sm font-normal text-gray-500">{t.unit}</span></span>
                  <span className="block truncate text-xs text-gray-500">{t.label}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* คำอธิบายป้าย */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
            {(['M', 'A', 'N'] as const).map(k => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={`inline-flex h-5 min-w-7 items-center justify-center rounded px-1 font-bold ${PILL[k].base}`}>{k === 'M' ? 'ช' : k === 'A' ? 'บ' : 'ด'}</span>
                {k === 'M' ? 'เช้า' : k === 'A' ? 'บ่าย' : 'ดึก'}
              </span>
            ))}
            <span className="flex items-center gap-1.5"><span className={`inline-flex h-5 min-w-7 items-center justify-center rounded px-1 font-bold ${PILL.M.ot8}`}>OT</span>ล่วงเวลา 8 ชม. (พื้นทึบ)</span>
            <span className="flex items-center gap-1.5"><span className={`inline-flex h-5 min-w-7 items-center justify-center rounded px-1 font-bold ${PILL.M.ot4}`}>OT</span>ล่วงเวลา 4 ชม. (ขอบสี)</span>
            <span className="flex items-center gap-1.5"><span className={`inline-flex h-5 min-w-7 items-center justify-center rounded px-1 font-bold ${PILL.OFF.base}`}>×</span>OFF</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded border border-slate-300 bg-slate-100" />เสาร์–อาทิตย์</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded border border-rose-300 bg-rose-100" />วันหยุด (ชี้ที่วันที่เพื่อดูชื่อ)</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded bg-teal-600" />วันนี้</span>
          </div>

          {!selectedWard ? (
            <div className="text-center py-16 text-gray-400 bg-white rounded-lg border border-dashed border-gray-300">
              กรุณาเลือกหอผู้ป่วยเพื่อแสดงตารางเวร
            </div>
          ) : loadingStaff ? (
            <TableSkeleton rows={10} />
          ) : dataSource.length === 0 ? (
            <div className="text-center py-16 text-gray-400 bg-white rounded-lg border border-dashed border-gray-300">
              ไม่พบรายชื่อเจ้าหน้าที่ในหอผู้ป่วยนี้
            </div>
          ) : (
            /* เลื่อนในกรอบ: หัว (วันที่) ติดบน · ชื่อติดซ้าย · สรุปท้ายแถวติดขวา · สรุปรายวันติดล่าง */
            <div className="max-h-[calc(100vh-300px)] min-h-80 overflow-auto rounded-lg border border-gray-200">
              <table className="table-fixed border-separate border-spacing-0 text-xs" style={{ width: NAME_W + daysInMonth * DAY_W + SUM_COLS.length * SUM_W }}>
                <colgroup>
                  <col style={{ width: NAME_W }} />
                  {daysArray.map(d => <col key={d} style={{ width: DAY_W }} />)}
                  {SUM_COLS.map(c => <col key={c.key} style={{ width: SUM_W }} />)}
                </colgroup>
                <thead>
                  <tr>
                    <th className="sticky left-0 top-0 z-30 border-b border-r border-gray-200 bg-white px-3 text-left text-xs font-semibold text-gray-600">
                      เจ้าหน้าที่ <span className="font-normal text-gray-400">({dataSource.length})</span>
                    </th>
                    {daysArray.map(day => {
                      const h = holidayOf(day);
                      const t = isToday(day);
                      const cell = (
                        <div className={`mx-auto flex h-11 w-9 flex-col items-center justify-center rounded-lg leading-tight ${t ? 'bg-teal-600 text-white' : h ? 'text-rose-700' : isWeekend(day) ? 'text-slate-500' : 'text-gray-700'}`}>
                          <span className="text-[10px] font-normal">{currentDate.date(day).format('dd')}</span>
                          <span className="text-sm font-bold tabular-nums">{day}</span>
                        </div>
                      );
                      return (
                        <th key={day} className={`sticky top-0 z-20 border-b border-gray-200 p-0.5 ${h ? 'bg-rose-50' : isWeekend(day) ? 'bg-slate-50' : 'bg-white'}`}>
                          {h ? <Tooltip title={`${h.name} (${HOLIDAY_TYPE_LABEL[h.type] ?? h.type})`}>{cell}</Tooltip> : cell}
                        </th>
                      );
                    })}
                    {SUM_COLS.map((c, i) => (
                      <th key={c.key} className={`sticky top-0 z-20 border-b border-gray-200 text-[11px] font-bold ${c.head} ${i === 0 ? 'border-l' : ''}`}
                        style={{ right: (SUM_COLS.length - 1 - i) * SUM_W }}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dataSource.map(record => {
                    const tot = staffTot(record.id);
                    return (
                      <tr key={record.id} className="group">
                        <td className="sticky left-0 z-10 border-b border-r border-gray-200 bg-white px-2 group-hover:bg-teal-50">
                          <div className="flex h-11 items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-teal-800">{initials(record.name)}</span>
                            <span className="min-w-0 leading-tight">
                              <span className="block truncate text-xs font-semibold">{record.name}</span>
                              <span className="block truncate text-[10px] text-gray-500">{record.position}</span>
                            </span>
                          </div>
                        </td>
                        {daysArray.map(day => {
                          const shifts = sortShifts(dutyData[record.id]?.[day] ?? []);
                          return (
                            <td key={day} className={`border-b border-gray-100 p-0.5 ${dayBg(day)} ${isToday(day) ? 'bg-teal-50/60' : ''}`}>
                              <button type="button" onClick={() => handleCellClick(record, day)}
                                aria-label={`${record.name} วันที่ ${day}: ${shifts.length ? shifts.map(shiftName).join(' ') : 'ยังไม่ได้จัด'}`}
                                className="flex h-11 w-full cursor-pointer flex-col items-stretch justify-center gap-0.5 rounded-md p-0.5 transition-colors hover:bg-teal-100/70 focus-visible:outline-2 focus-visible:outline-teal-600">
                                {shifts.length ? shifts.slice(0, 3).map(s => (
                                  <span key={s} className={`flex flex-1 items-center justify-center rounded text-[11px] font-bold leading-none whitespace-nowrap ${pillClass(s)} ${shifts.length === 1 ? 'max-h-7' : ''}`}>
                                    {shiftName(s)}
                                  </span>
                                )) : <span className="text-center text-gray-300">·</span>}
                              </button>
                            </td>
                          );
                        })}
                        {SUM_COLS.map((c, i) => (
                          <td key={c.key} className={`sticky z-10 border-b border-gray-200 bg-white text-center text-xs font-bold tabular-nums group-hover:bg-teal-50 ${c.ink} ${i === 0 ? 'border-l' : ''}`}
                            style={{ right: (SUM_COLS.length - 1 - i) * SUM_W }}>
                            {tot[c.key] || <span className="font-normal text-gray-300">–</span>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  {FOOT_ROWS.map((f, fi) => (
                    <tr key={f.key}>
                      <td className={`sticky left-0 z-20 border-r border-gray-200 bg-slate-50 px-3 text-right text-[11px] font-bold ${f.ink} ${fi === 0 ? 'border-t-2 border-t-gray-300' : ''}`}
                        style={{ bottom: (FOOT_ROWS.length - 1 - fi) * 24 }}>
                        <div className="flex h-6 items-center justify-end">{f.label}</div>
                      </td>
                      {daysArray.map((day, di) => {
                        const v = dayTot[di][f.key];
                        const warn = f.warnEmpty && anyScheduled && v === 0;
                        return (
                          <td key={day} className={`sticky z-10 text-center text-[11px] font-bold tabular-nums ${warn ? 'bg-red-50 text-red-600' : `bg-slate-50 ${f.ink}`} ${fi === 0 ? 'border-t-2 border-t-gray-300' : ''}`}
                            style={{ bottom: (FOOT_ROWS.length - 1 - fi) * 24 }}
                            title={warn ? `วันที่ ${day} ยังไม่มีคนขึ้นเวร${f.label}` : undefined}>
                            {warn ? '0' : v || <span className="font-normal text-gray-300">–</span>}
                          </td>
                        );
                      })}
                      {SUM_COLS.map((c, i) => (
                        <td key={c.key} className={`sticky z-20 bg-slate-50 text-center text-[11px] font-bold tabular-nums ${c.ink} ${i === 0 ? 'border-l border-gray-200' : ''} ${fi === 0 ? 'border-t-2 border-t-gray-300' : ''}`}
                          style={{ right: (SUM_COLS.length - 1 - i) * SUM_W, bottom: (FOOT_ROWS.length - 1 - fi) * 24 }}>
                          {c.key === f.key ? (grand[c.key] || '–') : ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
          )}

          <Modal
            open={isModalOpen}
            onOk={handleModalOk}
            onCancel={() => setIsModalOpen(false)}
            footer={null}
            closable={false}
            centered
            /* เดิมกำหนด 40% ซึ่งบนจอเล็กจะแคบจนกดไม่ถูก และบนจอกว้างมากจะยืดเกินจำเป็น */
            width={520}
            style={{ maxWidth: 'calc(100vw - 32px)' }}
            mask={{ closable: !savingShift }}
            className="[&_.ant-modal-content]:p-0! [&_.ant-modal-content]:rounded-2xl! [&_.ant-modal-content]:overflow-hidden! font-sans"
          >
            {/*
              หัว modal ต้องบอกว่ากำลังจัดเวรให้ "ใคร"
              เดิมบอกแต่วันที่ พอคลิกผิดแถวในตารางที่มีเจ้าหน้าที่หลายสิบคน
              จะไม่มีทางรู้เลยจนกว่าจะบันทึกไปแล้ว
            */}
            <div className="px-5 py-4 border-b border-gray-100 bg-white flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-gray-800 m-0 truncate">
                  {editingStaff?.name ?? 'เลือกเวรปฏิบัติงาน'}
                </h3>
                <p className="text-sm text-gray-500 m-0 mt-0.5">
                  {editingStaff?.position && (
                    <span className="text-gray-400">{editingStaff.position} · </span>
                  )}
                  {editingCell
                    ? `${currentDate.date(editingCell.day).format('dddd D MMMM')} ${currentDate.year() + 543}`
                    : 'กรุณาเลือกวันที่'}
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                disabled={savingShift}
                aria-label="ปิด"
                className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-40"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                </svg>
              </button>
            </div>

            <div className="px-5 py-4 bg-slate-50/50 max-h-[60vh] overflow-y-auto">
              {/* ต้องเป็น div ไม่ใช่ p เพราะ Spin ของ antd วาดออกมาเป็น div
                  ซึ่งอยู่ใน p ไม่ได้ตามกฎ HTML แล้วจะทำให้ hydration พัง */}
              {loadingDetail && (
                <div className="text-xs text-gray-400 mb-3 flex items-center gap-2">
                  <Spin size="small" /> กำลังตรวจเวรล่าสุดจากฐานข้อมูล
                </div>
              )}

              {/*
                จัดกลุ่มตามเวร แทนการวางเรียง 10 ช่องรวดเดียว
                เวรหนึ่งมีทั้งแบบเต็ม OT8 และ OT4 ถ้าไม่แยกกลุ่มจะกวาดตาหาไม่เจอ
                ว่าอันไหนเป็นพวกเดียวกัน และมองไม่ออกว่าเลือกได้แค่แบบเดียวต่อเวร
              */}
              <div className="flex flex-col gap-3">
                {shiftGroups.map(group => {
                  const picked = group.items.find(t => tempShifts.includes(t.code));
                  return (
                    <div key={group.id}>
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-gray-500">{group.label}</span>
                        {picked && (
                          <span className="text-[10px] text-gray-400">เลือก {picked.name} แล้ว</span>
                        )}
                      </div>
                      <div className={`grid gap-2 ${group.items.length === 1 ? 'grid-cols-1' : 'grid-cols-3'}`}>
                        {group.items.map(shiftType => {
                          const isChecked = tempShifts.includes(shiftType.code);
                          const style = getShiftStyle(shiftType.code);
                          return (
                            <div
                              key={shiftType.code}
                              role="checkbox"
                              aria-checked={isChecked}
                              tabIndex={0}
                              onClick={() => toggleShift(shiftType.code)}
                              onKeyDown={e => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  toggleShift(shiftType.code);
                                }
                              }}
                              className={`
                                relative transition-all duration-200 ease-in-out cursor-pointer
                                focus:outline-none focus:ring-2 focus:ring-[#006b5f]/40
                                ${isChecked
                                  ? `${style.bgCard} ${style.borderCard} shadow-sm`
                                  : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm'}
                                border rounded-xl
                              `}
                            >
                              <div className="flex items-center w-full p-2 pl-1 select-none">
                                <div className={`
                                  w-5 h-5 rounded-full border-2 flex items-center justify-center mr-2 shrink-0 transition-all duration-300
                                  ${isChecked ? `${style.bgIcon} border-transparent scale-110` : 'border-gray-200 bg-gray-50'}
                                `}>
                                  {isChecked && (
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 text-white" viewBox="0 0 20 20" fill="currentColor">
                                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                    </svg>
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className={`font-bold text-base ${style.colorText} flex items-center gap-1`}>
                                      {getShiftIcon(shiftType.code)}
                                      {shiftType.name}
                                    </span>
                                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md whitespace-nowrap font-mono ${isChecked ? 'bg-white/60 text-gray-600 dark:bg-black/30 dark:text-white' : 'bg-gray-100 text-gray-400'}`}>
                                      {shiftType.code}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-gray-100 bg-white flex items-center gap-3 rounded-b-2xl">
              {/* ล้างเวรทั้งวัน — เดิมทำไม่ได้เลย จัดผิดคนแล้วได้แค่เปลี่ยนเป็นเวรอื่น */}
              <button
                onClick={handleClearDay}
                disabled={savingShift || (tempShifts.length === 0 && existingIds.length === 0)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
              >
                ล้างเวรวันนี้
              </button>
              <span className="text-xs text-gray-400 ml-auto hidden sm:inline">
                {tempShifts.length > 0 ? `เลือกไว้ ${tempShifts.length} รายการ` : 'ยังไม่ได้เลือก'}
              </span>
              <button
                onClick={() => setIsModalOpen(false)}
                disabled={savingShift}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white! bg-gray-400 hover:bg-gray-500 transition-colors disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleModalOk}
                disabled={savingShift}
                className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white! bg-[#006b5f] hover:bg-[#00554c] shadow-lg shadow-teal-900/20 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-60 disabled:active:scale-100"
              >
                <span>{savingShift ? 'กำลังบันทึก' : 'บันทึกข้อมูล'}</span>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
          </Modal>

          {/* หน้าตรวจร่างก่อนบันทึก — ตั้งใจให้เห็นตัวเลขที่สำคัญครบก่อนตัดสินใจ */}
          <Modal
            title="ร่างตารางเวรอัตโนมัติ"
            open={draft !== null}
            onCancel={() => setDraft(null)}
            width={720}
            style={{ maxWidth: 'calc(100vw - 32px)' }}
            okText={`บันทึก ${draft?.assignments.length ?? 0} เวรลงตาราง`}
            cancelText="ทิ้งร่างนี้"
            onOk={handleApplyDraft}
            confirmLoading={applying}
            okButtonProps={{ className: 'bg-[#006b5f]', disabled: (draft?.assignments.length ?? 0) === 0 }}
          >
            {draft && (
              <div className="flex flex-col gap-4 mt-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'ต้องการตามโควตา', value: draft.summary.needed, cls: 'text-gray-600' },
                    { label: 'จัดให้ได้', value: draft.summary.assigned, cls: 'text-emerald-600' },
                    { label: 'เติมไม่ได้', value: draft.summary.gap_shifts, cls: 'text-red-500' },
                    { label: 'จัดมือไว้ก่อน', value: draft.summary.locked, cls: 'text-blue-500' },
                  ].map(s => (
                    <div key={s.label} className="bg-gray-50 rounded-lg p-2">
                      <div className={`text-lg font-bold ${s.cls}`}>{s.value}</div>
                      <div className="text-[11px] text-gray-500">{s.label}</div>
                    </div>
                  ))}
                </div>

                {draft.impossible_positions.length > 0 && (
                  <Alert
                    type="error"
                    showIcon
                    title="มีตำแหน่งที่ไม่มีเจ้าหน้าที่ในหอนี้เลย"
                    description={
                      <span>
                        โควตาขอไว้แต่ไม่มีคนให้จัด รวม{' '}
                        <b>{draft.impossible_positions.reduce((a, p) => a + p.shifts_per_day, 0)}</b> เวรต่อวัน —
                        แก้ด้วยการจัดเวรไม่ได้ ต้องแก้ที่อัตรากำลังหรือเพิ่มคนเข้าหอ
                      </span>
                    }
                  />
                )}

                <Alert
                  type="warning"
                  showIcon
                  title="ยังไม่ได้ตรวจวันลา"
                  description="ระบบลายังไม่มีข้อมูล กรุณาตรวจว่าไม่มีใครถูกจัดเวรทับวันลาก่อนบันทึก"
                />

                <div>
                  <div className="text-sm font-semibold text-gray-700 mb-1">ภาระงานรายคน</div>
                  <div className="max-h-56 overflow-auto border border-gray-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 sticky top-0">
                        <tr className="text-gray-500">
                          <th className="text-left p-2 font-medium">ชื่อ</th>
                          <th className="p-2 font-medium">ตำแหน่ง</th>
                          <th className="p-2 font-medium">รวมเวร</th>
                          <th className="p-2 font-medium">เวรดึก</th>
                          <th className="p-2 font-medium">วันหยุด</th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.per_staff.map(s => (
                          <tr key={s.staff_id} className="border-t border-gray-100">
                            <td className="p-2">{s.fullname}</td>
                            <td className="p-2 text-center text-gray-500">{s.code}</td>
                            <td className="p-2 text-center font-semibold">{s.total}</td>
                            <td className="p-2 text-center">{s.nights}</td>
                            <td className="p-2 text-center text-gray-500">{s.days_off}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="text-[11px] text-gray-400 leading-relaxed">
                  กติกาที่ใช้: ไม่ลงดึกติดเช้า · ขึ้นติดต่อกันไม่เกิน {draft.rules.maxConsecutiveDays} วัน ·
                  หยุดอย่างน้อย {draft.rules.minDaysOffPerMonth} วัน/เดือน · จัดเฉพาะเวรปกติ ไม่รวม OT ·
                  เวรที่จัดด้วยมือไว้แล้วถูกคงไว้ทั้งหมด
                </div>
              </div>
            )}
          </Modal>
        </Card>
      </div>
    </div>
  );
}