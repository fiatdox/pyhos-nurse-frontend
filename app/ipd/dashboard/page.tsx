'use client';

import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Tabs } from 'antd';
import { PiChartBarBold, PiClipboardTextBold, PiPillBold, PiSealCheckBold, PiUsersThreeBold } from 'react-icons/pi';
import Navbar from '../../components/Navbar';
import { DashboardSkeleton } from '@/app/components/Skeletons';
import { useMenuAccess } from '../../lib/useMenuAccess';
import QualityView from './views/QualityView';
import StaffingView from './views/StaffingView';
import RecordsView from './views/RecordsView';
import MarView from './views/MarView';

/*
  Dashboard รวม — แต่ละแท็บคือมุมมองของข้อมูลที่บันทึกในระบบ
  แท็บที่ต้องมีสิทธิ์ใช้รหัสเมนูเดิม (ipd.records-dashboard / ipd.mar-dashboard)
  สิทธิ์ที่แอดมินเคยตั้งไว้จึงยังใช้ได้ ไม่ต้องตั้งใหม่
  แท็บที่ไม่ได้เปิดอยู่ไม่ถูกสร้าง จึงไม่โหลดข้อมูลของแท็บอื่นไปเปล่าๆ
*/
type TabKey = 'quality' | 'staffing' | 'records' | 'mar';

function DashboardTabs() {
  const router = useRouter();
  const params = useSearchParams();
  const access = useMenuAccess();

  const tabs = useMemo(() => {
    const canRecords = access.can('ipd.records-dashboard');
    const list: { key: TabKey; label: React.ReactNode; show: boolean; view: () => React.ReactNode }[] = [
      { key: 'quality', show: canRecords, view: () => <QualityView />,
        label: <span className="inline-flex items-center gap-1.5"><PiSealCheckBold />คุณภาพและความครบถ้วน</span> },
      { key: 'staffing', show: true, view: () => <StaffingView />,
        label: <span className="inline-flex items-center gap-1.5"><PiUsersThreeBold />อัตรากำลัง</span> },
      { key: 'records', show: canRecords, view: () => <RecordsView />,
        label: <span className="inline-flex items-center gap-1.5"><PiClipboardTextBold />บันทึกทางการพยาบาล</span> },
      { key: 'mar', show: access.can('ipd.mar-dashboard'), view: () => <MarView />,
        label: <span className="inline-flex items-center gap-1.5"><PiPillBold />การให้ยา (MAR)</span> },
    ];
    return list.filter(t => t.show);
  }, [access]);

  if (!access.ready) return <DashboardSkeleton kpis={8} charts={2} />;

  const asked = params.get('tab') as TabKey | null;
  const active = tabs.find(t => t.key === asked)?.key ?? tabs[0].key;

  return (
    <Tabs
      activeKey={active}
      destroyOnHidden
      onChange={k => router.replace(`/ipd/dashboard?tab=${k}`, { scroll: false })}
      items={tabs.map(t => ({ key: t.key, label: t.label, children: t.key === active ? t.view() : null }))}
    />
  );
}

export default function DashboardPage() {
  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />
      <div className="p-4 sm:p-6 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <PiChartBarBold size={20} className="text-(--brand-text)" />
          <h1 className="text-lg font-semibold m-0">Dashboard</h1>
        </div>
        <Suspense fallback={<DashboardSkeleton kpis={8} charts={2} />}>
          <DashboardTabs />
        </Suspense>
      </div>
    </div>
  );
}
