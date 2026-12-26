"use client";

import React, { use } from 'react';
import { moduleComponents, moduleNames } from '../../recordModules';
import { redirect } from 'next/navigation';
import PatientNav, { useUnsavedWatch } from '../../components/PatientNav';
import { NavbarExtra } from '@/app/components/NavbarExtra';

export default function NursingRecordPage({ params }: { params: Promise<{ module: string; an: string }> }) {
  const { module, an } = use(params);
  useUnsavedWatch(an, module !== 'chart');
  /* หน้าสัญญาณชีพยุบรวมเข้าฟอร์มปรอทแล้ว ลิงก์/บุ๊กมาร์กเดิมพาไปฟอร์มปรอทแทน */
  if (module === 'vital') redirect(`/ipd/nursing-records/graphic/${encodeURIComponent(an)}`);
  /* หน้าแบบบันทึกรับผู้ป่วยแบบเต็มหน้ายุบแล้ว — ไปหน้าทะเบียนผู้ป่วยแล้วเปิดลิ้นชักแก้ไขของคนนั้น */
  if (module === 'admit') redirect(`/ipd/patients?edit=${encodeURIComponent(an)}`);
  const Component = moduleComponents[module];

  if (!Component) {
    const name = moduleNames[module] || module;
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center font-sans">
        <div className="text-center p-10 bg-white rounded-2xl shadow-lg border border-gray-100">
          <div className="text-6xl mb-4">🚧</div>
          <h2 className="text-2xl font-bold text-[var(--brand-text)] mb-2">{name}</h2>
          <p className="text-gray-500 text-lg">AN: <strong>{an}</strong></p>
          <p className="text-gray-400 mt-4">อยู่ระหว่างพัฒนา...</p>
        </div>
      </div>
    );
  }

  /* key = AN: เลื่อนไปผู้ป่วยคนอื่น (ปุ่ม ◀ ▶) แล้วฟอร์มเริ่มใหม่ ไม่ค้างค่าของคนก่อน */
  return (
    /* ◀ ▶ ผู้ป่วยเตียงก่อนหน้า/ถัดไปในหอเดียวกัน — อยู่ในแถบหัว ไม่ลอยทับแบบบันทึก */
    <NavbarExtra.Provider value={<PatientNav an={an} module={module} />}>
      <Component key={an} an={an} />
    </NavbarExtra.Provider>
  );
}
