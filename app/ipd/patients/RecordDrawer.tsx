'use client';

/**
 * ลิ้นชักแบบบันทึก — เปิดจากเมนู "แบบบันทึก" ในทะเบียนผู้ป่วย แทนการเปิดแท็บใหม่
 * ใช้คอมโพเนนต์เดียวกับหน้าเต็ม /ipd/nursing-records/<module>/<AN> (ซ่อนแถบเมนูซ้ำด้วย NavbarHiddenContext)
 * หน้าเต็มเดิมยังใช้ได้ และเปิดได้จากปุ่ม "เปิดในแท็บใหม่" บนหัวลิ้นชัก
 */

import React from 'react';
import { Button, Drawer, Tooltip } from 'antd';
import { PiArrowSquareOutBold } from 'react-icons/pi';
import { NavbarHiddenContext } from '../../components/Navbar';
import { moduleComponents, moduleNames } from '../nursing-records/recordModules';
import PatientNav, { useUnsavedWatch } from '../nursing-records/components/PatientNav';

export interface RecordPatient { an: string; hn: string; name: string; bed?: string }

export default function RecordDrawer({ open, moduleKey, patient, onClose, onSwitch }: {
  open: boolean;
  moduleKey: string;
  patient: RecordPatient;
  onClose: () => void;
  /** กด ◀ ▶ หรือเลือกจากรายชื่อเตียง — หน้าทะเบียนเปลี่ยนผู้ป่วยในลิ้นชักเดิม */
  onSwitch?: (row: Record<string, unknown>, wardName: string) => void;
}) {
  useUnsavedWatch(patient.an, open && moduleKey !== 'chart');
  const Comp = moduleComponents[moduleKey];
  const href = `/ipd/nursing-records/${moduleKey}/${encodeURIComponent(patient.an)}`;

  const title = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-white/15 leading-none text-white">
        <span className="text-[10px] opacity-80">เตียง</span>
        <span className="text-base font-bold">{patient.bed || '–'}</span>
      </div>
      <div className="min-w-0">
        <div className="truncate text-[11px] font-normal text-white/70">{moduleNames[moduleKey] ?? 'แบบบันทึก'}</div>
        <div className="truncate text-base font-bold leading-snug text-white">{patient.name}</div>
        <div className="flex flex-wrap gap-x-3 text-xs font-normal text-white/80 tabular-nums">
          <span>HN {patient.hn}</span>
          <span>AN {patient.an}</span>
        </div>
      </div>
    </div>
      {/* อยู่ในหัวลิ้นชัก ไม่ลอยทับแบบบันทึก · จอแคบตัดลงบรรทัดใหม่ */}
      {open && onSwitch && <div className="ml-auto font-normal"><PatientNav an={patient.an} onSelect={onSwitch} /></div>}
    </div>
  );

  return (
    <Drawer focusable={{ trap: false }}
      title={title}
      placement="right"
      size="100vw"
      open={open}
      onClose={onClose}
      destroyOnHidden
      rootClassName="record-drawer"
      extra={(
        <Tooltip title="เปิดในแท็บใหม่">
          <Button type="text" href={href} target="_blank" aria-label="เปิดในแท็บใหม่"
            icon={<PiArrowSquareOutBold className="text-lg" />} className="text-white! hover:bg-white/15!" />
        </Tooltip>
      )}
      className="[&_.ant-drawer-header]:py-2.5!"
      styles={{ body: { padding: 0 } }}
    >
      <NavbarHiddenContext.Provider value>
        {Comp ? <Comp key={`${moduleKey}-${patient.an}`} an={patient.an} /> : <div className="p-10 text-center text-gray-500">ไม่พบแบบบันทึกนี้</div>}
      </NavbarHiddenContext.Provider>
    </Drawer>
  );
}
