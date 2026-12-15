import { redirect } from 'next/navigation';

/* รวมเข้า Dashboard แล้ว — คงที่อยู่เดิมไว้ให้ลิงก์และบุ๊กมาร์กเก่ายังใช้ได้ */
export default function MarDashboardRedirect() {
  redirect('/ipd/dashboard?tab=mar');
}
