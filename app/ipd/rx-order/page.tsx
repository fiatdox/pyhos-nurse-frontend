'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import dayjs, { type Dayjs } from 'dayjs';
import buddhistEra from 'dayjs/plugin/buddhistEra';
import 'dayjs/locale/th';
import {
    Alert, App, Button, Card, Checkbox, DatePicker, Empty, Image, Input, Modal, Segmented, Select, Spin,
    Table, Tag, TimePicker, Tooltip, Typography, Upload,
} from 'antd';
import { tableLoading } from '@/app/components/Skeletons';
import type { ColumnsType } from 'antd/es/table';
import type { SortOrder } from 'antd/es/table/interface';
import type { UploadFile } from 'antd/es/upload/interface';
import {
    PiPaperPlaneTiltBold, PiUploadSimpleBold, PiArrowsClockwiseBold, PiWarningBold,
    PiBroadcastBold, PiPlugsBold, PiTrashBold, PiFilePdfBold, PiNotePencilBold, PiEyeBold,
    PiMagnifyingGlassBold, PiPackageBold, PiSquaresFourBold, PiRowsBold, PiCheckCircleBold, PiArrowCounterClockwiseBold, PiArrowsLeftRightBold,
} from 'react-icons/pi';
import Navbar from '../../components/Navbar';
import { useRxSocket, createBeeper } from '../../lib/rxSocket';
import type { HnSource } from '../../lib/hnReader';
import { SHIFTS, shiftRange, type ShiftKey } from '../../lib/rxShifts';
import { PRIORITY, PriorityDot, PrioritySelect, type RxPriority } from '../../lib/rxPriority';
import { TubeFeedTag } from '../../lib/rxTubeFeed';
import { useRxChemoWard } from '../../lib/rxChemo';
import { PurgedNotice, PurgedTag, useRxRetention } from '../../lib/rxRetention';
import { RxDay, byTime } from '../../lib/rxDate';
import { PickupButton, PickupSlotTag, slotRange } from '../../lib/rxPickupSlot';
import RxBoard, { BoardCard, type BoardColumn } from '../../components/RxBoard';
import RxFileViewer, { type RxFile } from '../../components/RxFileViewer';
import RejectReason from '../../components/RxRejectReason';
import RxConsultBox, { ConsultNote } from '../../components/RxConsultBox';
import { useStoredChoice } from '../../lib/useStoredChoice';
import RxWardPatientPicker, { type WardPatient } from '../../components/RxWardPatientPicker';

dayjs.extend(buddhistEra);
dayjs.locale('th');

const { Text } = Typography;
const { TextArea } = Input;

/**
 * ป้ายเตียงหน้าชื่อผู้ป่วย — พยาบาลจำผู้ป่วยตามเตียงได้เร็วกว่าชื่อ ใช้เทียบกับใบได้ทันที
 * ไม่ใส่ dark: เพราะโหมดมืดของโปรเจกต์พลิกชุดสีให้เอง (globals.css) — 50 กลายเป็นพื้นเข้ม 800 กลายเป็นตัวหนังสือสว่าง
 */
const BedBadge = ({ bed, className = '' }: { bed: string; className?: string }) => (
    <span className={`inline-flex items-center shrink-0 rounded px-1.5 py-px text-[11px] font-bold tabular-nums leading-4
        bg-emerald-50 text-emerald-800 border border-emerald-200 ${className}`}>
        เตียง {bed}
    </span>
);

interface Ward { ward: number; ward_name: string }

/**
 * สถานะการนอนของเลขหนึ่ง เซิร์ฟเวอร์เรียงคำตอบตามนี้มาให้แล้ว
 * admitted_here = นอนหอนี้ · admitted = นอนหออื่น · discharged = เพิ่งจำหน่าย · none = ไม่ได้นอนอยู่
 * opd_today = ผู้ป่วยนอกที่มารับบริการวันนี้ที่แผนกเคมีบำบัด (เฉพาะตอนส่งจากหองานเคมีบำบัด)
 */
type Admission = 'admitted_here' | 'admitted' | 'discharged' | 'none' | 'opd_today';

/** หนึ่งเลขที่อ่านได้จากภาพ และยืนยันกับ HIS แล้วว่ามีคนไข้คนนี้จริง */
interface HnMatch {
    hn: string;
    ptname: string;
    an: string | null;
    /** เตียง (มีเฉพาะคนที่นอนหอนี้ เหมือนชื่อ) */
    bedno?: string | null;
    ward_name: string | null;
    admission: Admission;
    /** วันจำหน่าย YYYY-MM-DD มีเฉพาะ discharged */
    discharged_at: string | null;
    /** ส่งจากตึกที่เลือกได้ไหม (นอนอยู่ตึกนี้ หรือเพิ่งจำหน่ายจากตึกนี้) — เซิร์ฟเวอร์ใช้กฎเดียวกัน */
    in_ward?: boolean;
    source: HnSource;
}

/**
 * ป้ายสถานะการนอน
 *
 * ป้ายนี้คือเหตุผลที่ต้องดูการนอนก่อน เลข HN ของโรงพยาบาลเรียงแน่นเกือบเต็ม
 * ตัวเลขอะไรบนใบ (วันที่ เลขเตียง) ก็ไปตรงกับคนไข้จริงสักคนได้ ชื่อที่ขึ้นมาจึงดูถูกต้องเสมอ
 * สิ่งเดียวที่บอกได้ว่าเป็นเลขหลงคือคนนั้นไม่ได้นอนอยู่ จึงต้องเห็นชัดก่อนกดเลือก
 */
const admissionTag = (a: Admission | undefined, wardName: string | null, dchAt: string | null) => {
    if (a === 'admitted_here') return { color: 'green', text: 'นอนหอนี้' };
    if (a === 'opd_today') return { color: 'green', text: `ผู้ป่วยนอกวันนี้${wardName ? ` · ${wardName}` : ''}` };
    if (a === 'admitted') return { color: 'gold', text: `นอน${wardName ? ` ${wardName}` : 'หออื่น'}` };
    if (a === 'discharged') {
        return { color: 'default', text: `จำหน่ายแล้ว${dchAt ? ` ${dayjs(dchAt).format('D MMM')}` : ''}` };
    }
    if (a === 'none') return { color: 'red', text: 'ไม่ได้นอนอยู่' };
    return null;
};

interface HnRead {
    /** ทุกเลขที่อ่านได้ รวมเลขที่หาไม่เจอใน HIS ด้วย เวลาอ่านผิดจะได้เห็นว่าผิดเป็นอะไร */
    read: string[];
    matches: HnMatch[];
    his_down?: boolean;
    ocr_failed?: boolean;
    ocr_unavailable?: boolean;
}

/**
 * ไฟล์หนึ่งรายการที่รอส่ง พร้อม HN ของมันเอง
 *
 * HN ผูกกับไฟล์ ไม่ใช่ผูกกับฟอร์ม เพราะในทางปฏิบัติพยาบาลสแกนทีละปึก
 * แล้วค่อยส่งทีเดียว แต่ละแผ่นเป็นคนละคน ถ้ามีช่อง HN ช่องเดียวทั้งฟอร์ม
 * ใบที่สองเป็นต้นไปจะติดเลขของคนแรกไปด้วย ซึ่งอันตรายกว่าไม่มีเลขเสียอีก
 */
interface Entry {
    uid: string;
    name: string;
    file: File;
    /** มาจากหน้าที่เท่าไรของไฟล์ต้นทาง — มีเฉพาะ PDF ที่ถูกแยกหน้า */
    page?: number;
    /** จำนวนหน้าทั้งหมดของไฟล์ต้นทาง */
    pages?: number;
    /** ภาพย่อหน้าแรก ว่าง = ยังทำไม่เสร็จ */
    thumb: string;
    reading: boolean;
    /** เลขที่อ่านได้จากไฟล์นี้และยืนยันกับ HIS แล้วว่ามีคนไข้จริง */
    matches: HnMatch[];
    /** ทุกเลขที่อ่านได้ รวมเลขที่หาไม่เจอใน HIS ไว้บอกว่าอ่านผิดเป็นอะไร */
    read: string[];
    readNote: string;
    hn: string;
    /** admission ว่าง = ไม่รู้สถานะ (เช่นโหมดส่งซ้ำที่เอาข้อมูลมาจากใบเดิม) */
    patient: {
        ptname: string;
        an: string | null;
        bedno?: string | null;
        admission?: Admission;
        ward_name?: string | null;
        discharged_at?: string | null;
        /** ว่าง = ไม่รู้ (โหมดส่งซ้ำ) ให้เซิร์ฟเวอร์ตัดสิน */
        in_ward?: boolean;
    } | null;
    source: 'manual' | HnSource;
    looking: boolean;
    hisDown: boolean;
    /** HN ที่ระบบเติมให้เองจากการอ่านไฟล์ (ตรงกับผู้ป่วยที่อยู่ตึกนี้คนเดียว) ว่าง = ไม่ได้เติมเอง */
    autoHn?: string;
}

/**
 * จำนวนรายการที่ส่งได้ต่อหนึ่งครั้ง
 * PDF หลายหน้าถูกนับเป็นหน้าละหนึ่งรายการ เพราะแต่ละหน้าอาจเป็นคนละผู้ป่วย
 */
const MAX_ENTRIES = 10;

interface RxEvent {
    action: string;
    actor_name: string | null;
    at: string;
    /** edit_hn มี from/to/note · set_hn มี hn/note */
    detail?: { from?: string | null; to?: string; hn?: string; note?: string; consulted_at?: string } | null;
}

/** สถานะที่หอยังแก้ HN ได้ ต้องตรงกับ HN_EDITABLE ฝั่งเซิร์ฟเวอร์ */
const HN_EDITABLE = ['submitted', 'acknowledged', 'completed', 'prepared'];

/** ชื่อไทยของเหตุการณ์ในประวัติ ให้หอเห็นว่าห้องยาทำอะไรกับใบไปแล้วบ้าง */
const ACTION_LABEL: Record<string, string> = {
    submit: 'หอส่งใบ', ack: 'ห้องยารับ', complete: 'คีย์ลง HIS เสร็จ',
    prepare: 'จัดยาเสร็จ พร้อมให้มารับ', pickup: 'ตึกมารับยาแล้ว', close: 'ปิดเรื่อง',
    /* ชื่อผู้ทำอยู่ข้างหลังอยู่แล้ว ไม่ระบุว่าเป็นห้องยา เพราะตอนนี้หอก็เปิดดูได้ */
    reject: 'ส่งกลับ', view_file: 'เปิดดูไฟล์', purge_files: 'ลบไฟล์ภาพ (ครบกำหนดจัดเก็บ)',
    set_hn: 'แอดมินใส่ HN', edit_hn: 'หอแก้ HN', consult: 'ปรึกษาแพทย์', change_ward: 'หอย้ายตึก',
    set_pickup_slot: 'ห้องยาเปลี่ยนรอบรับยา',
};

const SOURCE_LABEL: Record<HnSource, string> = {
    pdf_text: 'อ่านจากข้อความในไฟล์',
    barcode: 'อ่านจากบาร์โค้ด',
    ocr: 'อ่านจากตัวเลขในภาพ',
};

interface RxOrder {
    rx_order_id: string;
    ward: number;
    ward_name: string | null;
    hn: string | null;
    an: string | null;
    /** เตียงปัจจุบันจาก HIS (เซิร์ฟเวอร์เติมให้ตอนดึงรายการ ไม่ได้เก็บไว้กับใบ) */
    bedno?: string | null;
    patient_name: string | null;
    hn_source: string;
    his_verified: boolean;
    priority: RxPriority;
    status: 'submitted' | 'acknowledged' | 'completed' | 'prepared'
        | 'picked_up' | 'rejected' | 'closed';
    note: string | null;
    reject_reason: string | null;
    /** กลุ่มเหตุผลที่ส่งกลับ ใบเก่าไม่มี */
    reject_category?: string | null;
    reject_category_label?: string | null;
    submitted_by_name: string;
    submitted_at: string;
    ack_by_name: string | null;
    completed_by_name: string | null;
    prepared_by_name: string | null;
    /** รอบรับยาที่ห้องยากำหนด 'YYYY-MM-DD HH:mm' */
    pickup_from?: string | null;
    pickup_to?: string | null;
    closed_by_name: string | null;
    /** ใบนี้เป็นฉบับแก้ของใบเลขไหน (ใบเดิมถูกห้องยาส่งกลับ) */
    resend_of: string | null;
    /** ผู้ป่วยได้รับอาหารทางสายยาง */
    tube_feed: boolean;
    rejected_by_name: string | null;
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

/** เกินเท่านี้ถือว่าห้องยายังไม่รับนานผิดปกติ ต่างกันตามความด่วน */
const STALE_SECONDS = { stat: 5 * 60, discharge: 10 * 60, routine: 20 * 60 };

/*
  คำบอกสถานะฝั่งหอเขียนจากมุมของคนรอ ไม่ใช่มุมของคนทำ
  ห้องยาเห็น "คีย์เสร็จ" แต่หอต้องการรู้ว่า "ไปรับได้หรือยัง" ซึ่งเป็นคนละคำถาม
*/
const STATUS: Record<RxOrder['status'], { label: string; color: string }> = {
    submitted: { label: 'รอห้องยารับ', color: 'gold' },
    acknowledged: { label: 'ห้องยารับแล้ว', color: 'blue' },
    completed: { label: 'คีย์แล้ว กำลังจัดยา', color: 'purple' },
    prepared: { label: 'ยาพร้อม ไปรับได้', color: 'green' },
    picked_up: { label: 'รับยาแล้ว', color: 'default' },
    rejected: { label: 'ส่งกลับให้แก้', color: 'red' },
    closed: { label: 'ปิดเรื่องแล้ว', color: 'default' },
};

/** โหมดแสดงผลของรายการที่ส่งไปแล้ว จำไว้ที่เครื่อง เหมือนหอที่เลือกไว้ */
const VIEW_KEY = 'rx_ward_view';

/*
  ลำดับคอลัมน์บนกระดาน = ลำดับที่ใบเดินทางจริง ส่งกลับเป็นทางแยกจึงอยู่ท้ายสุด
  ใบที่รับยาไปแล้วหรือปิดเรื่องแล้วไม่มีคอลัมน์ เพราะกระดานตอบว่า "ยังเหลืออะไร"
  ของที่รับไปแล้วไม่ใช่คำตอบของคำถามนั้น (ยังดูย้อนหลังได้ในโหมดตาราง)
*/
const BOARD_ORDER = ['submitted', 'acknowledged', 'completed', 'prepared', 'rejected'] as const;

/** สีหัวคอลัมน์ ใช้โทนเดียวกับป้ายสถานะในตาราง (เฉพาะสถานะที่มีคอลัมน์) */
const BOARD_TINT: Record<(typeof BOARD_ORDER)[number], string> = {
    submitted: '#faad14',
    /* เลือกเฉดกลางที่อ่านออกทั้งพื้นขาวและพื้น #141414 แทนเฉดเข้มซึ่งจมหายในโหมดมืด */
    acknowledged: '#4096ff',
    completed: '#9254de',
    prepared: '#52c41a',
    rejected: '#ff4d4f',
};

const authHeaders = () => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function RxOrderPage() {
    /*
      เรียก message ผ่าน App.useApp() ไม่ใช้ตัว static ที่ import มาตรง ๆ
      ตัว static ถูกสร้างนอกต้นไม้ของ React จึงไม่เห็น ConfigProvider
      กล่องข้อความจะเป็นธีมสว่างทับหน้าจอโหมดมืด และฟอนต์กลับไปเป็นตัวสำรอง
    */
    const { message, modal } = App.useApp();

    const router = useRouter();
    const [wards, setWards] = useState<Ward[]>([]);
    const [ward, setWard] = useState<number | undefined>();
    /* หองานเคมีบำบัด: ส่งได้ทั้งผู้ป่วยนอกวันนี้และผู้ป่วยในทุกหอ (เซิร์ฟเวอร์ตรวจกฎเอง หน้าจอแค่บอกให้รู้) */
    const chemoWard = useRxChemoWard();
    const isChemo = ward !== undefined && ward === chemoWard;
    const [priority, setPriority] = useState<RxOrder['priority']>('routine');
    /*
      ผู้ป่วยที่ให้อาหารทางสายยาง เก็บเป็นชุดของ HN ไม่ได้เก็บไว้ทีละไฟล์
      เพราะไฟล์ที่ HN เดียวกันถูกรวมเป็นใบเดียว ถ้าเก็บทีละไฟล์จะเกิดกรณีหน้าหนึ่งติ๊ก
      อีกหน้าไม่ติ๊ก แล้วไม่รู้ว่าใบนั้นใช่หรือไม่ใช่ ผูกกับ HN แล้วติ๊กที่ไหนก็ติดทั้งคน
    */
    const [tubeHns, setTubeHns] = useState<Set<string>>(() => new Set());
    const toggleTube = (hn: string, on: boolean) => setTubeHns(prev => {
        const next = new Set(prev);
        if (on) next.add(hn); else next.delete(hn);
        return next;
    });
    /*
      หมายเหตุถึงห้องยา รายใบ (ผูกกับ HN เหมือนสายยาง — ไฟล์หลายไฟล์ของคนเดียวกันรวมเป็นใบเดียว ใช้หมายเหตุเดียวกัน)
      เดิมมีช่องเดียวใช้กับทุกใบที่ส่งพร้อมกัน หมายเหตุของคนหนึ่งจึงไปติดใบของอีกหลายคน
    */
    const [hnNotes, setHnNotes] = useState<Record<string, string>>({});
    const setHnNote = (hn: string, v: string) => setHnNotes(prev => ({ ...prev, [hn]: v }));
    /** ไฟล์ที่รอส่ง แต่ละรายการมี HN ของตัวเอง */
    const [entries, setEntries] = useState<Entry[]>([]);
    /** uid ของไฟล์ที่รับไว้แล้ว กันรับซ้ำเมื่อ antd ส่งรายการเดิมมาหลายรอบ */
    const seenUids = useRef<Set<string>>(new Set());
    /*
      HN/ผู้ป่วยที่ล็อกไว้ตอนส่งใบเดิมอีกครั้ง (ดู resendOf ด้านล่าง)
      เป็น ref เพื่ออ่านค่าล่าสุดจากใน callback ที่ไม่ได้ผูก resendOf ไว้เป็น dependency
      ต้องประกาศก่อน hook ที่อ้างถึง ไม่งั้น React Compiler มองว่าเป็นค่าที่ส่งเข้า hook ไปแล้วแก้ไม่ได้
    */
    const resendLock = useRef<{ hn: string; patient: { ptname: string; an: string } | null } | null>(null);

    /*
      หน้าต่างดูใบที่ส่งไปแล้ว
      หอต้องเปิดดูได้ด้วย ไม่ใช่ห้องยาเท่านั้น เพราะเวลาห้องยาโทรมาถามว่า
      "ตัวที่สามเขียนว่าอะไร" คนที่หอต้องเปิดภาพเดียวกันดูพร้อมกันได้
    */
    const [viewing, setViewing] = useState<RxOrder | null>(null);
    /* เลขใบที่เปิดอยู่ ให้ตัวรับสัญญาณ (ผูกไว้ครั้งเดียว) รู้ว่าต้องดึงประวัติใหม่ไหม */
    const viewingRef = useRef<string | null>(null);
    useEffect(() => { viewingRef.current = viewing?.rx_order_id ?? null; }, [viewing]);
    const [viewFiles, setViewFiles] = useState<RxFile[]>([]);
    const retention = useRxRetention();
    const [viewEvents, setViewEvents] = useState<RxEvent[]>([]);

    /* ตัวกรองของตารางด้านล่าง ดูย้อนหลังได้ทีละวัน/ทีละเวร */
    const [listDate, setListDate] = useState<Dayjs>(() => dayjs());
    const [listShift, setListShift] = useState<ShiftKey>('ทั้งวัน');
    const [listCustom, setListCustom] = useState<[Dayjs, Dayjs] | null>(null);

    const listRange = useMemo(
        () => shiftRange(listDate, listShift, listCustom), [listDate, listShift, listCustom]);
    const listIsToday = listDate.isSame(dayjs(), 'day');
    /* ค้นด้วย HN: ตัวที่กำลังพิมพ์ กับตัวที่กดค้นแล้ว แยกกันเพื่อไม่ยิงทุกตัวอักษร */
    const [listHnInput, setListHnInput] = useState('');
    const [listHn, setListHn] = useState('');
    /* null = ลำดับจากเซิร์ฟเวอร์ · ค้น HN แล้วผลข้ามเดือน จึงเรียงใหม่สุดขึ้นก่อนให้เลย */
    const [listSort, setListSort] = useState<SortOrder>(null);
    /** ตาราง = ไล่ทีละแถว · กระดาน = เห็นว่าใบของหอไปค้างอยู่ขั้นไหนของห้องยา */
    const [listView, setListView] = useStoredChoice<'table' | 'board'>(VIEW_KEY, 'table', ['table', 'board']);
    const searchListHn = (v: string) => {
        setListHn(v);
        setListSort(v ? 'descend' : null);
    };
    const [sending, setSending] = useState(false);
    const [rows, setRows] = useState<RxOrder[]>([]);
    const [loading, setLoading] = useState(false);

    const fetchOrders = useCallback(async (w?: number) => {
        if (!w) return;
        setLoading(true);
        try {
            const res = await axios.get('/api/v1/rx/orders', {
                headers: authHeaders(),
                params: {
                    ward: w,
                    /*
                      ค้นด้วย HN แล้วข้ามตัวกรองวันและเวร แต่ยังอยู่ในหอเดิมเสมอ
                      พยาบาลตามหาใบของผู้ป่วยในหอตัวเอง ไม่ใช่ค้นทั้งโรงพยาบาล
                    */
                    hn: listHn || undefined,
                    from: listHn ? undefined : listRange?.from,
                    to: listHn ? undefined : listRange?.to,
                },
            });
            setRows(res.data?.data ?? []);
        } catch (err) {
            if (axios.isAxiosError(err) && err.response?.status === 401) router.push('/');
        } finally {
            setLoading(false);
        }
    }, [router, listRange, listHn]);

    useEffect(() => {
        (async () => {
            try {
                const res = await axios.get('/api/v1/system/wardsV1?scope=rx', { headers: authHeaders() });
                const list: Ward[] = (res.data?.data ?? []).map((w: { ward: number | string; ward_name: string }) => ({
                    ward: Number(w.ward), ward_name: w.ward_name,
                }));
                setWards(list);
                /*
                  ไม่เลือกหอให้ล่วงหน้า ปล่อยว่างให้พยาบาลเลือกเองทุกครั้ง
                  เครื่องในหอถูกใช้ร่วมกันหลายคนและพยาบาลย้ายไปช่วยหออื่น
                  ถ้าจำหอล่าสุดไว้ ใบจะถูกส่งในนามหอที่คนก่อนหน้าเลือกค้างไว้โดยไม่มีใครสังเกต
                */
            } catch { /* ไม่มีรายการหอ ผู้ใช้ยังเลือกไม่ได้ แต่หน้าไม่ควรพัง */ }
        })();
        // โหลดรายการหอครั้งเดียวตอนเปิดหน้า ไม่ขึ้นกับอะไรอีก
    }, []);

    /* เปลี่ยนวันหรือเวรแล้วต้องดึงใหม่ ไม่งั้นตัวกรองขยับแต่ตารางไม่ขยับ */
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ดึงรายการใหม่เมื่อเปลี่ยนหอ/วัน/เวร (setLoading เป็นส่วนของการโหลด)
    useEffect(() => { if (ward) fetchOrders(ward); }, [ward, fetchOrders]);

    const beeper = useRef(createBeeper());

    const { connected } = useRxSocket({
        room: { kind: 'ward', ward },
        onReconnect: () => fetchOrders(ward),
        onStatus: e => {
            fetchOrders(ward);
            if (e.status === 'acknowledged') {
                message.info(`ห้องยารับใบแล้ว · ${e.by_name}`);
            } else if (e.status === 'completed') {
                message.success(`ห้องยาคีย์ลง HIS แล้ว · ${e.by_name}`);
            } else if (e.status === 'prepared' && e.slot_changed) {
                message.info({
                    content: e.pickup_from
                        ? `ห้องยาเปลี่ยนรอบรับยาเป็น ${slotRange(e.pickup_from, e.pickup_to)} น. · ${e.by_name}`
                        : `ห้องยายกเลิกรอบรับยา (ยาพร้อม ไปรับได้) · ${e.by_name}`,
                    duration: 15,
                });
            } else if (e.status === 'prepared') {
                /*
                  ข้อความนี้แปลว่ามีคนต้องเดินไปห้องยา จึงค้างนานกว่าข้อความอื่น
                  แต่ยังไม่มีเสียง เสียงที่เคาน์เตอร์สงวนไว้ให้ใบที่ถูกส่งกลับเท่านั้น
                  ถ้าทุกใบมีเสียง เสียงจะกลายเป็นเสียงพื้นหลังที่ไม่มีใครหันไปมอง
                */
                message.success({
                    content: e.pickup_from
                        ? `ยาพร้อมแล้ว มารับรอบ ${slotRange(e.pickup_from, e.pickup_to)} น. · ${e.by_name}`
                        : `ยาพร้อมให้มารับแล้ว · ${e.by_name}`,
                    duration: 15,
                });
            } else if (e.status === 'picked_up') {
                message.success(`บันทึกแล้วว่ารับยาไปแล้ว · ${e.by_name}`);
            } else if (e.status === 'rejected') {
                /*
                  ใบถูกส่งกลับคือเรื่องเดียวที่หอต้องลงมือทำต่อทันที จึงมีเสียงและค้างจนกดปิด
                  สถานะอื่นไม่มีเสียง ไม่งั้นเคาน์เตอร์พยาบาลจะมีเสียงดังทั้งวันจนเลิกสนใจ
                */
                beeper.current.chime('reject');
                message.error({
                    content: `ห้องยาส่งใบกลับ: ${e.reason ?? 'ไม่ระบุเหตุผล'} (${e.by_name})`,
                    duration: 0,
                    onClick: () => message.destroy(),
                });
            }
        },
        /* อีกเครื่องในหอเดียวกันแก้ HN — key เดียวกับข้อความตอนบันทึก เครื่องที่แก้เองจะไม่เห็นซ้ำสองอัน */
        onHn: e => {
            fetchOrders(ward);
            message.info({ key: `hn-${e.rx_order_id}`, content: `แก้ HN ใบสั่งยาแล้ว · ${e.by_name}` });
        },
        /* ย้ายตึก: ตึกเดิมเห็นว่าใบออกไปแล้ว · ตึกใหม่เห็นว่ามีใบย้ายเข้ามา */
        onWard: e => {
            fetchOrders(ward);
            if (e.ward_ack) {
                if (e.ward === ward) message.success({ key: `ward-${e.rx_order_id}`, content: `ห้องยารับทราบการย้ายตึกแล้ว · ${e.by_name}` });
                return;
            }
            if (e.from_ward === ward) {
                message.info({ key: `ward-${e.rx_order_id}`, content: `ย้ายใบสั่งยาไป ${e.ward_name ?? 'ตึกใหม่'} แล้ว · ${e.by_name}`, duration: 10 });
                if (viewingRef.current === e.rx_order_id) setViewing(null);
            } else if (e.ward === ward) {
                message.warning({ key: `ward-${e.rx_order_id}`, content: `มีใบสั่งยาย้ายเข้ามาจาก ${e.from_ward_name ?? 'ตึกอื่น'} · ${e.by_name}`, duration: 15 });
            }
        },
        /* ห้องยา (หรืออีกเครื่องในหอ) บันทึกว่าโทรปรึกษาแพทย์แล้ว — key เดียวกับตอนบันทึกเอง ไม่ขึ้นซ้ำ */
        onConsult: e => {
            fetchOrders(ward);
            message.info({
                key: `consult-${e.rx_order_id}`,
                content: `โทรปรึกษาแพทย์แล้ว: ${e.reason ?? '-'} (${e.by_name})`,
                duration: 10,
            });
            if (viewingRef.current === e.rx_order_id) void openEvents(e.rx_order_id);
        },
    });

    /* ถามเป็นระยะเป็นตาข่ายสำรอง เปิดเฉพาะตอนสายหลุด */
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    useEffect(() => {
        if (timer.current) clearInterval(timer.current);
        if (ward && !connected) timer.current = setInterval(() => fetchOrders(ward), 15000);
        return () => { if (timer.current) clearInterval(timer.current); };
    }, [ward, connected, fetchOrders]);

    const pickWard = (w: number) => {
        setWard(w);
        /*
          สิทธิ์ส่งขึ้นกับตึก เปลี่ยนตึกแล้วผลตรวจเดิมใช้ไม่ได้ ค้นทุกไฟล์ใหม่กับตึกที่เพิ่งเลือก
          โหมดส่งซ้ำไม่ต้อง HN ล็อกไว้กับใบเดิม เซิร์ฟเวอร์ตรวจเองตอนส่ง
        */
        if (!resendLock.current) {
            for (const e of entries) if (e.hn.trim()) void lookupFor(e.uid, e.hn, w);
        }
        /* ไม่ต้องดึงตารางตรงนี้ ตัวที่เฝ้า ward อยู่จะดึงให้เอง ยิงสองรอบได้ผลเท่ากันแต่ช้ากว่า */
    };

    /** แก้ไขรายการเดียวโดยไม่แตะรายการอื่น */
    const patchEntry = useCallback((uid: string, patch: Partial<Entry>) => {
        setEntries(prev => prev.map(e => (e.uid === uid ? { ...e, ...patch } : e)));
    }, []);

    /**
     * อ่านเลข HN จากไฟล์หนึ่งรายการ
     *
     * สองชั้นแรก (ข้อความใน PDF / บาร์โค้ด) ทำในเบราว์เซอร์
     * ถ้าไม่ได้ผลจึงส่งภาพไปให้เซิร์ฟเวอร์ทำ OCR แล้วเซิร์ฟเวอร์ยืนยันกับ HIS ให้ในคำขอเดียว
     */
    const readEntry = useCallback(async (uid: string, file: File, pageText = '') => {
        patchEntry(uid, { reading: true, matches: [], read: [], readNote: '' });
        /* สถิติ: เวลาที่เครื่องนี้ใช้เตรียมภาพ และขั้นที่พัง (ดูว่าอ่านไม่ติดเพราะเครื่องไหน / เพราะ server) */
        let stage: 'prepare' | 'request' = 'prepare';
        let prepMs: number | null = null;
        let info: { device_id: string; cores: number | null; mem_gb: number | null } | null = null;
        const t0 = performance.now();
        try {
            /* โหลดตัวอ่านตอนใช้จริงเท่านั้น ไลบรารีอ่าน PDF กับบาร์โค้ดรวมกันหลายร้อย KB */
            const { prepareHnRead, clientInfo } = await import('../../lib/hnReader');
            info = clientInfo();
            const prepared = await prepareHnRead(file);
            prepMs = Math.round(performance.now() - t0);
            stage = 'request';

            /*
              หน้าที่ถูกแยกออกมาเป็นภาพแล้ว ชั้นข้อความของมันหายไปกับการแปลง
              จึงส่งเลขที่อ่านได้จากชั้นข้อความของหน้านั้นมาด้วย ซึ่งแม่นกว่าการอ่านจากรูป
            */
            const fromText = [...pageText.matchAll(/\d{4,14}/g)].map(m => m[0]);
            const candidates = [...new Set([...fromText, ...prepared.candidates])];
            const source = fromText.length > 0 ? 'pdf_text' : prepared.source;

            const fd = new FormData();
            if (prepared.image) fd.append('file', prepared.image, 'page1.jpg');
            /* บริเวณที่ HN มักอยู่ (แถบล่างสุด + แถบบนสุด เต็มความกว้าง) เซิร์ฟเวอร์อ่านก่อน แม่นและเร็วกว่าอ่านทั้งหน้า */
            if (prepared.image && prepared.roi) fd.append('roi', prepared.roi, 'hn-region.jpg');
            if (candidates.length > 0) {
                fd.append('candidates', candidates.join(','));
                if (source) fd.append('source', source);
            }
            /* ให้เซิร์ฟเวอร์รู้ว่าเป็นหอไหน คนที่นอนหอนี้จะได้ขึ้นเป็นคำตอบแรก */
            if (ward) fd.append('ward', String(ward));
            if (info.device_id) fd.append('device_id', info.device_id);
            fd.append('client_prep_ms', String(prepMs));
            if (info.cores) fd.append('client_cores', String(info.cores));
            if (info.mem_gb) fd.append('client_mem_gb', String(info.mem_gb));

            const res = await axios.post('/api/v1/rx/read-hn', fd, { headers: authHeaders() });
            const data = res.data as HnRead;
            const matches = data.matches ?? [];
            /*
              เติม HN ให้เองเมื่อเลขที่อ่านได้ตรงกับผู้ป่วยที่อยู่ตึกนี้ "คนเดียว"
              เลขบนใบตรงกับคนที่นอนตึกนี้อยู่ แทบเป็นไปไม่ได้ที่จะบังเอิญ (นอนพร้อมกันหลักร้อยจากเกือบเจ็ดแสนเลข)
              ถ้าตรงสองคนขึ้นไปไม่เลือกให้ ให้พยาบาลกดเอง · ช่อง HN ที่พิมพ์ไว้แล้วไม่ถูกทับ
            */
            const inWard = matches.filter(m => m.in_ward);
            const auto = inWard.length === 1 ? inWard[0] : null;
            if (auto) {
                setEntries(prev => prev.map(e => (e.uid === uid && !e.hn.trim() ? {
                    ...e,
                    hn: auto.hn,
                    patient: {
                        ptname: auto.ptname, an: auto.an, bedno: auto.bedno ?? null,
                        admission: auto.admission, ward_name: auto.ward_name, discharged_at: auto.discharged_at,
                        in_ward: auto.in_ward,
                    },
                    source: auto.source,
                    hisDown: false,
                    autoHn: auto.hn,
                } : e)));
            }
            patchEntry(uid, {
                reading: false,
                matches,
                read: data.read ?? [],
                readNote: matches.length > 0 ? ''
                    : data.ocr_unavailable ? 'เซิร์ฟเวอร์ยังไม่ได้ติดตั้งไฟล์โมเดลสำหรับอ่านตัวเลข'
                        : data.his_down ? 'ติดต่อ HIS ไม่ได้ จึงยืนยันเลขที่อ่านได้ไม่ได้'
                            : (data.read ?? []).length > 0
                                ? `อ่านได้ ${(data.read ?? []).join(', ')} แต่ไม่ตรงกับ HN ใดใน HIS`
                                : 'ไม่พบตัวเลขที่เป็นรูป HN ในหน้าแรกของไฟล์',
            });
        } catch (err) {
            /* อ่านไม่ได้ไม่ใช่เรื่องใหญ่ พยาบาลพิมพ์เองได้ตามเดิม จึงไม่ขึ้นกล่องแดงขัดจังหวะ */
            patchEntry(uid, { reading: false, readNote: 'อ่านไฟล์นี้ไม่สำเร็จ กรุณาพิมพ์ HN เอง' });
            /*
              รายงานให้ server เก็บสถิติ — กรณีนี้ server ไม่เคยเห็นคำขอ (เตรียมภาพพังในเครื่อง)
              หรือตอบผิดพลาด ถ้าไม่รายงาน "บางเครื่องอ่านไม่ติด" จะไม่มีร่องรอย · รายงานไม่สำเร็จก็ช่างมัน
            */
            const e = err as { response?: { status?: number }; code?: string; name?: string; message?: string };
            const error = (e?.response?.status ? `HTTP ${e.response.status}` : [e?.code, e?.name, e?.message].filter(Boolean).join(': ')) || 'unknown';
            void axios.post('/api/v1/rx/read-hn-log', {
                stage,
                error: error.slice(0, 200),
                ...(ward ? { ward: String(ward) } : {}),
                ...(info?.device_id ? { device_id: info.device_id } : {}),
                client_prep_ms: prepMs ?? Math.round(performance.now() - t0),
                ...(info?.cores ? { client_cores: info.cores } : {}),
                ...(info?.mem_gb ? { client_mem_gb: info.mem_gb } : {}),
            }, { headers: authHeaders() }).catch(() => undefined);
        }
    }, [patchEntry, ward]);

    /** รับเลขที่อ่านได้มาใส่ให้ไฟล์นั้น — กดเลือกเอง (เติมอัตโนมัติอยู่ใน readEntry เฉพาะตรงกับผู้ป่วยตึกนี้คนเดียว) */
    const acceptHn = (uid: string, m: HnMatch) => {
        patchEntry(uid, {
            hn: m.hn,
            patient: {
                ptname: m.ptname, an: m.an, bedno: m.bedno ?? null,
                admission: m.admission, ward_name: m.ward_name, discharged_at: m.discharged_at,
                in_ward: m.in_ward,
            },
            source: m.source,
            hisDown: false,
        });
    };

    /** ค้นชื่อจาก HN ที่พิมพ์เอง เซิร์ฟเวอร์เติมศูนย์ให้ครบเก้าหลักแล้วคืนเลขเต็มกลับมา */
    const lookupFor = useCallback(async (uid: string, value: string, forWard?: number) => {
        const v = value.trim();
        patchEntry(uid, { patient: null, hisDown: false });
        if (!/^\d{1,20}$/.test(v)) return;
        patchEntry(uid, { looking: true });
        try {
            const res = await axios.get('/api/v1/rx/patient-lookup', { headers: authHeaders(), params: { hn: v, ward: forWard ?? ward } });
            if (res.data?.his_down) patchEntry(uid, { hisDown: true });
            else if (res.data?.found) {
                /*
                  ใส่เลขที่เติมศูนย์ครบเก้าหลักกลับเข้าช่องให้เห็น
                  พยาบาลพิมพ์ 635972 แต่เลขจริงคือ 000635972 ต้องเห็นตรงกับที่ติดไปกับใบ
                */
                patchEntry(uid, {
                    patient: res.data.data,
                    hn: String(res.data.data?.hn ?? v),
                    source: 'manual',
                });
            }
        } catch {
            patchEntry(uid, { hisDown: true });
        } finally {
            patchEntry(uid, { looking: false });
        }
    }, [patchEntry, ward]);

    const blank = (uid: string, name: string, file: File, extra: Partial<Entry> = {}): Entry => ({
        uid, name, file,
        thumb: '',
        reading: false,
        matches: [],
        read: [],
        readNote: '',
        hn: '',
        patient: null,
        source: 'manual',
        looking: false,
        hisDown: false,
        ...extra,
    });

    /** เติมรายการเข้าไปโดยไม่ให้เกินเพดาน และบอกเมื่อมีของตกหล่น */
    const appendEntries = useCallback((added: Entry[]) => {
        setEntries(prev => {
            /*
              โหมดส่งซ้ำรู้อยู่แล้วว่าเป็นใบของใคร จึงใส่ HN ให้ทุกไฟล์ที่แนบเข้ามา
              ไม่ต้องรอระบบอ่านเลขจากภาพ และไม่เปิดให้เลือกคนใหม่
              เพราะฉบับแก้ของใบที่ถูกตีกลับ ต้องเป็นผู้ป่วยคนเดิมเสมอ ถ้าเป็นคนละคนคือใบใหม่
            */
            const fixed = resendLock.current
                ? added.map(e => ({
                    ...e,
                    hn: resendLock.current!.hn,
                    patient: resendLock.current!.patient,
                    source: 'manual' as const,
                }))
                : added;
            const room = MAX_ENTRIES - prev.length;
            if (room <= 0) {
                message.warning(`ส่งได้ครั้งละไม่เกิน ${MAX_ENTRIES} รายการ`);
                return prev;
            }
            if (fixed.length > room) {
                message.warning(`ส่งได้ครั้งละไม่เกิน ${MAX_ENTRIES} รายการ · รับไว้ ${room} รายการแรก`);
            }
            return [...prev, ...fixed.slice(0, room)];
        });
    }, [message]);

    /**
     * รับไฟล์ที่เพิ่งลากมาวาง
     *
     * PDF หลายหน้าถูกแยกเป็นหน้าละหนึ่งรายการ เพราะหนึ่งหน้ามักเป็นหนึ่งผู้ป่วย
     * จำนวน HN ที่ระบุได้จึงเท่ากับจำนวนหน้าโดยอัตโนมัติ ไม่ต้องมีกฎแยกไว้บังคับ
     */
    const onFiles = useCallback(async (list: UploadFile[]) => {
        /* ยังไม่เลือกหอ ไม่รับไฟล์ — การอ่าน HN ต้องรู้หอเพื่อตรวจว่าผู้ป่วยนอนอยู่ที่นี่ (ช่องวางไฟล์ก็ปิดไว้แล้ว นี่กันอีกชั้น) */
        if (!ward) return;
        for (const f of list) {
            const file = f.originFileObj as File | undefined;
            /*
              antd เรียกตัวนี้หนึ่งครั้งต่อหนึ่งไฟล์ และส่งรายการทั้งชุดมาด้วยทุกครั้ง
              ลากมาสองไฟล์จึงได้รายการเดิมสองรอบ ถ้าไม่กันไว้จะกลายเป็นสี่รายการ
              ต้องจำไว้ใน ref ไม่ใช่เทียบกับ entries เพราะ state ยังไม่ทันอัปเดตระหว่างสองรอบนั้น
            */
            if (!file || seenUids.current.has(f.uid)) continue;
            seenUids.current.add(f.uid);

            const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            const lib = await import('../../lib/hnReader');

            if (isPdf) {
                /* นับหน้าก่อน จะได้ไม่ต้องวาดภาพทุกหน้าสำหรับไฟล์หน้าเดียว */
                let pages = 1;
                try { pages = await lib.countPdfPages(file); } catch { pages = 1; }

                if (pages > 1) {
                    const base = file.name.replace(/\.pdf$/i, '');
                    let split: Awaited<ReturnType<typeof lib.splitPages>> = [];
                    try { split = await lib.splitPages(file); } catch {
                        message.error(`แยกหน้าไฟล์ ${file.name} ไม่สำเร็จ`);
                        continue;
                    }
                    /*
                      ไฟล์ที่ส่งยังเป็น PDF หน้าละไฟล์ (เนื้อเดิม ไม่แปลงเป็นภาพ) ห้องยาเปิด/พิมพ์ได้คมเหมือนต้นฉบับ
                      แยกแบบ PDF ไม่ได้ (ไฟล์แปลก/เข้ารหัส) ค่อยใช้ภาพ JPEG ของหน้านั้นแทนแบบเดิม
                    */
                    let pdfPages: Blob[] = [];
                    try {
                        const { splitPdf } = await import('../../lib/rxStamp');
                        pdfPages = await splitPdf(file);
                    } catch { pdfPages = []; }
                    const asPdf = pdfPages.length === split.length;
                    const jpegs = split.map(pg => new File([pg.blob], `${base}-p${pg.page}.jpg`, { type: 'image/jpeg' }));
                    const added = split.map((pg, i) => blank(
                        `${f.uid}#p${pg.page}`,
                        `${base} · หน้า ${pg.page}/${pg.pages}`,
                        asPdf ? new File([pdfPages[i]], `${base}-p${pg.page}.pdf`, { type: 'application/pdf' }) : jpegs[i],
                        { thumb: pg.thumb, page: pg.page, pages: pg.pages },
                    ));
                    appendEntries(added);
                    /* อ่าน HN จากภาพที่วาดไว้แล้ว ไม่ต้องวาด PDF ซ้ำอีกรอบ */
                    for (let i = 0; i < added.length; i++) {
                        void readEntry(added[i].uid, jpegs[i], split[i].text);
                    }
                    continue;
                }
            }

            /* ไฟล์ภาพ หรือ PDF หน้าเดียว เก็บของเดิมไว้ทั้งไฟล์ ไม่แปลงอะไร */
            const entry = blank(f.uid, f.name, file);
            appendEntries([entry]);
            void lib.fileThumbnail(file)
                .then(url => patchEntry(entry.uid, { thumb: url }))
                .catch(() => { /* ทำภาพตัวอย่างไม่ได้ ไม่ใช่เหตุให้ส่งใบไม่ได้ */ });
            void readEntry(entry.uid, file);
        }
    }, [ward, appendEntries, patchEntry, readEntry, message]);

    const [closing, setClosing] = useState(false);

    /*
      โหมดส่งอีกครั้ง

      เก็บใบเดิมไว้ทั้งใบ ไม่ใช่เก็บแค่เลข เพราะต้องเอา HN ชื่อ ความด่วน และเหตุผลที่ถูกตีกลับ
      มากรอกให้และแสดงบนจอ พยาบาลจะได้ไม่ต้องพิมพ์ใหม่แล้วพิมพ์ผิดคนละคนกับใบเดิม
      null = ส่งใบใหม่ตามปกติ
    */
    const [resendOf, setResendOf] = useState<RxOrder | null>(null);

    const closeOrder = async (r: RxOrder) => {
        setClosing(true);
        try {
            await axios.post(`/api/v1/rx/orders/${r.rx_order_id}/close`, {}, { headers: authHeaders() });
            message.success('ปิดเรื่องแล้ว ใบนี้ออกจากคิวทั้งสองฝั่ง');
            setViewing(null);
            fetchOrders(ward);
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            message.error((res?.data as { message?: string } | undefined)?.message ?? 'ปิดเรื่องไม่สำเร็จ');
        } finally {
            setClosing(false);
        }
    };

    /**
     * ตึกรับยาแล้ว — หอกดเองที่เคาน์เตอร์ห้องยาหรือกลับมาถึงตึก
     * กดได้ตั้งแต่รอบเริ่ม (เซิร์ฟเวอร์ตรวจซ้ำ) · กดแล้วใบหายจากคิวห้องยาทันทีผ่าน realtime
     */
    const [pickingUp, setPickingUp] = useState<string | null>(null);
    const pickupOrder = async (r: RxOrder) => {
        setPickingUp(r.rx_order_id);
        try {
            await axios.post(`/api/v1/rx/orders/${r.rx_order_id}/pickup`, {}, { headers: authHeaders() });
            message.success('บันทึกว่ารับยาแล้ว ใบนี้ออกจากคิวห้องยา');
            setViewing(v => (v?.rx_order_id === r.rx_order_id ? null : v));
            fetchOrders(ward);
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            message.error((res?.data as { message?: string } | undefined)?.message ?? 'บันทึกการรับยาไม่สำเร็จ');
            if (res?.status === 409) fetchOrders(ward);
        } finally {
            setPickingUp(null);
        }
    };

    /** กดจากใบที่ถูกส่งกลับ: เตรียมฟอร์มด้านบนให้พร้อม เหลือแค่ลากไฟล์ใหม่มาวาง */
    const startResend = (r: RxOrder) => {
        setResendOf(r);
        resendLock.current = {
            hn: r.hn ?? '',
            patient: r.patient_name ? { ptname: r.patient_name, an: r.an ?? '' } : null,
        };
        setViewing(null);
        setPriority(r.priority);
        /* ใบเดิมติ๊กสายยางไว้ ฉบับแก้ต้องติดไปด้วย ไม่งั้นห้องยาเตรียมยาเม็ดตามปกติให้คนเดิม */
        setTubeHns(r.tube_feed && r.hn ? new Set([r.hn]) : new Set());
        /* หมายเหตุเดิมติดมาให้แก้ต่อได้ */
        setHnNotes(r.note && r.hn ? { [r.hn]: r.note } : {});
        /* ล้างไฟล์ที่ค้างอยู่ก่อน ไม่ให้ไฟล์ของคนอื่นติดไปกับฉบับแก้ */
        setEntries([]);
        seenUids.current.clear();
        if (r.ward) setWard(r.ward);
        message.info('โหมดส่งอีกครั้ง — แนบไฟล์ที่สแกนใหม่ แล้วกดส่ง');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const cancelResend = () => {
        setResendOf(null);
        resendLock.current = null;
        setTubeHns(new Set());
        setHnNotes({});
        setEntries([]);
        seenUids.current.clear();
    };

    const openView = async (r: RxOrder) => {
        setViewing(r);
        setViewFiles([]);
        setViewEvents([]);
        try {
            const res = await axios.get(`/api/v1/rx/orders/${r.rx_order_id}`, { headers: authHeaders() });
            setViewFiles(res.data?.data?.files ?? []);
            setViewEvents(res.data?.data?.events ?? []);
        } catch { message.error('เปิดไฟล์ไม่สำเร็จ'); }
    };

    /** ดึงเฉพาะประวัติใหม่หลังแก้ HN ไม่โหลดไฟล์ซ้ำ ภาพที่เปิดค้างอยู่จะได้ไม่กระพริบ */
    const openEvents = async (id: string) => {
        try {
            const res = await axios.get(`/api/v1/rx/orders/${id}`, { headers: authHeaders() });
            setViewEvents(res.data?.data?.events ?? []);
        } catch { /* ประวัติไม่ขึ้นไม่ใช่เหตุให้การแก้ที่สำเร็จแล้วกลายเป็นล้มเหลว */ }
    };

    /*
      เลือกผู้ป่วยจากรายชื่อในตึก — uid ของไฟล์ที่กำลังเลือกให้
      ref ใช้กัน onBlur ของช่อง HN ไปค้นเลขเดิมซ้ำตอน modal เปิดแล้วเขียนทับคนที่เพิ่งเลือก
    */
    const [pickFor, setPickFor] = useState<string | null>(null);
    const picking = useRef(false);
    const openPicker = (uid: string) => {
        if (resendLock.current) return;
        if (!ward) { message.warning('กรุณาเลือกหอผู้ป่วยก่อน'); return; }
        picking.current = true;
        setPickFor(uid);
    };
    const closePicker = () => { picking.current = false; setPickFor(null); };
    const pickPatient = (p: WardPatient) => {
        if (!pickFor) return;
        patchEntry(pickFor, {
            hn: p.hn,
            patient: {
                ptname: p.ptname, an: p.an, bedno: p.bedno ?? null, admission: p.admission,
                ward_name: p.ward_name, discharged_at: p.discharged_at, in_ward: p.in_ward,
            },
            source: 'manual',
            hisDown: false,
        });
        closePicker();
    };

    const removeEntry = (uid: string) => setEntries(prev => prev.filter(e => e.uid !== uid));

    /**
     * จัดไฟล์เป็นใบสั่งยา
     *
     * ไฟล์ที่ HN เดียวกันรวมเป็นใบเดียว (ใบสั่งยาหลายหน้าของคนเดียวกัน)
     * ไฟล์ที่ยังไม่ระบุ HN แยกเป็นใบของตัวเองทุกไฟล์ ไม่จับรวมกัน
     * เพราะไม่รู้ว่าเป็นคนเดียวกันหรือเปล่า การเดาผิดแปลว่าสองคนถูกรวมเป็นใบเดียว
     */
    const groups = useMemo(() => {
        const map = new Map<string, Entry[]>();
        for (const e of entries) {
            const key = e.hn.trim() ? `hn:${e.hn.trim()}` : `file:${e.uid}`;
            map.set(key, [...(map.get(key) ?? []), e]);
        }
        return [...map.values()];
    }, [entries]);

    /*
      ทุกไฟล์ต้องมี HN ก่อนส่ง (เซิร์ฟเวอร์ตรวจซ้ำ)
      ใบที่ไม่มี HN ห้องยาต้องอ่านเลขจากภาพเอง ซึ่งเป็นจุดที่จ่ายยาผิดคนได้ง่ายที่สุด
      นับรวมไฟล์ที่ยังอ่าน HN ไม่เสร็จด้วย เลขอาจกำลังจะขึ้นเอง จึงยังไม่ให้กดส่ง
    */
    const hnMissing = entries.filter(e => !/^\d{1,9}$/.test(e.hn.trim()));
    const hnPending = entries.some(e => e.reading || e.looking);
    /*
      ผู้ป่วยต้องอยู่ตึกที่เลือก (เซิร์ฟเวอร์ปฏิเสธอยู่แล้ว ตรงนี้แค่บอกก่อนกดส่ง)
      ค้นไม่เจอเลยก็นับด้วย ยกเว้น HIS ล่ม ซึ่งเซิร์ฟเวอร์ยอมให้ส่ง และโหมดส่งซ้ำที่ HN ล็อกไว้กับใบเดิม
    */
    const notInWard = resendOf ? [] : entries.filter(e =>
        /^\d{1,9}$/.test(e.hn.trim()) && !e.reading && !e.looking && !e.hisDown
        && (!e.patient || e.patient.in_ward === false));

    const focusFirstMissing = () => {
        const first = hnMissing[0];
        if (!first) return;
        const el = document.getElementById(`hn-${first.uid}`) as HTMLInputElement | null;
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus({ preventScroll: true });
    };

    /*
      ล้างทั้งหมด: ไฟล์ HN หมายเหตุรายใบ สายยาง และความเร่งด่วน — ถามยืนยันก่อน เพราะ HN ที่กรอก/เลือกไว้จะหายหมด
      หอที่เลือกไว้คงเดิม (เลือกหอใหม่ทุกครั้งที่เปิดหน้าอยู่แล้ว) · โหมดส่งซ้ำยังอยู่ ออกด้วยปุ่ม "ออกจากโหมดนี้" ของมันเอง
    */
    const clearAll = () => {
        modal.confirm({
            title: `ล้างไฟล์ที่แนบทั้งหมด ${entries.length} ไฟล์?`,
            content: 'HN หมายเหตุ และการติ๊กสายยางที่กรอกไว้จะหายด้วย',
            okText: 'ล้างทั้งหมด',
            okButtonProps: { danger: true },
            cancelText: 'ยกเลิก',
            onOk: () => {
                setEntries([]);
                seenUids.current.clear();
                /* โหมดส่งซ้ำ: ค่าของใบเดิม (หมายเหตุ สายยาง ความเร่งด่วน) คงไว้ ล้างแค่ไฟล์ */
                if (!resendLock.current) {
                    setHnNotes({});
                    setTubeHns(new Set());
                    setPriority('routine');
                }
            },
        });
    };

    const send = async () => {
        if (!ward) { message.warning('กรุณาเลือกหอผู้ป่วย'); return; }
        if (entries.length === 0) { message.warning('กรุณาแนบไฟล์ใบสั่งยา'); return; }
        if (hnMissing.length > 0) {
            message.warning(`กรุณาระบุ HN ให้ครบทุกไฟล์ (ยังขาด ${hnMissing.length} ไฟล์)`);
            focusFirstMissing();
            return;
        }
        if (hnPending) { message.info('รอให้อ่าน HN จากไฟล์เสร็จก่อน'); return; }
        if (notInWard.length > 0) {
            message.warning(`มี ${notInWard.length} ไฟล์ที่ HN ไม่ใช่ผู้ป่วยของตึกที่เลือก กรุณาแก้ HN`);
            return;
        }

        setSending(true);
        let done = 0;
        const failed: string[] = [];

        /*
          ส่งทีละใบตามลำดับ ไม่ยิงพร้อมกัน
          เครื่องสแกนในหอต่อผ่าน Wi-Fi การยิงสิบคำขอพร้อมกันพร้อมไฟล์ละไม่กี่ MB
          ทำให้บางคำขอหลุดกลางทาง แล้วจะไม่รู้ว่าใบไหนไม่ถึง
        */
        for (const group of groups) {
            const head = group[0];
            const fd = new FormData();
            fd.append('ward', String(ward));
            if (head.hn.trim()) fd.append('hn', head.hn.trim());
            if (head.patient?.an) fd.append('an', head.patient.an);
            if (head.patient?.ptname) fd.append('patient_name', head.patient.ptname);
            fd.append('hn_source', head.source);
            fd.append('priority', priority);
            const orderNote = (hnNotes[head.hn.trim()] ?? '').trim();
            if (orderNote) fd.append('note', orderNote);
            /* เซิร์ฟเวอร์ตรวจเองว่าใบนี้เป็นของหอนี้และถูกส่งกลับจริง แล้วปิดใบเดิมให้ */
            if (resendOf) fd.append('resend_of', resendOf.rx_order_id);
            const tube = !!head.hn.trim() && tubeHns.has(head.hn.trim());
            if (tube) fd.append('tube_feed', 'true');
            /*
              ประทับตรา "สแกน" (+ "NG Tube" ถ้าให้ยาทางสายยาง) ลงในไฟล์ก่อนส่ง ไฟล์ที่เก็บไว้จึงมีตราอยู่ในตัว
              PDF ยังเป็น PDF (วางตราลงบนเนื้อเดิม) · ภาพเป็น JPEG · ประทับไม่สำเร็จจะส่งไฟล์เดิม (ตัวดูไฟล์วาดตราให้ตอนแสดง)
            */
            const { stampFileForUpload } = await import('../../lib/rxStamp');
            for (const e of group) {
                for (const f of await stampFileForUpload(e.file, tube)) fd.append('files', f);
            }

            try {
                await axios.post('/api/v1/rx/orders', fd, { headers: authHeaders() });
                done += 1;
            } catch (err) {
                const msg = axios.isAxiosError(err)
                    ? (err.response?.data as { message?: string } | undefined)?.message
                    : undefined;
                failed.push(`${head.hn.trim() || head.name}: ${msg ?? 'ส่งไม่สำเร็จ'}`);
            }
        }

        setSending(false);

        if (done > 0) {
            message.success(resendOf
                ? `ส่งฉบับแก้แล้ว · ใบเดิมปิดเรื่องให้อัตโนมัติ`
                : `ส่งใบสั่งยาแล้ว ${done} ใบ`);
        }
        if (failed.length > 0) {
            /* บอกเป็นรายใบว่าอันไหนไม่ถึง ไม่ใช่บอกรวม ๆ ว่าล้มเหลว จะได้รู้ว่าต้องส่งอะไรซ้ำ */
            message.error({ content: `ส่งไม่สำเร็จ ${failed.length} ใบ — ${failed.join(' · ')}`, duration: 0 });
        }

        if (failed.length === 0) {
            setEntries([]); setHnNotes({}); setPriority('routine');
            setTubeHns(new Set());
            seenUids.current.clear();
            setResendOf(null);
            resendLock.current = null;
        }
        fetchOrders(ward);
    };

    /* ตารางให้ antd เรียงเอง ส่วนกระดานต้องเรียงเองให้ตรงกับที่ผู้ใช้เลือกไว้ */
    const boardColumns: BoardColumn<RxOrder>[] = useMemo(() => {
        const sorted = listSort
            ? [...rows].sort((a, b) => (listSort === 'ascend' ? 1 : -1) * byTime(a, b))
            : rows;
        return BOARD_ORDER.map(st => ({
            key: st,
            title: STATUS[st].label,
            tint: BOARD_TINT[st],
            items: sorted.filter(r => r.status === st),
            empty: st === 'rejected' ? 'ไม่มีใบที่ต้องแก้' : undefined,
        }));
    }, [rows, listSort]);

    const columns: ColumnsType<RxOrder> = [
        {
            /* ช่องเดียวที่กดเรียงได้ เรียงแล้วได้ทั้งวันและเวลา เพราะสองอย่างนี้คือค่าเดียวกัน */
            title: 'วันที่', key: 'd', width: 92,
            sorter: byTime,
            sortOrder: listSort,
            sortDirections: ['descend', 'ascend'],
            showSorterTooltip: { title: 'กดเพื่อเรียงตามวันและเวลาที่ส่ง' },
            render: (_, r) => <RxDay value={r.submitted_at} />,
        },
        {
            title: 'เวลาส่ง', dataIndex: 'submitted_at', key: 't', width: 86,
            render: (v: string, r) => (
                <div className="leading-tight">
                    <div className="text-sm font-semibold tabular-nums">{dayjs(v).format('HH:mm')}</div>
                    {r.status === 'prepared' && (
                        <PickupSlotTag from={r.pickup_from} to={r.pickup_to} className="mt-1 text-[11px]! leading-4! px-1!" />
                    )}
                </div>
            ),
        },
        {
            title: 'ผู้ป่วย', key: 'p', width: 210,
            render: (_, r) => (
                <div className="leading-tight">
                    <div className="font-semibold">
                        {r.patient_name || <span className="text-gray-500">ไม่ระบุชื่อ</span>}
                    </div>
                    {(r.tube_feed || r.files_purged || r.moved_from_name) && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                            {r.moved_from_name && <MovedTag order={r} />}
                            {r.tube_feed && <TubeFeedTag compact />}
                            {r.files_purged && <PurgedTag />}
                        </div>
                    )}
                    {/* เตียงอยู่แถวเดียวกับ HN · AN — กลุ่มตัวระบุผู้ป่วยอยู่ด้วยกัน */}
                    <div className="text-xs text-gray-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                        {r.bedno && <BedBadge bed={r.bedno} />}
                        <span>HN {r.hn || '-'}{r.an ? ` · AN ${r.an}` : ''}</span>
                    </div>
                    {/* ห้องยาหรือหอบันทึกว่าโทรปรึกษาแพทย์แล้ว — เห็นข้อความทันที ไม่ต้องเปิดใบ */}
                    <ConsultNote className="mt-1" at={r.consult_at} note={r.consult_note} by={r.consult_by_name} count={r.consult_count} />
                </div>
            ),
        },
        {
            title: 'ด่วน', dataIndex: 'priority', key: 'pr', width: 96, align: 'center',
            /*
              ทุกใบมีจุดสีเสมอ รวมใบปกติ ถ้าแสดงเฉพาะใบด่วน ช่องว่างจะกลายเป็น
              ความหมายที่ต้องตีความว่า "ว่างแปลว่าปกติ หรือข้อมูลหาย"
              ใบปกติไม่ใช้ Tag เพราะป้ายสามสีเรียงกันทั้งคอลัมน์จะแย่งสายตากันเอง
            */
            render: (v: RxOrder['priority']) => v === 'routine'
                ? (
                    <span className="inline-flex items-center justify-center gap-1.5 text-xs">
                        <PriorityDot color={PRIORITY[v].dot} />
                        ปกติ
                    </span>
                )
                : <Tag color={PRIORITY[v].color} className="m-0! font-bold">{PRIORITY[v].short}</Tag>,
        },
        { title: 'ไฟล์', dataIndex: 'file_count', key: 'f', width: 60, align: 'center' },
        {
            title: 'สถานะ', key: 's', width: 230,
            render: (_, r) => {
                const stale = r.status === 'submitted' && r.waiting_seconds > STALE_SECONDS[r.priority];
                return (
                    <div className="leading-tight">
                        <Tag
                            color={STATUS[r.status].color}
                            className="m-0! font-semibold"
                            /* ใบที่ยาพร้อมแล้วคือใบเดียวที่หอต้องลุกไปทำอะไร จึงมีไอคอนกำกับ */
                            icon={r.status === 'prepared' ? <PiPackageBold className="inline mr-1" /> : undefined}
                        >
                            {STATUS[r.status].label}
                        </Tag>                        {r.ack_by_name && r.status !== 'rejected' && (
                            <div className="text-xs text-gray-500 mt-1">รับโดย {r.ack_by_name}</div>
                        )}
                        {r.completed_by_name && (
                            <div className="text-xs text-gray-500">คีย์โดย {r.completed_by_name}</div>
                        )}
                        {r.prepared_by_name && (
                            <div className="text-xs text-gray-500">จัดยาโดย {r.prepared_by_name}</div>
                        )}
                        {r.status === 'prepared' && (
                            <PickupButton size="small" className="mt-1.5" from={r.pickup_from} to={r.pickup_to}
                                loading={pickingUp === r.rx_order_id} onConfirm={() => pickupOrder(r)}
                                confirmTitle={`ยืนยันว่ารับยาของ ${r.patient_name || `HN ${r.hn ?? '-'}`} แล้ว?`}
                                beforeHint="มาก่อนรอบ ให้แจ้งห้องยาเปลี่ยนรอบ" />
                        )}
                        {stale && (
                            <Tooltip title="ห้องยายังไม่กดรับ หากเร่งด่วนให้โทรแจ้งห้องยาโดยตรง">
                                <div className="text-xs text-orange-500 font-semibold mt-1">
                                    <PiWarningBold className="inline mr-1" />
                                    รอมาแล้ว {Math.floor(r.waiting_seconds / 60)} นาที
                                </div>
                            </Tooltip>
                        )}
                    </div>
                );
            },
        },
        {
            title: '', key: 'view', width: 110, align: 'center',
            render: (_, r) => (
                <Button size="small" icon={<PiEyeBold />} onClick={() => openView(r)}>
                    {r.files_purged ? 'ดูใบ' : `ดูไฟล์ (${r.file_count})`}
                </Button>
            ),
        },
        {
            title: 'เหตุผลที่ส่งกลับ', dataIndex: 'reject_reason', key: 'rr',
            render: (v: string | null, r) => v
                ? <span className="text-red-500 text-xs"><RejectReason label={r.reject_category_label} reason={v} />{r.rejected_by_name ? ` (${r.rejected_by_name})` : ''}</span>
                : <span className="text-gray-500">-</span>,
        },
    ];

    const wardOptions = useMemo(
        () => wards.map(w => ({ label: w.ward_name, value: w.ward })), [wards]);

    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <div className="p-4 w-full flex flex-col gap-4">

                <Card
                    size="small"
                    /*
                      หัวการ์ดพื้นทึบสีแบรนด์ ตัวหนังสือขาว (ชุดเดียวกับแถบเมนูด้านบน) · โหมดส่งซ้ำเป็นส้ม ให้รู้ทันทีว่ากำลังส่งฉบับแก้
                      ใส่ค่าสีตรง ๆ ไม่ใช้คลาสสีของ Tailwind เพราะโหมดมืดพลิกชุดสีทั้งหมด พื้นจะกลายเป็นสีอ่อน ตัวหนังสือขาวอ่านไม่ออก
                    */
                    classNames={{
                        header: resendOf
                            ? 'bg-[#c2410c]! border-b-0! rounded-t-lg! text-white!'
                            : 'bg-[#006b5f]! border-b-0! rounded-t-lg! text-white!',
                    }}
                    title={
                        <div className="flex items-center gap-2 text-white">
                            <PiPaperPlaneTiltBold className="text-lg" />
                            <span>{resendOf ? 'ส่งใบสั่งยาอีกครั้ง (ฉบับแก้)' : 'ส่งใบสั่งยาให้ห้องยา'}</span>
                        </div>
                    }
                >
                    {/*
                      แถบนี้ต้องอยู่บนสุดและปิดไม่ได้ เพราะโหมดส่งซ้ำเปลี่ยนความหมายของทั้งฟอร์ม
                      ไฟล์ที่แนบจะถูกผูกกับผู้ป่วยคนเดิมโดยไม่ถามอีก ถ้าคนกดไม่รู้ว่าอยู่โหมดนี้
                      แล้วลากใบของคนอื่นมาวาง ใบนั้นจะถูกส่งในชื่อผู้ป่วยคนเดิมทันที
                    */}
                    {resendOf && (
                        <Alert
                            className="mb-3"
                            type="warning"
                            showIcon
                            title={`กำลังส่งฉบับแก้ของใบที่ห้องยาส่งกลับ · ${resendOf.patient_name ?? 'ไม่ระบุชื่อ'} HN ${resendOf.hn ?? '-'}`}
                            description={
                                <div className="leading-snug">
                                    <div>
                                        เหตุผลที่ถูกส่งกลับ:{' '}
                                        <span className="text-red-500 font-semibold">
                                            <RejectReason label={resendOf.reject_category_label} reason={resendOf.reject_reason} />
                                        </span>
                                        {resendOf.rejected_by_name ? ` (${resendOf.rejected_by_name})` : ''}
                                    </div>
                                    <div className="text-xs text-gray-500 mt-1">
                                        ไฟล์ที่แนบใหม่จะถูกผูกกับผู้ป่วยคนนี้ให้เอง · ส่งสำเร็จแล้วใบเดิมจะปิดเรื่องอัตโนมัติ
                                    </div>
                                </div>
                            }
                            action={
                                <Button size="small" onClick={cancelResend}>
                                    ออกจากโหมดนี้
                                </Button>
                            }
                        />
                    )}
                    {/*
                      ซ้าย = แผงกรอก (กว้างคงที่ ติดอยู่ตอนเลื่อน) · ขวา = ไฟล์ที่แนบ (ยืดตามจำนวนไฟล์)
                      เดิมแบ่งครึ่ง-ครึ่ง แนบหลายไฟล์แล้วฝั่งขวายาวลง ฝั่งซ้ายเหลือที่ว่างโล่ง
                      ตอนนี้ทุกอย่างที่ต้องกรอกรวมอยู่ซ้ายและติดตามจอ รายการไฟล์ใช้พื้นที่ขวาเต็มที่ (จอกว้างเรียง 2 คอลัมน์)
                    */}
                    <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)] gap-4 items-start">
                        <div className="flex flex-col gap-3 lg:sticky lg:top-4">
                            {/*
                              หอผู้ป่วยอยู่ในฟอร์ม ไม่ใช่ตัวกรองของหน้า
                              เพราะค่านี้ถูกบันทึกติดไปกับใบสั่งยา ไม่ใช่แค่ใช้กรองสิ่งที่เห็น
                              คนส่งต้องเห็นว่ากำลังส่งในนามหอไหนขณะที่กดส่ง ไม่ใช่ตั้งไว้ที่อื่นแล้วลืม
                            */}
                            <div>
                                <Text className="text-xs text-gray-500 block mb-1">
                                    หอผู้ป่วยที่ส่ง <span className="text-red-500">*</span>
                                </Text>
                                <Select
                                    placeholder="เลือกหอผู้ป่วย"
                                    options={wardOptions}
                                    value={ward}
                                    onChange={pickWard}
                                    showSearch
                                    optionFilterProp="label"
                                    className="w-full"
                                    status={ward ? undefined : 'warning'}
                                />
                                {!ward && (
                                    <div className="text-xs text-orange-500 mt-1">
                                        ต้องเลือกหอก่อนจึงจะส่งได้ · เลือกใหม่ทุกครั้งที่เปิดหน้านี้ เพื่อให้แน่ใจว่าส่งในนามหอที่ถูกต้อง
                                    </div>
                                )}
                                {isChemo && (
                                    <div className="text-xs mt-1.5 rounded border border-purple-300 bg-purple-50 px-2 py-1.5">
                                        <b>งานเคมีบำบัด</b> ส่งได้ทั้งผู้ป่วยนอกที่ลงทะเบียนวันนี้ที่แผนกเคมีบำบัด
                                        และผู้ป่วยในที่นอนอยู่หอใดก็ได้ · ห้องยาจะเห็นป้าย &quot;เคมีบำบัด&quot; ที่ใบ
                                    </div>
                                )}
                            </div>

                            {/* ความเร่งด่วนอยู่ถัดจากหอ: สองอย่างที่ต้องเลือกทุกครั้งอยู่ติดกัน */}
                            <div>
                                <Text className="text-xs text-gray-500 block mb-1">ความเร่งด่วน</Text>
                                <PrioritySelect value={priority} onChange={setPriority} />
                                {priority === 'discharge' && (
                                    <div className="text-xs text-orange-500 mt-1">
                                        ห้องยาจะเห็นว่ามีผู้ป่วยรออยู่ และจะขึ้นเตือนเมื่อค้างเกิน 10 นาที
                                    </div>
                                )}
                            </div>

                            <Alert
                                type="info"
                                showIcon
                                className="text-xs!"
                                title="HN ระบุทีละไฟล์"
                                description="แนบไฟล์แล้วระบบจะอ่าน HN ของแต่ละไฟล์ให้ · ไฟล์ที่ HN เดียวกันจะถูกรวมเป็นใบเดียว"
                            />

                            {/* คำเตือนอยู่ในแผงที่ต้องกรอก ไม่พาดเต็มความกว้างใต้ทุกอย่าง (เคยถูกข้ามไปทุกครั้ง) */}
                            <Alert
                                type="warning"
                                showIcon
                                className="text-xs!"
                                title="สแกนหนึ่งผู้ป่วยต่อหนึ่งใบ"
                                description="หลายคนรวมไฟล์เดียว ห้องยาจะเห็นข้อมูลผู้ป่วยรายอื่น และตรวจย้อนหลังไม่ได้ · ตั้งเครื่องสแกน 300 dpi ขาวดำ"
                            />

                            {/* ปุ่มส่งอยู่ในแผงซ้าย (ติดจอตอนเลื่อน) ใต้คำเตือนการสแกน ไม่พาดเต็มความกว้างใต้รายการไฟล์ */}
                            {/* สรุปว่าจะกลายเป็นกี่ใบ ก่อนกด ไม่ใช่รู้ตอนส่งไปแล้ว */}
                            {entries.length > 0 && (
                                <div className="text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="font-semibold">
                                        จะสร้าง {groups.length} ใบ จาก {entries.length} ไฟล์
                                    </span>
                                    {groups.filter(g => g.length > 1).map(g => (
                                        <Tag key={g[0].uid} className="m-0!">
                                            {g[0].hn} รวม {g.length} ไฟล์
                                        </Tag>
                                    ))}
                                    {(() => {
                                        const n = groups.filter(g => g[0].hn.trim() && tubeHns.has(g[0].hn.trim())).length;
                                        return n > 0 && (
                                            <span className="text-xs text-gray-500">
                                                <TubeFeedTag compact /> {n} ใบ
                                            </span>
                                        );
                                    })()}
                                    {hnMissing.length > 0 && (
                                        <button type="button" onClick={focusFirstMissing}
                                            className="text-red-500 text-xs underline underline-offset-2">
                                            ยังไม่ระบุ HN {hnMissing.length} ไฟล์ · ต้องใส่ HN ทุกไฟล์ก่อนส่ง
                                        </button>
                                    )}
                                </div>
                            )}

                            <Button
                                type="primary" size="large" icon={<PiPaperPlaneTiltBold />}
                                onClick={send} loading={sending}
                                disabled={!ward || entries.length === 0 || hnMissing.length > 0 || hnPending || notInWard.length > 0}
                                className="w-full"
                            >
                                {hnPending
                                    ? 'กำลังอ่าน HN จากไฟล์…'
                                    : hnMissing.length > 0
                                        ? `ระบุ HN ให้ครบก่อนส่ง (ขาด ${hnMissing.length} ไฟล์)`
                                        : notInWard.length > 0
                                            ? `HN ไม่ใช่ผู้ป่วยที่${isChemo ? 'งานเคมีบำบัด' : 'ตึกนี้'}ส่งได้ ${notInWard.length} ไฟล์ — แก้ก่อนส่ง`
                                        : `ส่งให้ห้องยา${entries.length > 0 ? ` (${groups.length} ใบ)` : ''}`}
                            </Button>
                            {/* ล้างไฟล์ที่แนบ HN หมายเหตุ สายยาง และความเร่งด่วน กลับเป็นค่าเริ่มต้น (หอที่เลือกไว้คงเดิม) */}
                            <Button
                                icon={<PiTrashBold />}
                                onClick={clearAll}
                                disabled={sending || entries.length === 0}
                                className="w-full"
                            >
                                ล้างทั้งหมด
                            </Button>
                        </div>

                        <div className="flex flex-col gap-3">
                            <Upload.Dragger
                                multiple
                                /*
                                  ให้ antd ลืมไฟล์ทันทีที่รับมา แล้วเราถือรายการเอง
                                  เพราะ PDF หนึ่งไฟล์อาจกลายเป็นหลายรายการ ซึ่งไม่ตรงกับรายการของ antd
                                */
                                fileList={[]}
                                showUploadList={false}
                                /* คืน false เพื่อไม่ให้ antd ยิงอัปโหลดเอง เราส่งพร้อมข้อมูลอื่นทีเดียวตอนกดส่ง */
                                beforeUpload={() => false}
                                onChange={info => { void onFiles(info.fileList); }}
                                accept=".pdf,.jpg,.jpeg,.png"
                                /*
                                  ต้องเลือกหอก่อน: การอ่าน HN ใช้หอตรวจว่าผู้ป่วยนอนอยู่ที่นี่ และเติม HN ให้อัตโนมัติเฉพาะคนในหอ
                                  แนบก่อนเลือกหอ ผลอ่านจะไม่มีใคร "นอนหอนี้" แล้วต้องแนบใหม่
                                */
                                disabled={!ward}
                            >
                                {/* มีไฟล์แล้ว ย่อช่องวางเหลือบรรทัดเดียว รายการไฟล์ขึ้นมาใกล้ ๆ */}
                                {entries.length > 0 ? (
                                    <p className="font-semibold text-sm m-0! flex items-center justify-center gap-2">
                                        <PiUploadSimpleBold className="text-lg text-[#006b5f]" />
                                        แนบไฟล์เพิ่ม · ลากมาวางหรือคลิก
                                        <span className="text-xs font-normal text-gray-500">(สูงสุด 10 ไฟล์ ไฟล์ละไม่เกิน 20 MB)</span>
                                    </p>
                                ) : (<>
                                    <p className={`text-3xl ${ward ? 'text-[#006b5f]' : 'text-gray-300'}`}><PiUploadSimpleBold className="inline" /></p>
                                    <p className="font-semibold">{ward ? 'ลากไฟล์มาวาง หรือคลิกเพื่อเลือก' : 'เลือกหอผู้ป่วยก่อน จึงจะแนบไฟล์ได้'}</p>
                                    <p className="text-xs text-gray-500">PDF / JPG / PNG ไม่เกิน 20 MB ต่อไฟล์ สูงสุด 10 ไฟล์</p>
                                </>)}
                            </Upload.Dragger>

                            {/*
                              หนึ่งแถวต่อหนึ่งไฟล์ ภาพอยู่ติดกับช่อง HN ของมันเอง
                              คนกรอกจะได้เทียบภาพกับเลขในแถวเดียวกัน ไม่ต้องจำว่าไฟล์ที่สามคือใบของใคร

                              เลขที่อ่านได้เป็น "ข้อเสนอ" ระบบไม่เติมให้เอง
                              คนที่ถือกระดาษต้นฉบับอยู่ในมือเป็นคนเดียวที่ยืนยันได้ว่าตรงกัน
                            */}
                            {entries.length > 0 && (
                                <div className="flex flex-col gap-2">
                                    <Text className="text-xs text-gray-500">
                                        ไฟล์ที่จะส่ง {entries.length} ไฟล์ · กดที่ภาพเพื่อดูเต็มจอ
                                    </Text>

                                    <div className="grid grid-cols-1 2xl:grid-cols-2 gap-2 items-start">
                                    <Image.PreviewGroup>
                                        {entries.map((e, i) => (
                                            <div
                                                key={e.uid}
                                                className="flex gap-3 p-2 rounded-lg border border-gray-200"
                                            >
                                                <div className="relative w-16 shrink-0">
                                                    <div className="aspect-3/4 rounded overflow-hidden border
                                                        border-gray-200 bg-white grid place-items-center">
                                                        {e.thumb ? (
                                                            <Image
                                                                src={e.thumb}
                                                                alt={e.name}
                                                                className="object-cover w-full h-full"
                                                                rootClassName="w-full h-full"
                                                            />
                                                        ) : <Spin size="small" />}
                                                    </div>
                                                    <div className="absolute top-0.5 left-0.5 bg-black/60 text-white
                                                        text-[10px] px-1 rounded">
                                                        {i + 1}
                                                    </div>
                                                    {/^.+\.pdf$/i.test(e.name) && (
                                                        <div className="absolute top-0.5 right-0.5 text-white bg-black/60 rounded p-0.5">
                                                            <PiFilePdfBold size={10} />
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs text-gray-500 truncate flex-1">
                                                            {e.name}
                                                        </span>
                                                        {e.pages && e.pages > 1 && (
                                                            <Tag className="m-0! text-[11px]!">
                                                                หน้า {e.page}/{e.pages}
                                                            </Tag>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => removeEntry(e.uid)}
                                                            className="text-gray-500 hover:text-red-500 transition-colors"
                                                            aria-label={`เอา ${e.name} ออก`}
                                                        >
                                                            <PiTrashBold size={14} />
                                                        </button>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        <Input
                                                            id={`hn-${e.uid}`}
                                                            size="small"
                                                            value={e.hn}
                                                            /* HN เป็นตัวเลขล้วนไม่เกิน 9 หลัก ตัดอย่างอื่นทิ้งตั้งแต่พิมพ์ */
                                                            onChange={ev => patchEntry(e.uid, {
                                                                hn: ev.target.value.replace(/\D/g, '').slice(0, 9), source: 'manual', patient: null,
                                                            })}
                                                            onClick={() => { if (!e.reading) openPicker(e.uid); }}
                                                            onBlur={ev => { if (!picking.current) void lookupFor(e.uid, ev.target.value); }}
                                                            onPressEnter={ev => lookupFor(e.uid, (ev.target as HTMLInputElement).value)}
                                                            placeholder={e.reading ? 'กำลังอ่าน…' : 'เลือก / พิมพ์ HN'}
                                                            title="คลิกเพื่อเลือกผู้ป่วยในหอ หรือพิมพ์ HN (ตัวเลขไม่เกิน 9 หลัก)"
                                                            inputMode="numeric"
                                                            maxLength={9}
                                                            /* กว้างพอดีเลข 9 หลัก + ปุ่มล้าง ไม่ยืดกินที่ชื่อผู้ป่วย */
                                                            className="w-34! shrink-0 tabular-nums"
                                                            status={e.hn.trim() || e.reading ? undefined : 'error'}
                                                            allowClear
                                                        />
                                                        {e.looking && <Spin size="small" />}
                                                        {e.patient && (() => {
                                                            /*
                                                              คนที่ไม่ได้นอนอยู่ ชื่อเป็นสีส้ม ไม่ใช่สีเขียวแบบ "ยืนยันแล้ว"
                                                              ชื่อที่ขึ้นมาเป็นคนจริงเสมอ สีเขียวจะทำให้เชื่อว่าถูกคนทั้งที่อาจเป็นเลขหลง
                                                            */
                                                            const tag = admissionTag(e.patient.admission,
                                                                e.patient.ward_name ?? null, e.patient.discharged_at ?? null);
                                                            const doubt = e.patient.admission === 'none';
                                                            return (
                                                                <span className="flex items-center gap-1.5 min-w-0">
                                                                    {e.patient.bedno && (e.source === 'manual' || e.patient.in_ward !== false) && (
                                                                        <BedBadge bed={e.patient.bedno} />
                                                                    )}
                                                                    <span className={`text-xs font-semibold truncate
                                                                        ${doubt ? 'text-orange-600' : 'text-emerald-600'}`}>
                                                                        {e.patient.ptname
                                                                            || (e.source !== 'manual' && e.patient.in_ward === false
                                                                                ? 'ไม่แสดงชื่อ (ไม่ได้นอนหอนี้)' : 'ไม่มีชื่อในทะเบียน')}
                                                                        {e.patient.an && (e.source === 'manual' || e.patient.in_ward !== false)
                                                                            ? ` · AN ${e.patient.an}` : ''}
                                                                    </span>
                                                                    {tag && (
                                                                        <Tag color={tag.color} className="m-0! text-[11px]! shrink-0">
                                                                            {tag.text}
                                                                        </Tag>
                                                                    )}
                                                                </span>
                                                            );
                                                        })()}
                                                        {notInWard.includes(e) && (
                                                            <Tag color="red" className="m-0! text-[11px]! shrink-0">
                                                                {e.patient ? 'ไม่ได้นอนตึกนี้ ส่งไม่ได้' : 'ไม่พบ HN นี้ ส่งไม่ได้'}
                                                            </Tag>
                                                        )}
                                                        {e.hn.trim() && e.source !== 'manual' && (
                                                            <Tag color="blue" className="m-0! text-[11px]!">
                                                                {SOURCE_LABEL[e.source as HnSource]}
                                                            </Tag>
                                                        )}
                                                    </div>

                                                    {/*
                                                      ขึ้นหลังจากได้ชื่อผู้ป่วยแล้วเท่านั้น
                                                      ก่อนหน้านั้นยังไม่รู้ว่าเป็นใคร ติ๊กไปก็ไม่รู้ว่าติ๊กให้คนไหน
                                                    */}
                                                    {e.patient && e.hn.trim() && (
                                                        <Checkbox
                                                            checked={tubeHns.has(e.hn.trim())}
                                                            onChange={ev => toggleTube(e.hn.trim(), ev.target.checked)}
                                                            className="text-xs! self-start"
                                                        >
                                                            ผู้ป่วยได้รับอาหารทางสายยาง (NG-Tube)
                                                        </Checkbox>
                                                    )}

                                                    {/* หมายเหตุถึงห้องยา เฉพาะใบของผู้ป่วยคนนี้ (ไฟล์อื่นที่ HN เดียวกันใช้ช่องเดียวกัน) */}
                                                    {e.patient && e.hn.trim() && (
                                                        <Input
                                                            size="small"
                                                            allowClear
                                                            maxLength={300}
                                                            prefix={<PiNotePencilBold className="text-[#006b5f]" />}
                                                            value={hnNotes[e.hn.trim()] ?? ''}
                                                            onChange={ev => setHnNote(e.hn.trim(), ev.target.value)}
                                                            placeholder="หมายเหตุถึงห้องยา (เฉพาะใบนี้ ไม่บังคับ) เช่น ขอด่วน รอกลับบ้าน"
                                                            className="text-xs! max-w-md"
                                                        />
                                                    )}

                                                    {e.reading && (
                                                        <span className="text-xs text-gray-500">
                                                            <Spin size="small" /> กำลังอ่าน HN จากไฟล์นี้...
                                                        </span>
                                                    )}

                                                    {/* เลขที่อ่านได้ กดเลือกได้ทีละเลข ไม่กดก็พิมพ์เองได้ */}
                                                    {!e.reading && e.autoHn && e.hn === e.autoHn && (
                                                        <span className="text-[11px] text-emerald-700 font-semibold">
                                                            เติม HN ให้อัตโนมัติ (ตรงกับผู้ป่วยในตึกนี้) · ดูชื่อให้ตรงกับใบก่อนส่ง
                                                        </span>
                                                    )}

                                                    {!e.reading && e.matches.length > 0 && (
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="text-[11px] text-gray-500 shrink-0">
                                                                {e.matches.length === 1 ? 'อ่านได้:' : `อ่านได้ ${e.matches.length} เลข เลือกเอง:`}
                                                            </span>
                                                            {e.matches.map(m => (
                                                                <button
                                                                    key={m.hn}
                                                                    type="button"
                                                                    onClick={() => acceptHn(e.uid, m)}
                                                                    className={`text-xs px-2 py-1 rounded border transition-colors
                                                                        ${e.hn === m.hn
                                                                            ? 'border-[#006b5f] bg-[#006b5f]/10 text-[#006b5f] font-semibold'
                                                                            : 'border-gray-300 hover:border-[#006b5f]'}
                                                                        ${m.admission === 'none' && e.hn !== m.hn ? 'opacity-70 border-dashed' : ''}`}
                                                                >
                                                                    <span className="tabular-nums">{m.hn}</span>
                                                                    {/* ไม่ได้นอนหอนี้ ไม่แสดงชื่อ (เซิร์ฟเวอร์ไม่ส่งชื่อมาด้วย) */}
                                                                    {m.in_ward && m.bedno && <BedBadge bed={m.bedno} className="ml-1.5" />}
                                                                    {m.in_ward ? (
                                                                        <span className="ml-1.5 opacity-80">
                                                                            {m.ptname || 'ไม่มีชื่อในทะเบียน'}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="ml-1.5 text-gray-400">ไม่แสดงชื่อ</span>
                                                                    )}
                                                                    {(() => {
                                                                        const tag = admissionTag(m.admission, m.ward_name, m.discharged_at);
                                                                        return tag && (
                                                                            <Tag color={tag.color} className="m-0! ml-1.5! text-[10px]! leading-4! px-1!">
                                                                                {tag.text}
                                                                            </Tag>
                                                                        );
                                                                    })()}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {!e.reading && e.matches.length === 0 && e.readNote && (
                                                        <span className="text-[11px] text-orange-500">{e.readNote}</span>
                                                    )}

                                                    {e.hisDown && (
                                                        <span className="text-[11px] text-orange-500">
                                                            ค้นชื่อจาก HIS ไม่ได้ตอนนี้ — ยังส่งได้ ตรวจ HN ให้ตรงกับใบก่อนส่ง
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </Image.PreviewGroup>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                </Card>

                <Card
                    size="small"
                    /* หัวการ์ดพื้นทึบสีแบรนด์ ตัวหนังสือขาว เหมือนการ์ดส่งใบด้านบน (ค่าสีตรง ๆ ด้วยเหตุผลเดียวกัน) */
                    classNames={{ header: 'bg-[#006b5f]! border-b-0! rounded-t-lg! text-white!' }}
                    title={
                        <div className="flex items-center gap-2 text-white">
                            <PiPackageBold className="text-lg" />
                            <span>ใบที่ส่ง{listIsToday ? 'วันนี้' : 'ย้อนหลัง'}</span>
                            {ward && <Tag className="m-0!">{wards.find(w => w.ward === ward)?.ward_name}</Tag>}
                            <span className="text-white/80 font-normal">({rows.length})</span>
                        </div>
                    }
                    extra={
                        <div className="flex items-center gap-2">
                            <Tooltip title={connected
                                ? 'ต่อกับเซิร์ฟเวอร์อยู่ สถานะจากห้องยาจะขึ้นเองทันที'
                                : 'สายหลุด กำลังถามเซิร์ฟเวอร์เป็นระยะแทน และต่อใหม่ให้อัตโนมัติ'}>
                                {/* ไอคอนกับคำอยู่แถวเดียวกันเสมอ (ไม่ตัดบรรทัดเมื่อหัวการ์ดแคบ) */}
                                <Tag color={connected ? 'green' : 'orange'}
                                    icon={connected ? <PiBroadcastBold /> : <PiPlugsBold />}
                                    className="m-0! inline-flex! items-center gap-1 whitespace-nowrap shrink-0">
                                    {connected ? 'สด' : 'สายหลุด'}
                                </Tag>
                            </Tooltip>
                            <Button size="small" icon={<PiArrowsClockwiseBold />}
                                onClick={() => fetchOrders(ward)} loading={loading} disabled={!ward}>
                                รีเฟรช
                            </Button>
                        </div>
                    }
                >
                    {/* ตัวกรองเรียงตามลำดับที่คนคิด: วันไหน แล้วช่วงไหนของวัน แล้วค่อยตามหาเป็นรายคน */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-500 shrink-0">วันที่</span>
                            <DatePicker
                                value={listDate}
                                onChange={d => { if (d) setListDate(d); }}
                                format="DD/MM/BBBB"
                                allowClear={false}
                                /* วันข้างหน้ายังไม่มีใบ เลือกไปก็ได้ตารางว่างเสมอ */
                                maxDate={dayjs()}
                                size="small"
                            />
                            <Button size="small" onClick={() => setListDate(d => d.subtract(1, 'day'))}>
                                ก่อนหน้า
                            </Button>
                            <Button size="small" onClick={() => setListDate(d => d.add(1, 'day'))} disabled={listIsToday}>
                                ถัดไป
                            </Button>
                            <Button size="small" type="link" onClick={() => setListDate(dayjs())} disabled={listIsToday}>
                                วันนี้
                            </Button>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-500 shrink-0">ช่วงเวลา</span>
                            <Segmented
                                size="small"
                                value={listShift}
                                onChange={v => setListShift(v as ShiftKey)}
                                options={Object.keys(SHIFTS)}
                            />
                            {listShift === 'กำหนดเอง' && (
                                <TimePicker.RangePicker
                                    size="small"
                                    format="HH:mm"
                                    minuteStep={15}
                                    value={listCustom}
                                    onChange={v => setListCustom(v && v[0] && v[1] ? [v[0], v[1]] : null)}
                                    placeholder={['ตั้งแต่', 'ถึง']}
                                />
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-500 shrink-0">ค้นหา</span>
                            <Input.Search
                                size="small"
                                value={listHnInput}
                                onChange={e => {
                                    setListHnInput(e.target.value);
                                    /* ล้างช่องแล้วกลับไปดูตามวัน/เวรทันที ไม่ต้องกดค้นซ้ำ */
                                    if (!e.target.value.trim()) searchListHn('');
                                }}
                                onSearch={v => searchListHn(v.replace(/\D/g, ''))}
                                allowClear
                                placeholder="HN เช่น 635972"
                                enterButton={<PiMagnifyingGlassBold />}
                                className="w-44"
                                inputMode="numeric"
                            />
                        </div>

                        {/* โหมดแสดงผล จำไว้ที่เครื่อง เหมือนหอที่เลือกไว้ */}
                        <Segmented
                            size="small"
                            value={listView}
                            onChange={v => {
                                const next = v as typeof listView;
                                setListView(next);
                            }}
                            options={[
                                { value: 'table', label: <span className="px-1 inline-flex items-center gap-1"><PiRowsBold /> ตาราง</span> },
                                { value: 'board', label: <span className="px-1 inline-flex items-center gap-1"><PiSquaresFourBold /> กระดาน</span> },
                            ]}
                        />

                        {/* ค้นอยู่ = ตารางไม่ใช่ของวันที่เลือกแล้ว ต้องบอก ไม่ปล่อยให้สงสัยว่าใบเก่าโผล่มาได้ยังไง */}
                        {listHn && (
                            <Tag color="blue" className="m-0! flex items-center gap-2">
                                ค้น HN {listHn} ทุกวันในหอนี้ · พบ {rows.length} ใบ
                                <Button size="small" type="link" className="p-0! h-auto!"
                                    onClick={() => { searchListHn(''); setListHnInput(''); }}>
                                    ล้าง
                                </Button>
                            </Tag>
                        )}
                    </div>

                    {rows.some(r => r.files_purged) && (
                        <div className="mb-3">
                            <PurgedNotice days={retention} count={rows.filter(r => r.files_purged).length} />
                        </div>
                    )}

                    {listView === 'board' ? (
                        <RxBoard
                            columns={boardColumns}
                            cardKey={r => r.rx_order_id}
                            height="calc(100vh - 420px)"
                            renderCard={r => {
                                const stale = r.status === 'submitted'
                                    && r.waiting_seconds > STALE_SECONDS[r.priority];
                                return (
                                    <BoardCard accent={PRIORITY[r.priority].dot} onClick={() => openView(r)}>
                                        <div className="flex items-center gap-1.5 text-xs">
                                            {r.priority === 'routine' ? (
                                                <span className="inline-flex items-center gap-1.5 text-gray-500">
                                                    <PriorityDot color={PRIORITY[r.priority].dot} />
                                                    ปกติ
                                                </span>
                                            ) : (
                                                <Tag color={PRIORITY[r.priority].color} className="m-0! text-[11px] font-bold">
                                                    {PRIORITY[r.priority].short}
                                                </Tag>
                                            )}
                                            <span className="ml-auto flex flex-col items-end gap-0.5">
                                                <span className="tabular-nums text-gray-500">{dayjs(r.submitted_at).format('D MMM HH:mm')}</span>
                                                {/* รอบรับยาที่ห้องยากำหนด อยู่ใต้เวลาส่ง */}
                                                {r.status === 'prepared' && (
                                                    <PickupSlotTag from={r.pickup_from} to={r.pickup_to} className="text-[11px]! leading-4! px-1!" />
                                                )}
                                            </span>
                                        </div>

                                        <div className="font-semibold mt-1 leading-tight flex items-start gap-1">
                                            <span className="min-w-0">
                                                {r.patient_name || <span className="text-gray-500 font-normal">ไม่ระบุชื่อ</span>}
                                            </span>
                                        </div>
                                        {r.moved_from_name && <div className="mt-1"><MovedTag order={r} /></div>}
                                        {r.tube_feed && <TubeFeedTag compact className="mt-1" />}
                                        {/* เตียงอยู่แถวเดียวกับ HN · AN */}
                                        <div className="text-xs text-gray-500 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                            {r.bedno && <BedBadge bed={r.bedno} />}
                                            <span>HN {r.hn || '-'}{r.an ? ` · AN ${r.an}` : ''}</span>
                                        </div>
                                        <ConsultNote className="mt-1.5" at={r.consult_at} note={r.consult_note} by={r.consult_by_name} count={r.consult_count} />

                                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                            {r.files_purged
                                                ? <PurgedTag />
                                                : <Tag className="m-0! text-[11px]">{r.file_count} ไฟล์</Tag>}
                                            {/* ใบเก่าก่อนมีรอบรับยา ยังติดป้ายแบบเดิม */}
                                            {r.status === 'prepared' && !r.pickup_from && (
                                                <Tag color="green" className="m-0! text-[11px]">
                                                    <PiPackageBold className="inline mr-1" />ไปรับได้
                                                </Tag>
                                            )}
                                        </div>
                                        {r.status === 'prepared' && (
                                            <PickupButton size="small" block className="mt-1.5" from={r.pickup_from} to={r.pickup_to}
                                                loading={pickingUp === r.rx_order_id} onConfirm={() => pickupOrder(r)}
                                                confirmTitle={`ยืนยันว่ารับยาของ ${r.patient_name || `HN ${r.hn ?? '-'}`} แล้ว?`}
                                                beforeHint="มาก่อนรอบ ให้แจ้งห้องยาเปลี่ยนรอบ" />
                                        )}

                                        {/* ใบที่ห้องยายังไม่รับและรอนานผิดปกติ คือใบที่หอต้องโทรตาม */}
                                        {stale && (
                                            <div className="text-xs text-orange-500 font-semibold mt-1.5">
                                                <PiWarningBold className="inline mr-0.5" />
                                                ห้องยายังไม่รับ · รอ {Math.floor(r.waiting_seconds / 60)} นาที
                                            </div>
                                        )}

                                        {r.status === 'rejected' && r.reject_reason && (
                                            <div className="text-xs text-red-500 mt-1.5 line-clamp-2">
                                                <RejectReason label={r.reject_category_label} reason={r.reject_reason} />
                                            </div>
                                        )}
                                    </BoardCard>
                                );
                            }}
                        />
                    ) : (
                    <Table
                        rowKey="rx_order_id"
                        columns={columns}
                        dataSource={rows}
                        {...tableLoading(loading, rows, (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={!ward
                                    ? 'เลือกหอผู้ป่วยด้านบนเพื่อดูใบที่ส่งไปแล้ว'
                                    : listIsToday && listShift === 'ทั้งวัน'
                                        ? 'วันนี้หอนี้ยังไม่ได้ส่งใบสั่งยา'
                                        : 'ช่วงเวลาที่เลือกไม่มีใบสั่งยาของหอนี้'} />
                        ))}
                        size="small"
                        bordered
                        pagination={false}
                        scroll={{ x: 'max-content' }}
                        onChange={(_p, _f, sorter) => {
                            setListSort(Array.isArray(sorter) ? null : sorter.order ?? null);
                        }}
                        rowClassName={r => r.status === 'rejected'
                            ? 'bg-red-50 dark:bg-[#2a1215]'
                            /* ยาพร้อมแล้ว = มีของรออยู่ที่ห้องยา ต้องเห็นจากหางตาโดยไม่ต้องอ่านทีละแถว
                               ใบที่รับมาแล้วหรือปิดแล้วไม่ย้อมสี จะได้เหลือสีไว้ให้ใบที่ยังต้องทำ */
                            : r.status === 'prepared' ? 'bg-green-50 dark:bg-[#162312]' : ''}
                    />
                    )}
                </Card>
            </div>

            <RxWardPatientPicker
                open={!!pickFor}
                ward={ward}
                wardName={wards.find(w => w.ward === ward)?.ward_name}
                thumb={entries.find(x => x.uid === pickFor)?.thumb || undefined}
                onPick={pickPatient}
                onClose={closePicker}
            />

            <Modal
                open={!!viewing}
                onCancel={() => setViewing(null)}
                footer={null}
                width="92%"
                /* กลางจอ ไม่ใช่ชิดบนตามค่าเริ่มต้นของ antd */
                centered
                destroyOnHidden
                styles={{ body: { height: 'calc(100vh - 170px)', padding: 0 } }}
                title={viewing && (
                    <div className="flex flex-wrap items-center gap-2 pr-8">
                        {viewing.priority !== 'routine' && (
                            <Tag color={PRIORITY[viewing.priority].color} className="m-0! font-bold">
                                {PRIORITY[viewing.priority].short}
                            </Tag>
                        )}
                        {viewing.tube_feed && <TubeFeedTag />}
                        {(() => {
                            /* รายละเอียดดึงจาก /orders/:id ซึ่งไม่มีเตียง ใช้เตียงจากแถวในรายการแทน */
                            const bed = viewing.bedno ?? rows.find(x => x.rx_order_id === viewing.rx_order_id)?.bedno;
                            return bed ? <BedBadge bed={bed} /> : null;
                        })()}
                        <span className="font-semibold">{viewing.patient_name || 'ไม่ระบุชื่อ'}</span>
                        <span className="text-xs text-gray-500">
                            HN {viewing.hn || '-'}{viewing.an ? ` · AN ${viewing.an}` : ''}
                        </span>
                        <Tag color={STATUS[viewing.status].color} className="m-0!">
                            {STATUS[viewing.status].label}
                        </Tag>
                    </div>
                )}
            >
                {viewing && (
                    <div className="flex h-full">
                        <RxFileViewer
                            orderId={viewing.rx_order_id}
                            files={viewFiles}
                            retentionDays={retention}
                            tubeFeed={!!viewing.tube_feed}
                            className="flex-1 min-w-0"
                        />

                        <div className="w-72 shrink-0 border-l border-gray-200
                            p-3 flex flex-col gap-3 overflow-auto">
                            <div>
                                <Text className="text-xs text-gray-500">ส่งเมื่อ</Text>
                                <div className="text-sm">
                                    {dayjs(viewing.submitted_at).format('D MMM BBBB HH:mm')} น.
                                </div>
                                <div className="text-xs text-gray-500">โดย {viewing.submitted_by_name}</div>
                            </div>

                            {viewing.note && (
                                <div>
                                    <Text className="text-xs text-gray-500">หมายเหตุถึงห้องยา</Text>
                                    <div className="text-sm">{viewing.note}</div>
                                </div>
                            )}

                            {/*
                              หอกดปิดเรื่องได้เอง เพราะหอเป็นคนรู้ว่าแก้แล้วส่งใบใหม่ไปหรือยัง
                              ใบเดิมไม่ได้ถูกลบ แค่ออกจากคิว ยังค้นด้วย HN เจอ
                            */}
                            {viewing.status === 'prepared' && (
                                <div className="flex flex-col gap-2">
                                    {viewing.pickup_from && (
                                        <PickupSlotTag from={viewing.pickup_from} to={viewing.pickup_to} className="justify-center py-1" />
                                    )}
                                    <PickupButton block size="large" from={viewing.pickup_from} to={viewing.pickup_to}
                                        loading={pickingUp === viewing.rx_order_id} onConfirm={() => pickupOrder(viewing)}
                                        beforeHint="มาก่อนรอบ ให้แจ้งห้องยาเปลี่ยนรอบ" />
                                </div>
                            )}

                            {viewing.status === 'rejected' && (
                                <div className="flex flex-col gap-2">
                                    {/*
                                      ตีกลับเพราะเลือกประเภทผิด: แก้ประเภทแล้วส่งใหม่ด้วยไฟล์เดิม ไม่ต้องสแกน
                                      กลุ่ม wrong_type เปิดฟอร์มไว้ให้เลย · กลุ่มอื่นยังกดเปิดได้ (เช่น เภสัชเลือกกลุ่มอื่นแต่พิมพ์ว่าประเภทผิด)
                                    */}
                                    {!viewing.files_purged && (
                                        <ResubmitTypePanel
                                            key={viewing.rx_order_id}
                                            order={viewing}
                                            onDone={() => { setViewing(null); fetchOrders(ward); }}
                                        />
                                    )}
                                    {/* ทางหลัก: สแกนใหม่แล้วส่งซ้ำ ใบเดิมปิดให้เองตอนส่งสำเร็จ */}
                                    <Button
                                        block type={viewing.reject_category === 'wrong_type' ? 'default' : 'primary'}
                                        icon={<PiUploadSimpleBold />}
                                        onClick={() => startResend(viewing)}
                                    >
                                        ส่งอีกครั้ง (สแกนใหม่)
                                    </Button>
                                    {/* ทางรอง: ไม่ส่งซ้ำแล้ว เช่น แพทย์ยกเลิกคำสั่ง */}
                                    <Button
                                        block
                                        icon={<PiCheckCircleBold />}
                                        loading={closing}
                                        onClick={() => closeOrder(viewing)}
                                    >
                                        ไม่ส่งซ้ำ ปิดเรื่องนี้
                                    </Button>
                                </div>
                            )}

                            {viewing.reject_reason && (
                                <Alert
                                    type="error"
                                    showIcon
                                    title="ห้องยาส่งกลับให้แก้"
                                    description={
                                        <span className="text-xs">
                                            <RejectReason label={viewing.reject_category_label} reason={viewing.reject_reason} />
                                            {viewing.rejected_by_name ? ` (${viewing.rejected_by_name})` : ''}
                                        </span>
                                    }
                                />
                            )}

                            {!viewing.his_verified && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    title="HN ยังไม่ได้ยืนยันกับ HIS"
                                    description={<span className="text-xs">ห้องยาต้องอ่านเลขจากภาพเอง</span>}
                                />
                            )}

                            <RxConsultBox
                                orderId={viewing.rx_order_id}
                                events={viewEvents}
                                onSaved={() => { fetchOrders(ward); void openEvents(viewing.rx_order_id); }}
                            />

                            {/* ผู้ป่วยย้ายตึกระหว่างรอยา — ย้ายใบไปตึกใหม่ ห้องยาจะจัดยาเข้าช่องของตึกใหม่ (ห้องยาย้ายเองไม่ได้) */}
                            {HN_EDITABLE.includes(viewing.status) && (
                                <MoveWardPanel
                                    key={`mv-${viewing.rx_order_id}`}
                                    order={viewing}
                                    wards={wards}
                                    onMoved={() => { setViewing(null); fetchOrders(ward); }}
                                />
                            )}

                            {HN_EDITABLE.includes(viewing.status) && (
                                <EditHnPanel
                                    key={viewing.rx_order_id}
                                    order={viewing}
                                    onSaved={d => {
                                        setViewing(v => v && { ...v, ...d });
                                        fetchOrders(ward);
                                        void openEvents(viewing.rx_order_id);
                                    }}
                                />
                            )}

                            <div>
                                <Text className="text-xs text-gray-500">ประวัติการดำเนินการ</Text>
                                <div className="flex flex-col gap-1 mt-1">
                                    {viewEvents.length === 0 ? (
                                        <span className="text-xs text-gray-500">ยังไม่มีความเคลื่อนไหว</span>
                                    ) : viewEvents.map((ev, i) => (
                                        <div key={i} className="text-xs leading-tight">
                                            <span className="text-gray-500">{ev.at}</span>{' '}
                                            <span className="font-semibold">
                                                {ACTION_LABEL[ev.action] ?? ev.action}
                                            </span>
                                            {ev.actor_name ? <span className="text-gray-500"> · {ev.actor_name}</span> : null}
                                            <HnEventDetail ev={ev} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}

/** รายละเอียดของการแก้/ใส่ HN ในประวัติ ให้ทั้งหอและห้องยาเห็นว่าเปลี่ยนจากเลขไหนเป็นเลขไหน เพราะอะไร */
function HnEventDetail({ ev }: { ev: RxEvent }) {
    if (ev.action !== 'edit_hn' && ev.action !== 'set_hn') return null;
    const d = ev.detail ?? {};
    const to = d.to ?? d.hn;
    return (
        <div className="text-gray-500 pl-2">
            {ev.action === 'edit_hn' ? `HN ${d.from || '(ว่าง)'} → ${to ?? '-'}` : `HN ${to ?? '-'}`}
            {d.note ? <span className="block text-orange-600 dark:text-orange-400">หมายเหตุ: {d.note}</span> : null}
        </div>
    );
}

interface LookupResult {
    found: boolean;
    his_down?: boolean;
    data: { hn: string; ptname: string; an: string | null; ward_name: string | null;
        admission: Admission; discharged_at: string | null; in_ward?: boolean } | null;
}

/**
 * แก้ HN ของใบที่ส่งไปแล้ว
 *
 * ต้องค้นชื่อก่อนถึงจะกดบันทึกได้ และต้องเขียนหมายเหตุทุกครั้ง
 * ห้องยาอาจคีย์ลง HIS ไปแล้วในชื่อคนเดิม หมายเหตุคือสิ่งที่บอกเขาว่าต้องไปตามแก้อะไร
 * HIS ล่มยังบันทึกได้ (ห้องยาจะเห็นว่ายังไม่ได้ยืนยัน) เหมือนตอนส่งใบ
 */
/**
 * แก้ประเภทแล้วส่งใหม่ (ใช้ไฟล์เดิม) — ห้องยาตีกลับเพราะเลือกประเภทผิด
 * เซิร์ฟเวอร์สร้างใบใหม่ เริ่มนับเวลาใหม่ และปิดใบเดิมให้ (POST /orders/:id/resubmit)
 */
function ResubmitTypePanel({ order, onDone }: { order: RxOrder; onDone: () => void }) {
    const { message } = App.useApp();
    const wrongType = order.reject_category === 'wrong_type';
    const [open, setOpen] = useState(wrongType);
    const [prio, setPrio] = useState<RxPriority>(order.priority);
    const [tube, setTube] = useState(order.tube_feed);
    const [busy, setBusy] = useState(false);
    const changed = prio !== order.priority || tube !== order.tube_feed;

    const submit = async () => {
        setBusy(true);
        try {
            await axios.post(`/api/v1/rx/orders/${order.rx_order_id}/resubmit`, { priority: prio, tube_feed: tube }, { headers: authHeaders() });
            message.success('ส่งใบใหม่ให้ห้องยาแล้ว เริ่มนับเวลาใหม่ · ใบเดิมปิดให้แล้ว');
            onDone();
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            message.error((res?.data as { message?: string } | undefined)?.message ?? 'ส่งใหม่ไม่สำเร็จ');
        } finally {
            setBusy(false);
        }
    };

    if (!open) {
        return (
            <Button block icon={<PiArrowCounterClockwiseBold />} onClick={() => setOpen(true)}>
                แก้ประเภท แล้วส่งใหม่ (ใช้ไฟล์เดิม)
            </Button>
        );
    }
    return (
        <div className="rounded-md border border-blue-300 bg-blue-50 p-2.5 flex flex-col gap-2">
            <div className="text-sm font-semibold flex items-center gap-1.5">
                <PiArrowCounterClockwiseBold /> แก้ประเภท แล้วส่งใหม่
            </div>
            <div className="text-xs text-gray-500">
                ใช้ภาพและ HN เดิม ไม่ต้องสแกน · ห้องยาเห็นเป็นใบเข้าใหม่ เริ่มนับเวลาใหม่ตั้งแต่ตอนกด
            </div>
            <div>
                <Text className="text-xs text-gray-500 block mb-1">
                    ความเร่งด่วน <span className="text-gray-400">(เดิม: {PRIORITY[order.priority].label})</span>
                </Text>
                <PrioritySelect value={prio} onChange={setPrio} size="small" />
            </div>
            <Checkbox checked={tube} onChange={e => setTube(e.target.checked)}>
                <span className="text-sm">ผู้ป่วยได้รับอาหารทางสายยาง (NG-Tube)</span>
                {tube !== order.tube_feed && <span className="text-xs text-gray-500"> · เดิม: {order.tube_feed ? 'ใช่' : 'ไม่ใช่'}</span>}
            </Checkbox>
            <div className="flex gap-2">
                {!wrongType && <Button size="small" className="flex-1" onClick={() => setOpen(false)}>ยกเลิก</Button>}
                <Tooltip title={changed ? '' : 'ยังไม่ได้เปลี่ยนประเภท'}>
                    <Button type="primary" className="flex-1" icon={<PiPaperPlaneTiltBold />} loading={busy}
                        disabled={!changed} onClick={submit}>
                        ส่งใหม่ให้ห้องยา
                    </Button>
                </Tooltip>
            </div>
        </div>
    );
}

/**
 * ย้ายตึกของใบ (ผู้ป่วยย้ายตึกหลังส่งใบ เช่น ออกจาก ICU)
 * เซิร์ฟเวอร์ตรวจกับ HIS ว่าผู้ป่วยอยู่ตึกใหม่ · HIS ยังไม่อัปเดตจะถามยืนยันก่อนย้าย
 */
/** ป้ายใบที่ย้ายตึกมา — บอกด้วยว่าห้องยารับทราบแล้วหรือยัง (ห้องยาต้องย้ายยาไปช่องของตึกนี้) */
function MovedTag({ order }: { order: RxOrder }) {
    const pending = !!order.ward_move_pending;
    return (
        <Tooltip title={`${order.moved_note ?? ''}${order.moved_by_name ? ` · ย้ายโดย ${order.moved_by_name}` : ''}${!pending && order.ward_ack_by_name ? ` · ห้องยารับทราบ: ${order.ward_ack_by_name}` : ''}`}>
            <Tag color={pending ? 'orange' : 'geekblue'} className="m-0! text-[11px]">
                ย้ายจาก {order.moved_from_name} · {pending ? 'รอห้องยารับทราบ' : 'ห้องยารับทราบแล้ว'}
            </Tag>
        </Tooltip>
    );
}

function MoveWardPanel({ order, wards, onMoved }: { order: RxOrder; wards: Ward[]; onMoved: () => void }) {
    const { message, modal } = App.useApp();
    const [open, setOpen] = useState(false);
    const [to, setTo] = useState<number | undefined>();
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const toName = wards.find(w => w.ward === to)?.ward_name ?? '';

    const send = async (force: boolean) => {
        setBusy(true);
        try {
            await axios.post(`/api/v1/rx/orders/${order.rx_order_id}/ward`, { ward: to, note: note.trim(), force },
                { headers: authHeaders() });
            message.success(`ย้ายใบไป ${toName} แล้ว ห้องยาได้รับแจ้งทันที`);
            onMoved();
        } catch (err) {
            const res = axios.isAxiosError(err) ? err.response : undefined;
            const d = res?.data as { message?: string; code?: string } | undefined;
            if (res?.status === 409 && d?.code === 'NOT_IN_WARD') {
                modal.confirm({
                    title: 'HIS ยังไม่แสดงว่าผู้ป่วยอยู่ตึกใหม่',
                    content: <div className="text-sm">{d.message}<div className="mt-2">ยืนยันย้ายไป <b>{toName}</b>?</div></div>,
                    okText: 'ยืนยันย้าย', cancelText: 'ยกเลิก',
                    onOk: () => send(true),
                });
            } else {
                message.error(d?.message ?? 'ย้ายตึกไม่สำเร็จ');
            }
        } finally {
            setBusy(false);
        }
    };

    if (!open) {
        return (
            <Button block icon={<PiArrowsLeftRightBold />} onClick={() => setOpen(true)}>
                ผู้ป่วยย้ายตึก · ย้ายใบไปตึกใหม่
            </Button>
        );
    }
    return (
        <div className="rounded-md border border-indigo-300 bg-indigo-50 p-2.5 flex flex-col gap-2">
            <div className="text-sm font-semibold flex items-center gap-1.5"><PiArrowsLeftRightBold /> ย้ายใบไปตึกใหม่</div>
            <div className="text-xs text-gray-500">
                ห้องยาจะจัดยาเข้าช่องรับของตึกใหม่ และแจ้งตึกใหม่เมื่อยาพร้อม · รอบรับยาเดิมยังอยู่
            </div>
            <Select
                placeholder="เลือกตึกที่ผู้ป่วยย้ายไป" showSearch optionFilterProp="label" value={to} onChange={setTo}
                options={wards.filter(w => w.ward !== order.ward).map(w => ({ label: w.ward_name, value: w.ward }))}
            />
            <Input.TextArea rows={2} maxLength={300} value={note} onChange={e => setNote(e.target.value)}
                placeholder="หมายเหตุ เช่น ย้ายออกจาก ICU ไปตึกอายุรกรรมชาย 13:30 น." />
            <div className="flex gap-2">
                <Button size="small" className="flex-1" onClick={() => setOpen(false)}>ยกเลิก</Button>
                <Button type="primary" className="flex-1" loading={busy} disabled={!to || note.trim().length < 3}
                    onClick={() => send(false)}>
                    ย้ายตึก
                </Button>
            </div>
        </div>
    );
}

function EditHnPanel({ order, onSaved }: {
    order: RxOrder;
    onSaved: (d: Pick<RxOrder, 'hn' | 'an' | 'patient_name' | 'his_verified'>) => void;
}) {
    const { message } = App.useApp();
    const [open, setOpen] = useState(!order.hn);
    const [hn, setHn] = useState('');
    const [lookup, setLookup] = useState<LookupResult | null>(null);
    const [looking, setLooking] = useState(false);
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);

    const padded = hn ? hn.padStart(9, '0') : '';
    const same = !!order.hn && padded === order.hn;

    const doLookup = async () => {
        if (!hn || /^0+$/.test(hn)) { message.warning('กรุณาพิมพ์ HN'); return; }
        setLooking(true);
        setLookup(null);
        try {
            const res = await axios.get('/api/v1/rx/patient-lookup', {
                headers: authHeaders(), params: { hn, ward: order.ward },
            });
            setLookup(res.data as LookupResult);
        } catch {
            message.error('ค้น HN ไม่สำเร็จ');
        } finally {
            setLooking(false);
        }
    };

    /* กฎเดียวกับตอนส่งใบ: ต้องเป็นผู้ป่วยของตึกที่ใบนี้ส่งมา */
    const outside = !!lookup?.found && lookup.data?.in_ward === false;
    const canSave = !!lookup && (lookup.found || !!lookup.his_down) && !outside && !same && note.trim().length >= 3;

    const save = async () => {
        setSaving(true);
        try {
            const res = await axios.post(`/api/v1/rx/orders/${order.rx_order_id}/edit-hn`,
                { hn, note: note.trim() }, { headers: authHeaders() });
            const d = res.data?.data ?? {};
            message.success({ key: `hn-${order.rx_order_id}`, content: 'แก้ HN แล้ว แจ้งห้องยาพร้อมหมายเหตุแล้ว' });
            onSaved({ hn: d.hn, an: d.an ?? null, patient_name: d.patient_name ?? null, his_verified: !!d.his_verified });
            setOpen(false);
            setHn('');
            setLookup(null);
            setNote('');
        } catch (err) {
            const r = axios.isAxiosError(err) ? err.response : undefined;
            message.error((r?.data as { message?: string } | undefined)?.message ?? 'แก้ HN ไม่สำเร็จ');
        } finally {
            setSaving(false);
        }
    };

    if (!open) {
        return (
            <Button block icon={<PiNotePencilBold />} onClick={() => setOpen(true)}>
                {order.hn ? 'แก้ HN' : 'ใส่ HN'}
            </Button>
        );
    }

    const tag = lookup?.data
        ? admissionTag(lookup.data.admission, lookup.data.ward_name, lookup.data.discharged_at)
        : null;

    return (
        <div className="flex flex-col gap-2 rounded border border-orange-300 dark:border-orange-700 p-2">
            <Text className="text-xs font-semibold">
                {order.hn ? `แก้ HN (เดิม ${order.hn})` : 'ใส่ HN ที่ลืมใส่'}
            </Text>
            <Input.Search
                id="edit-hn-input"
                value={hn}
                maxLength={9}
                inputMode="numeric"
                placeholder="HN ตามใบสั่งยา"
                enterButton="ค้น"
                loading={looking}
                onChange={e => { setHn(e.target.value.replace(/\D/g, '')); setLookup(null); }}
                onSearch={doLookup}
            />
            {same && <Text type="warning" className="text-xs">เป็นเลขเดียวกับ HN เดิม</Text>}
            {lookup && !lookup.found && !lookup.his_down && (
                <Alert type="error" showIcon title={`ไม่พบ HN ${padded} ใน HIS`} />
            )}
            {lookup?.his_down && (
                <Alert type="warning" showIcon title="ติดต่อ HIS ไม่ได้"
                    description={<span className="text-xs">บันทึกได้ แต่ห้องยาจะเห็นว่า HN ยังไม่ได้ยืนยัน</span>} />
            )}
            {lookup?.found && lookup.data && (
                <div className="rounded bg-emerald-50 dark:bg-[#162312] p-2 text-xs">
                    <div className="font-semibold text-sm">{lookup.data.ptname || 'ไม่มีชื่อใน HIS'}</div>
                    <div className="tabular-nums">HN {lookup.data.hn}{lookup.data.an ? ` · AN ${lookup.data.an}` : ''}</div>
                    {tag && <Tag color={tag.color} className="m-0! mt-1">{tag.text}</Tag>}
                </div>
            )}
            {outside && (
                <Alert type="error" showIcon title="ไม่ได้นอนตึกนี้ แก้เป็น HN นี้ไม่ได้"
                    description={<span className="text-xs">ใส่ได้เฉพาะผู้ป่วยที่นอนอยู่ตึกของใบนี้</span>} />
            )}
            <TextArea
                id="edit-hn-note"
                rows={2}
                maxLength={300}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="หมายเหตุถึงห้องยา (จำเป็น) เช่น ลืมใส่ HN / ใส่ HN ผิดคน"
            />
            <div className="flex gap-2">
                <Button size="small" onClick={() => { setOpen(false); setHn(''); setLookup(null); setNote(''); }}>
                    ยกเลิก
                </Button>
                <Button size="small" type="primary" className="flex-1" disabled={!canSave} loading={saving} onClick={save}>
                    บันทึก HN
                </Button>
            </div>
        </div>
    );
}
