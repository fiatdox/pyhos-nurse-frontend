'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { App, Card, Input, Button, Table, Select, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import axios from 'axios';
import dayjs from 'dayjs';
import 'dayjs/locale/th';
import Navbar from '../../components/Navbar';
import { VscSearch, VscRefresh } from "react-icons/vsc";
import { PiUserPlusBold, PiStethoscopeBold, PiInfoBold, PiUsersThreeBold } from 'react-icons/pi';
import Swal from 'sweetalert2';
import AdmissionDrawer, { type AdmissionValues } from './AdmissionDrawer';

dayjs.locale('th');

const { Option } = Select;

// --- Interfaces ---
interface Patient {
  hn: string;
  an: string;
  ptname: string;
  bedno?: string;
  doctor_name?: string;
  regdate?: string;
  ward?: string;
  sex?: string;
  birthday?: string;
  /* รหัสแผนกที่ HIS บันทึกไว้ (ipt.spclty) คนละชุดกับ spclty ของระบบพยาบาล */
  his_spclty?: string | null;
  his_spclty_name?: string | null;
}

interface AdmissionType {
  admission_type_id: number;
  admission_type_name: string;
}

interface Specialty {
  spclty: string;
  name: string;
  /* รหัสเดียวกับ ipt.spclty ของ HIS ใช้เทียบว่าแผนกที่ HIS ลงไว้ตรงกับตัวเลือกไหน */
  code?: string | null;
}

interface Ward {
  ward: string | number;
  name?: string;
  ward_name?: string;
  his_code?: string;
  is_labor_room?: string | null;
}

/** หอที่เลือกล่าสุด — ใช้ร่วมกับหน้าทะเบียนผู้ป่วย (ค่าของเครื่องนี้เท่านั้น) */
const WARD_KEY = 'patients.ward';
const authHeaders = () => {
  const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};
/** วันที่แบบ พ.ศ. 2 หลัก เช่น 03/12/69 09:30 */
const beShort = (d: dayjs.Dayjs) => `${d.format('DD/MM/')}${String(d.year() + 543).slice(-2)} ${d.format('HH:mm')}`;
const wardValue = (w: Ward) => w.his_code || String(w.ward);
const wardLabel = (w: Ward) => w.ward_name || w.name || String(w.ward);

export default function RegisterPage() {
  /* message จาก <App> (ThemeProvider ที่ layout ราก) ให้ใช้ธีม/โหมดมืดเดียวกับหน้า — ตัว static ของ antd อ่าน context ไม่ได้ */
  const { message } = App.useApp();
  const router = useRouter();

  const [selectedWard, setSelectedWard] = useState<string>('');
  const [anInput, setAnInput] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  /** รายชื่อที่แสดงอยู่มาจากการค้น AN (ไม่ใช่รายชื่อของหอ) */
  const [searchMode, setSearchMode] = useState(false);
  const [loading, setLoading] = useState(false);
  /* ลิ้นชักรับผู้ป่วย: seq เปลี่ยนทุกครั้งที่เปิดคนใหม่ ฟอร์มจะเริ่มใหม่หมด */
  const [drawer, setDrawer] = useState<{ seq: number; patient: Patient; initial: AdmissionValues } | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [admissionTypes, setAdmissionTypes] = useState<AdmissionType[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);

  // --- Fetch Dropdown Data ---
  useEffect(() => {
    const fetchData = async () => {
      try {
        const headers = authHeaders();
        const [admTypeRes, spcltyRes, wardRes] = await Promise.all([
          axios.get('/api/v1/system/admission-types', { headers }).catch(() => ({ data: { data: [] } })),
          axios.get('/api/v1/system/spclty', { headers }).catch(() => ({ data: { data: [] } })),
          axios.get('/api/v1/system/wardsV1', { headers }).catch(() => axios.get('/api/v1/system/wards', { headers }).catch(() => ({ data: { data: [] } }))),
        ]);

        setAdmissionTypes(admTypeRes.data.data || []);
        /*
          บังคับให้ spclty เป็นสตริงตั้งแต่ตอนรับเข้ามา
          ฝั่งฐานข้อมูลเก็บเป็น integer JSON จึงส่งมาเป็นตัวเลข แต่ค่าที่ฟอร์มถือไว้
          ถูกแปลงเป็นสตริงก่อนเสมอ พอชนิดไม่ตรงกัน Select หาตัวเลือกที่ตรงไม่เจอ
          แล้วแสดงค่าดิบออกมาเป็นเลข 1 แทนชื่อแผนก ทั้งที่แปลงรหัสถูกแล้ว
          แปลงที่ขอบทางเข้าที่เดียว ข้างในจะได้เป็นสตริงตรงกับที่ interface ประกาศไว้
        */
        setSpecialties((spcltyRes.data.data || []).map((sp: { spclty: string | number; code?: string | number | null; name: string }) => ({
          spclty: String(sp.spclty),
          code: sp.code == null ? null : String(sp.code),
          name: sp.name,
        })));
        const wardList: Ward[] = Array.isArray(wardRes.data) ? wardRes.data : wardRes.data.data || [];
        setWards(wardList);
        // มาจากปุ่ม "รับผู้ป่วย / รับย้าย" ในทะเบียนผู้ป่วย (?ward=) ใช้หอนั้น ไม่งั้นเปิดหอเดิมของเครื่องนี้ (ถ้ายังมีอยู่ในรายการ)
        let saved: string | null = new URLSearchParams(window.location.search).get('ward');
        if (!saved) {
          try { saved = localStorage.getItem(WARD_KEY); } catch { /* โหมดส่วนตัว/ปิด storage */ }
        }
        if (saved && wardList.some(w => wardValue(w) === saved)) void handleWardChange(saved);
      } catch (error) {
        console.error('Error fetching dropdown data:', error);
        mockDropdownData();
      }
    };
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวตอนเปิดหน้า
  }, []);

  const mockDropdownData = () => {
    setAdmissionTypes([
      { admission_type_id: 1, admission_type_name: 'รับใหม่' },
      { admission_type_id: 2, admission_type_name: 'รับย้ายจากหอผู้ป่วยอื่น' },
    ]);
    setSpecialties([
      { spclty: '1', name: 'กุมารเวชกรรม', code: '01' },
      { spclty: '4', name: 'ศัลยกรรม', code: '05' },
      { spclty: '10', name: 'อายุรกรรม', code: '09' },
    ]);
  };

  const sessionExpired = () => Swal.fire({
    icon: 'error', title: 'เซสชันหมดอายุ', text: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง', confirmButtonText: 'ตกลง',
  }).then(() => router.push('/'));

  // --- Ward Change ---
  async function handleWardChange(ward: string) {
    setSelectedWard(ward);
    setSearchMode(false);
    try { localStorage.setItem(WARD_KEY, ward); } catch { /* ไม่มี storage ก็ใช้ได้ แค่ไม่จำ */ }
    setLoading(true);
    try {
      const response = await axios.post('/api/v1/patients/patients-list-by-ward', { ward }, { headers: authHeaders() });
      if (response.data.success && Array.isArray(response.data.data)) {
        setPatients(response.data.data);
      } else if (Array.isArray(response.data)) {
        setPatients(response.data);
      } else {
        setPatients([]);
        message.info('ไม่พบผู้ป่วยใน Ward นี้');
      }
    } catch (error) {
      console.error('Error fetching patients by ward:', error);
      message.error('เกิดข้อผิดพลาดในการดึงข้อมูลผู้ป่วย');
      if (axios.isAxiosError(error) && error.response?.status === 401) sessionExpired();
    } finally {
      setLoading(false);
    }
  }

  // --- Search ---
  const handleSearch = async () => {
    const an = anInput.trim();
    if (!an) { message.warning('กรุณากรอกเลข AN'); return; }
    setLoading(true);
    try {
      const response = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: authHeaders() });
      if (response.data.success && response.data.data) {
        setPatients(response.data.data);
        setSearchMode(true);
        if (response.data.data.length === 0) {
          message.info('ไม่พบข้อมูลผู้ป่วยสำหรับ AN นี้');
        } else {
          openRegisterDrawer(response.data.data[0]);
        }
      } else {
        message.error('ไม่สามารถดึงข้อมูลผู้ป่วยได้');
        setPatients([]);
      }
    } catch (error) {
      console.error('Error fetching patient data:', error);
      message.error('เกิดข้อผิดพลาดในการค้นหาผู้ป่วย');
      if (axios.isAxiosError(error) && error.response?.status === 401) sessionExpired();
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  // --- Shift helper ---
  const getShiftIdFromTime = (date: dayjs.Dayjs) => {
    const h = date.hour();
    if (h >= 8 && h < 16) return 2; // เช้า
    if (h >= 16) return 3;           // บ่าย
    return 1;                         // ดึก
  };

  /**
   * แปลงรหัสแผนกของ HIS มาเป็นรหัสของระบบพยาบาล
   *
   * สองฝั่งใช้คนละชุดรหัส (ฝั่งนี้ 1-12 ฝั่ง HIS 01-43) และเลขที่บังเอิญตรงกัน
   * ก็คนละแผนก เช่น 10 ที่นี่คืออายุรกรรม แต่ 10 ของ HIS คือแพทย์ทางเลือก
   * จึงต้องเทียบผ่านคอลัมน์ code เท่านั้น ห้ามเอาเลขมาใช้ตรง ๆ
   *
   * คืน undefined เมื่อ HIS ใช้แผนกที่ยังไม่มีในรายการของระบบพยาบาล
   * (เช่น Stroke Unit, ไตเทียม) ปล่อยให้ว่างไว้ให้พยาบาลเลือกเอง
   * ดีกว่าเดาให้แล้วบันทึกแผนกผิดโดยไม่มีใครรู้
   *
   * หนึ่งรหัสของ HIS ชี้มาได้หลายแถว เพราะ NICU กับกุมารเวชกรรมใช้ 01 เหมือนกัน
   * (NICU เป็นหอผู้ป่วย ไม่ใช่แผนก ผู้ป่วยอยู่ใต้กุมารเวชกรรม)
   * ขากลับจึงต้องมีกติกาตัดสิน ใช้ชื่อที่ HIS ส่งมาเทียบก่อน
   * HIS ส่ง "กุมารเวชกรรม" มา ก็ต้องได้กุมารเวชกรรม ไม่ใช่ NICU
   * ถ้าเทียบชื่อไม่ได้ค่อยเอาแถวที่เลขน้อยสุด เพื่อให้ผลคงที่ไม่ขึ้นกับลำดับที่โหลดมา
   */
  const toLocalSpclty = (hisCode?: string | null, hisName?: string | null): string | undefined => {
    if (!hisCode) return undefined;
    const matches = specialties.filter(sp => String(sp.code ?? '') === String(hisCode));
    if (matches.length === 0) return undefined;
    if (matches.length === 1) return String(matches[0].spclty);

    const byName = hisName && matches.find(sp => sp.name.trim() === hisName.trim());
    if (byName) return String(byName.spclty);
    return String(matches.reduce((a, b) => (Number(a.spclty) <= Number(b.spclty) ? a : b)).spclty);
  };

  const openRegisterDrawer = (patient: Patient) => {
    const admitDate = patient.regdate ? dayjs(patient.regdate) : dayjs();
    setDrawer(prev => ({
      seq: (prev?.seq ?? 0) + 1,
      patient,
      initial: {
        admitDate,
        shiftTypeId: getShiftIdFromTime(admitDate),
        bed: patient.bedno,
        doctor_name: patient.doctor_name,
        wardId: patient.ward || selectedWard || undefined,
        birthDate: patient.birthday ? dayjs(patient.birthday) : undefined,
        // แผนกตามที่แพทย์ลงไว้ใน HIS ไม่ต้องให้พยาบาลเลือกซ้ำแล้วเสี่ยงไม่ตรงกัน
        specialtyCode: toLocalSpclty(patient.his_spclty, patient.his_spclty_name),
      },
    }));
    setIsDrawerOpen(true);
  };

  const wardName = wards.find(w => wardValue(w) === selectedWard);
  const sortedPatients = [...patients].sort((a, b) => String(a.bedno ?? '').localeCompare(String(b.bedno ?? ''), undefined, { numeric: true }));
  const drawerPatient = drawer?.patient;
  /*
    บอกที่มาของแผนกไว้ใต้ช่อง เพราะค่าที่ถูกเลือกไว้ให้แล้วมักถูกกดผ่านโดยไม่ดู
    ถ้าวันหนึ่ง HIS ลงผิด จะได้มีจุดให้สังเกตว่าเลขนี้ไม่ได้มาจากคนกรอก
  */
  const specialtyExtra = drawerPatient?.his_spclty
    ? toLocalSpclty(drawerPatient.his_spclty, drawerPatient.his_spclty_name)
      ? <span className="flex items-center gap-1 text-xs text-gray-500"><PiInfoBold aria-hidden /> เลือกไว้ตามที่ HIS บันทึก ({drawerPatient.his_spclty_name || drawerPatient.his_spclty})</span>
      : <span className="text-xs text-orange-600">
          HIS ระบุว่า &quot;{drawerPatient.his_spclty_name || drawerPatient.his_spclty}&quot; ซึ่งยังไม่มีในรายการนี้ กรุณาเลือกแผนกที่ใกล้เคียงที่สุด
        </span>
    : undefined;

  // --- Table Columns ---
  const columns: ColumnsType<Patient> = [
    {
      title: 'เตียง', key: 'bedno', width: 76, align: 'center',
      render: (_, r) => (
        <span className="inline-flex min-w-11 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-base font-bold text-teal-800 tabular-nums">
          {r.bedno || '–'}
        </span>
      ),
    },
    {
      title: 'ผู้ป่วย', key: 'patient',
      render: (_, r) => (
        <div className="min-w-0">
          <div className="font-semibold">{r.ptname}</div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-500 tabular-nums">
            <span>HN <b className="font-semibold text-gray-700">{r.hn}</b></span>
            <span>AN <b className="font-semibold text-gray-700">{r.an}</b></span>
          </div>
        </div>
      ),
    },
    {
      title: 'Admit (HIS)', key: 'regdate', width: 150,
      render: (_, r) => {
        if (!r.regdate) return '-';
        const d = dayjs(r.regdate);
        const today = d.isSame(dayjs(), 'day');
        return (
          <div>
            <div className="text-sm tabular-nums">{beShort(d)}</div>
            {today && <Tag color="green" className="m-0 mt-0.5">รับวันนี้</Tag>}
          </div>
        );
      },
    },
    {
      title: 'แผนก / แพทย์ (HIS)', key: 'doctor', width: 240,
      render: (_, r) => (
        <div className="min-w-0">
          {r.his_spclty_name && <Tag color="cyan" className="m-0">{r.his_spclty_name}</Tag>}
          <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-600">
            <PiStethoscopeBold className="shrink-0 text-gray-400" aria-hidden />
            <span className="truncate">{r.doctor_name || '-'}</span>
          </div>
        </div>
      ),
    },
    {
      title: '', key: 'action', width: 140, align: 'right',
      render: (_, record) => (
        <Button type="primary" icon={<PiUserPlusBold />} onClick={() => openRegisterDrawer(record)}>
          ลงทะเบียน
        </Button>
      ),
    },
  ];

  // --- Render ---
  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 max-w-7xl mx-auto">
        {/* หัวหน้า: ชื่อ · หอ (จำหอเดิมไว้) */}
        <div className="bg-linear-to-r from-[#004d45] via-[#006b5f] to-[#00796b] rounded-xl shadow-md mb-4 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-white/20 rounded-xl flex items-center justify-center">
              <PiUserPlusBold className="text-white text-xl" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white m-0 leading-snug">ลงทะเบียนรับผู้ป่วย / รับย้าย</h1>
              <div className="text-white/80 text-sm">ดึงรายชื่อผู้ป่วยในจาก HIS แล้วลงทะเบียนเข้าระบบพยาบาล</div>
            </div>
          </div>
          {/* กลับไปทะเบียนผู้ป่วย — หอที่เลือกที่นี่จำไว้ใน localStorage คีย์เดียวกัน (patients.ward) หน้าทะเบียนจึงเปิดหอเดียวกันเอง */}
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link href="/ipd/patients" className="flex-1 sm:flex-none">
            <Button size="large" icon={<PiUsersThreeBold />}
              className="w-full bg-white! border-white! text-[#006b5f]! font-semibold hover:bg-teal-50!">
              ทะเบียนผู้ป่วย
            </Button>
          </Link>
          <Select
            size="large"
            placeholder="เลือกหอผู้ป่วย..."
            className="w-full sm:w-72"
            value={selectedWard || undefined}
            onChange={handleWardChange}
            showSearch
            optionFilterProp="children"
            aria-label="หอผู้ป่วย"
          >
            {wards.map(w => <Option key={w.ward} value={wardValue(w)}>{wardLabel(w)}</Option>)}
          </Select>
          </div>
        </div>

        <Card className="shadow-sm rounded-xl border border-gray-100" styles={{ body: { padding: 12 } }}>
          {/* ค้นด้วย AN (ผู้ป่วยที่ HIS ยังไม่ได้ลงหอนี้ หรือรับย้าย) */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              size="large"
              prefix={<VscSearch className="text-gray-400" />}
              placeholder="ค้นด้วยเลข AN แล้วกด Enter"
              value={anInput}
              onChange={e => setAnInput(e.target.value)}
              onPressEnter={handleSearch}
              allowClear
              inputMode="numeric"
              className="w-full! sm:w-72!"
              aria-label="เลข AN"
            />
            <Button size="large" type="primary" onClick={handleSearch} loading={loading && !!anInput} icon={<VscSearch />}>ค้นหา</Button>
            <div className="ml-auto flex items-center gap-2 text-sm text-gray-500">
              {searchMode
                ? <><Tag color="blue" className="m-0">ผลค้น AN</Tag>{selectedWard && <Button size="small" onClick={() => handleWardChange(selectedWard)}>กลับไปรายชื่อหอ</Button>}</>
                : selectedWard && <><span>{wardName ? wardLabel(wardName) : ''} · {patients.length} คน</span>
                  <Tooltip title="โหลดรายชื่อจาก HIS ใหม่"><Button icon={<VscRefresh />} onClick={() => handleWardChange(selectedWard)} loading={loading} aria-label="รีเฟรช" /></Tooltip></>}
            </div>
          </div>

          <Table
            columns={columns}
            dataSource={sortedPatients}
            rowKey="an"
            pagination={false}
            size="middle"
            scroll={{ x: 760 }}
            loading={loading}
            locale={{ emptyText: selectedWard || searchMode ? 'ไม่พบผู้ป่วย' : 'เลือกหอผู้ป่วยด้านบน หรือค้นด้วยเลข AN' }}
            onRow={r => ({ onDoubleClick: () => openRegisterDrawer(r) })}
            className="[&_.ant-table-thead_.ant-table-cell]:bg-teal-50! [&_.ant-table-thead_.ant-table-cell]:text-teal-900! [&_.ant-table-thead_.ant-table-cell]:font-semibold!"
          />
        </Card>

        {/* ---------- ลิ้นชักลงทะเบียน + แบบบันทึกการรับผู้ป่วยใหม่ ---------- */}
        {drawer && (
          <AdmissionDrawer
            key={drawer.seq}
            open={isDrawerOpen}
            mode="register"
            patient={{ an: drawer.patient.an, hn: drawer.patient.hn, name: drawer.patient.ptname, sex: drawer.patient.sex ?? null }}
            initial={drawer.initial}
            wards={wards.map(w => ({ value: wardValue(w), label: wardLabel(w), laborRoom: w.is_labor_room === 'Y' }))}
            specialties={specialties.map(sp => ({ value: String(sp.spclty), label: sp.name }))}
            admissionTypes={admissionTypes}
            specialtyExtra={specialtyExtra}
            admitDateHint="ค่าเริ่มต้นมาจากเวลา admit ใน HIS"
            onClose={() => setIsDrawerOpen(false)}
            onSaved={() => { if (selectedWard) void handleWardChange(selectedWard); }}
          />
        )}
      </div>
    </div>
  );
}
