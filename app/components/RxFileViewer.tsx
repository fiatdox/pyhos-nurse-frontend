'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRxFileView } from '../lib/rxFileView';
import { Alert, Button, Empty } from 'antd';
import { BlockSkeleton } from '@/app/components/Skeletons';
import { PiClockCounterClockwiseBold } from 'react-icons/pi';
import { purgedMessage } from '../lib/rxRetention';
import { isStampedName, stampLines, stampedPages } from '../lib/rxStamp';
import {
    PiMagnifyingGlassPlusBold, PiMagnifyingGlassMinusBold, PiArrowClockwiseBold, PiPrinterBold,
    PiFilesBold, PiCheckCircleFill, PiWarningCircleFill, PiArrowRightBold,
} from 'react-icons/pi';

/**
 * ช่องดูไฟล์ใบสั่งยา
 *
 * ใช้ร่วมกันทั้งหน้าห้องยาและหน้าหอผู้ป่วย เพราะการดึงไฟล์มีรายละเอียดที่พลาดแล้วเงียบ
 * (ต้องแนบ header เอง · ต้องคืนหน่วยความจำ · ต้องกันภาพที่มาช้าทับภาพปัจจุบัน)
 * ถ้าเขียนสองที่ วันหนึ่งจะมีที่หนึ่งถูกแก้แล้วอีกที่ไม่ถูกแก้
 */

export interface RxFile {
    rx_file_id: number;
    file_no: number;
    original_name: string;
    mime_type: string;
    byte_size: number;
    /** เวลาที่ไฟล์ถูกลบตามระยะเวลาจัดเก็บ ว่าง = ไฟล์ยังอยู่ */
    purged_at?: string | null;
}

interface Props {
    orderId: string;
    files: RxFile[];
    /** ความสูงของกล่องดูไฟล์ ปล่อยว่างแล้วจะยืดเต็มพื้นที่ที่พ่อให้มา */
    className?: string;
    /** จำนวนวันที่เก็บไฟล์ ใช้ในข้อความเมื่อไฟล์ถูกลบตามกำหนดแล้ว */
    retentionDays?: number | null;
    /** ใบให้ยาทางสายยาง — ตราประทับบนเอกสารบอก NG Tube ด้วย */
    tubeFeed?: boolean;
}

/*
  ตราประทับ "สแกน" / "NG Tube" อยู่ในไฟล์แล้วตั้งแต่หอกดส่ง (lib/rxStamp · ชื่อไฟล์ลงท้าย .stamped.jpg)
  ใบเก่าที่ส่งก่อนมีการประทับตอนส่ง ตัวดูไฟล์วาดตราลงบนเนื้อเอกสารให้ตอนแสดง (ไม่ใช่กล่องลอยทับกล่องดูไฟล์)
  PDF ถูกวาดเป็นภาพทีละหน้า ซูม หมุน และพิมพ์ได้เหมือนภาพ
  ใบที่มีหลายไฟล์แสดงได้สองแบบตามค่าตั้งระบบ (lib/rxFileView): แท็บทีละไฟล์ หรือเรียงต่อกันทุกไฟล์
*/

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/** ผลการเปิดไฟล์หนึ่งไฟล์: ภาพที่ประทับตราแล้วหน้าละหนึ่ง · เปิดไม่ได้ · ถูกลบตามกำหนด */
type Doc = { urls: string[] } | { err: string } | { gone: string };

const NO_DOCS: Record<string, Doc> = {};

/* ไฟล์หนึ่งไฟล์ระบุด้วยใบ + เลขไฟล์ เปิดใบอื่นแล้วกลับมาใบเดิม จะไม่หยิบภาพที่คืนหน่วยความจำไปแล้วมาแสดง */
const fileKey = (orderId: string, f: RxFile) => `${orderId}:${f.rx_file_id}`;

export default function RxFileViewer({ orderId, files, className = '', retentionDays, tubeFeed }: Props) {
    /* แท็บทีละไฟล์ หรือเรียงต่อกันทุกไฟล์ — แอดมินเลือกที่หน้า "การแสดงไฟล์ใบสั่งยา" */
    const mode = useRxFileView();

    /*
      ชุดไฟล์ที่กำลังดู เปลี่ยนใบ = เปลี่ยนชุด ทุกอย่างของชุดเดิม (หน้าที่เลือก ซูม หมุน ภาพที่โหลดไว้) ใช้ไม่ได้อีก
      เทียบกับชุดตอนวาด แทนการล้างค่าใน effect หลังเปลี่ยนใบ จึงไม่มีเฟรมที่ภาพของใบก่อนโผล่บนใบใหม่
    */
    const setKey = `${orderId}|${files.map(f => f.rx_file_id).join(',')}`;
    /* seen = แท็บที่เปิดดูแล้วในใบนี้ ใช้บอกว่ายังเหลือไฟล์ไหนที่ยังไม่ได้ดู (ไฟล์แรกเปิดให้อยู่แล้ว) */
    const [viewState, setViewState] = useState({ key: '', idx: 0, zoom: 1, rotate: 0, seen: [0] });
    const view = viewState.key === setKey ? viewState : { key: setKey, idx: 0, zoom: 1, rotate: 0, seen: [0] };
    const patchView = (p: Partial<typeof view>) => setViewState({ ...view, ...p });
    const { idx, zoom, rotate, seen } = view;
    const openTab = (i: number) => patchView({
        idx: i, zoom: 1, rotate: 0, seen: seen.includes(i) ? seen : [...seen, i],
    });

    const [docState, setDocState] = useState<{ key: string; map: Record<string, Doc> }>({ key: '', map: {} });
    /* ต้องเป็นค่าเดิมทุกรอบที่วาด ไม่ใช่ {} ใหม่ ไม่งั้นตัวโหลดด้านล่างยกเลิกแล้วเริ่มใหม่ทุกครั้งที่จอวาดซ้ำ */
    const docs = docState.key === setKey ? docState.map : NO_DOCS;
    const putDoc = (k: string, d: Doc | null) => setDocState(prev => {
        const map = { ...(prev.key === setKey ? prev.map : {}) };
        if (d) map[k] = d; else delete map[k];
        return { key: setKey, map };
    });

    /*
      ไฟล์สแกนต้องดึงด้วย fetch แล้วแปลงเป็น object URL ไม่ใช่ชี้ src ไปที่ API ตรง ๆ
      เพราะ <img> กับ <iframe> ส่ง header Authorization ไปกับคำขอไม่ได้ ปลายทางจึงตอบ 401
      ทางที่ง่ายกว่าคือให้ปลายทางรับ token จาก cookie แต่นั่นเท่ากับเปิดให้หน้าเว็บอื่น
      ฝัง <img> ชี้มาที่ไฟล์ผู้ป่วยแล้วได้ภาพไปเลย เพราะเบราว์เซอร์แนบ cookie ไปเองทุกครั้ง
    */
    const fetchDoc = useCallback(async (file: RxFile, isStale: () => boolean): Promise<Doc> => {
        /* รู้อยู่แล้วว่าไฟล์ถูกลบ ไม่ต้องยิงไปถามให้เสียเวลา */
        if (file.purged_at) return { gone: purgedMessage(file.purged_at, retentionDays) };
        try {
            const res = await fetch(`/api/v1/rx/orders/${orderId}/files/${file.rx_file_id}`,
                { headers: authHeaders() });
            /* ถูกลบระหว่างที่หน้าจอเปิดค้างไว้ เซิร์ฟเวอร์ตอบ 410 พร้อมข้อความที่บอกวันที่ลบ */
            if (res.status === 410) {
                const j = await res.json().catch(() => null) as { message?: string } | null;
                return { gone: j?.message ?? purgedMessage(null, retentionDays) };
            }
            if (!res.ok) {
                return {
                    err: res.status === 401
                        ? 'หมดเวลาเข้าใช้งาน กรุณาเข้าระบบใหม่'
                        : `เปิดไฟล์ไม่สำเร็จ (${res.status})`,
                };
            }
            /* ไฟล์ที่ประทับตราแล้วตอนส่ง ไม่วาดซ้ำ (lines ว่าง) */
            const urls = await stampedPages(await res.blob(), file.mime_type === 'application/pdf',
                isStampedName(file.original_name) ? [] : stampLines(tubeFeed), isStale);
            if (urls.length === 0) return { err: 'เปิดไฟล์ไม่สำเร็จ (ไม่มีหน้าเอกสาร)' };
            return { urls };
        } catch (e) {
            return { err: e instanceof Error ? e.message : 'เปิดไฟล์ไม่สำเร็จ' };
        }
    }, [orderId, retentionDays, tubeFeed]);

    /*
      object URL ของชุดที่กำลังดู ภาพสแกนใบละ ~200KB ถ้าไม่คืนจะค้างสะสมทั้งเวร
      คืนทั้งชุดเมื่อเปลี่ยนใบหรือปิดตัวดูไฟล์
    */
    const urlsRef = useRef<string[]>([]);
    useEffect(() => () => {
        for (const u of urlsRef.current) URL.revokeObjectURL(u);
        urlsRef.current = [];
    }, [setKey]);

    /*
      โหลดทีละไฟล์: แบบแท็บโหลดเฉพาะไฟล์ที่เลือก · แบบเรียงต่อกันโหลดไล่ไปทีละไฟล์จนครบ
      ไล่ทีละไฟล์ไม่ยิงพร้อมกัน เพราะการวาด PDF กินเครื่องมาก ไฟล์แรกจึงขึ้นเร็วที่สุด ไฟล์ถัดไปตามมา
      เปลี่ยนใบหรือเปลี่ยนแท็บระหว่างโหลด ผลที่มาช้าถูกทิ้งและคืนหน่วยความจำทันที
    */
    useEffect(() => {
        if (!mode) return;
        const targets = mode === 'stack' ? files : (files[idx] ? [files[idx]] : []);
        const next = targets.find(f => !(fileKey(orderId, f) in docs));
        if (!next) return;
        const k = fileKey(orderId, next);
        let cancelled = false;
        void fetchDoc(next, () => cancelled).then(d => {
            if (cancelled) {
                if ('urls' in d) for (const u of d.urls) URL.revokeObjectURL(u);
                return;
            }
            if ('urls' in d) urlsRef.current.push(...d.urls);
            setDocState(prev => ({ key: setKey, map: { ...(prev.key === setKey ? prev.map : {}), [k]: d } }));
        });
        return () => { cancelled = true; };
    }, [mode, files, idx, orderId, docs, fetchDoc, setKey]);

    const current = files[idx];
    /* ไฟล์ที่ต้องแสดงตอนนี้ แบบแท็บ = ไฟล์ที่เลือก · แบบเรียงต่อกัน = ทุกไฟล์ */
    const shown = mode === 'stack' ? files : (current ? [current] : []);
    /* หน้าที่พร้อมพิมพ์ เรียงตามลำดับไฟล์ */
    const printable = shown.flatMap(f => {
        const d = docs[fileKey(orderId, f)];
        return d && 'urls' in d ? d.urls : [];
    });

    /**
     * พิมพ์เอกสารที่กำลังดูอยู่ (แบบแท็บ = ไฟล์ที่เลือก · แบบเรียงต่อกัน = ทุกไฟล์ที่เปิดได้) หน้าละแผ่น
     * ตราประทับอยู่ในภาพแล้ว ไม่ต้องวาดเพิ่ม
     *
     * ใช้ iframe ซ่อนไว้ ไม่เปิดหน้าต่างใหม่ เพราะตัวกันป๊อปอัปของเบราว์เซอร์
     * จะบล็อกหน้าต่างที่เปิดจากปุ่มเงียบ ๆ แล้วคนกดจะคิดว่าเครื่องพิมพ์เสีย
     *
     * ไม่เขียน HTML เป็นข้อความแล้วแทรกชื่อไฟล์ลงไป เพราะชื่อไฟล์มาจากเครื่องสแกนของผู้ใช้
     * สร้างเป็นโหนดแล้วตั้งค่าผ่านพรอพเพอร์ตี้แทน ชื่อแปลก ๆ จึงเป็นได้แค่ข้อความ
     *
     * พิมพ์ตามมุมที่หมุนไว้ แต่ไม่พิมพ์ตามระดับซูม
     * ซูมมีไว้ดูรายละเอียดบนจอ ส่วนกระดาษมีขนาดตายตัวอยู่แล้ว ย่อให้พอดีหน้าเสมอ
     */
    const printPages = () => {
        if (printable.length === 0) return;

        const frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
        document.body.appendChild(frame);

        const doc = frame.contentDocument;
        if (!doc) { frame.remove(); return; }

        /* หมุน 90 หรือ 270 แล้วด้านกว้างกับด้านสูงสลับกัน ขอบเขตที่ใช้จำกัดขนาดจึงต้องสลับตาม */
        const turned = rotate % 180 !== 0;
        const style = doc.createElement('style');
        style.textContent = `
            @page { margin: 8mm; }
            html, body { margin: 0; }
            .pg { height: 100vh; display: grid; place-items: center; break-after: page; }
            .pg:last-child { break-after: auto; }
            img {
                max-width: ${turned ? '100vh' : '100%'};
                max-height: ${turned ? '100vw' : '100vh'};
                transform: rotate(${rotate}deg);
            }
        `;
        doc.head.appendChild(style);
        doc.title = (mode === 'stack' ? '' : current?.original_name) || 'ใบสั่งยา';

        let left = printable.length;
        const go = () => {
            frame.contentWindow?.focus();
            frame.contentWindow?.print();
            /* รอให้กล่องพิมพ์อ่านเนื้อหาเสร็จก่อนค่อยถอด iframe ทิ้ง ถอดเร็วไปจะได้หน้าว่าง */
            setTimeout(() => frame.remove(), 2000);
        };
        for (const url of printable) {
            const box = doc.createElement('div');
            box.className = 'pg';
            const img = doc.createElement('img');
            img.alt = '';
            img.onload = () => { if (--left === 0) go(); };
            img.onerror = () => frame.remove();
            img.src = url;
            box.appendChild(img);
            doc.body.appendChild(box);
        }
    };

    /*
      แบบแท็บ: ผู้ใช้มักไม่ทันสังเกตว่าใบมีมากกว่าหนึ่งไฟล์ แล้วอ่านแค่หน้าแรก
      จึงทำแถบแท็บให้เด่น (สีเหลืองจนกว่าจะเปิดครบทุกไฟล์ แล้วเปลี่ยนเป็นสีเขียว)
      และมีปุ่ม "ดูหน้าถัดไป" ลอยบนเอกสาร ชี้ไปไฟล์ที่ยังไม่ได้เปิด
    */
    const tabbed = mode === 'tabs' && files.length > 1;
    const unseenCount = files.filter((_, i) => !seen.includes(i)).length;
    /* ไฟล์ที่ยังไม่ได้เปิด ถัดจากไฟล์ที่ดูอยู่ (วนกลับไปต้นใบถ้าข้างหลังดูครบแล้ว) */
    const nextUnseen = tabbed
        ? [...files.keys()].map(n => (idx + 1 + n) % files.length).find(i => !seen.includes(i))
        : undefined;

    /* แบบเรียงต่อกัน: ปุ่มกระโดดไปที่ไฟล์ แทนแท็บ */
    const sectionRefs = useRef<Record<number, HTMLElement | null>>({});
    const jumpTo = (i: number) => sectionRefs.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    /* เนื้อหาของไฟล์หนึ่งไฟล์ ใช้ทั้งสองแบบ */
    const renderDoc = (f: RxFile, fill: boolean) => {
        const d = docs[fileKey(orderId, f)];
        const box = fill ? 'h-full' : 'min-h-64';
        if (d && 'gone' in d) {
            return (
                <div className={`${box} grid place-items-center p-4`}>
                    <Empty
                        image={<PiClockCounterClockwiseBold className="text-5xl text-gray-500 mx-auto" />}
                        styles={{ image: { height: 56 } }}
                        description={
                            <div className="max-w-sm">
                                <div className="font-semibold">{d.gone}</div>
                                <div className="text-xs text-gray-500 mt-1">
                                    ข้อมูลใบ ชื่อผู้ป่วย สถานะ และประวัติการดำเนินการยังอยู่ครบ
                                </div>
                            </div>
                        }
                    />
                </div>
            );
        }
        /* ยังไม่มีผล = กำลังโหลด หรือรอคิวโหลดต่อจากไฟล์ก่อนหน้า */
        if (!d) return <div className={`${fill ? 'h-full' : 'h-96'} p-4`}><BlockSkeleton /></div>;
        if ('err' in d) {
            return (
                <div className={`${box} grid place-items-center p-4`}>
                    <Alert
                        type="error" showIcon className="max-w-md"
                        title="เปิดไฟล์ไม่สำเร็จ" description={d.err}
                        action={<Button size="small" onClick={() => putDoc(fileKey(orderId, f), null)}>ลองอีกครั้ง</Button>}
                    />
                </div>
            );
        }
        /* ทุกหน้าเป็นภาพที่ประทับตราแล้ว (PDF หลายหน้าเรียงลงมา) ซูม/หมุนได้ทั้งภาพและ PDF */
        return (
            /*
              ซูมด้วยความกว้าง ไม่ใช่ transform: scale เพราะ scale ไม่เปลี่ยนพื้นที่ที่ภาพกินจริง
              หลายหน้าเรียงกันแล้วซูมเข้าหน้าจะทับกัน ซูมออกจะเหลือช่องว่างเท่าเดิม
              ซูมเกินความกว้างช่องแล้วชิดซ้าย ไม่งั้นด้านซ้ายที่ล้นออกไปเลื่อนไปดูไม่ได้
            */
            <div className={`flex flex-col gap-4 ${zoom > 1 ? 'items-start' : 'items-center'} ${fill ? 'min-h-full justify-center' : ''}`}>
                {d.urls.map((url, i) => (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                        key={url}
                        src={url}
                        alt={`ใบสั่งยา ไฟล์ ${f.file_no}${d.urls.length > 1 ? ` หน้า ${i + 1}` : ''} (ประทับตรา ${stampLines(tubeFeed).join(' ')})`}
                        style={{
                            width: `${zoom * 100}%`,
                            maxWidth: 'none',
                            transform: `rotate(${rotate}deg)`,
                            transformOrigin: 'center',
                            transition: 'transform .15s, width .15s',
                        }}
                        className="shrink-0 bg-white shadow"
                    />
                ))}
            </div>
        );
    };

    return (
        <div className={`flex flex-col bg-slate-100 dark:bg-[#1f1f1f] ${className}`}>
            {tabbed && (
                <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 border-b-2 ${unseenCount > 0
                    ? 'bg-amber-50 border-amber-400'
                    : 'bg-emerald-50 border-emerald-400'}`}
                >
                    <span className={`flex items-center gap-1.5 text-sm font-semibold ${unseenCount > 0
                        ? 'text-amber-900'
                        : 'text-emerald-800'}`}
                    >
                        <PiFilesBold className="text-lg shrink-0" aria-hidden />
                        ใบนี้มี {files.length} ไฟล์
                        <span className="font-normal">
                            {unseenCount > 0 ? `· ยังไม่ได้เปิด ${unseenCount} ไฟล์` : '· เปิดดูครบแล้ว'}
                        </span>
                    </span>
                    <div role="tablist" aria-label="ไฟล์ในใบสั่งยา" className="flex flex-wrap gap-1.5">
                        {files.map((f, i) => {
                            const active = i === idx;
                            const done = seen.includes(i);
                            return (
                                <button
                                    key={f.rx_file_id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    title={f.original_name}
                                    onClick={() => openTab(i)}
                                    className={`min-h-9 px-3 rounded-md border-2 text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${active
                                        ? 'bg-blue-600 border-blue-600 text-white shadow'
                                        : done
                                            ? 'bg-white border-gray-300 text-gray-600 hover:border-blue-400'
                                            : 'bg-amber-100 border-amber-500 text-amber-900 hover:bg-amber-200'}`}
                                >
                                    {done
                                        ? <PiCheckCircleFill className={active ? 'text-white' : 'text-emerald-600'} aria-hidden />
                                        : <PiWarningCircleFill className="text-amber-600 motion-safe:animate-pulse" aria-hidden />}
                                    หน้า {f.file_no}
                                    {!done && <span className="sr-only">(ยังไม่ได้เปิด)</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200">
                {tabbed && (
                    <span className="text-xs text-gray-500">
                        กำลังดู <b className="text-gray-700">หน้า {current?.file_no}</b> จาก {files.length}
                    </span>
                )}
                {mode === 'stack' && files.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                        <span className="text-xs text-gray-500 mr-1">{files.length} ไฟล์ เรียงต่อกัน · ไปที่</span>
                        {files.map((f, i) => (
                            <Button key={f.rx_file_id} size="small" onClick={() => jumpTo(i)}>หน้า {f.file_no}</Button>
                        ))}
                    </div>
                )}
                <div className="ml-auto flex items-center gap-1">
                    <Button size="small" icon={<PiMagnifyingGlassMinusBold />} aria-label="ย่อ"
                        onClick={() => patchView({ zoom: Math.max(0.4, zoom - 0.25) })} />
                    <span className="text-xs w-12 text-center">{Math.round(zoom * 100)}%</span>
                    <Button size="small" icon={<PiMagnifyingGlassPlusBold />} aria-label="ขยาย"
                        onClick={() => patchView({ zoom: Math.min(4, zoom + 0.25) })} />
                    <Button size="small" icon={<PiArrowClockwiseBold />} aria-label="หมุน"
                        onClick={() => patchView({ rotate: (rotate + 90) % 360 })} />
                    {/* พิมพ์ได้ทั้งภาพและ PDF (PDF ถูกวาดเป็นภาพพร้อมตราแล้ว ไม่ได้ใช้ตัวอ่าน PDF ของเบราว์เซอร์) */}
                    {printable.length > 0 && (
                        <Button size="small" icon={<PiPrinterBold />} onClick={printPages}>
                            {mode === 'stack' && files.length > 1 ? 'พิมพ์ทั้งหมด' : 'พิมพ์'}
                        </Button>
                    )}
                </div>
            </div>

            <div className="relative flex-1 min-h-0 flex flex-col">
                <div className={`flex-1 overflow-auto p-3 ${nextUnseen !== undefined ? 'pb-20' : ''}`}>
                    {/* ยังไม่รู้ว่าจะแสดงแบบไหน (ช่วงสั้น ๆ ตอนเปิดหน้าครั้งแรก) หรือยังไม่มีไฟล์ */}
                    {!mode || shown.length === 0 ? (
                        <div className="h-full p-4"><BlockSkeleton /></div>
                    ) : mode === 'tabs' ? (
                        renderDoc(shown[0], true)
                    ) : (
                        <div className="flex flex-col gap-6">
                            {files.map((f, i) => (
                                <section
                                    key={f.rx_file_id}
                                    ref={el => { sectionRefs.current[i] = el; }}
                                    className="scroll-mt-2"
                                >
                                    {files.length > 1 && (
                                        <div className="flex items-center gap-2 mb-2 text-xs text-gray-500">
                                            <span className="font-semibold text-gray-700">หน้า {f.file_no}</span>
                                            <span className="truncate">{f.original_name}</span>
                                            <span className="flex-1 border-t border-dashed border-gray-300" />
                                        </div>
                                    )}
                                    {renderDoc(f, false)}
                                </section>
                            ))}
                        </div>
                    )}
                </div>
                {/* ปุ่มลอยมุมล่าง บอกว่ายังมีไฟล์ที่ไม่ได้เปิด กดแล้วไปไฟล์นั้นเลย หายไปเมื่อเปิดครบ */}
                {nextUnseen !== undefined && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
                        <Button
                            type="primary"
                            size="large"
                            shape="round"
                            className="pointer-events-auto shadow-lg"
                            onClick={() => openTab(nextUnseen)}
                        >
                            ยังมีอีก {unseenCount} ไฟล์ · ดูหน้า {files[nextUnseen].file_no} <PiArrowRightBold aria-hidden />
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}
