'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Segmented } from 'antd';
import { BlockSkeleton } from '@/app/components/Skeletons';
import { PiClockCounterClockwiseBold } from 'react-icons/pi';
import { purgedMessage } from '../lib/rxRetention';
import { isStampedName, stampLines, stampedPages } from '../lib/rxStamp';
import {
    PiMagnifyingGlassPlusBold, PiMagnifyingGlassMinusBold, PiArrowClockwiseBold, PiPrinterBold,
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
*/

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function RxFileViewer({ orderId, files, className = '', retentionDays, tubeFeed }: Props) {
    const [idx, setIdx] = useState(0);
    const [zoom, setZoom] = useState(1);
    const [rotate, setRotate] = useState(0);

    /*
      ไฟล์สแกนต้องดึงด้วย fetch แล้วแปลงเป็น object URL ไม่ใช่ชี้ src ไปที่ API ตรง ๆ
      เพราะ <img> กับ <iframe> ส่ง header Authorization ไปกับคำขอไม่ได้ ปลายทางจึงตอบ 401
      ทางที่ง่ายกว่าคือให้ปลายทางรับ token จาก cookie แต่นั่นเท่ากับเปิดให้หน้าเว็บอื่น
      ฝัง <img> ชี้มาที่ไฟล์ผู้ป่วยแล้วได้ภาพไปเลย เพราะเบราว์เซอร์แนบ cookie ไปเองทุกครั้ง
    */
    /* ภาพที่ประทับตราแล้ว หน้าละหนึ่ง (ไฟล์ภาพมีหน้าเดียว PDF มีได้หลายหน้า) */
    const [pages, setPages] = useState<string[]>([]);
    const src = pages[0] ?? '';
    const [err, setErr] = useState('');
    /* ไฟล์ถูกลบตามกำหนด แยกจากข้อผิดพลาด เพราะไม่ใช่ความผิดพลาด และ "ลองอีกครั้ง" ไม่ช่วยอะไร */
    const [gone, setGone] = useState('');
    const [loading, setLoading] = useState(false);
    const blobRef = useRef<string[]>([]);
    /* นับลำดับคำขอ กันภาพของหน้าที่กดไว้ก่อนมาถึงช้ากว่าแล้วทับหน้าที่กำลังดูอยู่ */
    const reqRef = useRef(0);

    /* คืนหน่วยความจำของ object URL ภาพสแกนใบละ ~200KB ถ้าไม่คืนจะค้างสะสมทั้งเวร */
    const release = useCallback(() => {
        for (const u of blobRef.current) URL.revokeObjectURL(u);
        blobRef.current = [];
    }, []);

    const load = useCallback(async (file?: RxFile) => {
        const my = ++reqRef.current;
        release();
        setPages([]);
        setErr('');
        setGone('');
        if (!file) return;
        /* รู้อยู่แล้วว่าไฟล์ถูกลบ ไม่ต้องยิงไปถามให้เสียเวลา */
        if (file.purged_at) { setGone(purgedMessage(file.purged_at, retentionDays)); return; }
        setLoading(true);
        try {
            const res = await fetch(`/api/v1/rx/orders/${orderId}/files/${file.rx_file_id}`,
                { headers: authHeaders() });
            /* ถูกลบระหว่างที่หน้าจอเปิดค้างไว้ เซิร์ฟเวอร์ตอบ 410 พร้อมข้อความที่บอกวันที่ลบ */
            if (res.status === 410) {
                const j = await res.json().catch(() => null) as { message?: string } | null;
                if (my === reqRef.current) setGone(j?.message ?? purgedMessage(null, retentionDays));
                return;
            }
            if (!res.ok) {
                throw new Error(res.status === 401
                    ? 'หมดเวลาเข้าใช้งาน กรุณาเข้าระบบใหม่'
                    : `เปิดไฟล์ไม่สำเร็จ (${res.status})`);
            }
            /* ไฟล์ที่ประทับตราแล้วตอนส่ง ไม่วาดซ้ำ (lines ว่าง) */
            const urls = await stampedPages(await res.blob(), file.mime_type === 'application/pdf',
                isStampedName(file.original_name) ? [] : stampLines(tubeFeed), () => my !== reqRef.current);
            /* มีคำขอใหม่แซงมาแล้ว ทิ้งของรอบนี้ทันที ไม่งั้นหน่วยความจำรั่วเงียบ ๆ */
            if (my !== reqRef.current) { for (const u of urls) URL.revokeObjectURL(u); return; }
            if (urls.length === 0) throw new Error('เปิดไฟล์ไม่สำเร็จ (ไม่มีหน้าเอกสาร)');
            blobRef.current = urls;
            setPages(urls);
        } catch (e) {
            if (my === reqRef.current) setErr(e instanceof Error ? e.message : 'เปิดไฟล์ไม่สำเร็จ');
        } finally {
            if (my === reqRef.current) setLoading(false);
        }
    }, [orderId, release, retentionDays, tubeFeed]);

    /* เปลี่ยนใบหรือได้รายการไฟล์มาแล้ว ให้เปิดหน้าแรกทันที ไม่ต้องรอให้กดอะไรอีก */
    useEffect(() => {
        setIdx(0);
        setZoom(1);
        setRotate(0);
        void load(files[0]);
        return release;
    }, [orderId, files, load, release]);

    const current = files[idx];

    /**
     * พิมพ์เอกสารที่กำลังดูอยู่ (ทุกหน้า หน้าละแผ่น) — ตราประทับอยู่ในภาพแล้ว ไม่ต้องวาดเพิ่ม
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
    const printPages = useCallback(() => {
        if (pages.length === 0) return;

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
        doc.title = current?.original_name || 'ใบสั่งยา';

        let left = pages.length;
        const go = () => {
            frame.contentWindow?.focus();
            frame.contentWindow?.print();
            /* รอให้กล่องพิมพ์อ่านเนื้อหาเสร็จก่อนค่อยถอด iframe ทิ้ง ถอดเร็วไปจะได้หน้าว่าง */
            setTimeout(() => frame.remove(), 2000);
        };
        for (const url of pages) {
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
    }, [pages, rotate, current]);

    return (
        <div className={`flex flex-col bg-slate-100 dark:bg-[#1f1f1f] ${className}`}>
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200">
                {files.length > 1 && (
                    <Segmented
                        size="small"
                        value={idx}
                        onChange={v => {
                            setIdx(Number(v)); setZoom(1); setRotate(0);
                            void load(files[Number(v)]);
                        }}
                        options={files.map((f, i) => ({ label: `หน้า ${f.file_no}`, value: i }))}
                    />
                )}
                <div className="ml-auto flex items-center gap-1">
                    <Button size="small" icon={<PiMagnifyingGlassMinusBold />}
                        onClick={() => setZoom(z => Math.max(0.4, z - 0.25))} />
                    <span className="text-xs w-12 text-center">{Math.round(zoom * 100)}%</span>
                    <Button size="small" icon={<PiMagnifyingGlassPlusBold />}
                        onClick={() => setZoom(z => Math.min(4, z + 0.25))} />
                    <Button size="small" icon={<PiArrowClockwiseBold />}
                        onClick={() => setRotate(r => (r + 90) % 360)} />
                    {/* พิมพ์ได้ทั้งภาพและ PDF (PDF ถูกวาดเป็นภาพพร้อมตราแล้ว ไม่ได้ใช้ตัวอ่าน PDF ของเบราว์เซอร์) */}
                    {src && !err && !gone && (
                        <Button size="small" icon={<PiPrinterBold />} onClick={printPages}>
                            พิมพ์
                        </Button>
                    )}
                </div>
            </div>

            <div className="relative flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-auto p-3">
                {/*
                  ยังไม่มีภาพและยังไม่มีข้อผิดพลาด = กำลังจะโหลด ต้องนับเป็นช่วงรอด้วย
                  เพราะ React วาดรอบแรกก่อน effect จะได้ทำงาน ถ้าดูแค่ค่า loading
                  จะมีหนึ่งเฟรมที่ src ยังว่างแล้ว <img src=""> ทำให้เบราว์เซอร์
                  ไปโหลดที่อยู่ของหน้าปัจจุบันซ้ำมาเป็นรูป
                */}
                {gone ? (
                    <div className="h-full grid place-items-center p-4">
                        <Empty
                            image={<PiClockCounterClockwiseBold className="text-5xl text-gray-500 mx-auto" />}
                            styles={{ image: { height: 56 } }}
                            description={
                                <div className="max-w-sm">
                                    <div className="font-semibold">{gone}</div>
                                    <div className="text-xs text-gray-500 mt-1">
                                        ข้อมูลใบ ชื่อผู้ป่วย สถานะ และประวัติการดำเนินการยังอยู่ครบ
                                    </div>
                                </div>
                            }
                        />
                    </div>
                ) : !current || loading || (!src && !err) ? (
                    <div className="h-full p-4"><BlockSkeleton /></div>
                ) : err ? (
                    <div className="h-full grid place-items-center p-4">
                        <Alert
                            type="error" showIcon className="max-w-md"
                            title="เปิดไฟล์ไม่สำเร็จ" description={err}
                            action={<Button size="small" onClick={() => void load(current)}>ลองอีกครั้ง</Button>}
                        />
                    </div>
                ) : (
                    /* ทุกหน้าเป็นภาพที่ประทับตราแล้ว (PDF หลายหน้าเรียงลงมา) ซูม/หมุนได้ทั้งภาพและ PDF */
                    <div className="flex flex-col items-center gap-4 min-h-full justify-center">
                        {pages.map((url, i) => (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                                key={url}
                                src={url}
                                alt={`ใบสั่งยา ไฟล์ ${current.file_no}${pages.length > 1 ? ` หน้า ${i + 1}` : ''} (ประทับตรา ${stampLines(tubeFeed).join(' ')})`}
                                style={{
                                    transform: `scale(${zoom}) rotate(${rotate}deg)`,
                                    transformOrigin: 'center',
                                    transition: 'transform .15s',
                                }}
                                className="max-w-full bg-white shadow"
                            />
                        ))}
                    </div>
                )}
            </div>
            </div>
        </div>
    );
}
