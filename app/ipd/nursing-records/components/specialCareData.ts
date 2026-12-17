/**
 * ชุดตัวเลือกของบันทึกการดูแลพิเศษ — ใช้ร่วมกันระหว่างหน้าบันทึกและใบพิมพ์
 *
 * ค่า value ของประเภทต้องตรงกับที่บันทึกไว้แล้วในฐานข้อมูล (care_type)
 * ข้อความช่วยกรอกเป็นแนวทางทั่วไปตามมาตรฐานการพยาบาล — ผู้บันทึกแก้ไขได้ทุกช่อง
 * สีเขียนเป็น class เต็ม (Tailwind หา class จากข้อความ)
 */

export type CareGroup = 'airway' | 'lines' | 'other';

export interface CareType {
  value: string;
  label: string;
  th: string;
  group: CareGroup;
  /** สีป้ายของ antd */
  tag: string;
  /** ปุ่มตอนเลือก */
  on: string;
  /** จุดสี/แถบสี */
  dot: string;
  /** สรุปการดูแลที่ใช้บ่อย (กดแล้วแทนที่ช่องสรุป) */
  details: string[];
  /** ขั้นตอนที่ทำ (กดแล้วเพิ่มเป็นบรรทัดพร้อมเลขข้อ) */
  steps: string[];
  /** การตอบสนองของผู้ป่วย */
  responses: string[];
  /** ภาวะแทรกซ้อนที่ต้องเฝ้าระวัง */
  complications: string[];
  equipment: string[];
  plans: string[];
}

export const CARE_GROUPS: { value: CareGroup; label: string }[] = [
  { value: 'airway', label: 'ระบบทางเดินหายใจ' },
  { value: 'lines', label: 'สาย/ท่อระบาย' },
  { value: 'other', label: 'การดูแลอื่น ๆ' },
];

export const CARE_TYPES: CareType[] = [
  {
    value: 'suction', label: 'Suction', th: 'ดูดเสมหะ', group: 'airway', tag: 'blue', on: 'border-blue-600 bg-blue-600 text-white', dot: 'bg-blue-500',
    details: ['ดูดเสมหะทางปากและจมูก', 'ดูดเสมหะทาง ETT', 'ดูดเสมหะทางท่อเจาะคอ'],
    steps: ['ฟังเสียงปอดก่อนดูด', 'ให้ O2 ก่อนดูด (pre-oxygenation)', 'ดูดเสมหะด้วยเทคนิคปลอดเชื้อ ครั้งละไม่เกิน 10–15 วินาที', 'ฟังเสียงปอดหลังดูด', 'ทำความสะอาดช่องปาก'],
    responses: ['SpO2 ก่อน …% หลัง …%', 'เสมหะสีขาวขุ่น ปริมาณปานกลาง', 'เสมหะเหนียวข้น', 'เสียงปอดโล่งขึ้น', 'หายใจสบายขึ้น'],
    complications: ['SpO2 ลดลงขณะดูด', 'หัวใจเต้นผิดจังหวะ', 'มีเลือดปนเสมหะ', 'ไอมาก/เกร็ง'],
    equipment: ['Suction catheter No.12', 'Suction catheter No.14', 'Closed suction system', 'Yankauer'],
    plans: ['ดูดเสมหะเมื่อมีเสมหะ', 'จัดท่าศีรษะสูง 30°', 'เคาะปอดและจัดท่าระบายเสมหะ', 'ฟังเสียงปอดทุกเวร'],
  },
  {
    value: 'o2therapy', label: 'O2 Therapy', th: 'ให้ออกซิเจน', group: 'airway', tag: 'cyan', on: 'border-cyan-600 bg-cyan-600 text-white', dot: 'bg-cyan-500',
    details: ['ให้ O2 cannula', 'ให้ O2 mask with bag', 'ให้ High flow nasal cannula', 'ให้ O2 collar mask'],
    steps: ['ตรวจอัตราการไหลตามแผนการรักษา', 'ตรวจตำแหน่งและความกระชับของอุปกรณ์', 'เติมน้ำกลั่นในขวดทำความชื้น', 'ดูแลผิวหนังบริเวณที่อุปกรณ์สัมผัส'],
    responses: ['SpO2 …%', 'RR …/min', 'หายใจไม่เหนื่อย', 'ยังหายใจเหนื่อย ใช้กล้ามเนื้อช่วยหายใจ'],
    complications: ['ผิวหนังหลังหู/จมูกแดง', 'เยื่อบุจมูกแห้ง/เลือดกำเดา', 'SpO2 ต่ำกว่าเป้าหมาย'],
    equipment: ['Cannula 3 LPM', 'Mask with bag 10 LPM', 'HFNC FiO2 … Flow …', 'Humidifier'],
    plans: ['ปรับลด O2 ตามแผนการรักษา', 'ติดตาม SpO2 ทุก 4 ชม.', 'ประเมินอาการหายใจเหนื่อยทุกเวร'],
  },
  {
    value: 'ventilator', label: 'Ventilator Care', th: 'เครื่องช่วยหายใจ', group: 'airway', tag: 'red', on: 'border-red-600 bg-red-600 text-white', dot: 'bg-red-500',
    details: ['ดูแลผู้ป่วยใส่เครื่องช่วยหายใจ', 'ตรวจ setting เครื่องช่วยหายใจ', 'ทดลองหย่าเครื่องช่วยหายใจ'],
    steps: ['ตรวจ setting ตามแผนการรักษา', 'ตรวจระดับ ETT ที่มุมปาก', 'วัด cuff pressure 20–30 cmH2O', 'ศีรษะสูง 30–45° (VAP bundle)', 'ทำความสะอาดช่องปาก', 'ระบายน้ำในสายเครื่อง'],
    responses: ['SpO2 …%', 'หายใจสัมพันธ์กับเครื่อง', 'หายใจต้านเครื่อง', 'ปลุกตื่น ทำตามสั่งได้'],
    complications: ['ETT เลื่อน/หลุด', 'เสมหะอุดตันท่อ', 'Cuff รั่ว', 'แรงดันทางเดินหายใจสูง', 'สงสัยปอดอักเสบจากเครื่องช่วยหายใจ'],
    equipment: ['Mode … FiO2 … PEEP …', 'ETT No.7.5 ระดับ 22 ซม.', 'Closed suction', 'HME filter'],
    plans: ['ประเมินความพร้อมหย่าเครื่องทุกเช้า', 'ทำ VAP bundle ทุกเวร', 'ติดตามผล ABG ตามแผนการรักษา'],
  },
  {
    value: 'tracheostomy', label: 'Tracheostomy Care', th: 'ดูแลท่อเจาะคอ', group: 'airway', tag: 'volcano', on: 'border-orange-700 bg-orange-700 text-white', dot: 'bg-orange-600',
    details: ['ทำแผลท่อเจาะคอ', 'เปลี่ยน/ล้าง inner cannula', 'ดูแลท่อเจาะคอ'],
    steps: ['ทำความสะอาดรอบท่อด้วย NSS', 'ล้าง/เปลี่ยน inner cannula', 'เปลี่ยนผ้ารองแผล (split gauze)', 'ผูกเชือกให้สอดนิ้วได้ 1 นิ้ว', 'วัด cuff pressure'],
    responses: ['แผลรอบท่อแห้งดี', 'มีสิ่งคัดหลั่งเล็กน้อย', 'หายใจสะดวก'],
    complications: ['แผลรอบท่อแดง/มีหนอง', 'มีเลือดออกรอบท่อ', 'ท่อเลื่อน', 'ผิวหนังใต้เชือกถลอก'],
    equipment: ['Tracheostomy tube No.7.5', 'Split gauze', 'Trach tie', 'NSS'],
    plans: ['ทำแผลวันละ 2 ครั้งและเมื่อเปียก', 'สอนญาติดูแลท่อเจาะคอ', 'เตรียมท่อสำรองข้างเตียง'],
  },
  {
    value: 'chest_tube', label: 'Chest Tube Care', th: 'ดูแลสายระบายทรวงอก', group: 'lines', tag: 'orange', on: 'border-orange-500 bg-orange-500 text-white', dot: 'bg-orange-400',
    details: ['ดูแลสายระบายทรวงอก', 'บันทึกสิ่งระบายจาก ICD', 'ทำแผลรอบสาย ICD'],
    steps: ['ตรวจระบบปิด รอยต่อแน่น', 'ตรวจการขึ้นลงของน้ำในขวด (fluctuation)', 'บันทึกปริมาณและลักษณะสิ่งระบาย', 'ตรวจฟองอากาศ (air leak)', 'วางขวดต่ำกว่าระดับทรวงอก', 'ทำแผลรอบสาย'],
    responses: ['Fluctuation ดี', 'ไม่มี air leak', 'สิ่งระบาย … ml สีแดงจาง', 'หายใจไม่เหนื่อย'],
    complications: ['ไม่มี fluctuation', 'มี air leak', 'เลือดสดออกมากกว่า 100 ml/ชม.', 'ลมใต้ผิวหนัง', 'สาย/รอยต่อหลุด'],
    equipment: ['ICD No.28', 'ขวดระบาย 2 ขวด', 'Suction -20 cmH2O'],
    plans: ['บันทึกสิ่งระบายทุก 8 ชม.', 'กระตุ้นหายใจลึกและไอ', 'เตรียม clamp ไว้ข้างเตียง', 'ติดตามผลเอกซเรย์ปอด'],
  },
  {
    value: 'cvc', label: 'CVC / Central Line', th: 'ดูแลสายสวนหลอดเลือดดำใหญ่', group: 'lines', tag: 'purple', on: 'border-purple-600 bg-purple-600 text-white', dot: 'bg-purple-500',
    details: ['ทำแผล CVC', 'ดูแลสายสวนหลอดเลือดดำใหญ่', 'ประเมินตำแหน่งแทงสาย'],
    steps: ['ล้างมือ ใช้เทคนิคปลอดเชื้อ', 'ประเมินตำแหน่งแทงสาย (แดง บวม หนอง)', 'ทำความสะอาดด้วย 2% CHG in alcohol', 'ปิดด้วย transparent dressing', 'เช็ดหัวต่อก่อนใช้ (scrub the hub)', 'Flush สายด้วย NSS'],
    responses: ['ตำแหน่งแทงสายไม่แดง ไม่บวม', 'สายไหลดี', 'ไม่มีไข้'],
    complications: ['ตำแหน่งแทงสายแดง/มีหนอง', 'สายอุดตัน', 'มีไข้ สงสัยติดเชื้อ', 'สายเลื่อน'],
    equipment: ['Transparent dressing', '2% CHG in alcohol', 'NSS flush'],
    plans: ['เปลี่ยน dressing ทุก 7 วันหรือเมื่อสกปรก', 'ประเมินความจำเป็นการคาสายทุกวัน', 'ติดตามไข้'],
  },
  {
    value: 'ngt', label: 'NG Tube Care', th: 'ดูแลสายให้อาหาร', group: 'lines', tag: 'green', on: 'border-green-600 bg-green-600 text-white', dot: 'bg-green-500',
    details: ['ให้อาหารทางสาย NG', 'ตรวจตำแหน่ง NG tube', 'เปลี่ยนพลาสเตอร์ยึดสาย'],
    steps: ['ตรวจตำแหน่งสายก่อนให้อาหาร', 'ตรวจ gastric residual', 'จัดท่าศีรษะสูง 30–45°', 'ให้อาหารช้า ๆ ตามแผน', 'ให้น้ำตามหลังอาหาร', 'ทำความสะอาดช่องปากและรูจมูก'],
    responses: ['ไม่มี residual', 'Residual … ml', 'รับอาหารได้ ไม่สำลัก', 'ท้องไม่อืด'],
    complications: ['สำลัก', 'ท้องอืด/อาเจียน', 'Residual มาก', 'สายเลื่อน/หลุด', 'จมูกเป็นแผลจากสาย'],
    equipment: ['NG tube No.14 ระยะ 55 ซม.', 'Feeding syringe 50 ml', 'Feeding pump'],
    plans: ['ตรวจตำแหน่งสายก่อนให้อาหารทุกครั้ง', 'ย้ายตำแหน่งพลาสเตอร์ทุกวัน', 'ติดตามการขับถ่าย'],
  },
  {
    value: 'foley', label: 'Foley Catheter', th: 'ดูแลสายสวนปัสสาวะ', group: 'lines', tag: 'lime', on: 'border-lime-600 bg-lime-600 text-white', dot: 'bg-lime-500',
    details: ['ดูแลสายสวนปัสสาวะ', 'ทำความสะอาดอวัยวะสืบพันธุ์', 'เปลี่ยนสายสวนปัสสาวะ'],
    steps: ['ทำความสะอาดอวัยวะสืบพันธุ์และรอบสาย', 'ตรวจสายไม่หักพับ', 'ถุงปัสสาวะต่ำกว่ากระเพาะปัสสาวะ ไม่แตะพื้น', 'ยึดสายกับต้นขา', 'เทปัสสาวะเมื่อได้ ¾ ถุง'],
    responses: ['ปัสสาวะสีเหลืองใส … ml', 'ปัสสาวะขุ่น มีตะกอน', 'ไม่ปวดท้องน้อย'],
    complications: ['ปัสสาวะขุ่น/มีกลิ่น', 'ปัสสาวะมีเลือดปน', 'สายอุดตัน', 'ปัสสาวะออกน้อย', 'มีไข้'],
    equipment: ['Foley No.16', 'Urine bag'],
    plans: ['ประเมินความจำเป็นการคาสายทุกวัน', 'บันทึกน้ำเข้า-ออก', 'กระตุ้นดื่มน้ำ ถ้าไม่มีข้อจำกัด'],
  },
  {
    value: 'wound_vac', label: 'Wound VAC', th: 'แผลระบบสุญญากาศ', group: 'other', tag: 'magenta', on: 'border-pink-600 bg-pink-600 text-white', dot: 'bg-pink-500',
    details: ['ดูแลแผลระบบสุญญากาศ', 'ตรวจเครื่อง NPWT', 'เปลี่ยน VAC dressing'],
    steps: ['ตรวจแรงดันตามแผนการรักษา', 'ตรวจรอยรั่วของ dressing', 'บันทึกปริมาณและลักษณะสิ่งระบาย', 'ตรวจผิวหนังรอบแผล', 'เปลี่ยนกระบอกเก็บเมื่อเต็ม'],
    responses: ['Dressing ยุบแนบแผลดี', 'สิ่งระบาย … ml', 'ปวดแผล … คะแนน'],
    complications: ['Dressing รั่ว/เครื่องเตือน', 'มีเลือดในสาย', 'ผิวหนังรอบแผลเปื่อย', 'ปวดมาก'],
    equipment: ['-125 mmHg ต่อเนื่อง', 'VAC foam', 'Canister'],
    plans: ['เปลี่ยน dressing ทุก 48–72 ชม.', 'ตรวจเครื่องทุก 2 ชม.', 'ติดตามสิ่งระบาย'],
  },
  {
    value: 'dialysis', label: 'Dialysis Care', th: 'ฟอกเลือด/ล้างไต', group: 'other', tag: 'geekblue', on: 'border-indigo-600 bg-indigo-600 text-white', dot: 'bg-indigo-500',
    details: ['ดูแลสายฟอกเลือด', 'ดูแลหลังฟอกเลือด', 'ล้างไตทางช่องท้อง'],
    steps: ['ประเมินตำแหน่งสายฟอกเลือด', 'ทำแผลด้วยเทคนิคปลอดเชื้อ', 'ชั่งน้ำหนักก่อน/หลัง', 'คลำ thrill ฟัง bruit ของ AVF', 'บันทึกน้ำเข้า-ออก'],
    responses: ['น้ำหนักหลังฟอก … kg', 'ความดันคงที่', 'ไม่มีอาการผิดปกติหลังฟอก'],
    complications: ['ความดันต่ำระหว่าง/หลังฟอก', 'ตะคริว', 'เลือดออกตำแหน่งสาย', 'น้ำยาล้างไตขุ่น', 'ตำแหน่งสายติดเชื้อ'],
    equipment: ['HD catheter', 'AVF', 'CAPD 2.5% 2 ลิตร'],
    plans: ['ห้ามวัดความดัน/เจาะเลือดแขนข้าง AVF', 'จำกัดน้ำตามแผนการรักษา', 'ติดตามผลเกลือแร่'],
  },
  {
    value: 'blood_transfusion', label: 'Blood Transfusion', th: 'ให้เลือด/ส่วนประกอบของเลือด', group: 'other', tag: 'red', on: 'border-rose-700 bg-rose-700 text-white', dot: 'bg-rose-600',
    details: ['ให้ PRC', 'ให้ FFP', 'ให้ Platelet'],
    steps: ['ตรวจสอบผู้ป่วย หมู่เลือด เลขถุง โดยพยาบาล 2 คน', 'วัดสัญญาณชีพก่อนให้', 'เฝ้าอาการใกล้ชิด 15 นาทีแรก', 'วัดสัญญาณชีพระหว่างและหลังให้', 'ให้หมดภายใน 4 ชม.'],
    responses: ['ไม่มีปฏิกิริยาจากการให้เลือด', 'สัญญาณชีพคงที่'],
    complications: ['ไข้/หนาวสั่น', 'ผื่นคัน', 'หายใจเหนื่อย', 'ความดันต่ำ', 'ปัสสาวะสีเข้ม'],
    equipment: ['Blood set with filter', 'Infusion pump'],
    plans: ['ติดตามผล Hct หลังให้เลือด', 'เฝ้าระวังอาการแพ้ 24 ชม.'],
  },
  {
    value: 'isolation', label: 'Isolation Precaution', th: 'แยกผู้ป่วย', group: 'other', tag: 'gold', on: 'border-amber-600 bg-amber-600 text-white', dot: 'bg-amber-500',
    details: ['Contact precaution', 'Droplet precaution', 'Airborne precaution'],
    steps: ['ติดป้ายแยกผู้ป่วยหน้าห้อง', 'สวม PPE ตามชนิดการแยก', 'ใช้อุปกรณ์เฉพาะผู้ป่วย', 'แนะนำญาติล้างมือและสวม PPE', 'จัดการขยะติดเชื้อ'],
    responses: ['ผู้ป่วยและญาติเข้าใจ ให้ความร่วมมือ', 'กังวลเรื่องการแยกห้อง'],
    complications: ['ไม่ให้ความร่วมมือ', 'เครียด/วิตกกังวล'],
    equipment: ['Gown, Glove', 'N95', 'Surgical mask', 'Face shield'],
    plans: ['แยกจนกว่าผลเพาะเชื้อเป็นลบ', 'ประสานงานพยาบาลควบคุมการติดเชื้อ'],
  },
  {
    value: 'cpr', label: 'CPR / Resuscitation', th: 'ช่วยฟื้นคืนชีพ', group: 'other', tag: 'red', on: 'border-red-800 bg-red-800 text-white', dot: 'bg-red-700',
    details: ['ช่วยฟื้นคืนชีพ (CPR)', 'หัวใจหยุดเต้น', 'กลับมามีชีพจร (ROSC)'],
    steps: ['เรียกทีมช่วยชีวิต', 'กดหน้าอกคุณภาพสูง', 'ช่วยหายใจด้วย Ambu bag', 'ใส่ท่อช่วยหายใจ', 'ติด monitor/ช็อกไฟฟ้า', 'ให้ยาตามแนวทาง ACLS'],
    responses: ['ROSC เวลา …', 'ไม่ ROSC ยุติการช่วยชีวิตเวลา …', 'รู้สึกตัว …'],
    complications: ['ซี่โครงหัก', 'ท้องอืดจากการช่วยหายใจ', 'ใส่ท่อช่วยหายใจลำบาก'],
    equipment: ['รถ Emergency', 'Defibrillator', 'Ambu bag', 'ETT No.7.5'],
    plans: ['ย้าย ICU', 'วัดสัญญาณชีพทุก 15 นาที', 'แจ้งญาติ'],
  },
  {
    value: 'other', label: 'อื่น ๆ', th: 'ระบุในสรุปการดูแล', group: 'other', tag: 'default', on: 'border-gray-700 bg-gray-700 text-white', dot: 'bg-gray-400',
    details: [], steps: [], responses: [], complications: [], equipment: [], plans: [],
  },
];

export const careTypeOf = (v?: string | null) => CARE_TYPES.find(c => c.value === v);
export const careTypeLabel = (v?: string | null) => careTypeOf(v)?.label ?? v ?? '-';

export const NO_COMPLICATION = 'ไม่มี';
/** มีภาวะแทรกซ้อนจริง (ไม่ใช่ว่าง/“ไม่มี”) */
export const hasComplication = (c?: string | null) => !!c && c.trim() !== '' && c.trim() !== NO_COMPLICATION;
