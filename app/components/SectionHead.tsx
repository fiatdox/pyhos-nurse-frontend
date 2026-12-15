import React from 'react';

/**
 * หัวกล่องแบ่งส่วนของฟอร์ม (แบบเดียวกับ I/O ในฟอร์มปรอท): ไอคอน · ชื่อ · สรุปชิดขวา
 * วางเป็นลูกตัวแรกของกล่องที่มี p-3 และ rounded-xl — หัวยืดเต็มขอบกล่องด้วย -mx-3 -mt-3
 * className = สีพื้น/ขอบ/ตัวอักษรของหัว เช่น 'border-sky-200 bg-sky-100 text-sky-800'
 */
export default function SectionHead({ className, icon, title, right }: {
  className: string; icon: React.ReactNode; title: React.ReactNode; right?: React.ReactNode;
}) {
  return (
    <div className={`-mx-3 -mt-3 mb-3 flex items-center gap-2 rounded-t-xl border-b px-3 py-2 ${className}`}>
      <span className="text-lg leading-none" aria-hidden>{icon}</span>
      <span className="font-bold">{title}</span>
      {right != null && <span className="ml-auto text-sm font-bold tabular-nums">{right}</span>}
    </div>
  );
}
