/**
 * NSTE-CARE: ชื่อขั้นและคำอ่านของตัวเลือก F1–F12
 * ค่าที่ส่งเซิร์ฟเวอร์ต้องตรงกับ src/utils/nsteSteps.ts (ฝั่ง backend ตรวจซ้ำ ช่องที่ไม่รู้จักถูกทิ้ง)
 */

export type StepCode = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F10' | 'F11' | 'F12';
export type StepStatus = 'pending' | 'in_progress' | 'done' | 'cancelled';

export const STEP_CODES: StepCode[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'];

export const STEPS: Record<StepCode, { title: string; en: string; who: string }> = {
    F1: { title: 'ลงทะเบียนเคส', en: 'Case Registration', who: 'ระบบอัตโนมัติ' },
    F2: { title: 'ประเมินแรกรับ', en: 'Initial Assessment', who: 'พยาบาล ER/OPD' },
    F3: { title: 'ติดตามผล Troponin I', en: 'Troponin I', who: 'ระบบ + พยาบาล' },
    F4: { title: 'การให้ยา (DAPT / Anticoagulant)', en: 'Medication', who: 'ระบบ + Case Manager' },
    F5: { title: 'ประเมินความเสี่ยง', en: 'Risk Stratification', who: 'แพทย์ / Case Manager' },
    F6: { title: 'บันทึกการ Consult', en: 'Consult', who: 'Case Manager' },
    F7: { title: 'ติดตามการทำ Echo', en: 'Echocardiography', who: 'Case Manager' },
    F8: { title: 'บันทึกคำแนะนำ', en: 'Advice / VE Note', who: 'Case Manager' },
    F9: { title: 'Standby และผล CAG', en: 'CAG', who: 'Case Manager' },
    F10: { title: 'ผลลัพธ์ของเคส', en: 'Disposition', who: 'ระบบ + Case Manager' },
    F11: { title: 'จำหน่ายและนัดหมาย', en: 'Discharge Planning', who: 'Case Manager' },
    F12: { title: 'ติดตามหลังจำหน่าย & Final Dx', en: '30-day Follow-up', who: 'Case Manager / ระบบ' },
};

export const STATUS: Record<StepStatus, { label: string; color: string }> = {
    pending: { label: 'รอ', color: 'default' },
    in_progress: { label: 'กำลังทำ', color: 'processing' },
    done: { label: 'เสร็จ', color: 'success' },
    cancelled: { label: 'ยกเลิก', color: 'error' },
};

/** สีจุดสถานะในตารางรายการเคส (ค่าคงที่ ไม่ใช้คลาส Tailwind ที่พลิกในโหมดมืด) */
export const STATUS_DOT: Record<StepStatus, string> = {
    pending: '#cbd5e1', in_progress: '#3b82f6', done: '#16a34a', cancelled: '#dc2626',
};

type Opt = Record<string, string>;
const NOT_GIVEN: Opt = {
    contraindicated_bleeding: 'มีข้อห้าม / เสี่ยงเลือดออก', allergy: 'แพ้ยา', already_on: 'ได้รับยาอยู่ก่อนแล้ว',
    physician_decision: 'แพทย์พิจารณาไม่ให้', pending_dx: 'รอยืนยันการวินิจฉัย', other: 'อื่น ๆ',
};

export const OPTIONS: Record<string, Opt> = {
    symptoms: {
        typical_chest_pain: 'เจ็บแน่นหน้าอกแบบ typical', atypical_chest_pain: 'เจ็บหน้าอกแบบ atypical', dyspnea: 'เหนื่อยหอบ',
        diaphoresis: 'เหงื่อแตก ใจสั่น', syncope: 'หมดสติ / เป็นลม', epigastric: 'จุกแน่นลิ้นปี่', nausea: 'คลื่นไส้อาเจียน', other: 'อื่น ๆ',
    },
    ecg_result: {
        normal: 'ปกติ', st_depression: 'ST depression', t_inversion: 'T inversion', st_elevation: 'ST elevation',
        new_lbbb: 'New LBBB', nonspecific: 'Nonspecific ST-T change', other: 'อื่น ๆ',
    },
    killip: { I: 'Killip I', II: 'Killip II', III: 'Killip III', IV: 'Killip IV' },
    risk_factors: {
        dm: 'เบาหวาน', ht: 'ความดันโลหิตสูง', dlp: 'ไขมันในเลือดสูง', smoking: 'สูบบุหรี่', ckd: 'ไตเรื้อรัง',
        family_hx: 'ประวัติครอบครัว', prior_cad: 'เคยเป็นโรคหลอดเลือดหัวใจ', prior_stroke: 'เคยเป็นอัมพาต',
    },
    dynamic: { rising: 'เพิ่มขึ้น (Rising)', falling: 'ลดลง (Falling)', stable_high: 'สูงคงที่', normal: 'ปกติทุกครั้ง', not_assessed: 'ยังประเมินไม่ได้' },
    aspirin_not_given: NOT_GIVEN, p2y12_not_given: NOT_GIVEN, anticoag_not_given: NOT_GIVEN,
    risk_level: { very_high: 'Very High', high: 'High', low: 'Low' },
    cag_target: {
        immediate_2h: 'Immediate (≤ 2 ชม.)', early_24h: 'Early (≤ 24 ชม.)', within_72h: 'ภายใน 72 ชม.',
        selective: 'Selective / Non-invasive', none: 'ไม่ทำ CAG',
    },
    channel: { phone: 'โทรศัพท์', line: 'LINE', his_consult: 'ใบ Consult ใน HIS', in_person: 'พบโดยตรง', other: 'อื่น ๆ' },
    result: {
        transfer_cag: 'ส่งต่อทำ CAG', standby_cag: 'Standby CAG', medical_treatment: 'รักษาด้วยยา',
        opd_follow: 'นัดติดตาม OPD', other: 'อื่น ๆ',
    },
    rwma: { none: 'ไม่พบ', present: 'พบ RWMA', not_reported: 'ไม่ได้รายงาน' },
    plans: {
        adjust_meds: 'ปรับยา', standby_cag: 'Standby CAG', admit: 'Admit', opd_follow: 'นัด OPD', dse: 'DSE', refer: 'Refer', other: 'อื่น ๆ',
    },
    access: { radial: 'Radial', femoral: 'Femoral' },
    vessels: { '0': 'ไม่พบตีบ', '1': '1 เส้น', '2': '2 เส้น', '3': '3 เส้น', lm: 'Left Main' },
    intervention: { none: 'ไม่ได้ทำหัตถการ', pci: 'PCI', cabg: 'CABG', medical: 'รักษาด้วยยา' },
    complications: {
        none: 'ไม่มี', bleeding: 'เลือดออก', hematoma: 'Hematoma', arrhythmia: 'หัวใจเต้นผิดจังหวะ', aki: 'AKI',
        stroke: 'Stroke', death: 'เสียชีวิต', other: 'อื่น ๆ',
    },
    disposition: { admit: 'Admit', refer: 'Refer', discharge: 'Discharge', death: 'เสียชีวิต', against_advice: 'ไม่สมัครใจอยู่ (AMA)' },
    refer_reason: { cag_pci: 'ทำ CAG/PCI', no_bed: 'เตียงเต็ม', specialist: 'ต้องการแพทย์เฉพาะทาง', patient_request: 'ผู้ป่วย/ญาติขอ', other: 'อื่น ๆ' },
    education: {
        medication: 'การใช้ยา', diet: 'อาหาร', exercise: 'การออกกำลังกาย', smoking_cessation: 'เลิกบุหรี่',
        warning_signs: 'อาการที่ต้องกลับมาก่อนนัด', follow_up: 'การมาตามนัด',
    },
    follow_up: { opd_cag: 'OPD CAG', dse: 'DSE', opd_med: 'OPD อายุรกรรม', other: 'อื่น ๆ' },
    attended: { yes: 'มาตามนัด', no: 'ไม่มาตามนัด', not_due: 'ยังไม่ถึงวันนัด' },
    events: {
        none: 'ไม่มีเหตุการณ์', readmit: 'Readmit', er_visit: 'มา ER', mi: 'MI ซ้ำ', stroke: 'Stroke', death: 'เสียชีวิต', revasc: 'Revascularization',
    },
    final_dx: {
        nstemi: 'NSTEMI (I21.4)', unstable_angina: 'Unstable angina (I20.0)', stemi: 'STEMI',
        non_cardiac: 'ไม่ใช่โรคหัวใจ', other_cardiac: 'โรคหัวใจอื่น',
    },
};

export const MED_CLASS: Record<string, string> = {
    aspirin: 'Aspirin', p2y12: 'P2Y12 inhibitor', anticoag: 'Anticoagulant',
    statin: 'Statin', beta_blocker: 'Beta-blocker', acei_arb: 'ACEI / ARB',
};

export const optionList = (key: string) => Object.entries(OPTIONS[key] ?? {}).map(([value, label]) => ({ value, label }));
export const labelOf = (key: string, v: unknown) => (typeof v === 'string' ? OPTIONS[key]?.[v] ?? v : '');

export const DELAY_CODES: Record<string, string> = {
    D01: 'คิวหรือทรัพยากรเต็ม (Echo, Cath lab)',
    D02: 'รอแพทย์ตอบ Consult',
    D03: 'รอผล Lab',
    D04: 'ผู้ป่วยหรือญาติยังไม่ตัดสินใจ (Consent)',
    D05: 'ภาวะทางคลินิกยังไม่พร้อม (เช่น ไตวาย เลือดออก)',
    D06: 'ติดขั้นตอนสิทธิการรักษาหรือการ Refer',
    D07: 'นอกเวลาราชการ / วันหยุด',
    D08: 'ระบบหรือการสื่อสารขัดข้อง',
    D99: 'อื่น ๆ (ระบุ)',
};

/** ช่องของแบบบันทึกแต่ละขั้น — opt = กุญแจใน OPTIONS (ไม่ใส่ = ใช้ชื่อช่อง) */
export type FieldSpec =
    | { key: string; label: string; type: 'enum' | 'multi'; opt?: string; wide?: boolean }
    | { key: string; label: string; type: 'int'; min: number; max: number; suffix?: string }
    | { key: string; label: string; type: 'datetime' | 'date'; hint?: string }
    | { key: string; label: string; type: 'text' | 'textarea'; max: number; wide?: boolean }
    | { key: string; label: string; type: 'bool' };

const NOTE = (max = 1000): FieldSpec => ({ key: 'note', label: 'บันทึกเพิ่มเติม', type: 'textarea', max, wide: true });

export const FIELDS: Record<StepCode, FieldSpec[]> = {
    F1: [NOTE(500)],
    F2: [
        { key: 'onset_at', label: 'เวลาเริ่มเจ็บ (Onset)', type: 'datetime' },
        { key: 'ecg_at', label: 'เวลาทำ ECG ครั้งแรก', type: 'datetime', hint: 'ใช้คำนวณ Door-to-ECG (เป้าหมาย ≤ 10 นาที)' },
        { key: 'ecg_result', label: 'ผล ECG ครั้งแรก', type: 'enum' },
        { key: 'killip', label: 'Killip class', type: 'enum' },
        { key: 'symptoms', label: 'อาการ', type: 'multi', wide: true },
        { key: 'risk_factors', label: 'ปัจจัยเสี่ยง', type: 'multi', wide: true },
        { key: 'cardiac_arrest', label: 'หัวใจหยุดเต้นก่อนมาถึง', type: 'bool' },
        NOTE(),
    ],
    F3: [{ key: 'dynamic', label: 'Dynamic change (สรุป)', type: 'enum' }, NOTE(500)],
    F4: [
        { key: 'aspirin_not_given', label: 'เหตุผลที่ไม่ได้ Aspirin', type: 'enum' },
        { key: 'p2y12_not_given', label: 'เหตุผลที่ไม่ได้ P2Y12 inhibitor', type: 'enum' },
        { key: 'anticoag_not_given', label: 'เหตุผลที่ไม่ได้ Anticoagulant', type: 'enum' },
        NOTE(500),
    ],
    F5: [
        { key: 'risk_level', label: 'ระดับความเสี่ยง', type: 'enum' },
        { key: 'grace', label: 'GRACE score', type: 'int', min: 0, max: 400 },
        { key: 'heart', label: 'HEART score', type: 'int', min: 0, max: 10 },
        { key: 'dx_at', label: 'เวลาวินิจฉัย / จัดระดับความเสี่ยง', type: 'datetime', hint: 'จุดเริ่มนับ Dx-to-CAG' },
        { key: 'cag_target', label: 'เป้าหมายเวลาทำ CAG', type: 'enum' },
        NOTE(500),
    ],
    F6: [
        { key: 'sent_at', label: 'เวลาส่ง Consult', type: 'datetime' },
        { key: 'channel', label: 'ช่องทาง', type: 'enum' },
        { key: 'consultant', label: 'แพทย์ที่รับปรึกษา', type: 'text', max: 200 },
        { key: 'replied_at', label: 'เวลาที่ตอบรับ', type: 'datetime' },
        { key: 'result', label: 'ผลการ Consult', type: 'enum' },
        NOTE(),
    ],
    F7: [
        { key: 'requested_date', label: 'วันที่ส่งตรวจ', type: 'date', hint: 'กรอกเมื่อทำที่อื่น / HIS ไม่มี' },
        { key: 'done_date', label: 'วันที่ได้ตรวจจริง', type: 'date' },
        { key: 'lvef', label: 'LVEF', type: 'int', min: 5, max: 90, suffix: '%' },
        { key: 'rwma', label: 'RWMA', type: 'enum' },
        NOTE(500),
    ],
    F8: [{ key: 'plans', label: 'แผนการรักษาต่อเนื่อง', type: 'multi', wide: true }, NOTE()],
    F9: [
        { key: 'appointment_date', label: 'วันนัด CAG', type: 'date' },
        { key: 'done_at', label: 'วันเวลาที่ทำ CAG จริง', type: 'datetime', hint: 'จุดสิ้นสุด Dx-to-CAG' },
        { key: 'hospital', label: 'โรงพยาบาลที่ทำ', type: 'text', max: 200 },
        { key: 'operator', label: 'แพทย์ผู้ทำ', type: 'text', max: 200 },
        { key: 'access', label: 'Access', type: 'enum' },
        { key: 'vessels', label: 'จำนวนเส้นเลือดที่ตีบ', type: 'enum' },
        { key: 'intervention', label: 'การรักษา', type: 'enum' },
        { key: 'complications', label: 'ภาวะแทรกซ้อน', type: 'multi', wide: true },
        NOTE(),
    ],
    F10: [
        { key: 'disposition', label: 'สถานะจำหน่าย', type: 'enum' },
        { key: 'refer_reason', label: 'เหตุผลการ Refer', type: 'enum' },
        NOTE(500),
    ],
    F11: [
        { key: 'education', label: 'คำแนะนำการปฏิบัติตัว', type: 'multi', wide: true },
        { key: 'follow_up', label: 'การนัดติดตาม', type: 'multi', wide: true },
        NOTE(),
    ],
    F12: [
        { key: 'attended', label: 'การมาตามนัด', type: 'enum' },
        { key: 'events', label: 'เหตุการณ์ภายใน 30 วัน', type: 'multi', wide: true },
        { key: 'final_dx', label: 'Final Dx', type: 'enum' },
        { key: 'final_icd10', label: 'รหัส Final Dx (ICD-10)', type: 'text', max: 10 },
        { key: 'extra_tests', label: 'ผลตรวจเพิ่มเติม (เช่น DSE)', type: 'textarea', max: 500, wide: true },
        NOTE(),
    ],
};
