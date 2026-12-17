"use client";

import React, { use } from 'react'
import dynamic from 'next/dynamic'
import SummaryLoading from '../components/SummaryLoading'

/* โค้ดหน้านี้ใหญ่ (มีตัวสร้าง PDF) — ระหว่างโหลดโค้ดแสดงหน้ารอเดียวกับตอนดึงข้อมูล */
const SummaryIPDbyAN = dynamic(() => import('../components/SummaryIPDbyAN'), { ssr: false, loading: () => <SummaryLoading /> })

export default function Page({ params }: { params: Promise<{ an: string }> }) {
  const resolvedParams = use(params);
  return (
    <div>
      <SummaryIPDbyAN an={resolvedParams.an} />
    </div>
  )
}
