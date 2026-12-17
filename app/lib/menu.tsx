import type { IconType } from 'react-icons';
import {
    PiPillBold, PiPaperPlaneTiltBold, PiFirstAidKitBold, PiVirusBold, PiMoneyWavyBold,
    PiIdentificationBadgeBold, PiBuildingsBold, PiForkKnifeBold, PiTagBold, PiSlidersHorizontalBold,
    PiClockCounterClockwiseBold, PiChartBarBold, PiGearSixBold, PiHospitalBold, PiUsersThreeBold,
    PiCalendarCheckBold, PiGaugeBold, PiTrendUpBold, PiIdentificationCardBold, PiScanBold, PiDeviceMobileCameraBold, PiChartLineUpBold, PiCpuBold, PiFilesBold, PiFlaskBold, PiClipboardTextBold, PiBowlFoodBold, PiStethoscopeBold, PiDropBold,
    PiHeartbeatBold, PiUserGearBold, PiPathBold } from 'react-icons/pi';
import { VscAccount, VscChecklist } from 'react-icons/vsc';
import { GrUserAdd } from 'react-icons/gr';
import { SiWikibooks } from 'react-icons/si';
import { IoFastFoodOutline } from 'react-icons/io5';
import { TbReportSearch } from 'react-icons/tb';

/**
 * สารบัญเมนูของทั้งระบบ
 *
 * ที่เดียวที่บอกว่าระบบนี้มีเมนูอะไรบ้าง ใครเห็นอะไรโดยค่าเริ่มต้น
 * ใช้ร่วมกันสี่ที่: แถบบน ลิ้นชักซ้าย แถบข้างของห้องยา/บริษัท และหน้าจัดการสิทธิ์
 * ถ้าแต่ละที่ถือรายการของตัวเอง วันที่เพิ่มเมนูใหม่จะมีที่หนึ่งถูกลืมเสมอ
 * (ก่อนหน้านี้ลิ้นชักซ้ายกับแถบบนมีรายการไม่ตรงกันอยู่หลายรายการ)
 *
 * สิ่งที่ไฟล์นี้ตัดสินคือ "เห็นเมนูไหม" ไม่ใช่ "เข้าหน้านั้นได้ไหม"
 * คนที่รู้ URL ยังพิมพ์เข้าไปได้ และการกันข้อมูลจริงอยู่ที่ endpoint ฝั่งเซิร์ฟเวอร์เสมอ
 */

export type MenuGroup = 'nursing' | 'pharmacy' | 'nutrition' | 'lab' | 'vendor' | 'admin';

export const GROUPS: { key: MenuGroup; label: string; hint: string }[] = [
    { key: 'nursing', label: 'งานพยาบาล', hint: 'กลุ่มงานการพยาบาลทุกหน่วย · ฝ่ายการพยาบาล · งานป้องกันการติดเชื้อ' },
    { key: 'pharmacy', label: 'ห้องยา', hint: 'กลุ่มงานเภสัชกรรม' },
    { key: 'nutrition', label: 'โภชนาการ', hint: 'กลุ่มงานโภชนศาสตร์' },
    { key: 'lab', label: 'เทคนิคการแพทย์', hint: 'กลุ่มงานเทคนิคการแพทย์ และพยาธิวิทยาคลินิก' },
    { key: 'vendor', label: 'บริษัททำอาหาร', hint: 'บัญชีบริษัทผู้รับจ้าง ไม่ใช่เจ้าหน้าที่โรงพยาบาล' },
    { key: 'admin', label: 'แอดมิน', hint: 'บัญชีที่มีบทบาท ADMIN ในทะเบียนบุคลากร' },
];

export interface MenuItem {
    /** รหัสถาวร ใช้เป็นกุญแจของสิทธิ์ ไม่ใช้ URL เพราะ URL เดียวอยู่ได้หลายเมนู */
    key: string;
    href: string;
    label: string;
    icon: IconType;
    /** กลุ่มที่เห็นโดยค่าเริ่มต้น ไม่ใส่ = ใช้ของหมวด */
    groups?: MenuGroup[];
    /**
      งานเฉพาะกิจที่ผู้ดูแลระบบมอบให้รายคน (เช่น 'nste_cm' = Case Manager NSTE-CARE)
      คนที่ได้รับมอบเห็นเมนูนี้เสมอ แม้กลุ่มงานของตัวเองจะไม่อยู่ใน groups
    */
    tasks?: string[];
}

export interface MenuSection {
    key: string;
    heading: string;
    icon: IconType;
    groups: MenuGroup[];
    /** จริง = ไม่ให้ปิดในหน้าจัดการสิทธิ์ */
    locked?: boolean;
    items: MenuItem[];
}

/**
 * หมวดห้องผ่าตัด (ซ่อนอยู่ ไม่อยู่ใน MENU) — จองห้อง/ตรวจอุปกรณ์และกำลังคน
 * จองได้ทุกคนในกลุ่มงานพยาบาล · ตั้งค่าห้อง/อุปกรณ์/บุคลากรเฉพาะผู้ดูแลห้องผ่าตัด (งานเฉพาะกิจ or_manager) และแอดมิน (ตรวจที่เซิร์ฟเวอร์)
 */
export const OR_SECTION: MenuSection = {
    key: 'or',
    heading: 'ห้องผ่าตัด',
    icon: PiHospitalBold,
    groups: ['nursing', 'admin'],
    items: [
        { key: 'or.booking', href: '/or/booking', label: 'จองห้องผ่าตัด', icon: PiCalendarCheckBold, tasks: ['or_manager'] },
        { key: 'or.managers', href: '/or/managers', label: 'ตั้งค่าผู้ดูแลห้องผ่าตัด', icon: PiUserGearBold, groups: ['admin'] },
    ],
};

/*
  ทุกหมวดมี 'admin' ติดมาด้วยเสมอ เพราะผู้ดูแลระบบต้องเปิดดูได้ทุกหน้าเวลามีคนโทรมาแจ้งปัญหา
  ปิดเองได้ทีหลังถ้ารก แต่ค่าเริ่มต้นต้องเห็น ไม่ใช่ต้องมาตามเปิด
*/
export const MENU: MenuSection[] = [
    {
        key: 'ipd',
        heading: 'IPD',
        icon: VscAccount,
        groups: ['nursing', 'admin'],
        items: [
            { key: 'ipd.register', href: '/ipd/register', label: 'รับผู้ป่วย / รับย้าย', icon: GrUserAdd },
            { key: 'ipd.patients', href: '/ipd/patients', label: 'ทะเบียนผู้ป่วย', icon: SiWikibooks },
            /* "จำหน่าย / ย้ายออก" เอาออกจากเมนูแล้ว ใช้ปุ่ม "จำหน่าย/ย้าย" รายคนในทะเบียนผู้ป่วยแทน (หน้า /ipd/discharge ยังเปิดตรงได้) */
            { key: 'ipd.daily-routine', href: '/ipd/daily-routine', label: 'ประเมินระดับการดูแลรายเวร', icon: VscChecklist },
            { key: 'ipd.order-food', href: '/ipd/order-food', label: 'สั่งอาหาร', icon: IoFastFoodOutline },
            { key: 'ipd.rx-order', href: '/ipd/rx-order', label: 'ส่งใบสั่งยาให้ห้องยา', icon: PiPaperPlaneTiltBold },
            { key: 'ipd.mar-dashboard', href: '/ipd/dashboard?tab=mar', label: 'วิเคราะห์การให้ยา (MAR)', icon: PiChartBarBold },
            { key: 'ipd.records-dashboard', href: '/ipd/dashboard?tab=quality', label: 'คุณภาพและความครบถ้วนการบันทึก', icon: PiChartLineUpBold },
            { key: 'ipd.pi-dashboard', href: '/ipd/pressure-injury', label: 'Dashboard แผลกดทับ (Braden)', icon: PiChartLineUpBold },
        ],
    },
    /*
      Clinical Pathway (เดิมชื่อหมวด "งานเฉพาะกิจ") — ระบบติดตามผู้ป่วยตามแนวทางเฉพาะโรค (เริ่มจาก NSTE-CARE) ระบบใหม่ในลักษณะนี้เพิ่มในหมวดนี้
      key ยังเป็น 'special' เพื่อไม่ให้สิทธิ์รายเมนูที่ผู้ดูแลตั้งไว้หลุด
      ผู้รับผิดชอบ (เช่น Case Manager) ตั้งรายคนที่หน้าตั้งค่าของแต่ละระบบ ไม่ผูกกับกลุ่มงาน
    */
    {
        key: 'special',
        heading: 'Clinical Pathway',
        icon: PiPathBold,
        groups: ['nursing', 'admin'],
        items: [
            { key: 'special.nste', href: '/special/nste-care', label: 'NSTE-CARE ติดตามผู้ป่วยเจ็บหน้าอก', icon: PiHeartbeatBold, tasks: ['nste_cm'] },
            { key: 'special.nste-dash', href: '/special/nste-care/dashboard', label: 'NSTE-CARE Dashboard', icon: PiChartBarBold, tasks: ['nste_cm'] },
            { key: 'special.nste-cm', href: '/special/nste-care/case-managers', label: 'ตั้งค่า Case Manager (NSTE-CARE)', icon: PiUserGearBold, groups: ['admin'] },
        ],
    },
    /*
      ห้องผ่าตัด — ซ่อนจากเมนูไว้ก่อน (17 ธ.ค. 2569) หน้า /or/booking, /or/managers, จอทีวี /display/or และ API ยังอยู่ครบ
      เปิดกลับ: เอา OR_SECTION ใส่คืนใน MENU ตรงนี้ (key 'or' เดิม สิทธิ์รายเมนูที่เคยตั้งไว้จึงกลับมาเหมือนเดิม)
    */
    {
        key: 'pharmacy',
        heading: 'ห้องยา',
        icon: PiPillBold,
        groups: ['pharmacy', 'admin'],
        items: [
            { key: 'pharmacy.queue', href: '/pharmacy/queue', label: 'คิวใบสั่งยาจากหอผู้ป่วย', icon: PiFirstAidKitBold },
            /* หัวหน้าห้องยาและผู้ดูแลเห็นโดยค่าเริ่มต้น เปิดให้ฝ่ายการพยาบาลได้ที่หน้าจัดการสิทธิ์ */
            { key: 'pharmacy.dashboard', href: '/pharmacy/dashboard', label: 'วิเคราะห์การรับส่งใบสั่งยา', icon: PiChartBarBold },
            /* เภสัชตั้งกลุ่มเหตุผลที่ใช้ตอนส่งใบกลับ (ใช้ทำสถิติ) เซิร์ฟเวอร์ให้แก้เฉพาะกลุ่มงานเภสัชกรรม/แอดมิน */
            { key: 'pharmacy.reject-categories', href: '/pharmacy/reject-categories', label: 'ตั้งค่ากลุ่มเหตุผลส่งกลับ', icon: PiGearSixBold },
        ],
    },
    {
        key: 'ic',
        heading: 'IC : Infection Controls',
        icon: PiVirusBold,
        /* นักเทคนิคการแพทย์เห็นด้วย เพราะผลเพาะเชื้อดื้อยาทั้งหมดมาจากห้องแล็บ ทำงานร่วมกับทีม IC */
        groups: ['nursing', 'lab', 'admin'],
        items: [
            { key: 'ic.opd', href: '/ic/opd', label: 'OPD Daily', icon: TbReportSearch },
            { key: 'ic.ipd', href: '/ic/ipd', label: 'IPD Daily', icon: TbReportSearch },
            { key: 'ic.follow-up', href: '/ic/follow-up', label: 'ติดตามผู้ป่วยผ่าตัด (T814, A499)', icon: TbReportSearch },
            { key: 'ic.amr', href: '/ic/amr-report', label: 'รายงานผู้ป่วยเชื้อดื้อยา (AMR)', icon: PiVirusBold },
            { key: 'ic.opd-followup', href: '/ic/opd-followup', label: 'ติดตามผู้ป่วยนอกเชื้อดื้อยา (90 วัน)', icon: PiVirusBold },
            { key: 'ic.dashboard', href: '/ic/dashboard', label: 'IC Dashboard', icon: TbReportSearch },
        ],
    },
    {
        key: 'nutrition',
        heading: 'งานโภชนาการ',
        icon: IoFastFoodOutline,
        groups: ['nutrition', 'admin'],
        items: [
            { key: 'nutrition.summary', href: '/ipd/nutrition-summary', label: 'สรุปรายการอาหารประจำวัน', icon: IoFastFoodOutline },
            { key: 'nutrition.audit', href: '/ipd/food-audit', label: 'ตรวจรายการสั่งอาหารนอกเวลา', icon: TbReportSearch },
            { key: 'nutrition.ward-summary', href: '/ipd/nutrition-ward-summary', label: 'สรุปยอดอาหารรายหอผู้ป่วย', icon: TbReportSearch },
            { key: 'nutrition.pivot', href: '/ipd/food-pivot', label: 'ตารางไขว้ยอดสั่งอาหาร (Pivot)', icon: TbReportSearch },
            { key: 'nutrition.payment', href: '/ipd/food-payment', label: 'ยอดเงินที่ต้องจ่ายบริษัท', icon: PiMoneyWavyBold },
            { key: 'nutrition.labels', href: '/ipd/nutrition-labels', label: 'พิมพ์ฉลากติดถาดอาหาร', icon: IoFastFoodOutline },
            { key: 'nutrition.dashboard', href: '/ipd/nutrition-dashboard', label: 'ยอดอาหารตามประเภท Dashboard', icon: TbReportSearch },
            { key: 'nutrition.orders', href: '/ipd/order-food', label: 'รายการสั่งอาหารรายหอผู้ป่วย', icon: TbReportSearch },
            { key: 'nutrition.items', href: '/ipd/food-items', label: 'จัดการรายการเมนูอาหาร', icon: IoFastFoodOutline },
            /* สัญญาราคาอาหาร: หัวหน้างานโภชนาการ (ตามทะเบียนบุคลากร) และผู้ดูแลระบบ */
            { key: 'nutrition.prices', href: '/ipd/food-prices', label: 'สัญญาราคาอาหาร', icon: PiMoneyWavyBold, groups: ['admin'], tasks: ['nutrition_head'] },
        ],
    },
    {
        /*
          งานคัดกรอง/ประเมินภาวะโภชนาการของผู้ป่วย แยกจากหมวดอาหาร (สั่ง/จ่ายเงิน/ฉลาก)
          พยาบาลเป็นคนประเมิน NAF ข้างเตียง งานโภชนาการติดตามผู้ป่วย B/C — สองกลุ่มจึงเห็นโดยค่าเริ่มต้น
        */
        key: 'nutrition-care',
        heading: 'งานโภชนาการ · คัดกรองและประเมิน',
        icon: PiBowlFoodBold,
        groups: ['nursing', 'nutrition', 'admin'],
        items: [
            { key: 'nutrition-care.naf', href: '/ipd/nutrition-assessment', label: 'ประเมินภาวะโภชนาการ (NAF-A)', icon: PiBowlFoodBold },
            /* Dashboard ผลงาน/คุณภาพ (HA): ประเมิน NAF → B/C ต้องลงรหัส → มีรหัส E40–E46 ใน HIS ไหม → ตกหล่นกี่ % (อ่านอย่างเดียว) */
            { key: 'nutrition-care.naf-icd', href: '/ipd/naf-icd', label: 'Dashboard ผลงานโภชนาการ (NAF · ICD-10)', icon: PiChartLineUpBold },
            /* รหัส E40–E46 จาก HIS + ผลคัดกรองแรกรับของพยาบาล */
            /* ให้คำปรึกษาโภชนาการผู้ป่วยนอก: เลือกวันที่ + HN → visit ใน HIS */
            { key: 'nutrition-care.opd', href: '/ipd/nutrition-opd', label: 'แบบบันทึก OPD โภชนาการ', icon: PiStethoscopeBold },
            { key: 'nutrition-care.malnutrition-report', href: '/ipd/malnutrition-report', label: 'รายงานการคัดกรองและประเมินโภชนาการ', icon: PiClipboardTextBold },
        ],
    },
    {
        /*
          งานบริจาคโลหิต (กลุ่มงานเทคนิคการแพทย์): ลงจำนวนชุดของว่างผู้บริจาคที่ใช้แต่ละวัน
          ยอดเข้าใบเบิกค่าอาหารตามสัญญาของงานโภชนาการ (จำนวนชุด × ราคาต่อชุด)
        */
        key: 'blood-bank',
        heading: 'งานบริจาคโลหิต',
        icon: PiDropBold,
        groups: ['lab', 'admin'],
        items: [
            { key: 'blood-bank.snack', href: '/lab/blood-snack', label: 'เบิกค่าของว่างผู้บริจาคโลหิต', icon: PiDropBold },
        ],
    },
    {
        key: 'settings',
        heading: 'ตั้งค่า',
        icon: PiGearSixBold,
        groups: ['nursing', 'admin'],
        items: [
            { key: 'settings.positions', href: '/ipd/positions', label: 'จัดการตำแหน่งบุคลากร', icon: PiIdentificationBadgeBold },
            { key: 'settings.ward-staffs', href: '/ipd/ward-staffs', label: 'ตั้งค่าหอผู้ป่วยปฏิบัติงาน', icon: PiHospitalBold },
            { key: 'settings.ward-quotas', href: '/ipd/ward-quotas', label: 'ตั้งค่าหอผู้ป่วย (อัตรากำลังต่อเวร)', icon: PiUsersThreeBold },
            { key: 'settings.shift-configs', href: '/ipd/shift-configs', label: 'ตั้งค่าเวรเจ้าหน้าที่', icon: PiCalendarCheckBold },
            { key: 'settings.shift-rates', href: '/ipd/shift-rates', label: 'ตั้งค่าตอบแทนตามเวร', icon: PiMoneyWavyBold },
        ],
    },
    {
        /*
          แถบข้างของบริษัทผู้รับจ้าง อยู่ในสารบัญเดียวกันทั้งที่คนละหน้าจอ
          เพื่อให้ผู้ดูแลระบบเห็นทุกเมนูของระบบในตารางเดียว ไม่ต้องจำว่ามีอีกชุดซ่อนอยู่
        */
        key: 'vendor',
        heading: 'บริษัททำอาหาร',
        icon: PiBuildingsBold,
        groups: ['vendor'],
        items: [
            { key: 'vendor.report', href: '/vendor/report', label: 'ยอดเงิน', icon: PiMoneyWavyBold },
            { key: 'vendor.kitchen', href: '/vendor/kitchen', label: 'ใบรายการอาหาร', icon: PiForkKnifeBold },
            { key: 'vendor.ward-summary', href: '/vendor/ward-summary', label: 'ยอดตามตึก', icon: PiBuildingsBold },
            { key: 'vendor.labels', href: '/vendor/labels', label: 'ใบติดถาด', icon: PiTagBold },
        ],
    },
];

/**
 * เมนูพื้นฐานบนแถบบน — ทุกคนที่เข้าระบบได้เห็น รวมคนที่ไม่ได้อยู่กลุ่มไหนเลย
 * (แพทย์ การเงิน พัสดุ ฯลฯ ซึ่งมีหลายร้อยคนในทะเบียนบุคลากร)
 * ถ้าไม่มีอะไรเหลือให้เห็นเลย คนเหล่านี้จะเข้าระบบมาเจอหน้าว่างแล้วโทรหาแอดมินพร้อมกันทั้งโรงพยาบาล
 */
export const BASE_LINKS: MenuItem[] = [
    { key: 'base.fte', href: '/ipd/fte', label: 'FTE', icon: PiGaugeBold },
    { key: 'base.work-product', href: '/ipd/work-product', label: 'FTE หน่วยงาน', icon: PiTrendUpBold },
    { key: 'base.dashboard', href: '/ipd/dashboard', label: 'Dashboard', icon: TbReportSearch },
];

/** หน้าจัดการสิทธิ์เอง ปิดไม่ได้ ไม่งั้นแอดมินจะปิดทางกลับเข้ามาแก้ของตัวเอง */
export const MENU_ACCESS_ITEM: MenuItem = {
    key: 'admin.menu-access',
    href: '/ipd/menu-access',
    label: 'สิทธิ์การมองเห็นเมนู',
    icon: PiSlidersHorizontalBold,
    groups: ['admin'],
};

/** ระยะเวลาจัดเก็บไฟล์ใบสั่งยา แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์ตอนบันทึกเองอีกชั้น */
export const RX_RETENTION_ITEM: MenuItem = {
    key: 'admin.rx-retention',
    href: '/ipd/rx-retention',
    label: 'ระยะเวลาจัดเก็บไฟล์ใบสั่งยา',
    icon: PiClockCounterClockwiseBold,
    groups: ['admin'],
};

/** ใส่ HN ให้ใบสั่งยาที่ส่งมาโดยไม่มี HN แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์เองอีกชั้น */
export const RX_MISSING_HN_ITEM: MenuItem = {
    key: 'admin.rx-missing-hn',
    href: '/ipd/rx-missing-hn',
    label: 'ใส่ HN ใบสั่งยาที่ขาด HN',
    icon: PiIdentificationCardBold,
    groups: ['admin'],
};

export const RX_OCR_ITEM: MenuItem = {
    key: 'admin.rx-ocr',
    href: '/ipd/rx-ocr',
    label: 'ตั้งค่า OCR อ่าน HN ใบสั่งยา',
    icon: PiScanBold,
    groups: ['admin'],
};

/** หองานเคมีบำบัด + แผนก HOSxP ที่ใช้ตรวจผู้ป่วยนอก ให้งานเคมีบำบัดส่งใบสั่งยาได้ แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์เองอีกชั้น */
export const RX_CHEMO_ITEM: MenuItem = {
    key: 'admin.rx-chemo',
    href: '/ipd/rx-chemo',
    label: 'ใบสั่งยาเคมีบำบัด',
    icon: PiFlaskBold,
    groups: ['admin'],
};

/** วิธีแสดงไฟล์ใบสั่งยาหลายไฟล์ (แท็บ / เรียงต่อกัน) แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์เองอีกชั้น */
export const RX_FILE_VIEW_ITEM: MenuItem = {
    key: 'admin.rx-file-view',
    href: '/ipd/rx-file-view',
    label: 'การแสดงไฟล์ใบสั่งยา',
    icon: PiFilesBold,
    groups: ['admin'],
};

/** กราฟทรัพยากรที่ backend ใช้ (CPU / RAM / คำขอ / OCR) ตามช่วงเวลา แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์เองอีกชั้น */
export const SERVER_MONITOR_ITEM: MenuItem = {
    key: 'admin.server-monitor',
    href: '/ipd/server-monitor',
    label: 'Monitor backend',
    icon: PiCpuBold,
    groups: ['admin'],
};

/** เปิด/ปิด OTP ทาง LINE หมอพร้อม ตอนเข้าระบบ (MFA) แอดมินเท่านั้น เซิร์ฟเวอร์ตรวจสิทธิ์เองอีกชั้น */
export const LOGIN_OTP_ITEM: MenuItem = {
    key: 'admin.login-otp',
    href: '/ipd/login-otp',
    label: 'ยืนยันตัวตน OTP (หมอพร้อม)',
    icon: PiDeviceMobileCameraBold,
    groups: ['admin'],
};

/** กลุ่มที่เห็นเมนูนี้โดยค่าเริ่มต้น (ยังไม่รวมข้อยกเว้นที่แอดมินตั้งไว้) */
export const defaultGroupsOf = (section: MenuSection, item: MenuItem): MenuGroup[] =>
    item.groups ?? section.groups;

/** ทุกเมนูในระบบแบบแบน ใช้ในหน้าจัดการสิทธิ์ */
export const ALL_ITEMS: { section: MenuSection; item: MenuItem }[] =
    MENU.flatMap(section => section.items.map(item => ({ section, item })));
