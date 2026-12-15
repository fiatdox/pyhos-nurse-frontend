'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import axios from 'axios';
import { getToken } from '../../lib/auth';
import { wsUrl } from '../../lib/rxSocket';

/**
 * จอทีวีหน้าห้องผ่าตัด (Full HD 32–40 นิ้ว ดูจากระยะ ~5 เมตร)
 *
 * เปิดด้วยลิงก์ที่ผู้ดูแลห้องผ่าตัดสร้าง: /display/or#k=<รหัสจอ>
 *   รหัสอยู่หลัง # จึงไม่ถูกส่งไปกับคำขอหน้าเว็บ/ไม่ติด log ของเซิร์ฟเวอร์ — หน้าส่งเองทาง header X-Display-Key
 *   ไม่มีรหัส = ใช้บัญชีที่ล็อกอินอยู่ (ดูตัวอย่างจอ)
 *
 * ขนาดตัวอักษรทั้งหมดคิดจากหน่วย --u (≈ 1% ของความสูงจอ) ไม่ใช่ px
 *   บน 1080p: ชื่อห้อง/สถานะ ~55px · ศัลยแพทย์/เคส ~40px · ข้อความเล็กสุด ~28px (≈ 1 ซม. บนจอ 32 นิ้ว)
 * อัปเดตทันทีผ่าน WebSocket /ws/or (สัญญาณสะกิด แล้วดึงข้อมูลใหม่) + ดึงซ้ำทุก 60 วินาทีกันสัญญาณหาย
 */

interface Case {
    id: number; room_id: number; start_min: number; end_min: number; actual_in_min: number | null; actual_out_min: number | null;
    anes_type: string; case_name: string; color: string; patient: string | null; team: Record<string, string[]>;
}
interface RoomT { id: number; name: string; floor: string | null; status: string; note: string | null }
interface Board { date: string; now_min: number; rooms: RoomT[]; cases: Case[] }

const pad = (n: number) => String(n).padStart(2, '0');
const tm = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}` : `${m} นาที`);
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const thaiDate = (ymd: string) => { const d = new Date(`${ymd}T00:00:00`); return `วัน${DAYS[d.getDay()]}ที่ ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`; };
const clientMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

const noSub = () => () => {};
const subResize = (cb: () => void) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); };
const keyFromHash = () => new URLSearchParams(window.location.hash.slice(1)).get('k') ?? '';
/** วินาทีต่อหน้า ปรับได้ด้วย #...&s=20 (5–120) */
const rotateFromHash = () => { const v = Number(new URLSearchParams(window.location.hash.slice(1)).get('s')); return Number.isFinite(v) && v >= 5 && v <= 120 ? v : 15; };
/** จอแนวนอนแสดงได้ไม่เกิน 6 ห้องต่อหน้า (3×2) ถึงจะยังอ่านได้จากระยะ 5 เมตร — เกินนี้สลับหน้าอัตโนมัติ */
const PER_PAGE = 6;
/** รูปแบบจอ: rooms = การ์ดรายห้อง · list = ตารางรายเคสแบบจอเที่ยวบินสนามบิน (#...&v=list) */
const viewFromHash = () => (new URLSearchParams(window.location.hash.slice(1)).get('v') === 'list' ? 'list' : 'rooms');
/** แถวต่อหน้าของตาราง (จอแนวนอน) — ตัวอักษรขนาดเดียวกับการ์ด อ่านได้จาก 5 เมตร */
const ROWS_PER_PAGE = 8;
/** เคสที่เสร็จแล้วยังโชว์ต่ออีกกี่นาที (ให้ญาติเห็นว่าออกจากห้องแล้ว) แล้วค่อยหายจากตาราง */
const DONE_KEEP_MIN = 90;

/** จัดคอลัมน์ตามจำนวนห้อง ให้การ์ดใหญ่ที่สุดบนจอแนวนอน · จอแนวตั้ง/มือถือ = เรียงลงมาแล้วเลื่อนได้ */
const layout = (n: number, portrait: boolean) => {
    if (portrait) return { cols: n > 1 && window.innerWidth >= 900 ? 2 : 1, fit: false };
    const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 6 ? 3 : 4;
    return { cols, fit: Math.ceil(n / cols) <= 3 };
};

type Phase = 'live' | 'wait' | 'free' | 'closed';
const roomState = (r: RoomT, cases: Case[], now: number) => {
    const mine = cases.filter(c => c.room_id === r.id).sort((a, b) => a.start_min - b.start_min);
    const done = mine.filter(c => c.actual_out_min != null).length;
    if (r.status !== 'active') return { phase: 'closed' as Phase, cur: null, next: null, done };
    const live = mine.find(c => c.actual_in_min != null && c.actual_out_min == null);
    const waiting = mine.filter(c => c.actual_in_min == null && c.end_min > now);
    if (live) return { phase: 'live' as Phase, cur: live, next: waiting[0] ?? null, done };
    const due = waiting.find(c => c.start_min <= now);
    if (due) return { phase: 'wait' as Phase, cur: due, next: waiting.find(c => c !== due) ?? null, done };
    return { phase: 'free' as Phase, cur: null, next: waiting[0] ?? null, done };
};

const PHASE: Record<Phase, { text: string; cls: string }> = {
    /* พื้นมืด + ตัวอักษรสี แทนพื้นสีสดเต็มก้อน — ลดพื้นที่สว่างค้างบนจอ (ถนอมจอ/ลด burn-in) */
    live: { text: 'กำลังผ่าตัด', cls: 'bg-[#3b0a17] text-[#fda4af] ring-2 ring-[#9f1239]' },
    wait: { text: 'รอเข้าห้อง', cls: 'bg-[#3a2504] text-[#fcd34d] ring-2 ring-[#92400e]' },
    free: { text: 'ว่าง', cls: 'bg-[#03261d] text-[#6ee7b7] ring-2 ring-[#065f46]' },
    closed: { text: 'ปิดปรับปรุง', cls: 'bg-[#1e293b] text-[#94a3b8]' },
};

export default function OrDisplayPage() {
    const key = useSyncExternalStore(noSub, keyFromHash, () => '');
    const portrait = useSyncExternalStore(subResize, () => window.innerHeight > window.innerWidth, () => false);
    const [board, setBoard] = useState<Board | null>(null);
    const [err, setErr] = useState<{ fatal: boolean; text: string } | null>(null);
    const [live, setLive] = useState(false);
    const [skew, setSkew] = useState(0);
    const [now, setNow] = useState<number | null>(null);
    const [updated, setUpdated] = useState('');
    const rotate = useSyncExternalStore(noSub, rotateFromHash, () => 15);
    const [tick, setTick] = useState(0);
    useEffect(() => { const iv = setInterval(() => setTick(t => t + 1), rotate * 1000); return () => clearInterval(iv); }, [rotate]);

    const load = useCallback(async () => {
        const hdr: Record<string, string> = {};
        if (key) hdr['X-Display-Key'] = key;
        else { const t = getToken(); if (t) hdr.Authorization = `Bearer ${t}`; }
        try {
            const res = await axios.get('/api/v1/or/board', { headers: hdr });
            const b: Board = res.data.data;
            setBoard(b); setErr(null);
            /* นาฬิกาเครื่องทีวีมักไม่ตรง — ใช้เวลาเซิร์ฟเวอร์ แล้วเดินต่อด้วยนาฬิกาเครื่อง */
            setSkew(b.now_min - clientMin());
            setUpdated(tm(b.now_min));
        } catch (e) {
            const st = axios.isAxiosError(e) ? e.response?.status : null;
            const text = (axios.isAxiosError(e) ? e.response?.data?.message : null) ?? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่…';
            setErr({ fatal: st === 401 || st === 403, text });
        }
    }, [key]);

    /* โหลดครั้งแรก + ดึงซ้ำทุก 60 วินาที (กันสัญญาณหาย และข้ามเที่ยงคืนเป็นวันใหม่) */
    useEffect(() => {
        const first = setTimeout(load, 0);
        const iv = setInterval(load, 60_000);
        return () => { clearTimeout(first); clearInterval(iv); };
    }, [load]);
    /* นาฬิกา */
    useEffect(() => {
        const tick = () => setNow(clientMin());
        const first = setTimeout(tick, 0);
        const iv = setInterval(tick, 10_000);
        return () => { clearTimeout(first); clearInterval(iv); };
    }, []);
    /* จอไม่ดับเองระหว่างเปิดทิ้งไว้ (ถ้าเบราว์เซอร์รองรับ) */
    useEffect(() => {
        let lock: { release: () => Promise<void> } | null = null;
        const ask = () => { (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {}); };
        ask();
        const vis = () => { if (document.visibilityState === 'visible') ask(); };
        document.addEventListener('visibilitychange', vis);
        return () => { document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
    }, []);
    /* สัญญาณทันที: ใครกดเข้าห้อง/ออกห้อง/จอง/ยกเลิก → ดึงใหม่ */
    const loadRef = useRef(load);
    useEffect(() => { loadRef.current = load; }, [load]);
    useEffect(() => {
        const token = key ? '' : getToken();
        if (!key && !token) return;
        let ws: WebSocket | null = null, retry: ReturnType<typeof setTimeout> | null = null, delay = 1000, closed = false;
        const connect = () => {
            if (closed) return;
            ws = new WebSocket(wsUrl('/ws/or'));
            ws.onopen = () => ws?.send(JSON.stringify(key ? { type: 'auth', displayKey: key } : { type: 'auth', token }));
            ws.onmessage = ev => {
                let m: { type?: string }; try { m = JSON.parse(String(ev.data)); } catch { return; }
                if (m.type === 'ready') { setLive(true); delay = 1000; loadRef.current(); }
                else if (m.type === 'or:changed') loadRef.current();
            };
            ws.onclose = () => { setLive(false); if (closed) return; retry = setTimeout(connect, delay); delay = Math.min(delay * 2, 30_000); };
            ws.onerror = () => ws?.close();
        };
        connect();
        const ping = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' })); }, 25_000);
        return () => { closed = true; clearInterval(ping); if (retry) clearTimeout(retry); ws?.close(); };
    }, [key]);

    const nowM = now == null ? null : (now + skew + 1440) % 1440;
    const rooms = board?.rooms ?? [];
    const view = useSyncExternalStore(noSub, viewFromHash, () => 'rooms');
    const nowB = nowM ?? board?.now_min ?? 0;
    const rows = view === 'list' && board
        ? board.cases.filter(c => c.actual_out_min == null || nowB - c.actual_out_min <= DONE_KEEP_MIN).sort((a, b) => a.start_min - b.start_min || a.room_id - b.room_id)
        : [];
    /* แบ่งหน้าเท่า ๆ กัน (7 ห้อง = 4+3 ไม่ใช่ 6+1) ให้ขนาดการ์ดคงที่ทุกหน้า · จอแนวตั้งเลื่อนดูได้ ไม่ต้องสลับ */
    const pages = portrait ? 1 : view === 'list' ? Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE)) : Math.max(1, Math.ceil(rooms.length / PER_PAGE));
    const per = Math.ceil(rooms.length / pages) || 1;
    const page = tick % pages;
    const shown = rooms.slice(page * per, page * per + per);
    const others = rooms.filter(r => !shown.includes(r));
    const { cols, fit } = layout(per, portrait);
    /* กันภาพค้าง: ขยับทั้งหน้า 0–3 px วนทุก 2 นาที · นอก 07:00–20:00 ถ้าไม่มีห้องกำลังผ่าตัด หรี่จอ */
    const SHIFT = [[0, 0], [2, 1], [3, 3], [1, 2], [2, 0], [0, 3]];
    const [dx, dy] = SHIFT[Math.floor((nowM ?? 0) / 2) % SHIFT.length];
    const anyLive = !!board?.cases.some(c => c.actual_in_min != null && c.actual_out_min == null);
    const dim = nowM != null && !anyLive && (nowM < 420 || nowM >= 1200);
    const unit = view === 'list' ? (portrait ? '1.5vw' : 'min(1vh, 0.56vw)') : portrait ? (cols === 1 ? '1.9vw' : '1.15vw') : fit ? `min(1vh, ${cols >= 4 ? 0.42 : cols === 3 ? 0.55 : 0.75}vw)` : '0.9vh';

    return (
        <div className={`bg-[#020617] font-sans text-[#e2e8f0] ${(fit || view === 'list') && !portrait ? 'h-screen overflow-hidden' : 'min-h-screen'}`}
            style={{ '--u': unit, fontSize: 'calc(var(--u) * 3)' } as React.CSSProperties}>
            <div className="flex h-full flex-col transition-opacity duration-1000"
                style={{ padding: 'calc(var(--u) * 1.6)', gap: 'calc(var(--u) * 1.4)', transform: `translate(${dx}px, ${dy}px)`, opacity: dim ? 0.35 : 1 }}>
                {/* หัวจอ */}
                <header className="flex flex-wrap items-center" style={{ gap: 'calc(var(--u) * 2)' }}>
                    <div className="min-w-0 flex-1">
                        <h1 className="m-0 font-bold leading-tight" style={{ fontSize: 'calc(var(--u) * 5)' }}>สถานะห้องผ่าตัด</h1>
                        <div className="text-[#cbd5e1]" style={{ fontSize: 'calc(var(--u) * 3)' }}>{board ? thaiDate(board.date) : ' '}</div>
                    </div>
                    <div className="text-right">
                        <div className="font-bold tabular-nums leading-none" style={{ fontSize: 'calc(var(--u) * 8)' }}>{nowM == null ? '--:--' : tm(nowM)}</div>
                        <div className="flex items-center justify-end text-[#94a3b8]" style={{ fontSize: 'calc(var(--u) * 2.4)', gap: 'calc(var(--u) * 0.8)', marginTop: 'calc(var(--u) * 0.6)' }}>
                            <i className={`inline-block rounded-full ${live ? 'bg-[#34d399]' : 'bg-[#fbbf24]'}`} style={{ width: 'calc(var(--u) * 1.4)', height: 'calc(var(--u) * 1.4)' }} />
                            {live ? 'อัปเดตทันที' : 'กำลังเชื่อมต่อ'}{updated && ` · ล่าสุด ${updated}`}
                        </div>
                    </div>
                </header>

                {err?.fatal || (!key && !board && err) ? (
                    <Message title={err.fatal ? 'จอนี้ยังไม่ได้รับอนุญาต' : 'เชื่อมต่อไม่ได้'}
                        text={key ? err.text : 'เปิดจอนี้ด้วยลิงก์ที่ผู้ดูแลห้องผ่าตัดสร้างให้ (ระบบจองห้องผ่าตัด → ตั้งค่าห้อง/อุปกรณ์ → จอทีวีหน้าห้องผ่าตัด)'} />
                ) : !board ? (
                    <Message title="กำลังโหลด…" text="" />
                ) : !rooms.length ? (
                    <Message title="ยังไม่มีห้องผ่าตัดในระบบ" text="" />
                ) : view === 'list' ? (
                    <ListBoard rows={portrait ? rows : rows.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE)} total={rows.length} rooms={rooms} now={nowB} />
                ) : (
                    <main className={`grid ${fit && !portrait ? 'min-h-0 flex-1' : ''}`}
                        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: fit && !portrait ? '1fr' : 'auto', gap: 'calc(var(--u) * 1.4)' }}>
                        {shown.map(r => <RoomCard key={r.id} r={r} st={roomState(r, board.cases, nowM ?? board.now_min)} now={nowM ?? board.now_min} />)}
                    </main>
                )}
                {board && (pages > 1 || view === 'list') && rooms.length > 0 && (
                    /* ห้องที่อยู่หน้าอื่น: ยังเห็นสถานะย่อ ไม่ต้องรอให้วนมาถึง */
                    <footer className="flex items-center text-[#94a3b8]" style={{ fontSize: 'calc(var(--u) * 2.6)', gap: 'calc(var(--u) * 1.6)' }}>
                        {pages > 1 && <span className="flex shrink-0 items-center" style={{ gap: 'calc(var(--u) * 0.8)' }}>
                            {Array.from({ length: pages }, (_, k) => <i key={k} className={`inline-block rounded-full ${k === page ? 'bg-[#cbd5e1]' : 'bg-[#334155]'}`} style={{ width: 'calc(var(--u) * 1.4)', height: 'calc(var(--u) * 1.4)' }} />)}
                            <span>หน้า {page + 1}/{pages}</span>
                        </span>}
                        <span className="flex min-w-0 flex-wrap items-center" style={{ gap: 'calc(var(--u) * 1.2)' }}>
                            {(view === 'list' ? rooms : others).map(r => { const ph = roomState(r, board.cases, nowM ?? board.now_min).phase; return (
                                <span key={r.id} className={`rounded-full ${PHASE[ph].cls}`} style={{ padding: 'calc(var(--u) * 0.2) calc(var(--u) * 1.2)' }}>{r.name} · {PHASE[ph].text}</span>
                            ); })}
                        </span>
                    </footer>
                )}
                {err && !err.fatal && board && <div className="text-center text-[#fcd34d]" style={{ fontSize: 'calc(var(--u) * 2.4)' }}>{err.text}</div>}
            </div>
        </div>
    );
}

function Message({ title, text }: { title: string; text: string }) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center text-center" style={{ gap: 'calc(var(--u) * 2)' }}>
            <div className="font-bold" style={{ fontSize: 'calc(var(--u) * 5)' }}>{title}</div>
            {text && <div className="max-w-[70%] text-[#cbd5e1]" style={{ fontSize: 'calc(var(--u) * 3)' }}>{text}</div>}
        </div>
    );
}

const u = (n: number) => `calc(var(--u) * ${n})`;

/* ---------- ตารางรายเคส (แบบจอเที่ยวบิน) ---------- */
type CaseStatus = 'done' | 'live' | 'due' | 'sched';
const CASE_ST: Record<CaseStatus, { text: string; cls: string }> = {
    live: { text: 'กำลังผ่าตัด', cls: 'bg-[#3b0a17] text-[#fda4af] ring-2 ring-[#9f1239]' },
    due: { text: 'รอเข้าห้อง', cls: 'bg-[#3a2504] text-[#fcd34d] ring-2 ring-[#92400e]' },
    sched: { text: 'รอผ่าตัด', cls: 'bg-[#0f1d33] text-[#93c5fd] ring-2 ring-[#1e3a8a]' },
    done: { text: 'เสร็จแล้ว', cls: 'bg-[#03261d] text-[#6ee7b7] ring-2 ring-[#065f46]' },
};
const caseStatus = (c: Case, now: number): CaseStatus =>
    c.actual_out_min != null ? 'done' : c.actual_in_min != null ? 'live' : c.start_min <= now ? 'due' : 'sched';

function ListBoard({ rows, total, rooms, now }: { rows: Case[]; total: number; rooms: RoomT[]; now: number }) {
    const withPatient = rows.some(c => c.patient);
    const cols = `${u(11)} ${u(12)}${withPatient ? ` ${u(17)}` : ''} minmax(0, 1.1fr) minmax(0, 1fr) ${u(34)}`;
    const roomName = (id: number) => rooms.find(r => r.id === id)?.name ?? '-';
    const cell = 'min-w-0 truncate';
    if (!total) return <div className="flex flex-1 items-center justify-center text-[#94a3b8]" style={{ fontSize: u(4) }}>ไม่มีเคสผ่าตัดที่เหลือวันนี้</div>;
    return (
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.2vh] ring-1 ring-[#1e293b]">
            <div className="grid items-center bg-[#0b1120] text-[#94a3b8]" style={{ gridTemplateColumns: cols, columnGap: u(2), padding: `${u(1)} ${u(2)}`, fontSize: u(2.6) }}>
                <span>เวลานัด</span><span>ห้อง</span>{withPatient && <span>ผู้ป่วย</span>}<span>การผ่าตัด</span><span>ศัลยแพทย์</span><span>สถานะ</span>
            </div>
            {rows.map((c, i) => {
                const stt = caseStatus(c, now), S = CASE_ST[stt];
                const detail = stt === 'live' ? `เข้าห้อง ${tm(c.actual_in_min!)}` : stt === 'done' ? `ออก ${tm(c.actual_out_min!)}` : stt === 'due' ? `นัด ${tm(c.start_min)}` : '';
                return (
                    <div key={c.id} className={`grid items-center ${i % 2 ? 'bg-[#070d1a]' : 'bg-[#020617]'} ${stt === 'done' ? 'text-[#94a3b8]' : ''}`}
                        style={{ gridTemplateColumns: cols, columnGap: u(2), padding: `${u(1.1)} ${u(2)}`, fontSize: u(3.4), lineHeight: 1.25, borderTop: '1px solid #1e293b' }}>
                        <b className="tabular-nums">{tm(c.start_min)}</b>
                        <b className={cell}>{roomName(c.room_id)}</b>
                        {withPatient && <span className={cell}>{c.patient ?? '–'}</span>}
                        <span className={`${cell} flex items-center`} style={{ gap: u(1) }}><i className="inline-block shrink-0 rounded" style={{ width: u(1.6), height: u(1.6), background: c.color }} /><span className="truncate">{c.case_name}</span></span>
                        <span className={cell}>{c.team.surg?.join(', ') ?? '–'}</span>
                        <span className="flex min-w-0 items-center" style={{ gap: u(1.2) }}>
                            <span className={`flex shrink-0 items-center rounded-full font-bold ${S.cls}`} style={{ fontSize: u(2.8), padding: `${u(0.3)} ${u(1.4)}`, gap: u(0.7) }}>
                                {stt === 'live' && <i className="inline-block animate-pulse rounded-full bg-[#fb7185]" style={{ width: u(1.2), height: u(1.2) }} />}{S.text}
                            </span>
                            <span className="truncate tabular-nums text-[#94a3b8]" style={{ fontSize: u(2.6) }}>{detail}</span>
                        </span>
                    </div>
                );
            })}
        </main>
    );
}

function RoomCard({ r, st, now }: { r: RoomT; st: ReturnType<typeof roomState>; now: number }) {
    const ph = PHASE[st.phase], c = st.cur;
    const surg = c?.team.surg?.join(', ');
    const anes = [...(c?.team.anes ?? []), ...(c?.team.anrn ?? [])].join(', ');
    const nurse = [...(c?.team.scrub ?? []), ...(c?.team.circ ?? [])].join(', ');
    const elapsed = c?.actual_in_min != null ? Math.max(0, now - c.actual_in_min) : 0;
    const over = c && st.phase === 'live' ? now - c.end_min : 0;
    return (
        <section className="flex min-h-0 flex-col overflow-hidden rounded-[1.2vh] bg-[#0b1120] ring-1 ring-[#1e293b]"
            style={{ lineHeight: 1.3, borderTop: `${u(0.6)} solid ${st.phase === 'live' ? '#9f1239' : st.phase === 'wait' ? '#92400e' : st.phase === 'free' ? '#065f46' : '#334155'}`, padding: `${u(1.4)} ${u(1.8)}`, gap: u(0.5) }}>
            <div className="flex items-center" style={{ gap: u(1.4) }}>
                <h2 className="m-0 min-w-0 flex-1 truncate font-bold leading-tight" style={{ fontSize: u(5.2) }}>
                    {r.name}{r.floor && <span className="font-normal text-[#94a3b8]" style={{ fontSize: u(3) }}> · {r.floor}</span>}
                </h2>
                <span className={`flex shrink-0 items-center rounded-full font-bold leading-tight ${ph.cls}`} style={{ fontSize: u(3.4), padding: `${u(0.5)} ${u(1.8)}`, gap: u(0.8) }}>
                    {st.phase === 'live' && <i className="inline-block animate-pulse rounded-full bg-[#fb7185]" style={{ width: u(1.4), height: u(1.4) }} />}{ph.text}
                </span>
            </div>

            {st.phase === 'closed' ? (
                <div className="text-[#94a3b8]" style={{ fontSize: u(3) }}>{r.note ?? 'งดใช้ห้องชั่วคราว'}</div>
            ) : c ? (
                <>
                    <div className="flex items-center font-bold leading-snug" style={{ fontSize: u(3.8), gap: u(1) }}>
                        <i className="inline-block shrink-0 rounded" style={{ width: u(2), height: u(2), background: c.color }} />
                        <span className="min-w-0 truncate">{c.case_name}</span>
                    </div>
                    {surg && <Line label="ศัลยแพทย์" value={surg} big />}
                    {c.patient && <Line label="ผู้ป่วย" value={c.patient} />}
                    {anes && <Line label="วิสัญญี" value={anes} />}
                    {nurse && <Line label="พยาบาล" value={nurse} />}
                    <div className="mt-auto flex flex-wrap items-baseline tabular-nums" style={{ fontSize: u(3), columnGap: u(1.6) }}>
                        {st.phase === 'live' ? (
                            <>
                                <span>เข้าห้อง <b>{tm(c.actual_in_min!)}</b></span>
                                <span>ผ่านไป <b>{dur(elapsed)}</b></span>
                                <span className={over > 0 ? 'font-bold text-[#fda4af]' : 'text-[#cbd5e1]'}>{over > 0 ? `เกินเวลา ${dur(over)}` : `ถึง ${tm(c.end_min)}`}</span>
                            </>
                        ) : (
                            <span className="text-[#fde68a]">นัด {tm(c.start_min)}–{tm(c.end_min)}</span>
                        )}
                    </div>
                    {st.next && st.phase !== 'live' && <div className="truncate text-[#94a3b8]" style={{ fontSize: u(2.6) }}>ถัดไป {tm(st.next.start_min)} · {st.next.case_name}</div>}
                </>
            ) : (
                <div className="flex flex-1 flex-col justify-center text-[#cbd5e1]" style={{ fontSize: u(3) }}>
                    {st.next ? <span>เคสถัดไป <b className="text-[#e2e8f0]">{tm(st.next.start_min)}</b> · {st.next.case_name}</span> : <span>ไม่มีเคสที่เหลือวันนี้</span>}
                </div>
            )}

            {!c && <div className="text-right text-[#94a3b8]" style={{ fontSize: u(2.6) }}>เสร็จแล้ว {st.done} เคส</div>}
        </section>
    );
}

function Line({ label, value, big }: { label: string; value: string; big?: boolean }) {
    return (
        <div className="flex min-w-0 items-baseline" style={{ gap: u(1.2) }}>
            <span className="shrink-0 text-[#94a3b8]" style={{ fontSize: u(2.6), width: u(13) }}>{label}</span>
            <span className={`min-w-0 truncate ${big ? 'font-bold' : ''}`} style={{ fontSize: u(big ? 3.6 : 3) }}>{value}</span>
        </div>
    );
}
