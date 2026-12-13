"use client";

import React, { use } from 'react';
import dynamic from 'next/dynamic';
import { redirect } from 'next/navigation';

const NursingProgressNotes = dynamic(() => import('../../components/NursingProgressNotes'), { ssr: false });
const NursingCarePlan = dynamic(() => import('../../components/NursingCarePlan'), { ssr: false });
const MedicationRecord = dynamic(() => import('../../components/MedicationRecord'), { ssr: false });
const SpecialCareRecord = dynamic(() => import('../../components/SpecialCareRecord'), { ssr: false });
const PatientEducation = dynamic(() => import('../../components/PatientEducation'), { ssr: false });
const NursingHandover = dynamic(() => import('../../components/NursingHandover'), { ssr: false });
const DischargeRecord = dynamic(() => import('../../components/DischargeRecord'), { ssr: false });
const FallRiskAssessment = dynamic(() => import('../../components/FallRiskAssessment'), { ssr: false });
const BradenScale = dynamic(() => import('../../components/BradenScale'), { ssr: false });
const PainAssessment = dynamic(() => import('../../components/PainAssessment'), { ssr: false });
const WoundCareRecord = dynamic(() => import('../../components/WoundCareRecord'), { ssr: false });
const RestraintRecord = dynamic(() => import('../../components/RestraintRecord'), { ssr: false });
const GCSAssessment = dynamic(() => import('../../components/GCSAssessment'), { ssr: false });
const MentalHealthAssessment = dynamic(() => import('../../components/MentalHealthAssessment'), { ssr: false });
const GraphicSheet = dynamic(() => import('../../components/GraphicSheet'), { ssr: false });
const ChartExport = dynamic(() => import('../../components/ChartExport'), { ssr: false });

const moduleComponents: Record<string, React.ComponentType<{ an: string }>> = {
  nursing: NursingProgressNotes,
  careplan: NursingCarePlan,
  // หน้า I/O เดิมรวมเข้าฟอร์มปรอทแล้ว — ลิงก์เก่า /io/<an> ไปที่ฟอร์มปรอทแทน
  io: GraphicSheet,
  mar: MedicationRecord,
  special: SpecialCareRecord,
  education: PatientEducation,
  handover: NursingHandover,
  discharge: DischargeRecord,
  'fall-risk': FallRiskAssessment,
  braden: BradenScale,
  pain: PainAssessment,
  'wound-care': WoundCareRecord,
  restraint: RestraintRecord,
  gcs: GCSAssessment,
  'mental-health': MentalHealthAssessment,
  graphic: GraphicSheet,
  // เวชระเบียนทั้งชุดสำหรับพิมพ์/PDF
  chart: ChartExport,
};

const moduleNames: Record<string, string> = {
  admit: 'การบันทึกการรับผู้ป่วย',
  vital: 'แบบบันทึกสัญญาณชีพ (Vital Signs Record)',
  nursing: 'บันทึกทางการพยาบาล (Nursing Progress Notes)',
  careplan: 'แผนการพยาบาล (Focus list / CNPG)',
  io: 'ฟอร์มปรอท (Graphic sheet)',
  mar: 'บันทึกการให้ยา (MAR)',
  special: 'บันทึกการดูแลพิเศษ (Special Care Records)',
  education: 'บันทึกการศึกษาและให้ความรู้ (Patient Education)',
  handover: 'บันทึกการส่งเวร (Nursing Handover / SBAR)',
  discharge: 'บันทึกการจำหน่าย (Discharge Record)',
  'fall-risk': 'แบบประเมินความเสี่ยงพลัดตกหกล้ม (Fall Risk)',
  braden: 'แบบประเมินแผลกดทับ (Braden Scale)',
  pain: 'แบบประเมินความปวด (Pain Assessment)',
  'wound-care': 'บันทึกการทำแผล (Wound Care Record)',
  restraint: 'บันทึกการผูกยึด (Restraint Record)',
  gcs: 'แบบประเมินระดับความรู้สึกตัว (GCS)',
  'mental-health': 'แบบประเมินสุขภาพจิต/ความวิตกกังวล',
  graphic: 'ฟอร์มปรอท (Graphic sheet)',
  chart: 'พิมพ์เวชระเบียนทั้งชุด (PDF)',
};

export default function NursingRecordPage({ params }: { params: Promise<{ module: string; an: string }> }) {
  const { module, an } = use(params);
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

  return <Component an={an} />;
}
