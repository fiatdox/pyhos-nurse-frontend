/**
 * ชื่อช่องและคำอ่านของค่ารหัส สำหรับเวชระเบียนที่พิมพ์ (ChartExport)
 *
 * ค่ารหัสบางตัวใช้ซ้ำคนละความหมาย เช่น 'none' = ไม่มี / ไม่เคย / ไม่มีผู้ดูแล
 * จึงแปลตาม "ชื่อช่อง" ก่อน (FIELD_VALUES) ค่อยใช้คำอ่านกลางในหน้าพิมพ์
 * คำอ่านตรงกับตัวเลือกบนฟอร์ม (AdmitRecord, WoundCareRecord, MentalHealthAssessment)
 */

export const FIELD_LABELS: Record<string, string> = {
  // ── บันทึกการรับผู้ป่วย: ข้อมูลการรับเข้า ──
  admit_from: 'รับจาก', admit_method: 'วิธีการมา', refer_from: 'Refer จาก', readmit_28_days: 'รับซ้ำภายใน 28 วันด้วยโรคเดิม',
  admit_reason: 'สาเหตุการรับเข้า', chief_complaint: 'อาการสำคัญ (CC)', present_illness: 'ประวัติเจ็บป่วยปัจจุบัน (PI)',
  initial_symptoms: 'อาการแรกรับ', past_illness: 'ประวัติเจ็บป่วยในอดีต (PH)', allergies: 'แพ้ยา/อาหาร', current_medications: 'ยาที่ใช้ปัจจุบัน',
  // ประเมินแรกรับ
  consciousness: 'ความรู้สึกตัว', nutrition_screening: 'ภาวะโภชนาการ', weight: 'น้ำหนัก (กก.)', height: 'ส่วนสูง (ซม.)', bmi: 'BMI',
  // ประวัติการเจ็บป่วย
  allergy_status: 'ประวัติแพ้ยา/อาหาร', surgery_status: 'ประวัติผ่าตัด', surgery_detail: 'รายละเอียดการผ่าตัด',
  substance_status: 'ประวัติใช้สารเสพติด', substance_detail: 'สารเสพติด', chronic_status: 'โรคประจำตัว', chronic_diseases: 'โรคประจำตัวที่มี',
  chronic_other: 'โรคประจำตัวอื่น', treatment_status: 'ประวัติการรักษา', treatment_detail: 'การรักษาที่ได้รับ',
  // ข้อมูลทั่วไป / สังคม
  social_role: 'สถานภาพในครอบครัว', dependents_count: 'สมาชิกที่ต้องรับผิดชอบ (คน)', social_other: 'สถานภาพอื่น',
  family_housing: 'ที่อยู่อาศัย', caregiver_status: 'ผู้ดูแล', disability_status: 'ความพิการ', disability_detail: 'ความพิการที่พบ',
  environment_status: 'สิ่งแวดล้อมที่มีผลต่อการเจ็บป่วย', environment_detail: 'รายละเอียดสิ่งแวดล้อม',
  economic_status: 'ปัญหาเศรษฐกิจ', economic_detail: 'รายละเอียดปัญหาเศรษฐกิจ', spiritual_belief: 'ความเชื่อ/สิ่งยึดเหนี่ยวจิตใจ',
  contact_address: 'ที่อยู่ติดต่อ', contact_phone: 'โทรศัพท์ติดต่อ',
  // สภาพร่างกาย
  general_appearance: 'ลักษณะทั่วไป', skin_condition: 'ผิวหนัง', breathing: 'การหายใจ', breathing_other: 'การหายใจ (ระบุ)',
  circulation: 'การไหลเวียนโลหิต/สีผิว', edema: 'อาการบวม', edema_site: 'บวมบริเวณ',
  // สื่อสาร / จิตใจ
  hearing: 'การได้ยิน', hearing_aid: 'อุปกรณ์ช่วยฟัง', vision: 'การมองเห็น', eyeglasses: 'แว่นตา', speech: 'การพูด', speech_other: 'การพูด (ระบุ)',
  adl_level: 'ADL', emotional_state: 'อารมณ์ที่แสดงออก', emotional_note: 'พฤติกรรม/สิ่งที่วิตกกังวล',
  // ความเสี่ยง / อุปกรณ์
  fall_risk_screen: 'คัดกรองพลัดตกหกล้ม', pressure_sore_screen: 'คัดกรองแผลกดทับ', devices: 'อุปกรณ์ติดตัว',
  smoking: 'สูบบุหรี่', alcohol: 'ดื่มสุรา', orientation_given: 'ปฐมนิเทศแรกรับ', valuables: 'ของมีค่า',
  caregiver_relation: 'ความสัมพันธ์ผู้ดูแล',
  // วินิจฉัย / แผน / Audit
  nursing_diagnosis: 'ข้อวินิจฉัยทางการพยาบาล', nursing_plan: 'แผนการพยาบาล',
  patient_identified: 'ระบุตัวผู้ป่วย/ป้ายข้อมือ', informed_consent: 'แจ้งข้อมูล/ขอความยินยอม', isolation_precaution: 'Isolation precaution',
  discharge_plan_topics: 'แผนจำหน่าย (D-METHOD)', discharge_plan_note: 'บันทึกแผนจำหน่าย', expected_los: 'คาดการณ์วันนอน (วัน)',
  reviewed_by: 'ผู้ทบทวน', reviewed_at: 'ทบทวนเมื่อ',
  // แรกรับผู้คลอด
  is_maternity: 'ผู้คลอด', gravida: 'G', parity: 'P', abortion: 'A', living_children: 'L', lmp: 'LMP', edc: 'EDC',
  ga_weeks: 'GA (สัปดาห์)', ga_days: 'GA (วัน)', anc_place: 'ฝากครรภ์ที่', anc_visits: 'จำนวนครั้งฝากครรภ์',
  previous_delivery: 'การคลอดครั้งก่อน', risk_factors: 'ความเสี่ยงที่เฝ้าระวัง', pregnancy_complication: 'ภาวะแทรกซ้อนขณะตั้งครรภ์',
  fundal_height: 'ยอดมดลูก (ซม.)', fetal_presentation: 'ท่าทารก', physical_exam_by: 'ผู้ตรวจร่างกาย', physical_exam_note: 'ผลตรวจร่างกาย',
  labour_assess_datetime: 'เวลาประเมินระยะรอคลอด', uc_interval: 'มดลูกหดรัดตัวทุก (นาที)', uc_duration: 'นาน (วินาที)',
  uc_intensity: 'ความแรงการหดรัดตัว', cervical_dilation: 'ปากมดลูกเปิด (ซม.)', cervical_effacement: 'ความบาง (%)',
  membrane_status: 'ถุงน้ำคร่ำ', membrane_rupture_datetime: 'เวลาน้ำเดิน', amniotic_fluid: 'ลักษณะน้ำคร่ำ',
  fetal_heart_sound: 'FHS (ครั้ง/นาที)', fhs_regularity: 'จังหวะ FHS', fetal_station: 'Station', labour_complication: 'ภาวะแทรกซ้อนระยะรอคลอด',
  // ── การทำแผล ──
  wound_map: 'แผนผังตำแหน่งแผล',
  // ── สุขภาพจิต ──
  sleep_pattern: 'การนอนหลับ', appetite: 'ความอยากอาหาร', social_interaction: 'ปฏิสัมพันธ์สังคม',
  // ── ทั่วไป ──
  level: 'ระดับ',
};

const PRESENCE = { none: 'ไม่มี', present: 'มี' };
const EVER = { none: 'ไม่เคย', present: 'เคย' };
const RISK3 = { low: 'ต่ำ', moderate: 'ปานกลาง', high: 'สูง' };
const DONE = { done: 'ดำเนินการแล้ว', pending: 'ยังไม่ได้ดำเนินการ' };

export const FIELD_VALUES: Record<string, Record<string, string>> = {
  admit_from: { ER: 'ห้องฉุกเฉิน (ER)', OPD: 'ผู้ป่วยนอก (OPD)', OR: 'ห้องผ่าตัด (OR)', ICU: 'ICU', WARD: 'หอผู้ป่วยอื่น', REFER: 'Refer' },
  admit_method: { walk: 'เดินมาเอง', wheelchair: 'รถเข็นนั่ง', stretcher: 'รถนอน', ambulance: 'รถพยาบาล' },
  readmit_28_days: { yes: 'ใช่', no: 'ไม่ใช่' },
  consciousness: { alert: 'รู้สึกตัวดี (Alert)', drowsy: 'ซึม (Drowsy)', stupor: 'ปลุกตื่นยาก (Stupor)', coma: 'ไม่รู้สึกตัว (Coma)' },
  nutrition_screening: { normal: 'ปกติ', risk: 'เสี่ยงต่อภาวะทุพโภชนาการ', malnutrition: 'ขาดสารอาหาร' },
  allergy_status: PRESENCE, substance_status: PRESENCE, chronic_status: PRESENCE, treatment_status: PRESENCE,
  disability_status: PRESENCE, environment_status: PRESENCE, economic_status: PRESENCE,
  surgery_status: EVER,
  social_role: { head: 'หัวหน้าครอบครัว', member: 'สมาชิกในครอบครัว', other: 'อื่นๆ' },
  family_housing: { settled: 'มีบ้านเป็นหลักแหล่ง', homeless: 'ไม่มีบ้านเป็นหลักแหล่ง' },
  caregiver_status: { has: 'มีผู้ดูแล', none: 'ไม่มีผู้ดูแล' },
  general_appearance: { good: 'ดี', fair: 'พอใช้', poor: 'ไม่ดี', critical: 'วิกฤต' },
  mobility: { independent: 'ทำเองได้', assist: 'มีผู้ช่วย', bedridden: 'ติดเตียง', wheelchair: 'ใช้รถเข็น' },
  breathing: { normal: 'ปกติ', tachypnea: 'หายใจหอบ', dyspnea: 'หายใจลำบาก', apnea: 'ไม่หายใจ', other: 'อื่นๆ' },
  circulation: { normal: 'ปกติ', pale: 'ซีด', peripheral_cyanosis: 'ปลายมือปลายเท้าเขียว', perioral_cyanosis: 'รอบปากเขียว', central_cyanosis: 'เขียวทั้งตัว' },
  edema: { none: 'ไม่มี', present: 'บวม' },
  hearing: { clear: 'ได้ยินชัดเจน', impaired: 'ได้ยินไม่ชัดเจน' },
  hearing_aid: { yes: 'ใช้', no: 'ไม่ใช้' },
  vision: { clear: 'เห็นชัดเจน', impaired: 'เห็นไม่ชัดเจน' },
  eyeglasses: { yes: 'สวมแว่น', no: 'ไม่สวม' },
  speech: { clear: 'ชัดเจน', stutter: 'พูดติดอ่าง', mute: 'เป็นใบ้', other: 'อื่นๆ' },
  adl_level: { independent: 'ช่วยตัวเองได้', partial: 'ต้องช่วยบางส่วน', dependent: 'ต้องช่วยทั้งหมด' },
  emotional_state: { calm: 'สงบ', anxious: 'วิตกกังวล', depressed: 'ซึมเศร้า', agitated: 'สับสน/กระวนกระวาย' },
  fall_risk_screen: RISK3, pressure_sore_screen: RISK3,
  smoking: { never: 'ไม่สูบ', quit: 'เลิกแล้ว', current: 'สูบอยู่' },
  alcohol: { never: 'ไม่ดื่ม', occasional: 'เป็นครั้งคราว', regular: 'ดื่มประจำ', quit: 'เลิกแล้ว' },
  caregiver_relation: { spouse: 'คู่สมรส', parent: 'บิดา/มารดา', child: 'บุตร', sibling: 'พี่น้อง', relative: 'ญาติ', other: 'อื่นๆ' },
  patient_identified: DONE, informed_consent: DONE,
  discharge_plan_topics: {
    'D-Diagnosis': 'D ความรู้เรื่องโรค', 'M-Medicine': 'M การใช้ยา', 'E-Environment': 'E สิ่งแวดล้อม/แหล่งช่วยเหลือ',
    'T-Treatment': 'T การรักษาต่อเนื่อง', 'H-Health': 'H การส่งเสริมสุขภาพ', 'O-Outpatient': 'O การมาตรวจตามนัด', 'D-Diet': 'D อาหาร',
  },
  fetal_presentation: { vertex: 'ศีรษะ (Vertex)', breech: 'ก้น (Breech)', transverse: 'ขวาง (Transverse)', other: 'อื่นๆ' },
  uc_intensity: { mild: 'เบา', moderate: 'ปานกลาง', strong: 'แรง' },
  membrane_status: { intact: 'ยังไม่แตก (Intact)', srom: 'แตกเอง (SROM)', arom: 'เจาะถุงน้ำ (AROM)' },
  amniotic_fluid: { clear: 'ใส', meconium: 'มีขี้เทาปน', bloody: 'มีเลือดปน', foul: 'มีกลิ่นเหม็น' },
  fhs_regularity: { regular: 'สม่ำเสมอ', irregular: 'ไม่สม่ำเสมอ' },
  // การทำแผล
  wound_appearance: {
    clean: 'สะอาด', granulation: 'Granulation (แดง)', slough: 'Slough (เหลือง)', necrotic: 'Necrotic (ดำ)',
    epithelializing: 'Epithelializing (ชมพู)', infected: 'ติดเชื้อ', mixed: 'แบบผสม',
  },
  wound_status: { improving: 'ดีขึ้น', stable: 'คงที่', worsening: 'แย่ลง', healed: 'หายแล้ว' },
};

/* ── สุขภาพจิต: คำถามของแต่ละเครื่องมือ (ใช้ทั้งฟอร์มและใบพิมพ์ ให้ข้อความตรงกันเสมอ) ── */
export type MhTool = 'ST-5' | '2Q' | '9Q';
export interface MhQuestion { label: string; /** ข้อเกี่ยวกับการทำร้ายตนเอง */ selfHarm?: boolean }
export const MH_QUESTIONS: Record<MhTool, MhQuestion[]> = {
  'ST-5': [
    { label: 'ในช่วง 2 สัปดาห์ที่ผ่านมา รวมทั้งวันนี้ มีปัญหานอนไม่หลับ/นอนหลับยาก' },
    { label: 'ในช่วง 2 สัปดาห์ที่ผ่านมา รวมทั้งวันนี้ มีความรู้สึกหดหู่ เศร้า หรือท้อแท้สิ้นหวัง' },
    { label: 'ในช่วง 2 สัปดาห์ที่ผ่านมา รวมทั้งวันนี้ มีความรู้สึกเบื่อหน่าย ไม่สนุก กับสิ่งที่เคยชอบทำ' },
    { label: 'ในช่วง 2 สัปดาห์ที่ผ่านมา รวมทั้งวันนี้ มีความคิดว่าตนเองไร้ค่า เป็นภาระ' },
    { label: 'ในช่วง 1 เดือนที่ผ่านมา มีความคิดอยากทำร้ายตนเอง หรือคิดอยากตาย', selfHarm: true },
  ],
  '2Q': [
    { label: 'ใน 2 สัปดาห์ที่ผ่านมา รวมวันนี้ คุณรู้สึกหดหู่ เศร้า หรือท้อแท้สิ้นหวังหรือไม่' },
    { label: 'ใน 2 สัปดาห์ที่ผ่านมา รวมวันนี้ คุณรู้สึกเบื่อ ทำอะไรก็ไม่เพลิดเพลินหรือไม่' },
  ],
  '9Q': [
    { label: 'เบื่อ ไม่สนใจอยากทำอะไร' },
    { label: 'ไม่สบายใจ ซึมเศร้า ท้อแท้' },
    { label: 'หลับยาก/หลับๆ ตื่นๆ หรือหลับมากไป' },
    { label: 'เหนื่อยง่าย หรือไม่ค่อยมีแรง' },
    { label: 'เบื่ออาหาร หรือกินมากเกินไป' },
    { label: 'รู้สึกไม่ดีกับตัวเอง คิดว่าล้มเหลว' },
    { label: 'สมาธิไม่ดี เวลาทำอะไร' },
    { label: 'พูดช้า ทำอะไรช้าลง หรือกระสับกระส่าย' },
    { label: 'คิดทำร้ายตนเอง หรืออยากตาย', selfHarm: true },
  ],
};
/** คำตอบเป็นข้อความ: ST-5/2Q = ไม่มี/มี · 9Q = ความถี่ */
export const mhAnswer = (tool: MhTool, v: number) =>
  tool === '9Q' ? (['ไม่เลย', 'เป็นบางวัน (1–7 วัน)', 'เป็นบ่อย (>7 วัน)', 'เป็นทุกวัน'][v] ?? String(v)) : v ? 'มี' : 'ไม่มี';
export const isMhTool = (t: unknown): t is MhTool => t === 'ST-5' || t === '2Q' || t === '9Q';
