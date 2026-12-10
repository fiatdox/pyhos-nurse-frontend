'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import {
    Alert, App, Button, Card, Checkbox, DatePicker, Empty, Input, Modal, Radio, Segmented, Select, Spin,
    Table, Tag, TimePicker, Tooltip, Typography,
} from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import type { SortOrder } from 'antd/es/table/interface';
import {
    PiArrowsClockwiseBold, PiCheckCircleBold, PiHandGrabbingBold, PiArrowUUpLeftBold,
    PiWarningBold, PiSpeakerHighBold, PiSpeakerSlashBold, PiBroadcastBold, PiPlugsBold,
    PiClockCountdownBold, PiPackageBold, PiMagnifyingGlassBold, PiSquaresFourBold, PiRowsBold,
    PiQuestionBold, PiShieldCheckBold,
    PiClockBold, PiPencilSimpleBold, PiArrowsLeftRightBold, PiFileImageBold, PiFilesBold,
} from 'react-icons/pi';
import { getUserProfile } from '../../lib/auth';
import { usePharmacy } from '../PharmacyShell';
import RxConsultBox, { ConsultTag } from '../../components/RxConsultBox';
import RxRenalCard from '../../components/RxRenalCard';
import RxInrCard from '../../components/RxInrCard';
import RxFileViewer, { type RxFile } from '../../components/RxFileViewer';
import { useRxSocket, createBeeper, type RxOrderEvent } from '../../lib/rxSocket';
import { SHIFTS, shiftRange, type ShiftKey } from '../../lib/rxShifts';
import { PRIORITY, PRIORITY_ORDER, PriorityDot, type RxPriority } from '../../lib/rxPriority';
import { TubeFeedTag } from '../../lib/rxTubeFeed';
import { ChemoTag } from '../../lib/rxChemo';
import { PurgedNotice, PurgedTag, useRxRetention } from '../../lib/rxRetention';
import { RxDay, byTime } from '../../lib/rxDate';
import RxBoard, { BoardCard, type BoardColumn } from '../../components/RxBoard';
import { REJECT_CATEGORIES_API, type RejectCategory } from '../../lib/rxReject';
import RejectReason from '../../components/RxRejectReason';
import { useStoredChoice } from '../../lib/useStoredChoice';
import { PICKUP_SLOT_COUNT, PickupButton, PickupSlotTag, SLOT_FORMAT, defaultPickupSlot, pickupSlotOptions } from '../../lib/rxPickupSlot';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Text } = Typography;
const { TextArea } = Input;

interface RxOrder {
    rx_order_id: string;
    ward: number;
    ward_name: string | null;
    hn: string | null;
    an: string | null;
    patient_name: string | null;
    hn_source: string;
    his_verified: boolean;
    priority: RxPriority;
    status: 'submitted' | 'acknowledged' | 'completed' | 'prepared'
        | 'picked_up' | 'rejected' | 'closed';
    note: string | null;
    reject_reason: string | null;
    /** กลุ่มเหตุผลที่ส่งกลับ (สถิติ) ใบเก่าไม่มี */
    reject_category?: string | null;
    reject_category_label?: string | null;
    submitted_by_name: string;
    submitted_at: string;
    ack_by_name: string | null;
    completed_by_name: string | null;
    prepared_by_name: string | null;
    /** รอบรับยา 'YYYY-MM-DD HH:mm' ที่ห้องยากำหนดตอนจัดยาเสร็จ */
    pickup_from?: string | null;
    pickup_to?: string | null;
    closed_by_name: string | null;
    /** ใบนี้เป็นฉบับแก้ของใบเลขไหน ว่าง = ใบส่งครั้งแรก */
    resend_of: string | null;
    /** ผู้ป่วยได้รับอาหารทางสายยาง ต้องเตรียมยาให้ใช้ทางสายได้ */
    tube_feed: boolean;
    /** ใบจากหองานเคมีบำบัด (ดูจากหอที่ส่ง ค่าตั้ง rx_chemo) — backend เก่ายังไม่ส่งมา */
    is_chemo?: boolean;
    file_count: number;
    /** ไฟล์ภาพทุกไฟล์ของใบนี้ถูกลบตามระยะเวลาจัดเก็บแล้ว */
    files_purged: boolean;
    waiting_seconds: number;
    /** การปรึกษาแพทย์ครั้งล่าสุด (ว่าง = ยังไม่มีใครบันทึก) */
    consult_at: string | null;
    consult_note: string | null;
    consult_by_name: string | null;
    consult_count: number;
    /** หอย้ายตึกของใบหลังส่ง (ครั้งล่าสุด) — ชื่อตึกเดิม (จัดยาเข้าช่องของ ward_name ปัจจุบัน) */
    moved_from_name?: string | null;
    moved_note?: string | null;
    moved_by_name?: string | null;
    moved_at?: string | null;
    /** ห้องยายังไม่กดรับทราบการย้ายครั้งล่าสุด */
    ward_move_pending?: boolean;
    ward_ack_by_name?: string | null;
}

interface RxEvent {
    action: string;
    actor_name: string | null;
    at: string;
    /** edit_hn มี from/to/note · set_hn มี hn/note */
    detail?: { from?: string | null; to?: string; hn?: string; note?: string; consulted_at?: string } | null;
}

/** ข้อมูลเพิ่มที่มากับรายละเอียดใบ ไม่มีในรายการคิว */
interface RxDetail {
    prev_reject_reason: string | null; prev_reject_category?: string | null; prev_reject_category_label?: string | null; prev_rejected_at: string | null;
    /** ประวัติแพ้ยาจาก HIS (opd_allergy) */
    allergies?: RxAllergy[];
    /** true = ถาม HIS ไม่ได้ (ไม่ใช่ "ไม่มีประวัติแพ้") */
    allergy_error?: boolean;
    /** true = โหลดรายละเอียดใบไม่สำเร็จ/เกินเวลา (ฝั่งหน้าจอ) — ยังไม่รู้ประวัติแพ้ยา */
    load_error?: boolean;
}

/**
 * จำนวนไฟล์ของใบ — ต้องเห็นชัดตั้งแต่แวบแรก เพราะใบหลายหน้าคือใบที่เสี่ยงจัดยาไม่ครบ
 * 1 ไฟล์ = ป้ายฟ้าอ่อน, ตั้งแต่ 2 ไฟล์ = ป้ายบานเย็นทึบตัวหนา + ไอคอนหลายแผ่น ให้ต่างกันทั้งสีและรูปร่าง
 * ใช้บานเย็นเพราะสีอื่นในหน้านี้มีความหมายแล้ว (แดง STAT/ส่งกลับ · ส้มกลับบ้าน · เขียวปกติ · ม่วงคีย์แล้ว · ฟ้ารับแล้ว)
 */
const FileCountBadge = ({ n, compact }: { n: number; compact?: boolean }) => {
    const many = n >= 2;
    const Icon = many ? PiFilesBold : PiFileImageBold;
    return (
        <span
            className={`inline-flex items-center gap-1 rounded-full border tabular-nums leading-none whitespace-nowrap ${compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.75 text-xs'} ${many
                ? 'border-fuchsia-600 bg-fuchsia-600 font-bold text-white'
                : 'border-sky-300 bg-sky-100 font-semibold text-sky-800'}`}
            aria-label={`${n} ไฟล์`}
        >
            <Icon className="shrink-0" aria-hidden />{n} ไฟล์
        </span>
    );
};

interface RxAllergy { agent: string; symptom: string | null; seriousness: string | null; note: string | null; report_date: string | null }

/**
 * ประวัติแพ้ยา (ตัวหนังสือแดง) — อยู่บนสุดของแผงขวา ห้องยาต้องเห็นก่อนคีย์/จัดยา
 * แยกสามสถานะให้ชัด: กำลังตรวจ · ถาม HIS ไม่ได้ (เตือนให้ไปดูใน HIS เอง) · ไม่มีประวัติ · มีประวัติ
 * "ตรวจไม่ได้" ต้องไม่ดูเหมือน "ไม่มีประวัติ" ไม่งั้นจะเข้าใจว่าไม่แพ้แล้วจ่ายยาที่แพ้
 */
const AllergyPanel = ({ detail, hn, onRetry }: { detail: RxDetail | null; hn: string | null; onRetry: () => void }) => {
    if (!hn) return (
        <div className="text-xs text-gray-500">ไม่มี HN · ตรวจประวัติแพ้ยาไม่ได้</div>
    );
    if (!detail) return (
        <div className="text-xs text-gray-500 flex items-center gap-1.5"><Spin size="small" /> กำลังตรวจประวัติแพ้ยา…</div>
    );
    /* เดิมโหลดไม่สำเร็จแล้วหมุนค้างตลอดไป ดูเหมือน "ช้า" ทั้งที่จริงพังไปแล้ว — ต้องบอกและให้ลองใหม่ได้ */
    if (detail.load_error) return (
        <div className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-600 font-semibold flex flex-wrap items-center gap-1.5">
            <PiWarningBold className="text-lg shrink-0" />
            <span>โหลดประวัติแพ้ยาไม่สำเร็จ — ตรวจใน HIS ก่อนจัดยา</span>
            <Button size="small" onClick={onRetry}>ลองใหม่</Button>
        </div>
    );
    if (detail.allergy_error) return (
        <div className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-600 font-semibold flex gap-1.5">
            <PiWarningBold className="text-lg shrink-0" />
            <span>ตรวจประวัติแพ้ยาจาก HIS ไม่ได้ตอนนี้ — ตรวจใน HIS ก่อนจัดยา</span>
        </div>
    );
    const list = detail.allergies ?? [];
    if (list.length === 0) return (
        <div className="text-xs text-gray-500">ไม่มีประวัติแพ้ยาใน HIS</div>
    );
    return (
        <div className="rounded-md border border-red-300 bg-red-50 p-2">
            <div className="text-sm text-red-600 font-bold flex items-center gap-1.5 mb-1">
                <PiWarningBold className="text-lg shrink-0" /> แพ้ยา {list.length} รายการ
            </div>
            <ul className="list-none m-0 p-0 flex flex-col gap-1.5">
                {list.map((a, i) => (
                    <li key={`${a.agent}-${i}`} className="text-red-600 text-sm leading-snug">
                        <span className="font-bold">{a.agent}</span>
                        {a.symptom && <span> · {a.symptom}</span>}
                        {(a.seriousness || a.note || a.report_date) && (
                            <div className="text-xs text-red-500">
                                {[a.seriousness, a.note, a.report_date ? `บันทึก ${dayjs(a.report_date).format('D MMM BBBB')}` : null]
                                    .filter(Boolean).join(' · ')}
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
};

/** เกินเท่านี้ถือว่าค้างผิดปกติ ต่างกันตามความด่วน */
const STALE_SECONDS = { stat: 5 * 60, discharge: 10 * 60, routine: 20 * 60 };

/*
  แท็บกรองสถานะ เรียงตามลำดับงานจากซ้ายไปขวา

  "ค้างอยู่" ยังหมายถึงใบที่ยังไม่ได้คีย์เหมือนเดิม ไม่รวมใบที่คีย์แล้วรอจัดยา
  เพราะใบที่คีย์เสร็จก่อนจะมีขั้น "จัดยาเสร็จ" ในระบบ ถูกปิดงานไปแล้วจริง ๆ
  ถ้าเหมารวมย้อนหลัง ใบเก่าทั้งหมดจะเด้งกลับมาค้างในวันที่อัปเดตระบบ
*/
const STATUS_VIEWS = {
    'ค้างอยู่': ['submitted', 'acknowledged'],
    'รอจัดยา': ['completed'],
    'พร้อมให้มารับ': ['prepared'],
    'ส่งกลับ': ['rejected'],
    /* ปิดแล้วไม่ได้หายไปไหน ยังเปิดดูย้อนหลังและค้นด้วย HN ได้ แค่ไม่กวนคิวที่ต้องทำ */
    'จบแล้ว': ['picked_up', 'closed'],
    'ทั้งหมด': null,
} as const;

type StatusView = keyof typeof STATUS_VIEWS;

const STATUS: Record<RxOrder['status'], { label: string; color: string }> = {
    submitted: { label: 'รอรับ', color: 'gold' },
    acknowledged: { label: 'รับแล้ว กำลังคีย์', color: 'blue' },
    completed: { label: 'คีย์แล้ว รอจัดยา', color: 'purple' },
    prepared: { label: 'รอบรับยา รอมารับ', color: 'green' },
    picked_up: { label: 'ตึกรับยาแล้ว', color: 'default' },
    rejected: { label: 'ส่งกลับแล้ว', color: 'red' },
    closed: { label: 'ปิดเรื่องแล้ว', color: 'default' },
};

/* ที่มาของเลข HN บอกว่าต้องตรวจกับภาพละเอียดแค่ไหน */
const HN_SOURCE: Record<string, { label: string; color: string }> = {
    barcode: { label: 'บาร์โค้ด', color: 'green' },
    pdf_text: { label: 'ข้อความใน PDF', color: 'green' },
    ocr: { label: 'OCR', color: 'orange' },
    manual: { label: 'พิมพ์เอง', color: 'orange' },
};

const ACTION_LABEL: Record<string, string> = {
    submit: 'หอส่งใบ', ack: 'ห้องยารับ', complete: 'คีย์ลง HIS เสร็จ',
    prepare: 'จัดยาเสร็จ พร้อมให้มารับ', pickup: 'ตึกมารับยาแล้ว', close: 'ปิดเรื่อง',
    resend: 'หอส่งฉบับแก้',
    reject: 'ส่งกลับ', view_file: 'เปิดดูไฟล์', purge_files: 'ลบไฟล์ภาพ (ครบกำหนดจัดเก็บ)',
    set_hn: 'แอดมินใส่ HN', edit_hn: 'หอแก้ HN', consult: 'ปรึกษาแพทย์', change_ward: 'หอย้ายตึก',
    set_pickup_slot: 'เปลี่ยนรอบรับยา',
};

/** ปิดเสียงเป็นการตั้งค่าประจำเครื่อง เครื่องหลังเคาน์เตอร์กับเครื่องในห้องประชุมไม่เหมือนกัน */
const SOUND_KEY = 'rx_pharmacy_sound';
/** โหมดแสดงผลก็เป็นของประจำเครื่องเหมือนกัน จอใหญ่หน้าเคาน์เตอร์กับโน้ตบุ๊กเหมาะกันคนละแบบ */
const VIEW_KEY = 'rx_pharmacy_view';

/**
 * ลำดับคอลัมน์บนกระดาน = ลำดับงานจริงจากซ้ายไปขวา
 * ใบเดินทางเดียว ใบที่อยู่ขวาสุดคือใบที่ใกล้จบที่สุด ยกเว้นช่องส่งกลับซึ่งเป็นทางแยก
 *
 * ไม่มีคอลัมน์ของใบที่จบแล้ว (ตึกรับยาไปแล้ว / ปิดเรื่องแล้ว) โดยตั้งใจ
 * กระดานมีไว้ตอบว่า "ยังเหลืออะไรต้องทำ" ของที่ส่งมอบไปแล้วไม่ใช่คำตอบของคำถามนั้น
 * ถ้าอยากดูย้อนหลังให้ไปที่แท็บ "จบแล้ว" ในโหมดตาราง
 */
const BOARD_ORDER = ['submitted', 'acknowledged', 'completed', 'prepared', 'rejected'] as const;

/** สีหัวคอลัมน์ ใช้โทนเดียวกับป้ายสถานะในตาราง คนจะได้ไม่ต้องจำสองชุด (เฉพาะสถานะที่มีคอลัมน์) */
const BOARD_TINT: Record<(typeof BOARD_ORDER)[number], string> = {
    submitted: '#faad14',
    /* เลือกเฉดกลางที่อ่านออกทั้งพื้นขาวและพื้น #141414 แทนเฉดเข้มซึ่งจมหายในโหมดมืด */
    acknowledged: '#4096ff',
    completed: '#9254de',
    prepared: '#52c41a',
    rejected: '#ff4d4f',
};

/** ข้อความยืนยันหลังกดแต่ละคำสั่ง รวมไว้ที่เดียว ปุ่มบนการ์ดกับในหน้าต่างจะได้พูดเหมือนกัน */
const ACT_DONE: Record<string, string> = {
    ack: 'รับใบสั่งยาแล้ว',
    complete: 'บันทึกว่าคีย์ลง HIS แล้ว',
    prepare: 'แจ้งหอแล้วว่ายาพร้อมให้มารับ',
    pickup: 'บันทึกว่าตึกรับยาไปแล้ว ใบออกจากคิว',
    close: 'ปิดเรื่องแล้ว ใบออกจากคิว',
    reject: 'ส่งกลับให้หอแล้ว',
    'pickup-slot': 'บันทึกรอบรับยาแล้ว แจ้งตึกแล้ว',
};

/**
 * รอบรับยาบนการ์ด/แถว + ไอคอนดินสอกดเปลี่ยนรอบ (ไม่เปิดหน้าต่างใบ)
 * ยังไม่มีรอบ = ข้อความจาง "ยังไม่กำหนดรอบ" + ไอคอนเดียวกัน
 */
/**
 * หอย้ายตึกของใบ และห้องยายังไม่กดรับทราบ — ใบเดินขั้นตอนต่อตามเดิม ไม่ได้เริ่มใหม่
 * ค้างบนการ์ดจนเภสัชกดยืนยันว่าย้ายยา/ช่องรับไปตึกใหม่แล้ว
 */
function WardMoveBanner({ order, busy, onAck, className = '' }: {
    order: RxOrder; busy: boolean; onAck: () => void; className?: string;
}) {
    if (!order.ward_move_pending) return null;
    return (
        <div className={`rounded border-2 border-indigo-400 bg-indigo-50 px-2 py-1.5 text-xs leading-snug ${className}`}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-1 font-semibold text-indigo-800">
                <PiArrowsLeftRightBold className="shrink-0" />
                ย้ายตึก: {order.moved_from_name ?? '-'} → {order.ward_name ?? '-'}
            </div>
            {order.moved_note && <div className="line-clamp-2 wrap-break-word">{order.moved_note}</div>}
            <div className="text-[11px] text-gray-500">
                {order.moved_at ? `${dayjs(order.moved_at).format('D MMM HH:mm')} น. · ` : ''}{order.moved_by_name ?? ''}
                {order.status === 'prepared' ? ' · ยาจัดเสร็จแล้ว ย้ายไปช่องตึกใหม่' : ' · จัดยาเข้าช่องตึกใหม่'}
            </div>
            <Button size="small" type="primary" block className="mt-1" icon={<PiCheckCircleBold />} loading={busy} onClick={onAck}>
                รับทราบ ย้ายช่องแล้ว
            </Button>
        </div>
    );
}

function SlotWithEdit({ order, onEdit, className = '' }: { order: RxOrder; onEdit: () => void; className?: string }) {
    return (
        <span className={`inline-flex items-center gap-1 ${className}`}>
            {order.pickup_from
                ? <PickupSlotTag from={order.pickup_from} to={order.pickup_to} className="text-[11px]! leading-4! px-1!" />
                : <span className="text-[11px] text-gray-500 leading-4">ยังไม่กำหนดรอบ</span>}
            <Tooltip title={order.pickup_from ? 'เปลี่ยนรอบรับยา' : 'เลือกรอบรับยา'}>
                <button type="button" aria-label={order.pickup_from ? 'เปลี่ยนรอบรับยา' : 'เลือกรอบรับยา'}
                    className="inline-flex items-center justify-center w-6 h-6 rounded border border-gray-300 text-gray-600 hover:text-blue-600 hover:border-blue-400 bg-white cursor-pointer"
                    onClick={e => { e.stopPropagation(); onEdit(); }}>
                    <PiPencilSimpleBold className="text-xs" />
                </button>
            </Tooltip>
        </span>
    );
}

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function PharmacyQueuePage() {
    /*
      เรียก message ผ่าน App.useApp() ไม่ใช้ตัว static ที่ import มาตรง ๆ
      ตัว static ถูกสร้างนอกต้นไม้ของ React จึงไม่เห็น ConfigProvider
      กล่องข้อความจะเป็นธีมสว่างทับหน้าจอโหมดมืด และฟอนต์กลับไปเป็นตัวสำรอง
    */
    const { message, notification } = App.useApp();

    const router = useRouter();
    const { wards, wardList, setWards, priorities, setPending } = usePharmacy();
    const [rows, setRows] = useState<RxOrder[]>([]);
    const [loading, setLoading] = useState(false);

    /* ตัวกรองของหน้า วันที่เริ่มที่วันนี้เสมอ เปิดจอมาต้องเห็นงานของเวรที่กำลังทำอยู่ */
    const [date, setDate] = useState<Dayjs>(() => dayjs());
    const [shift, setShift] = useState<ShiftKey>('ทั้งวัน');
    const [custom, setCustom] = useState<[Dayjs, Dayjs] | null>(null);
    const [statusView, setStatusView] = useState<StatusView>('ค้างอยู่');
    /** กรองตามระดับความเร่งด่วน 'all' = ทุกระดับ */
    const [priorityPick, setPriorityPick] = useState<'all' | RxPriority>('all');
    /* จำนวนใบใหม่ที่เข้ามาระหว่างที่กำลังดูย้อนหลัง ไม่ดึงมาทับหน้าจอเอง */
    const [missed, setMissed] = useState(0);

    /*
      ค้นด้วย HN แยกเป็นสองค่า: ตัวที่กำลังพิมพ์ กับตัวที่กดค้นแล้ว
      ไม่ยิงทุกตัวอักษรที่พิมพ์ เพราะเลข HN พิมพ์ได้เก้าหลัก = เก้าคำค้นที่ไม่มีใครอยากได้
    */
    const [hnInput, setHnInput] = useState('');
    const [hn, setHn] = useState('');

    /** ตาราง = ไล่ทีละแถว · กระดาน = เห็นว่างานกองอยู่ขั้นไหน (จำไว้ที่เครื่อง) */
    const [view, setView] = useStoredChoice<'table' | 'board'>(VIEW_KEY, 'table', ['table', 'board']);

    const isToday = date.isSame(dayjs(), 'day');
    /*
      ดูย้อนหลังอยู่ = ห้ามให้ใบใหม่มาสลับหน้าจอเอง คนกำลังไล่ตรวจของเก่าอยู่
      ระหว่างค้น HN ก็เช่นกัน ผลการค้นข้ามวันอยู่แล้ว ใบใหม่ที่เด้งเข้ามาจะทำให้หาที่เดิมไม่เจอ
    */
    const live = isToday && !hn;

    /*
      คำแนะนำการใช้งาน ขึ้นเองครั้งแรกของแต่ละบัญชี ไม่ใช่ครั้งแรกของเครื่อง
      เครื่องในห้องยาใช้ร่วมกันหลายคน ถ้าจำเป็นรายเครื่อง คนที่สองที่มานั่งเครื่องเดิมจะไม่เคยเห็นเลย

      อ่านค่าที่จำไว้ผ่าน useSyncExternalStore รอบเซิร์ฟเวอร์ถือว่าเคยเห็นแล้ว (ไม่มี localStorage)
      หน้าต่างจึงไม่โผล่ในรอบนั้นแล้วหายไปตอนอยู่ในเบราว์เซอร์
    */
    const introKey = `rx_queue_intro_seen:${String(getUserProfile()?.username ?? '')}`;
    const introSeen = useSyncExternalStore(
        () => () => {},
        () => { try { return localStorage.getItem(introKey) === '1'; } catch { return true; } },
        () => true,
    );
    const [introDismissed, setIntroDismissed] = useState(false);
    const [introAsked, setIntroAsked] = useState(false);
    const introOpen = introAsked || (!introSeen && !introDismissed);
    const closeIntro = () => {
        try { localStorage.setItem(introKey, '1'); } catch { /* โหมดส่วนตัว ก็แค่ขึ้นอีกครั้งรอบหน้า */ }
        setIntroDismissed(true);
        setIntroAsked(false);
    };

    const range = useMemo(() => shiftRange(date, shift, custom), [date, shift, custom]);

    const [open, setOpen] = useState<RxOrder | null>(null);
    const [files, setFiles] = useState<RxFile[]>([]);
    const retention = useRxRetention();
    const [events, setEvents] = useState<RxEvent[]>([]);
    const [detail, setDetail] = useState<RxDetail | null>(null);
    const [busy, setBusy] = useState(false);
    const [rejecting, setRejecting] = useState(false);
    const [reason, setReason] = useState('');
    /** กลุ่มเหตุผลที่ส่งกลับ บังคับเลือก · ข้อความเพิ่มเติมบังคับเฉพาะ "อื่น ๆ" */
    const [rejectCat, setRejectCat] = useState('');
    /** ส่งกลับหลังคีย์ลง HIS แล้ว ต้องยืนยันว่ายกเลิก/แก้รายการใน HIS แล้ว (กันยาซ้ำเมื่อหอส่งฉบับแก้มา) */
    const [hisCancelled, setHisCancelled] = useState(false);
    /* กลุ่มที่เปิดใช้ (เภสัชตั้งที่ /pharmacy/reject-categories) โหลดตอนกด "ส่งกลับ" ทุกครั้ง จะได้เห็นค่าล่าสุด */
    const [rejectCats, setRejectCats] = useState<RejectCategory[]>([]);
    const startReject = () => {
        setRejecting(true);
        axios.get(REJECT_CATEGORIES_API, { headers: authHeaders() })
            .then(res => setRejectCats((res.data?.data ?? []) as RejectCategory[]))
            .catch(() => message.error('โหลดกลุ่มเหตุผลไม่สำเร็จ'));
    };
    const rejectNeedsNote = rejectCats.find(c => c.code === rejectCat)?.require_note ?? false;
    /*
      เสียงเตือนเปิดไว้ตั้งแต่แรก เพราะเครื่องห้องยาเปิดหน้านี้ค้างไว้ทั้งเวร
      ถ้าต้องกดเปิดเองทุกครั้งที่เปิดจอ วันที่ลืมกดคือวันที่ใบด่วนค้างอยู่เงียบ ๆ
      ปิดได้และจำค่าไว้ที่เครื่อง สำหรับเครื่องที่ไม่ควรมีเสียง
    */
    const [soundPref, setSoundPref] = useStoredChoice<'on' | 'off'>(SOUND_KEY, 'on', ['on', 'off']);
    const sound = soundPref === 'on';
    /*
      เบราว์เซอร์ยังห้ามเล่นเสียงจนกว่าจะมีคนแตะหน้าจอก่อนหนึ่งครั้ง
      จึงต้องแยก "ผู้ใช้เปิดเสียงไว้" ออกจาก "เสียงเล่นได้จริงแล้ว"
      ไม่งั้นจะขึ้นว่าเสียงเปิดอยู่ทั้งที่ไม่มีเสียงออกสักครั้ง
    */
    const [audioReady, setAudioReady] = useState(false);
    const beeper = useRef(createBeeper());

    const armSound = useCallback(async () => {
        const ok = await beeper.current.unlock();
        setAudioReady(ok);
        return ok;
    }, []);

    /*
      ปลุกระบบเสียงเองตั้งแต่ครั้งแรกที่ผู้ใช้แตะหน้าจอ ไม่ว่าจะแตะอะไร
      เจ้าหน้าที่ต้องคลิกอะไรสักอย่างอยู่แล้วตอนเริ่มเวร จึงแทบไม่มีใครต้องกดปุ่มเสียงเอง
    */
    useEffect(() => {
        if (!sound || audioReady) return;
        const arm = () => { void armSound(); };
        window.addEventListener('pointerdown', arm, { once: true });
        window.addEventListener('keydown', arm, { once: true });
        return () => {
            window.removeEventListener('pointerdown', arm);
            window.removeEventListener('keydown', arm);
        };
    }, [sound, audioReady, armSound]);

    const fetchRows = useCallback(async () => {
        setLoading(true);
        try {
            const res = await axios.get('/api/v1/rx/orders', {
                headers: authHeaders(),
                params: {
                    /* ว่าง = ไม่ส่งพารามิเตอร์ = เซิร์ฟเวอร์คืนทุกตึก */
                    wards: wards.length > 0 ? wards.join(',') : undefined,
                    priorities: priorities.length > 0 ? priorities.join(',') : undefined,
                    /* ค้น HN แล้วไม่ส่งช่วงเวลา ให้เซิร์ฟเวอร์หาข้ามวันให้ (ดู rxOrderController) */
                    hn: hn || undefined,
                    from: hn ? undefined : range?.from,
                    to: hn ? undefined : range?.to,
                },
            });
            const all: RxOrder[] = res.data?.data ?? [];
            setRows(all);
            setMissed(0);
            /*
              ตัวเลขบนแถบข้างคือ "ค้างอยู่ตอนนี้" ไม่ใช่ค้างของวันที่เลือกดู
              ถ้าเอาของเมื่อวานไปใส่ จะกลายเป็นตัวเลขที่ไม่มีความหมายกับงานตรงหน้า
            */
            if (live) setPending(all.filter(r => r.status === 'submitted' || r.status === 'acknowledged').length);
        } catch (err) {
            if (axios.isAxiosError(err) && err.response?.status === 401) router.push('/');
        } finally {
            setLoading(false);
        }
    }, [wards, priorities, hn, range, live, router, setPending]);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- ดึงคิวใหม่เมื่อเปลี่ยนตัวกรอง (setLoading เป็นส่วนของการโหลด)
    useEffect(() => { fetchRows(); }, [fetchRows]);

    /*
      เครื่องถูกตั้งให้รับเฉพาะบางระดับแล้ว ตัวกรองชั่วคราวในหน้าต้องไม่มีผล
      ไม่งั้นค่าที่เลือกค้างไว้ก่อนหน้าจะกรองซ้อนอีกชั้นโดยที่ตัวกรองนั้นถูกซ่อนไปแล้ว
    */
    const priorityView: 'all' | RxPriority = priorities.length > 0 ? 'all' : priorityPick;

    /*
      การเรียงของตาราง null = ใช้ลำดับคิวจากเซิร์ฟเวอร์ (ยังไม่ปิดงานก่อน แล้วด่วน แล้วเก่าก่อน)
      ซึ่งเป็นลำดับที่ควรทำงานจริง ไม่ใช่ลำดับเวลาล้วน จึงไม่ตั้งค่าเรียงไว้ตั้งแต่แรก
    */
    const [timeSort, setTimeSort] = useState<SortOrder>(null);

    /* ค้น HN แล้วผลลัพธ์ข้ามเดือน ลำดับคิวไม่มีความหมายอีกต่อไป เรียงใหม่สุดขึ้นก่อนให้เลย */
    const searchHn = (v: string) => {
        setHn(v);
        setTimeSort(v ? 'descend' : null);
    };

    /* ประกาศไว้เหนือตัวแจ้งเตือน เพราะกล่องเตือนมีปุ่มเปิดดูที่เรียกตัวนี้ */
    /*
      เลขคำขอล่าสุด: กดเปิดใบ A แล้วรีบกดใบ B คำตอบของ A อาจมาถึงทีหลัง
      ถ้าไม่ทิ้ง จะเอาประวัติแพ้ยาของ A ไปแสดงบนใบ B — อันตรายกว่าช้า
    */
    const openSeq = useRef(0);
    const openedId = useRef<string | null>(null);
    const openOrder = useCallback(async (r: RxOrder) => {
        const seq = ++openSeq.current;
        const same = openedId.current === r.rx_order_id;
        openedId.current = r.rx_order_id;
        setOpen(r);
        /* โหลดซ้ำใบเดิม (มีสัญญาณจากอีกเครื่อง) ไม่ล้างของเดิม จะได้ไม่กะพริบกลับเป็น "กำลังตรวจ…" */
        if (!same) { setFiles([]); setEvents([]); setDetail(null); }
        try {
            const res = await axios.get(`/api/v1/rx/orders/${r.rx_order_id}`, { headers: authHeaders(), timeout: 15000 });
            if (seq !== openSeq.current) return;
            setFiles(res.data?.data?.files ?? []);
            setEvents(res.data?.data?.events ?? []);
            setDetail(res.data?.data ?? { load_error: true } as RxDetail);
        } catch {
            if (seq !== openSeq.current) return;
            message.error('เปิดรายละเอียดไม่สำเร็จ');
            /* ไม่ทิ้งเป็น null — null คือ "กำลังตรวจ" แผงจะหมุนค้างตลอดไป */
            setDetail(d => (same && d && !d.load_error ? d : { load_error: true } as RxDetail));
        }
    }, [message]);
    /* ปิดใบแล้ว เปิดใบเดิมอีกครั้งต้องเริ่มจาก "กำลังตรวจ…" ไม่ใช่ค่าค้างจากรอบก่อน */
    useEffect(() => { if (!open) openedId.current = null; }, [open]);

    /** ดึงเฉพาะประวัติใหม่ ไม่โหลดไฟล์ซ้ำ ภาพที่เปิดค้างอยู่จะได้ไม่กระพริบ */
    const reloadEvents = useCallback(async (id: string) => {
        try {
            const res = await axios.get(`/api/v1/rx/orders/${id}`, { headers: authHeaders() });
            setEvents(res.data?.data?.events ?? []);
        } catch { /* ประวัติไม่ขึ้นไม่ใช่เหตุให้หน้าพัง */ }
    }, []);

    /**
     * แจ้งเตือนมุมขวาบนเมื่อมีใบใหม่
     *
     * ดึงรายละเอียดจาก REST ไม่ได้เอาจากสัญญาณที่ส่งมา
     * เพราะสัญญาณตั้งใจไม่ใส่ชื่อกับ HN ของผู้ป่วยไว้ (ดู realtime.ts)
     * ข้อมูลผู้ป่วยจึงเดินทางผ่านช่องทางที่ตรวจสิทธิ์ทุกครั้งเท่านั้น
     */
    const notifyNew = useCallback(async (e: RxOrderEvent) => {
        let info: Partial<RxOrder> = {};
        try {
            const res = await axios.get(`/api/v1/rx/orders/${e.rx_order_id}`, { headers: authHeaders() });
            info = (res.data?.data ?? {}) as Partial<RxOrder>;
        } catch {
            /* ดึงรายละเอียดไม่ได้ ยังต้องเตือนอยู่ดี แค่บอกได้น้อยลง ไม่ใช่เงียบไปเฉย ๆ */
        }

        const stat = e.priority === 'stat';
        const urgent = e.priority !== 'routine';
        notification.open({
            key: `rx-${e.rx_order_id}`,
            placement: 'topRight',
            type: stat ? 'error' : urgent ? 'warning' : 'info',
            title: (
                <span className="font-semibold">
                    {urgent && (
                        <Tag color={PRIORITY[e.priority].color} className="m-0! mr-2 font-bold">
                            {PRIORITY[e.priority].short}
                        </Tag>
                    )}
                    ใบสั่งยาใหม่
                </span>
            ),
            description: (
                <div className="leading-snug">
                    <div className="font-semibold">
                        {info.patient_name || <span className="text-gray-500 font-normal">ไม่ระบุชื่อ</span>}
                    </div>
                    <div className="text-xs tabular-nums">HN {info.hn || '-'}</div>
                    <div className="text-xs text-gray-500">
                        จาก {info.ward_name || `ตึก ${e.ward}`} · ส่งโดย {e.by_name}
                    </div>
                </div>
            ),
            /* เปิดดูได้จากกล่องเตือนเลย ใบด่วนจะได้ไม่ต้องไปหาแถวในตารางก่อน */
            actions: info.rx_order_id ? (
                <Button
                    size="small"
                    type="primary"
                    onClick={() => {
                        notification.destroy(`rx-${e.rx_order_id}`);
                        void openOrder(info as RxOrder);
                    }}
                >
                    เปิดดู
                </Button>
            ) : undefined,
            /* ใบด่วนที่สุดค้างจนกว่าจะกดปิด ที่เหลือหายเองเพื่อไม่ให้บังจอทั้งเวร */
            duration: stat ? 0 : urgent ? 20 : 8,
        });
    }, [notification, openOrder]);

    /** แจ้งเตือนเมื่อหอแก้ HN — ดึงเลขเดิม/เลขใหม่จากประวัติผ่าน REST ไม่ได้มากับสัญญาณ */
    const notifyHn = useCallback(async (e: RxOrderEvent) => {
        let info: Partial<RxOrder> & { events?: RxEvent[] } = {};
        try {
            const res = await axios.get(`/api/v1/rx/orders/${e.rx_order_id}`, { headers: authHeaders() });
            info = res.data?.data ?? {};
        } catch { /* ดึงไม่ได้ก็ยังต้องเตือน */ }
        const last = [...(info.events ?? [])].reverse().find(x => x.action === 'edit_hn');
        notification.open({
            key: `rx-hn-${e.rx_order_id}`,
            placement: 'topRight',
            type: 'warning',
            title: <span className="font-semibold">หอแก้ HN ใบสั่งยา</span>,
            description: (
                <div className="leading-snug">
                    <div className="font-semibold">
                        {info.patient_name || <span className="text-gray-500 font-normal">ไม่ระบุชื่อ</span>}
                    </div>
                    <div className="text-xs tabular-nums">
                        HN {last?.detail?.from || '(ว่าง)'} → {last?.detail?.to ?? info.hn ?? '-'}
                    </div>
                    <div className="text-xs mt-1">หมายเหตุ: {e.reason || '-'}</div>
                    <div className="text-xs text-gray-500">
                        จาก {info.ward_name || `ตึก ${e.ward}`} · แก้โดย {e.by_name}
                    </div>
                    {['acknowledged', 'completed', 'prepared'].includes(e.status) && (
                        <div className="text-xs text-red-500 font-semibold mt-1">
                            ใบนี้ห้องยารับไปแล้ว ถ้าคีย์ลง HIS แล้วต้องตรวจว่าคีย์ถูกคน
                        </div>
                    )}
                </div>
            ),
            actions: info.rx_order_id ? (
                <Button size="small" type="primary" onClick={() => {
                    notification.destroy(`rx-hn-${e.rx_order_id}`);
                    void openOrder(info as RxOrder);
                }}>
                    เปิดดู
                </Button>
            ) : undefined,
            duration: 0,
        });
    }, [notification, openOrder]);

    /*
      ใบที่เครื่องนี้ไม่ได้รับ ไม่ต้องส่งเสียงหรือรีเฟรช ไม่งั้นจะดังทั้งวันเพราะใบของคนอื่น
      กรองสองแกนเหมือนที่ส่งไปให้เซิร์ฟเวอร์: ตึกที่รับ และความด่วนที่รับ
    */
    const mine = useCallback((e: RxOrderEvent) =>
        (wards.length === 0 || wards.includes(e.ward))
        && (priorities.length === 0 || priorities.includes(e.priority)),
    [wards, priorities]);

    const { connected } = useRxSocket({
        room: { kind: 'pharmacy' },
        onReconnect: fetchRows,
        onNew: e => {
            if (!mine(e)) return;
            /* ใบด่วนใช้เสียงต่างจากใบปกติ สูงกว่าและซ้ำสองชุด แยกออกได้โดยไม่ต้องมองจอ */
            if (sound) beeper.current.chime(e.priority === 'stat' ? 'stat' : 'routine');
            void notifyNew(e);
            /*
              เสียงดังทุกกรณี แต่หน้าจอไม่สลับเองตอนกำลังดูย้อนหลัง
              ใบด่วนที่เข้ามายังต้องรู้ ส่วนจะเปลี่ยนไปดูเมื่อไหร่ให้คนตัดสินใจ
            */
            if (live) fetchRows(); else setMissed(n => n + 1);
        },
        onStatus: e => {
            /* หอกดรับยาเอง (หรืออีกเครื่องกด) ขณะเปิดใบนี้อยู่ — ปิดแผงด้วย ไม่ให้ค้างปุ่มที่กดไม่ได้แล้ว */
            if ((e.status === 'picked_up' || e.status === 'closed') && open?.rx_order_id === e.rx_order_id && !busy) {
                setOpen(null);
                message.info(`ใบนี้บันทึกรับยาแล้ว · ${e.by_name}`);
            }
            if (mine(e) && live) fetchRows();
        },
        /*
          หอแก้ HN = ใบที่อาจคีย์ไปแล้วในชื่อคนผิด มีเสียงและค้างจนกดปิดเสมอ ไม่ขึ้นกับความด่วน
          ไม่กรองด้วยความด่วนที่เครื่องนี้รับ เพราะเครื่องที่รับใบนี้ไปแล้วต้องรู้แน่ ๆ
        */
        onHn: e => {
            if (wards.length > 0 && !wards.includes(e.ward)) return;
            if (sound) beeper.current.chime('reject');
            void notifyHn(e);
            if (live) fetchRows();
            if (open?.rx_order_id === e.rx_order_id) void openOrder(open);
        },
        /* หอหรือห้องยาอีกเครื่องบันทึกว่าโทรปรึกษาแพทย์แล้ว — เตือนแบบไม่มีเสียง ไม่ใช่งานที่ต้องลงมือทันที */
        onConsult: e => {
            if (wards.length > 0 && !wards.includes(e.ward)) return;
            notification.open({
                key: `consult-${e.rx_order_id}`,
                placement: 'topRight',
                type: 'info',
                title: <span className="font-semibold">โทรปรึกษาแพทย์แล้ว</span>,
                description: (
                    <div className="text-xs leading-snug">
                        <div className="whitespace-pre-wrap">{e.reason || '-'}</div>
                        <div className="text-gray-500 mt-1">ใบเลขที่ {e.rx_order_id} · บันทึกโดย {e.by_name}</div>
                    </div>
                ),
                duration: 15,
            });
            if (live) fetchRows();
            if (open?.rx_order_id === e.rx_order_id) void reloadEvents(e.rx_order_id);
        },
        /*
          หอย้ายตึกของใบ — ยาต้องเข้าช่องรับของตึกใหม่ มีเสียงและค้างจนกดปิด (ใบอาจจัดเข้าช่องเดิมไปแล้ว)
          เครื่องที่ดูตึกเดิมหรือตึกใหม่ต้องรู้ทั้งคู่
        */
        onWard: e => {
            if (wards.length > 0 && !wards.includes(e.ward) && !(e.from_ward && wards.includes(e.from_ward))) return;
            /* อีกเครื่องกดรับทราบแล้ว — ปิดแจ้งเตือนค้าง เอาป้ายบนการ์ดออก */
            if (e.ward_ack) {
                notification.destroy(`rx-ward-${e.rx_order_id}`);
                setOpen(o => (o?.rx_order_id === e.rx_order_id ? { ...o, ward_move_pending: false } : o));
                if (live) fetchRows();
                return;
            }
            if (sound) beeper.current.chime('reject');
            notification.open({
                key: `rx-ward-${e.rx_order_id}`,
                placement: 'topRight',
                type: 'warning',
                title: <span className="font-semibold">หอย้ายตึกของใบสั่งยา</span>,
                description: (
                    <div className="leading-snug text-xs">
                        <div className="text-sm font-semibold">{e.from_ward_name ?? `ตึก ${e.from_ward}`} → {e.ward_name ?? `ตึก ${e.ward}`}</div>
                        <div className="mt-1">หมายเหตุ: {e.reason || '-'}</div>
                        <div className="text-gray-500">ใบเลขที่ {e.rx_order_id} · ย้ายโดย {e.by_name}</div>
                        {e.status === 'prepared' && (
                            <div className="text-red-500 font-semibold mt-1">ยาจัดเสร็จแล้ว ย้ายยาไปช่องรับของตึกใหม่</div>
                        )}
                        <div className="mt-1">ใบอยู่ขั้นเดิม ทำงานต่อได้เลย · กดรับทราบที่การ์ดหรือที่นี่</div>
                    </div>
                ),
                actions: (
                    <Button size="small" type="primary" onClick={() => void ackWard({
                        rx_order_id: e.rx_order_id, ward_name: e.ward_name ?? null,
                    } as RxOrder)}>
                        รับทราบ ย้ายช่องแล้ว
                    </Button>
                ),
                duration: 0,
            });
            if (live) fetchRows();
            if (open?.rx_order_id === e.rx_order_id) void openOrder(open);
        },
    });

    /*
      ถามเป็นระยะเป็นแค่ตาข่ายสำรอง เปิดเฉพาะตอนสายหลุด
      ถ้าเปิดไว้ตลอดทั้งที่สายยังดี จะเป็นการยิงคิวรีทิ้งเปล่าทั้งวัน
      และหยุดถามระหว่างเปิดดูเอกสาร ไม่งั้นตารางข้างหลังเปลี่ยนระหว่างที่กำลังคีย์อยู่
    */
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    useEffect(() => {
        if (timer.current) clearInterval(timer.current);
        if (!open && !connected && live) timer.current = setInterval(fetchRows, 10000);
        return () => { if (timer.current) clearInterval(timer.current); };
    }, [open, connected, live, fetchRows]);

    /*
      ยิงคำสั่งกับใบใดก็ได้ ไม่ผูกกับใบที่เปิดอยู่
      เพราะบนกระดาน ปุ่มอยู่บนการ์ดโดยไม่ต้องเปิดใบก่อน
    */
    const [cardBusy, setCardBusy] = useState<string | null>(null);

    /*
      จัดยาเสร็จ = ต้องบอกตึกว่ามารับรอบไหน (ช่วงละ 1 ชม.) ทั้งปุ่มบนการ์ดและในหน้าต่างผ่านหน้าต่างเลือกรอบเดียวกัน
      from: 'card' ยิงกับใบบนการ์ด · 'open' ยิงกับใบที่เปิดอยู่
    */
    /* mode 'change' = ใบที่จัดเสร็จแล้ว (รอบรับยา รอมารับ) กำหนด/เปลี่ยนรอบใหม่ */
    const [slotFor, setSlotFor] = useState<{ order: RxOrder; from: 'card' | 'open'; mode: 'prepare' | 'change' } | null>(null);
    const [slot, setSlot] = useState('');
    /** ค่าพิเศษในตัวเลือกรอบ = ยังไม่เลือกรอบ */
    const NO_SLOT = 'none';
    const askSlot = (order: RxOrder, from: 'card' | 'open', mode: 'prepare' | 'change' = 'prepare') => {
        /* เปลี่ยนรอบ: เริ่มที่รอบเดิมถ้ายังเลือกได้ · ใบที่ยังไม่มีรอบเริ่มที่ชั่วโมงถัดไป */
        const cur = order.pickup_from ? dayjs(order.pickup_from).format(SLOT_FORMAT) : null;
        const still = cur && pickupSlotOptions(order.submitted_at).some(o => o.value === cur);
        setSlot(mode === 'change' && still ? cur : defaultPickupSlot(order.submitted_at));
        setSlotFor({ order, from, mode });
    };

    /** เภสัชกดรับทราบการย้ายตึก — ใบอยู่ขั้นเดิม แค่ป้ายเตือนหาย */
    const [wardAckBusy, setWardAckBusy] = useState<string | null>(null);
    const ackWard = async (r: RxOrder) => {
        setWardAckBusy(r.rx_order_id);
        try {
            await axios.post(`/api/v1/rx/orders/${r.rx_order_id}/ward-ack`, {}, { headers: authHeaders() });
            message.success(`รับทราบการย้ายไป ${r.ward_name ?? 'ตึกใหม่'} แล้ว`);
            notification.destroy(`rx-ward-${r.rx_order_id}`);
            setOpen(o => (o?.rx_order_id === r.rx_order_id ? { ...o, ward_move_pending: false } : o));
            fetchRows();
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            message.error((res?.data as { message?: string } | undefined)?.message ?? 'บันทึกการรับทราบไม่สำเร็จ');
            if (res?.status === 409) fetchRows();
        } finally {
            setWardAckBusy(null);
        }
    };

    const quickAct = async (r: RxOrder, path: 'ack' | 'complete' | 'prepare' | 'pickup' | 'close' | 'pickup-slot', body?: Record<string, unknown>) => {
        if (path === 'prepare' && !body) { askSlot(r, 'card'); return; }
        setCardBusy(r.rx_order_id);
        try {
            await axios.post(`/api/v1/rx/orders/${r.rx_order_id}/${path}`, body ?? {}, { headers: authHeaders() });
            message.success(ACT_DONE[path] ?? 'บันทึกแล้ว');
            fetchRows();
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            message.error((res?.data as { message?: string } | undefined)?.message
                ?? (res?.status === 409 ? 'ใบนี้ถูกเครื่องอื่นรับไปแล้ว' : 'ดำเนินการไม่สำเร็จ'));
            if (res?.status === 409) fetchRows();
        } finally {
            setCardBusy(null);
        }
    };

    const act = async (path: string, body?: Record<string, unknown>) => {
        if (!open) return;
        if (path === 'prepare' && !body) { askSlot(open, 'open'); return; }
        setBusy(true);
        try {
            await axios.post(`/api/v1/rx/orders/${open.rx_order_id}/${path}`, body ?? {}, { headers: authHeaders() });
            message.success(ACT_DONE[path] ?? 'ส่งกลับให้หอแล้ว');
            /*
              กดรับแล้วยังอยู่ในใบเดิม เพราะต้องอ่านใบต่อเพื่อคีย์
              กดคีย์เสร็จก็ยังอยู่ ปุ่มถัดไปคือ "จัดยาเสร็จ" ซึ่งบางครั้งกดต่อกันเลย
            */
            if (path === 'ack') setOpen({ ...open, status: 'acknowledged' });
            else if (path === 'complete') setOpen({ ...open, status: 'completed' });
            /* เปลี่ยนรอบแล้วยังอยู่ในใบเดิม ใบยังรอตึกมารับ */
            else if (path === 'pickup-slot') {
                const f = (body?.pickup_from as string | null) ?? null;
                setOpen({ ...open, pickup_from: f, pickup_to: f ? dayjs(f).add(1, 'hour').format('YYYY-MM-DD HH:mm') : null });
            }
            else setOpen(null);
            fetchRows();
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            /* 409 = เครื่องอื่นชิงไปก่อน ต้องบอกให้ชัดว่าไม่ใช่ความผิดพลาดของระบบ */
            message.error((res?.data as { message?: string } | undefined)?.message
                ?? (res?.status === 409 ? 'ใบนี้ถูกเครื่องอื่นรับไปแล้ว' : 'ดำเนินการไม่สำเร็จ'));
            if (res?.status === 409) { setOpen(null); fetchRows(); }
        } finally {
            setBusy(false);
            setRejecting(false);
            setReason('');
            setRejectCat('');
            setHisCancelled(false);
        }
    };

    /**
     * ตารางคิว
     *
     * รวมข้อมูลที่อ่านพร้อมกันเสมอไว้ในช่องเดียว (ชื่อ+HN+ที่มาของเลข)
     * แทนที่จะแยกเป็นคอลัมน์ละอย่าง คอลัมน์ยิ่งเยอะสายตายิ่งต้องกวาดไกล
     * บนจอห้องยาที่มองจากระยะหนึ่งเมตร การกวาดสายตาคือสิ่งที่ทำให้อ่านช้า
     */
    const columns: ColumnsType<RxOrder> = [
        {
            /*
              คอลัมน์แรกสุด เพราะเป็นสิ่งที่สายตาต้องเจอก่อนตอนกวาดคิว
              ทุกแถวมีจุดสีเสมอ รวมใบปกติด้วย ถ้าแสดงเฉพาะใบด่วน ช่องว่างจะกลายเป็น
              ความหมายที่ต้องตีความ ("ว่างแปลว่าปกติ หรือแปลว่าข้อมูลหาย")
            */
            title: 'ด่วน', key: 'pr', width: 104, align: 'center',
            render: (_, r) => (
                <div className="flex items-center justify-center gap-1.5 leading-tight">
                    <PriorityDot color={PRIORITY[r.priority].dot} />
                    <span className={`text-xs ${r.priority === 'routine' ? 'text-gray-500' : 'font-semibold'}`}>
                        {PRIORITY[r.priority].short}
                    </span>
                </div>
            ),
        },
        {
            /*
              วันที่แยกเป็นช่องของตัวเอง ไม่ใช่ตัวเล็กใต้เวลา
              เพราะตอนค้น HN ทั้งตารางคือใบข้ามเดือน วันที่กลายเป็นสิ่งที่ต้องอ่านก่อนเวลา
              และหัวช่องนี้เป็นที่เดียวที่กดเรียงได้ เรียงแล้วได้ทั้งวันและเวลาไปพร้อมกัน
            */
            title: 'วันที่', key: 'd', width: 96,
            sorter: byTime,
            sortOrder: timeSort,
            sortDirections: ['descend', 'ascend'],
            showSorterTooltip: { title: 'กดเพื่อเรียงตามวันและเวลาที่ส่ง · กดครบรอบเพื่อกลับไปเรียงตามคิว' },
            render: (_, r) => <RxDay value={r.submitted_at} />,
        },
        {
            title: 'เวลา', key: 't', width: 104,
            render: (_, r) => {
                /* ใบที่คีย์แล้วแต่ยังไม่จัดยาก็ยังนับเวลาอยู่ เพราะหอยังมารับไม่ได้ */
                const open = r.status === 'submitted' || r.status === 'acknowledged' || r.status === 'completed';
                const stale = r.status === 'submitted' && r.waiting_seconds > STALE_SECONDS[r.priority];
                return (
                    <div className="leading-tight">
                        <div className="text-base font-semibold tabular-nums">
                            {dayjs(r.submitted_at).format('HH:mm')}
                        </div>
                        {/* โทรศัพท์ใต้เวลา = มีคนโทรปรึกษาแพทย์เรื่องใบนี้แล้ว ชี้ค้างดูรายละเอียด */}
                        <ConsultTag at={r.consult_at} note={r.consult_note} by={r.consult_by_name} count={r.consult_count} />
                        {r.status === 'prepared' && (
                            <SlotWithEdit className="mt-1" order={r} onEdit={() => askSlot(r, 'card', 'change')} />
                        )}
                        {/* นับเวลารอเฉพาะใบที่ยังไม่ปิด ใบเก่าที่ปิดไปแล้วตัวเลขนี้ไม่มีความหมาย */}
                        {open && (
                            <div className={`text-xs ${stale ? 'text-red-500 font-semibold' : 'text-gray-500'}`}>
                                {stale && <PiWarningBold className="inline mr-0.5" />}
                                รอ {Math.floor(r.waiting_seconds / 60)} นาที
                            </div>
                        )}
                    </div>
                );
            },
        },
        {
            title: 'ผู้ป่วย', key: 'p',
            render: (_, r) => {
                const src = HN_SOURCE[r.hn_source] ?? HN_SOURCE.manual;
                return (
                    <div className="leading-tight py-0.5">
                        <div className="text-base font-semibold">
                            {/*
                              ป้ายนี้สำคัญกว่าที่เห็น ถ้าไม่มี ห้องยาจะเห็นใบของคนเดิมสองใบในวันเดียว
                              แล้วแยกไม่ออกว่าเป็นฉบับแก้ หรือเป็นออร์เดอร์ที่สองจริง ซึ่งแปลว่าจ่ายยาซ้ำได้
                            */}
                            {r.resend_of && (
                                <Tag color="purple" className="m-0! mr-1.5 align-middle font-semibold">ฉบับแก้</Tag>
                            )}
                            {r.patient_name || <span className="text-gray-500 font-normal">ไม่ระบุชื่อ</span>}
                        </div>
                        {(r.tube_feed || r.files_purged || r.is_chemo) && (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                                {r.is_chemo && <ChemoTag compact />}
                                {r.tube_feed && <TubeFeedTag compact />}
                                {r.files_purged && <PurgedTag />}
                            </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="text-sm tabular-nums">HN {r.hn || '-'}</span>
                            {r.an && <span className="text-xs text-gray-500">AN {r.an}</span>}
                            <Tag color={src.color} className="m-0! text-[11px]!">{src.label}</Tag>
                            {!r.his_verified && (
                                <Tooltip title="ค้น HN นี้ใน HIS ไม่พบ หรือ HIS ติดต่อไม่ได้ตอนที่หอส่ง — ต้องตรวจกับภาพต้นฉบับ">
                                    <Tag color="red" className="m-0! text-[11px]!">ยังไม่ยืนยันกับ HIS</Tag>
                                </Tooltip>
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'หอผู้ป่วย', dataIndex: 'ward_name', key: 'w', width: 150,
            render: (v: string | null, r) => (
                <span className="text-sm">
                    {v || '-'}
                    {r.moved_from_name && <div className="text-[11px] text-indigo-700 font-semibold">ย้ายจาก {r.moved_from_name}</div>}
                    {r.ward_move_pending && (
                        <Button size="small" type="primary" className="mt-1" icon={<PiCheckCircleBold />}
                            loading={wardAckBusy === r.rx_order_id} onClick={e => { e.stopPropagation(); void ackWard(r); }}>
                            รับทราบการย้าย
                        </Button>
                    )}
                </span>
            ),
        },
        {
            title: 'สถานะ', key: 's', width: 180,
            render: (_, r) => (
                <div className="leading-tight">
                    <Tag color={STATUS[r.status].color} className="m-0! font-semibold">
                        {STATUS[r.status].label}
                    </Tag>                    {/* ใครถืองานอยู่ สำคัญพอ ๆ กับสถานะ เวลามีหลายเครื่องช่วยกันรับ */}
                    {(r.ack_by_name || r.completed_by_name || r.prepared_by_name || r.closed_by_name) && (
                        <div className="text-xs text-gray-500 mt-1 truncate">
                            {r.closed_by_name || r.prepared_by_name || r.completed_by_name || r.ack_by_name}
                        </div>
                    )}
                </div>
            ),
        },
        {
            title: '', key: 'go', width: 150, fixed: 'right',
            render: (_, r) => (
                <Button
                    type={r.status === 'submitted' ? 'primary' : 'default'}
                    onClick={() => openOrder(r)}
                >
                    <span className="inline-flex items-center gap-1.5">เปิดดู{!r.files_purged && <FileCountBadge n={r.file_count} compact />}</span>
                </Button>
            ),
        },
    ];

    /* นับจากชุดที่ดึงมาแล้ว ไม่ต้องยิงถามเซิร์ฟเวอร์อีกรอบต่อหนึ่งช่อง */
    const counts = useMemo(() => ({
        submitted: rows.filter(r => r.status === 'submitted').length,
        acknowledged: rows.filter(r => r.status === 'acknowledged').length,
        completed: rows.filter(r => r.status === 'completed').length,
        prepared: rows.filter(r => r.status === 'prepared').length,
        done: rows.filter(r => r.status === 'picked_up' || r.status === 'closed').length,
        rejected: rows.filter(r => r.status === 'rejected').length,
        stat: rows.filter(r => r.priority === 'stat' && r.status === 'submitted').length,
        discharge: rows.filter(r => r.priority === 'discharge' && r.status === 'submitted').length,
        /*
          นับจากชุดที่ผ่านตัวกรองสถานะแล้ว ตัวเลขบนปุ่มจึงตรงกับจำนวนที่จะได้เห็นจริง
          บนกระดานไม่มีตัวกรองสถานะ จึงนับทุกสถานะเหมือนที่กระดานแสดง
        */
        byPriority: Object.fromEntries(PRIORITY_ORDER.map(k =>
            [k, rows.filter(r => r.priority === k
                && (view === 'board' || !STATUS_VIEWS[statusView]
                    ? true
                    : (STATUS_VIEWS[statusView] as readonly string[]).includes(r.status))).length],
        )) as Record<RxOrder['priority'], number>,
    }), [rows, statusView, view]);

    const shown = useMemo(() => {
        /*
          บนกระดาน สถานะคือคอลัมน์อยู่แล้ว ถ้ายังกรองตามแท็บสถานะอีกชั้น
          จะเหลือคอลัมน์เดียวที่มีการ์ด ที่เหลือว่างหมด ซึ่งไม่มีใครตั้งใจ
        */
        const allow = view === 'board' ? null : STATUS_VIEWS[statusView];
        const byStatus = allow ? rows.filter(r => (allow as readonly string[]).includes(r.status)) : rows;
        return priorityView === 'all' ? byStatus : byStatus.filter(r => r.priority === priorityView);
    }, [rows, statusView, priorityView, view]);

    /* ตารางให้ antd เรียงเอง ส่วนกระดานต้องเรียงเองให้ตรงกับที่ผู้ใช้เลือกไว้ */
    const boardColumns: BoardColumn<RxOrder>[] = useMemo(() => {
        const sorted = timeSort
            ? [...shown].sort((a, b) => (timeSort === 'ascend' ? 1 : -1) * byTime(a, b))
            : shown;
        return BOARD_ORDER.map(st => ({
            key: st,
            title: STATUS[st].label,
            tint: BOARD_TINT[st],
            items: sorted.filter(r => r.status === st),
            empty: st === 'submitted' ? 'ไม่มีใบรอรับ' : undefined,
        }));
    }, [shown, timeSort]);

    return (
        <div className="flex flex-col gap-4">
            <Card size="small">
                {/*
                  ตัวกรองเรียงตามลำดับที่คนคิด: วันไหน → ช่วงไหนของวัน → ตึกไหน → สถานะไหน
                  วางบรรทัดเดียวกันทั้งหมดเพื่อให้เห็นเงื่อนไขที่กำลังใช้อยู่ครบในแถวเดียว
                */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500 shrink-0">วันที่</span>
                        <DatePicker
                            value={date}
                            onChange={d => { if (d) setDate(d); }}
                            format="DD/MM/BBBB"
                            allowClear={false}
                            /* วันข้างหน้ายังไม่มีใบ เลือกไปก็ได้ตารางว่างเสมอ */
                            maxDate={dayjs()}
                        />
                        {/* ปุ่มเดินทีละวัน ใช้ไล่ดูย้อนหลังได้โดยไม่ต้องเปิดปฏิทินทุกครั้ง */}
                        <Button size="small" onClick={() => setDate(d => d.subtract(1, 'day'))}>
                            ก่อนหน้า
                        </Button>
                        <Button size="small" onClick={() => setDate(d => d.add(1, 'day'))} disabled={isToday}>
                            ถัดไป
                        </Button>
                        <Button size="small" type="link" onClick={() => setDate(dayjs())} disabled={isToday}>
                            วันนี้
                        </Button>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500 shrink-0">ช่วงเวลา</span>
                        <Segmented
                            value={shift}
                            onChange={v => setShift(v as ShiftKey)}
                            options={Object.keys(SHIFTS)}
                        />
                        {shift === 'กำหนดเอง' && (
                            <TimePicker.RangePicker
                                format="HH:mm"
                                minuteStep={15}
                                value={custom}
                                onChange={v => setCustom(v && v[0] && v[1] ? [v[0], v[1]] : null)}
                                placeholder={['ตั้งแต่', 'ถึง']}
                            />
                        )}
                    </div>

                    {/*
                      ค้นด้วย HN อยู่แถวเดียวกับตัวกรองวัน แต่ทำงานคนละแบบ
                      ตัวกรองคือ "ดูช่วงไหน" ส่วนการค้นคือ "ตามหาใบของคนนี้" ซึ่งข้ามทุกช่วงเวลา
                      จึงมีแถบบอกสถานะการค้นใต้ตัวกรอง ไม่ปล่อยให้เดาว่าทำไมใบนอกช่วงถึงโผล่มา
                    */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500 shrink-0">ค้นหา</span>
                        <Input.Search
                            value={hnInput}
                            onChange={e => {
                                setHnInput(e.target.value);
                                /* ล้างช่องแล้วกลับไปดูคิวตามวัน/เวรทันที ไม่ต้องกดค้นซ้ำ */
                                if (!e.target.value.trim()) searchHn('');
                            }}
                            onSearch={v => searchHn(v.replace(/\D/g, ''))}
                            allowClear
                            placeholder="HN เช่น 635972"
                            enterButton={<PiMagnifyingGlassBold />}
                            className="w-48"
                            inputMode="numeric"
                        />
                    </div>

                    <div className="flex items-center gap-2 min-w-[220px]">
                        <span className="text-xs text-gray-500 shrink-0">ตึก</span>
                        <Select
                            mode="multiple"
                            allowClear
                            value={wards}
                            onChange={setWards}
                            options={wardList.map(w => ({ label: w.ward_name, value: w.ward }))}
                            placeholder="ทุกตึก"
                            maxTagCount="responsive"
                            optionFilterProp="label"
                            className="flex-1 min-w-[150px]"
                        />
                    </div>

                    <Tooltip title={connected
                        ? 'ต่อกับเซิร์ฟเวอร์อยู่ ใบใหม่จะขึ้นเองทันที'
                        : 'สายหลุด กำลังถามเซิร์ฟเวอร์ทุก 10 วินาทีแทน และต่อใหม่ให้อัตโนมัติ'}>
                        <Tag
                            color={connected ? 'green' : 'orange'}
                            /* ไอคอนกับคำอยู่แถวเดียวกันเสมอ ไม่ตัดบรรทัดเมื่อแถบเครื่องมือแคบ */
                            className="m-0! ml-auto inline-flex! items-center gap-1 whitespace-nowrap shrink-0"
                            icon={connected ? <PiBroadcastBold /> : <PiPlugsBold />}
                        >
                            {connected ? 'เชื่อมต่อแล้ว' : 'สายหลุด · ใช้การถามเป็นระยะ'}
                        </Tag>
                    </Tooltip>

                    <Button
                        type={sound ? 'default' : 'primary'}
                        icon={sound ? <PiSpeakerHighBold /> : <PiSpeakerSlashBold />}
                        onClick={async () => {
                            const next = !sound;
                            setSoundPref(next ? 'on' : 'off');
                            if (next) {
                                /* เปิดแล้วเล่นให้ฟังหนึ่งครั้ง เป็นการยืนยันว่าลำโพงดังจริง ไม่ใช่แค่ไอคอนเปลี่ยน */
                                const ok = await armSound();
                                if (ok) beeper.current.chime('routine');
                                else message.warning('เบราว์เซอร์นี้ยังไม่ยอมให้เล่นเสียง');
                            }
                        }}
                    >
                        {sound ? (audioReady ? 'เสียงเตือนเปิดอยู่' : 'เสียงรออนุญาต') : 'เปิดเสียงเตือน'}
                    </Button>

                    {/*
                      โหมดแสดงผล จำไว้ที่เครื่อง
                      ตาราง = ไล่ทีละแถว หาใบเฉพาะเจาะจงเร็วกว่า
                      กระดาน = เห็นทั้งเวรในภาพเดียวว่างานไปกองอยู่ขั้นไหน
                    */}
                    <Segmented
                        value={view}
                        onChange={v => {
                            const next = v as typeof view;
                            setView(next);
                        }}
                        options={[
                            { value: 'table', label: <span className="px-1 inline-flex items-center gap-1.5"><PiRowsBold /> ตาราง</span> },
                            { value: 'board', label: <span className="px-1 inline-flex items-center gap-1.5"><PiSquaresFourBold /> กระดาน</span> },
                        ]}
                    />

                    <Button icon={<PiArrowsClockwiseBold />} onClick={fetchRows} loading={loading}>
                        รีเฟรช
                    </Button>
                    <Tooltip title="วิธีใช้งานคิวใบสั่งยา">
                        <Button icon={<PiQuestionBold />} onClick={() => setIntroAsked(true)} aria-label="วิธีใช้งาน" />
                    </Tooltip>
                </div>

                {/*
                  ตัวเลขสรุปอยู่เหนือตาราง ไม่ใช่ในตาราง
                  เจ้าหน้าที่มองจอจากระยะหนึ่งเมตรต้องรู้ทันทีว่ามีงานค้างกี่ใบ ด่วนกี่ใบ
                  โดยไม่ต้องกวาดสายตาอ่านทีละแถว
                */}
                <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-200">
                    {/* บนกระดาน สถานะเป็นคอลัมน์อยู่แล้ว แท็บชุดนี้จึงไม่มีงานทำ */}
                    {view === 'table' && <Segmented
                        value={statusView}
                        onChange={v => setStatusView(v as StatusView)}
                        options={(Object.keys(STATUS_VIEWS) as StatusView[]).map(k => ({
                            value: k,
                            label: (
                                <span className="px-1">
                                    {k}
                                    <span className="ml-1.5 opacity-60">
                                        {k === 'ค้างอยู่' ? counts.submitted + counts.acknowledged
                                            : k === 'รอจัดยา' ? counts.completed
                                                : k === 'พร้อมให้มารับ' ? counts.prepared
                                                    : k === 'ส่งกลับ' ? counts.rejected
                                                        : k === 'จบแล้ว' ? counts.done : rows.length}
                                    </span>
                                </span>
                            ),
                        }))}
                    />}

                    {/*
                      กรองตามระดับความเร่งด่วน
                      เวลางานล้น เจ้าหน้าที่จะกด STAT เพื่อเคลียร์ของด่วนก่อน
                      แล้วค่อยกลับมาดูทั้งหมด ตัวเลขบนปุ่มบอกว่าเหลือกี่ใบในแต่ละระดับ

                      ถ้าเครื่องนี้ถูกตั้งให้รับเฉพาะบางระดับไว้แล้ว ตัวกรองนี้จะหายไป
                      เหลือป้ายบอกแทน เพราะตัวกรองสองชั้นที่ทำเรื่องเดียวกัน
                      จะทำให้คนเข้าใจว่า "ไม่มีใบ" ทั้งที่ตัวเองกรองซ้อนกันอยู่สองที่
                    */}
                    {priorities.length > 0 ? (
                        <Tooltip title="ตั้งไว้ที่แถบข้าง เปลี่ยนได้ที่ “ความด่วนที่เครื่องนี้รับ”">
                            <Tag color="blue" className="m-0! flex items-center gap-1.5 py-1">
                                เครื่องนี้รับเฉพาะ
                                {priorities.map(p => (
                                    <span key={p} className="inline-flex items-center gap-1 font-semibold">
                                        <PriorityDot color={PRIORITY[p].dot} />
                                        {PRIORITY[p].short}
                                    </span>
                                ))}
                            </Tag>
                        </Tooltip>
                    ) : (
                        <Segmented
                            value={priorityView}
                            onChange={v => setPriorityPick(v as typeof priorityView)}
                            options={[
                                { value: 'all', label: <span className="px-1">ทุกระดับ</span> },
                                ...PRIORITY_ORDER.map(k => ({
                                    value: k,
                                    label: (
                                        <span className="px-1 inline-flex items-center gap-1.5">
                                            <PriorityDot color={PRIORITY[k].dot} />
                                            {PRIORITY[k].short}
                                            <span className="opacity-60">{counts.byPriority[k]}</span>
                                        </span>
                                    ),
                                })),
                            ]}
                        />
                    )}
                    {counts.acknowledged > 0 && (
                        <Tag color="blue" className="m-0!">กำลังคีย์ {counts.acknowledged} ใบ</Tag>
                    )}

                    <span className="text-xs text-gray-500 ml-auto">
                        {hn ? `ผลการค้นหา HN ${hn}`
                            : live ? 'กำลังดูของวันนี้' : `กำลังดูย้อนหลัง ${date.format('D MMM BBBB')}`}
                        {!hn && shift !== 'ทั้งวัน' && range && ` · ${range.from.slice(11)}-${range.to.slice(11)}`}
                    </span>
                </div>
            </Card>

            {/*
              กำลังค้น HN อยู่ ตารางจึงไม่ใช่คิวของเวรนี้แล้ว ต้องบอกให้ชัดว่ากำลังดูอะไรอยู่
              ไม่งั้นใบของเดือนก่อนที่โผล่มาจะถูกอ่านว่าเป็นงานค้างของวันนี้
            */}
            {hn && (
                <Alert
                    type="info"
                    showIcon
                    icon={<PiMagnifyingGlassBold />}
                    title={`ผลการค้นหา HN ${hn} · ทุกวันทุกเวร ไม่สนใจตัวกรองวันและช่วงเวลา · พบ ${rows.length} ใบ`}
                    action={
                        <Button size="small" type="primary" onClick={() => { searchHn(''); setHnInput(''); }}>
                            กลับไปดูคิว
                        </Button>
                    }
                />
            )}

            {/* ดูย้อนหลังอยู่ ใบใหม่จึงไม่ขึ้นเอง ต้องบอกให้ชัด ไม่ใช่ปล่อยให้เข้าใจว่าคิวว่าง */}
            {!live && !hn && (
                <Alert
                    type="warning"
                    showIcon
                    icon={<PiClockCountdownBold />}
                    title={`กำลังดูข้อมูลย้อนหลัง ใบใหม่จะไม่ขึ้นเอง${missed > 0 ? ` · มีใบเข้ามาใหม่ ${missed} ใบ` : ''}`}
                    action={
                        <Button size="small" type="primary" onClick={() => { setDate(dayjs()); setShift('ทั้งวัน'); }}>
                            กลับมาดูคิววันนี้
                        </Button>
                    }
                />
            )}

            {/*
              เปิดเสียงไว้แต่เบราว์เซอร์ยังไม่อนุญาต ต้องบอกให้ชัด
              ไอคอนลำโพงที่ดูเหมือนเปิดอยู่ทั้งที่ไม่มีเสียง อันตรายกว่าไอคอนที่ปิดอยู่จริง ๆ
            */}
            {sound && !audioReady && (
                <Alert
                    type="warning"
                    showIcon
                    title="เสียงเตือนเปิดอยู่ แต่เบราว์เซอร์ยังไม่อนุญาตให้เล่น"
                    description="คลิกที่ใดก็ได้ในหน้านี้หนึ่งครั้งเพื่อเริ่มใช้เสียง (ข้อกำหนดของเบราว์เซอร์ ไม่ใช่ของระบบ)"
                    action={
                        <Button
                            size="small"
                            type="primary"
                            onClick={async () => {
                                if (await armSound()) beeper.current.chime('routine');
                                else message.warning('เบราว์เซอร์นี้ยังไม่ยอมให้เล่นเสียง');
                            }}
                        >
                            เริ่มใช้เสียง
                        </Button>
                    }
                />
            )}

            <Modal
                open={introOpen}
                onCancel={closeIntro}
                title={
                    <span className="inline-flex items-center gap-2">
                        <PiMagnifyingGlassBold className="text-(--brand-text)" />
                        ตรวจ HN กับภาพต้นฉบับทุกครั้งก่อนคีย์
                    </span>
                }
                footer={<Button type="primary" onClick={closeIntro}>เข้าใจแล้ว</Button>}
                width={520}
            >
                <ul className="list-none p-0 m-0 mt-3 flex flex-col gap-3 text-sm">
                    <li className="flex gap-3">
                        <PiBroadcastBold className="text-lg shrink-0 mt-0.5 text-(--brand-text)" />
                        <span>ใบใหม่ขึ้นเองทันทีเมื่อหอกดส่ง ไม่ต้องกดรีเฟรช</span>
                    </li>
                    <li className="flex gap-3">
                        <PiHandGrabbingBold className="text-lg shrink-0 mt-0.5 text-(--brand-text)" />
                        <span>กด <b>“รับ”</b> เพื่อจองงาน เครื่องอื่นจะเห็นว่าใบนี้มีคนรับแล้ว</span>
                    </li>
                    <li className="flex gap-3">
                        <PiShieldCheckBold className="text-lg shrink-0 mt-0.5 text-(--brand-text)" />
                        <span>การเปิดดูไฟล์ทุกครั้งถูกบันทึกไว้ตามข้อกำหนดข้อมูลผู้ป่วย</span>
                    </li>
                </ul>
                <p className="text-xs text-gray-500 mt-4 mb-0">
                    เปิดดูอีกครั้งได้ที่ปุ่ม <PiQuestionBold className="inline -mt-0.5" /> ข้างปุ่มรีเฟรช
                </p>
            </Modal>

{rows.some(r => r.files_purged) && (
                <PurgedNotice days={retention} count={rows.filter(r => r.files_purged).length} />
            )}

            {view === 'board' ? (
                <RxBoard
                    columns={boardColumns}
                    cardKey={r => r.rx_order_id}
                    renderCard={r => {
                        const stale = r.status === 'submitted' && r.waiting_seconds > STALE_SECONDS[r.priority];
                        const waiting = r.status === 'submitted' || r.status === 'acknowledged'
                            || r.status === 'completed';
                        const next = r.status === 'submitted' ? { path: 'ack' as const, label: 'รับใบนี้' }
                            : r.status === 'acknowledged' ? { path: 'complete' as const, label: 'คีย์ลง HIS เสร็จ' }
                                : r.status === 'completed' ? { path: 'prepare' as const, label: 'จัดยาเสร็จ' }
                                    /* กดแล้วการ์ดหายจากกระดาน เพราะใบจบแล้ว ไม่ใช่งานที่ค้างอีกต่อไป */
                                    : r.status === 'prepared' ? { path: 'pickup' as const, label: 'ตึกมารับแล้ว' }
                                        : r.status === 'rejected' ? { path: 'close' as const, label: 'ปิดเรื่อง' }
                                            : null;
                        return (
                            <BoardCard accent={PRIORITY[r.priority].dot} onClick={() => openOrder(r)}>
                                <WardMoveBanner order={r} className="mb-1.5" busy={wardAckBusy === r.rx_order_id} onAck={() => ackWard(r)} />
                                <div className="flex items-center gap-1.5 text-xs">
                                    <PriorityDot color={PRIORITY[r.priority].dot} />
                                    <span className={r.priority === 'routine' ? 'text-gray-500' : 'font-semibold'}>
                                        {PRIORITY[r.priority].short}
                                    </span>
                                    <span className="ml-auto flex flex-col items-end gap-0.5">
                                        <span className="tabular-nums text-gray-500">{dayjs(r.submitted_at).format('HH:mm')}</span>
                                        {/* รอบรับยาที่กำหนดตอนกดจัดยาเสร็จ (จากคอลัมน์ คีย์แล้ว รอจัดยา) อยู่ใต้เวลาส่ง */}
                                        {r.status === 'prepared' && (
                                            <SlotWithEdit order={r} onEdit={() => askSlot(r, 'card', 'change')} />
                                        )}
                                    </span>
                                </div>

                                <div className="font-semibold mt-1 leading-tight flex items-start gap-1">
                                    <span className="min-w-0">
                                        {r.resend_of && (
                                            <Tag color="purple" className="m-0! mr-1.5 text-[11px] font-semibold">ฉบับแก้</Tag>
                                        )}
                                        {r.patient_name || <span className="text-gray-500 font-normal">ไม่ระบุชื่อ</span>}
                                    </span>
                                    <ConsultTag className="ml-auto shrink-0" at={r.consult_at} note={r.consult_note} by={r.consult_by_name} count={r.consult_count} />
                                </div>
                                {(r.is_chemo || r.tube_feed) && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        {r.is_chemo && <ChemoTag compact />}
                                        {r.tube_feed && <TubeFeedTag compact />}
                                    </div>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500 tabular-nums">
                                    <span>HN {r.hn || '-'}{r.an ? ` · AN ${r.an}` : ''}</span>
                                    {/*
                                      ที่มาของ HN: ขึ้นเฉพาะ OCR / พิมพ์เอง ซึ่งต้องตรวจเลขกับภาพก่อน
                                      บาร์โค้ด / ข้อความใน PDF เชื่อถือได้ ไม่ต้องขึ้น การ์ดจะได้ไม่ยาวเกินจำเป็น
                                    */}
                                    {r.hn_source !== 'barcode' && r.hn_source !== 'pdf_text' && (
                                        <Tag color="orange" className="m-0! text-[11px]! leading-4!">
                                            {(HN_SOURCE[r.hn_source] ?? HN_SOURCE.manual).label}
                                        </Tag>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                    <Tag className="m-0! text-[11px]">{r.ward_name}</Tag>
                                    {r.moved_from_name && (
                                        <Tag color="geekblue" className="m-0! text-[11px] font-semibold">ย้ายจาก {r.moved_from_name}</Tag>
                                    )}
                                    {r.files_purged
                                        ? <PurgedTag />
                                        : <FileCountBadge n={r.file_count} compact />}
                                    {!r.his_verified && <Tag color="red" className="m-0! text-[11px]">ยังไม่ยืนยัน HIS</Tag>}
                                </div>

                                {/* เวลารอขึ้นเฉพาะใบที่ยังไม่จบ ใบที่จบแล้วตัวเลขนี้ไม่มีความหมาย */}
                                {waiting && (
                                    <div className={`text-xs mt-1.5 ${stale ? 'text-red-500 font-semibold' : 'text-gray-500'}`}>
                                        {stale && <PiWarningBold className="inline mr-0.5" />}
                                        รอ {Math.floor(r.waiting_seconds / 60)} นาที
                                    </div>
                                )}

                                {r.status === 'rejected' && (r.reject_reason || r.reject_category) && (
                                    <div className="text-xs text-red-500 mt-1.5 line-clamp-2">
                                        <RejectReason label={r.reject_category_label} reason={r.reject_reason} />
                                    </div>
                                )}

                                {/* ปุ่มบนการ์ดไม่ควรเปิดหน้าต่างดูใบไปด้วย จึงกันคลิกไม่ให้ไหลขึ้นไปถึงการ์ด */}
                                <div className="flex gap-1.5 mt-2" onClick={e => e.stopPropagation()}>
                                    {/* ตึกมารับ: ก่อนรอบเริ่มกดไม่ได้ ตึกมาก่อนให้กดดินสอเปลี่ยนรอบก่อน */}
                                    {next?.path === 'pickup' ? (
                                        <div className="flex-1">
                                            <PickupButton size="small" block from={r.pickup_from} to={r.pickup_to}
                                                label={next.label} loading={cardBusy === r.rx_order_id}
                                                confirmTitle={`ยืนยันว่าตึกมารับยาของ ${r.patient_name || 'ใบนี้'} แล้ว?`}
                                                beforeHint="ตึกมาก่อนรอบ ให้เปลี่ยนรอบก่อน"
                                                onConfirm={() => quickAct(r, 'pickup')} />
                                        </div>
                                    ) : next && (
                                        <Button
                                            size="small" type="primary" className="flex-1"
                                            loading={cardBusy === r.rx_order_id}
                                            onClick={() => quickAct(r, next.path)}
                                        >
                                            {next.label}
                                        </Button>
                                    )}
                                    <Button size="small" className={next ? '' : 'flex-1'} onClick={() => openOrder(r)}>
                                        เปิดดู
                                    </Button>
                                </div>
                            </BoardCard>
                        );
                    }}
                />
            ) : (
            <Card size="small">
                <Table
                    rowKey="rx_order_id"
                    columns={columns}
                    dataSource={shown}
                    {...tableLoading(loading, shown, (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description={rows.length > 0
                                ? priorityView !== 'all'
                                    ? `ไม่มีใบระดับ “${PRIORITY[priorityView].label}” ที่สถานะ “${statusView}” ในช่วงที่เลือก`
                                    : `ไม่มีใบที่สถานะ “${statusView}”${hn ? ` ของ HN ${hn}` : ' ในช่วงที่เลือก'}`
                                : hn
                                    ? `ไม่พบใบของ HN ${hn} ${priorities.length > 0 || wards.length > 0
                                        ? '· เครื่องนี้ถูกตั้งให้รับเฉพาะบางใบ ใบของคนนี้อาจอยู่เครื่องอื่น'
                                        : '· ตรวจเลขอีกครั้ง ค้นด้วยเลขท้ายก็ได้'}`
                                    : live
                                    ? (wards.length > 0
                                        ? 'ยังไม่มีใบสั่งยาในตึกที่เลือก'
                                        : 'ยังไม่มีใบสั่งยาในช่วงเวลาที่เลือก')
                                    : 'วันและช่วงเวลาที่เลือกไม่มีใบสั่งยา'} />
                    ))}
                    size="middle"
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                    onChange={(_p, _f, sorter) => {
                        /* เรียงได้ทีละช่อง ตัวที่ส่งกลับมาจึงเป็นก้อนเดียว ไม่ใช่รายการ */
                        setTimeSort(Array.isArray(sorter) ? null : sorter.order ?? null);
                    }}
                    /*
                      แถบสีด้านซ้ายแทนการระบายพื้นหลังทั้งแถว
                      พื้นหลังสีอ่อนเต็มแถวทำให้ตัวหนังสือจางลงและนับแถวยากเมื่อมีหลายใบติดกัน
                      ส่วนแถบข้างมองเห็นจากหางตาได้โดยไม่กินความคมของข้อความ
                    */
                    /*
                      แถบซ้าย = ความเร่งด่วน (แดง ส้ม เขียว) ชุดเดียวกับจุดในช่อง "ด่วน"
                      ส่วนสถานะมีป้ายสีของตัวเองอยู่แล้ว ไม่ต้องให้แถบซ้ายพูดซ้ำ
                      ใบที่ปิดงานแล้วไม่มีแถบ ความด่วนของใบที่จบไปแล้วไม่ใช่ข้อมูลที่ต้องรีบอ่าน
                      ยกเว้นใบที่ค้างเกินเวลา ซึ่งแดงทั้งแถบและพื้น เพราะเป็นเรื่องที่ต้องลงมือทันที
                    */
                    rowClassName={r =>
                        r.status === 'submitted' && r.waiting_seconds > STALE_SECONDS[r.priority]
                            ? 'border-l-4 border-l-red-500 bg-red-50/60 dark:bg-[#2a1215]'
                            : r.status !== 'submitted' && r.status !== 'acknowledged' && r.status !== 'completed'
                                ? 'border-l-4 border-l-transparent'
                                : r.priority === 'stat'
                                    ? 'border-l-4 border-l-red-400'
                                    : r.priority === 'discharge'
                                        ? 'border-l-4 border-l-orange-400'
                                        : 'border-l-4 border-l-green-400'
                    }
                />
            </Card>
            )}

            <Modal
                open={!!open}
                onCancel={() => setOpen(null)}
                footer={null}
                width="95%"
                /* กลางจอ ไม่ใช่ชิดบนตามค่าเริ่มต้นของ antd จอห้องยาเป็นจอใหญ่ตั้งตรงหน้า */
                centered
                destroyOnHidden
                styles={{ body: { height: 'calc(100vh - 170px)', padding: 0 } }}
                title={open && (
                    <div className="flex flex-wrap items-center gap-2 pr-8">
                        {open.priority !== 'routine' && (
                            <Tag color={PRIORITY[open.priority].color} className="m-0! font-bold">
                                {PRIORITY[open.priority].short}
                            </Tag>
                        )}
                        {open.resend_of && <Tag color="purple" className="m-0! font-semibold">ฉบับแก้</Tag>}
                        {open.is_chemo && <ChemoTag />}
                        {open.tube_feed && <TubeFeedTag />}
                        <span className="font-semibold">{open.patient_name || 'ไม่ระบุชื่อ'}</span>
                        <span className="text-xs text-gray-500">HN {open.hn || '-'}{open.an ? ` · AN ${open.an}` : ''}</span>
                        <Tag className="m-0!">{open.ward_name}</Tag>
                        {open.moved_from_name && <Tag color="geekblue" className="m-0! font-semibold">ย้ายจาก {open.moved_from_name}</Tag>}
                        {!open.his_verified && <Tag color="red" className="m-0!">ยังไม่ยืนยันกับ HIS</Tag>}
                        {/* ป้ายแพ้ยาบนหัว เห็นทันทีแม้แผงขวาเลื่อนอยู่ */}
                        {(detail?.allergies?.length ?? 0) > 0 && (
                            <Tag color="red" className="m-0! font-bold">แพ้ยา: {detail!.allergies!.map(a => a.agent).join(', ')}</Tag>
                        )}
                        {detail?.allergy_error && <Tag color="red" className="m-0! font-bold">ตรวจแพ้ยาไม่ได้</Tag>}
                    </div>
                )}
            >
                {open && (
                    <div className="flex h-full">
                        {/* ซ้าย: ภาพเอกสาร */}
                        <RxFileViewer
                            orderId={open.rx_order_id}
                            files={files}
                            retentionDays={retention}
                            tubeFeed={!!open.tube_feed}
                            className="flex-1 min-w-0"
                        />

                        {/* ขวา: ข้อมูลและปุ่มดำเนินการ */}
                        <div className="w-80 shrink-0 border-l border-gray-200 flex flex-col">
                            {/* เส้นคั่นระหว่างแต่ละส่วน: ส่งโดย · คำเตือน · ค่าไต · INR · ปรึกษา · ประวัติ */}
                            <div className="p-3 flex flex-col gap-3 overflow-auto flex-1 [&>*+*]:border-t [&>*+*]:border-gray-200 [&>*+*]:pt-3">
                                {open.ward_move_pending && (
                                    <WardMoveBanner order={open} busy={wardAckBusy === open.rx_order_id} onAck={() => ackWard(open)} />
                                )}
                                {/* ประวัติแพ้ยาจาก HIS อยู่บนสุด ก่อนข้อมูลอื่นทั้งหมด */}
                                <AllergyPanel detail={detail} hn={open.hn} onRetry={() => { openedId.current = null; void openOrder(open); }} />
                                <div>
                                    <Text className="text-xs text-gray-500">ส่งโดย</Text>
                                    <div className="text-sm">{open.submitted_by_name}</div>
                                    <div className="text-xs text-gray-500">
                                        {dayjs(open.submitted_at).format('D MMM BBBB HH:mm')} น.
                                    </div>
                                </div>

                                {/* คำเตือนรวมเป็นส่วนเดียว ไม่ขีดเส้นคั่นระหว่างกล่องเตือนด้วยกัน */}
                                {(open.resend_of || open.tube_feed || open.note || !open.his_verified) && (
                                    <div className="flex flex-col gap-2">
                                    {/* บอกว่าใบก่อนหน้าถูกตีกลับเพราะอะไร จะได้ตรวจจุดนั้นก่อนเป็นอันดับแรก */}
                                    {open.resend_of && (
                                        <Alert
                                            type="info" showIcon
                                            title="ใบนี้คือฉบับแก้ที่หอส่งมาใหม่"
                                            description={
                                                <span>
                                                    ใบเดิมถูกส่งกลับ{detail?.prev_rejected_at ? ` เมื่อ ${detail.prev_rejected_at}` : ''}
                                                    {detail?.prev_reject_reason
                                                        ? <> เพราะ <b><RejectReason label={detail.prev_reject_category_label} reason={detail.prev_reject_reason} /></b></>
                                                        : ''} · ใบเดิมปิดเรื่องไปแล้ว ไม่ต้องจ่ายซ้ำ
                                                </span>
                                            }
                                        />
                                    )}

                                    {open.tube_feed && (
                                        <Alert
                                            type="info" showIcon
                                            title="ผู้ป่วยได้รับอาหารทางสายยาง"
                                            description="เตรียมยาให้ใช้ทางสายได้ · ยาเม็ดเคลือบหรือออกฤทธิ์นานบดไม่ได้ ต้องเปลี่ยนรูปแบบยา"
                                        />
                                    )}

                                    {open.note && (
                                        <Alert type="warning" showIcon title="หมายเหตุจากหอผู้ป่วย" description={open.note} />
                                    )}

                                    {!open.his_verified && (
                                        <Alert
                                            type="error" showIcon
                                            title="HN นี้ยังไม่ได้ยืนยันกับ HIS"
                                            description="ตอนที่หอส่งใบ ระบบค้น HN นี้ใน HIS ไม่พบ หรือติดต่อ HIS ไม่ได้ กรุณาตรวจเลขกับภาพต้นฉบับก่อนคีย์"
                                        />
                                    )}
                                    </div>
                                )}

                                {/* ค่าไตประกอบการปรับขนาดยา — ใบยากลับบ้านคือใบที่ผู้ป่วยจะเอายาไปกินเองต่อหลายวัน */}
                                {open.hn && <RxRenalCard key={open.rx_order_id} orderId={open.rx_order_id} />}
                                {open.hn && <RxInrCard key={`inr-${open.rx_order_id}`} orderId={open.rx_order_id} />}

                                <RxConsultBox
                                    orderId={open.rx_order_id}
                                    events={events}
                                    onSaved={() => { void reloadEvents(open.rx_order_id); if (live) fetchRows(); }}
                                />

                                <div>
                                    <Text className="text-xs text-gray-500 block mb-1">ประวัติการดำเนินการ</Text>
                                    <div className="flex flex-col gap-1">
                                        {events.map((e, i) => (
                                            <div key={i} className="text-xs flex gap-2">
                                                <span className="text-gray-500 shrink-0">{e.at}</span>
                                                <span>{ACTION_LABEL[e.action] ?? e.action}</span>
                                                <span className="text-gray-500 truncate">{e.actor_name}</span>
                                            </div>
                                        ))}
                                        {events.filter(e => e.action === 'edit_hn' || e.action === 'set_hn').map((e, i) => (
                                            <Alert
                                                key={`hn-${i}`}
                                                type="warning" showIcon
                                                title={e.action === 'edit_hn'
                                                    ? `หอแก้ HN ${e.detail?.from || '(ว่าง)'} → ${e.detail?.to ?? '-'}`
                                                    : `แอดมินใส่ HN ${e.detail?.hn ?? '-'}`}
                                                description={<span className="text-xs">
                                                    {e.detail?.note ? `หมายเหตุ: ${e.detail.note} · ` : ''}{e.actor_name} · {e.at}
                                                </span>}
                                            />
                                        ))}
                                        {events.length === 0 && <Text className="text-xs text-gray-500">กำลังโหลด...</Text>}
                                    </div>
                                </div>
                            </div>

                            <div className="p-3 border-t border-gray-200 flex flex-col gap-2">
                                {rejecting ? (
                                    <>
                                        {(open.status === 'completed' || open.status === 'prepared') && (
                                            <Alert type="warning" showIcon className="text-xs!"
                                                title="ใบนี้คีย์ลง HIS แล้ว"
                                                description="ยกเลิก/แก้รายการยาใน HIS ก่อนส่งกลับ ไม่งั้นเมื่อหอส่งฉบับแก้มาจะคีย์ซ้ำเป็นยาสองชุด" />
                                        )}
                                        {/* กลุ่มเหตุผล = ใช้ทำสถิติ · ข้อความ = รายละเอียดให้หอรู้ว่าต้องแก้อะไร */}
                                        <Text className="text-xs text-gray-500">กลุ่มเหตุผลที่ส่งกลับ</Text>
                                        <Radio.Group value={rejectCat} onChange={e => setRejectCat(e.target.value)} className="w-full">
                                            <div className="grid grid-cols-2 gap-1.5">
                                                {rejectCats.map(c => (
                                                    <Radio.Button key={c.code} value={c.code}
                                                        className="text-center rounded! text-xs! px-1! h-auto! leading-5! py-1!">
                                                        {c.label}
                                                    </Radio.Button>
                                                ))}
                                            </div>
                                        </Radio.Group>
                                        <TextArea
                                            rows={3} value={reason} onChange={e => setReason(e.target.value)}
                                            placeholder={rejectNeedsNote
                                                ? 'พิมพ์เหตุผลที่ส่งกลับ (จำเป็น)'
                                                : 'รายละเอียดเพิ่มเติมให้หอ (ไม่บังคับ) เช่น หน้าที่ 2 ไม่ชัด'}
                                            maxLength={300}
                                        />
                                        {(open.status === 'completed' || open.status === 'prepared') && (
                                            <Checkbox checked={hisCancelled} onChange={e => setHisCancelled(e.target.checked)} className="text-sm">
                                                ยกเลิก/แก้รายการใน HIS แล้ว
                                            </Checkbox>
                                        )}
                                        <div className="flex gap-2">
                                            <Button onClick={() => { setRejecting(false); setReason(''); setRejectCat(''); setHisCancelled(false); }} className="flex-1">
                                                ยกเลิก
                                            </Button>
                                            <Button danger type="primary" loading={busy} className="flex-1"
                                                disabled={!rejectCat || (rejectNeedsNote && reason.trim().length < 3)
                                                    || ((open.status === 'completed' || open.status === 'prepared') && !hisCancelled)}
                                                onClick={() => act('reject', {
                                                    category: rejectCat, reason: reason.trim(),
                                                    ...(open.status === 'completed' || open.status === 'prepared' ? { his_cancelled: hisCancelled } : {}),
                                                })}>
                                                ยืนยันส่งกลับ
                                            </Button>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {open.status === 'submitted' && (
                                            <Button type="primary" size="large" icon={<PiHandGrabbingBold />}
                                                loading={busy} onClick={() => act('ack')}>
                                                รับใบนี้
                                            </Button>
                                        )}
                                        {open.status === 'acknowledged' && (
                                            <Button type="primary" size="large" icon={<PiCheckCircleBold />}
                                                loading={busy} onClick={() => act('complete')}
                                                style={{ background: '#15803d' }}>
                                                คีย์ลง HIS เรียบร้อย
                                            </Button>
                                        )}
                                        {/*
                                          ปุ่มนี้คือสิ่งที่หอรออยู่ กดแล้วหอเห็นทันทีว่าเดินมารับยาได้
                                          กดได้ตั้งแต่ยังไม่คีย์ เพราะบางใบจัดยาก่อนแล้วค่อยคีย์
                                          แต่ตอนยังไม่คีย์ให้เป็นปุ่มรอง ลำดับปกติคือคีย์ก่อน
                                        */}
                                        {(open.status === 'acknowledged' || open.status === 'completed') && (
                                            <Button
                                                type={open.status === 'completed' ? 'primary' : 'default'}
                                                size="large" icon={<PiPackageBold />}
                                                loading={busy} onClick={() => act('prepare')}
                                                style={open.status === 'completed' ? { background: '#15803d' } : undefined}
                                            >
                                                จัดยาเสร็จ พร้อมให้มารับ
                                            </Button>
                                        )}
                                        {/*
                                          ส่งกลับได้จนถึงจัดยาเสร็จ (ยังไม่ถึงมือตึก) — เช่น ระหว่างจัดยาเห็นว่าแปะสติกเกอร์ HN ผิดคน
                                          ตีกลับให้หอแก้แทนการแก้ HN เอง · หลังคีย์แล้วต้องยืนยันยกเลิกใน HIS ก่อน (ดูในฟอร์มส่งกลับ)
                                        */}
                                        {(open.status === 'submitted' || open.status === 'acknowledged'
                                            || open.status === 'completed' || open.status === 'prepared') && (
                                            <Button danger icon={<PiArrowUUpLeftBold />} onClick={startReject}>
                                                ส่งกลับให้หอแก้
                                            </Button>
                                        )}
                                        {/* ขั้นสุดท้าย กดแล้วใบออกจากคิวทั้งของห้องยาและของหอ */}
                                        {open.status === 'prepared' && open.pickup_from && (
                                            <PickupSlotTag from={open.pickup_from} to={open.pickup_to} className="justify-center py-1" />
                                        )}
                                        {open.status === 'prepared' && (
                                            <Button icon={<PiClockBold />} disabled={busy} onClick={() => askSlot(open, 'open', 'change')}>
                                                {open.pickup_from ? 'เปลี่ยนรอบรับยา' : 'เลือกรอบรับยา'}
                                            </Button>
                                        )}
                                        {open.status === 'prepared' && (
                                            <PickupButton block size="large" from={open.pickup_from} to={open.pickup_to}
                                                label="ตึกมารับยาแล้ว" loading={busy} onConfirm={() => act('pickup')}
                                                confirmTitle="ยืนยันว่าตึกมารับยาของใบนี้แล้ว?"
                                                beforeHint="ตึกมาก่อนรอบ ให้กดเปลี่ยนรอบรับยาก่อน" />
                                        )}
                                        {open.status === 'rejected' && (
                                            <Button icon={<PiCheckCircleBold />} loading={busy} onClick={() => act('close')}>
                                                ปิดเรื่องนี้
                                            </Button>
                                        )}
                                        {(open.status === 'picked_up' || open.status === 'closed') && (
                                            <Tag color={STATUS[open.status].color} className="text-center py-1 m-0!">
                                                {STATUS[open.status].label}
                                            </Tag>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </Modal>

            {/* เลือกรอบรับยา (ช่วงละ 1 ชม.) ก่อนบันทึกว่าจัดยาเสร็จ */}
            <Modal
                open={!!slotFor}
                title={<span className="inline-flex items-center gap-2"><PiPackageBold />
                    {slotFor?.mode === 'change' ? 'เปลี่ยนรอบรับยา · ใบที่จัดยาเสร็จแล้ว' : 'จัดยาเสร็จ · เลือกรอบให้ตึกมารับยา'}</span>}
                okText="บันทึก แจ้งตึก"
                cancelText="ยกเลิก"
                okButtonProps={{ disabled: !slot, style: { background: '#15803d' } }}
                onCancel={() => setSlotFor(null)}
                onOk={() => {
                    if (!slotFor || !slot) return;
                    /* null = ยังไม่เลือกรอบ ตึกเห็นแค่ว่ายาพร้อมแล้ว */
                    const body = { pickup_from: slot === NO_SLOT ? null : slot };
                    const { order, from, mode } = slotFor;
                    const path = mode === 'change' ? 'pickup-slot' : 'prepare';
                    setSlotFor(null);
                    if (from === 'open') void act(path, body);
                    else void quickAct(order, path, body);
                }}
                destroyOnHidden
                centered
                width={640}
            >
                {slotFor && (
                    <div className="text-sm text-gray-500 mb-2">
                        {slotFor.order.patient_name || 'ไม่ระบุชื่อ'} · {slotFor.order.ward_name ?? '-'}
                        {' · '}หอส่งใบ {dayjs(slotFor.order.submitted_at).format('D MMM HH:mm')} น.
                        <div className="text-xs">รอบละ 1 ชม. ทั้งหมด {PICKUP_SLOT_COUNT} รอบ นับจากเวลาที่หอส่งใบ · รอบที่ผ่านไปแล้ว (สีจาง) ยังเลือกได้ กรณีจัดเสร็จแล้วลืมบันทึก</div>
                    </div>
                )}
                <Radio.Group value={slot} onChange={e => setSlot(e.target.value)} className="w-full">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <Radio.Button value={NO_SLOT} className="text-center rounded! col-span-2 sm:col-span-4">
                            ยังไม่เลือกรอบ (แจ้งตึกว่ายาพร้อมแล้ว ไม่ระบุเวลา)
                        </Radio.Button>
                        {slotFor && pickupSlotOptions(slotFor.order.submitted_at).map(o => (
                            <Radio.Button key={o.value} value={o.value}
                                className={`text-center tabular-nums rounded! px-1! ${o.past && o.value !== slot ? 'opacity-60 border-dashed!' : ''}`}>
                                {o.label}{o.past && <span className="text-[10px] ml-1">ผ่านแล้ว</span>}
                            </Radio.Button>
                        ))}
                    </div>
                </Radio.Group>
                <div className="text-xs text-gray-500 mt-3">ตึกจะเห็นรอบนี้ทันทีในหน้าใบสั่งยาของหอ</div>
            </Modal>
        </div>
    );
}
