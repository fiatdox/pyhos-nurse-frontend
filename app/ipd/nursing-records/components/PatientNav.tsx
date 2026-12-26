'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { App, Input, Popover, Select, Spin } from 'antd';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { PiCaretLeftBold, PiCaretRightBold, PiListBulletsBold } from 'react-icons/pi';

/**
 * ปุ่มเลื่อนไปผู้ป่วยเตียงก่อนหน้า/ถัดไปในหอเดียวกัน — แบบบันทึกเดิม (เช่น ความปวด เตียง 12 → เตียง 13)
 * ใช้กับทุกแบบบันทึกในหน้า /ipd/nursing-records/<module>/<AN> พยาบาลลงบันทึกไล่ทีละเตียงได้โดยไม่ต้องกลับไปหน้ารายชื่อ
 *
 * แบบบันทึกแต่ละแบบไม่ได้บอกว่ามีข้อความค้างอยู่ไหม จึงจับเอง:
 * พิมพ์ เลือก หรือกดปุ่มในฟอร์ม = ค้าง · บันทึกแบบบันทึกสำเร็จ = ไม่ค้าง (ดู useUnsavedWatch)
 * ค้างอยู่แล้วกดเลื่อน ถามก่อน ข้อความจะได้ไม่หายโดยไม่รู้ตัว
 *
 * แป้นพิมพ์: ← → ตอนไม่ได้พิมพ์อยู่ · Alt+← → ได้ทุกที่
 * เลือกเตียงเอง: กดปุ่ม ◀ ▶ ค้าง, กดกลางแถบ หรือกดลูกศรบนแป้นค้าง → รายชื่อทั้งหอพร้อมช่องค้นหา
 */
/** row = แถวดิบจาก view-patient-by-ward ให้หน้าทะเบียนผู้ป่วยใช้ต่อในลิ้นชักได้ทันที */
type Pt = { an: string; bed: string; name: string; row: Record<string, unknown> };
type Ward = { his_code: string; ward_name: string };
type WardPatients = { ward: string; wardName: string; list: Pt[] };

const authHeaders = (): Record<string, string> => {
  const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** ผู้ป่วยที่ยังนอนอยู่ในหอ เรียงตามเลขเตียง */
const wardPatients = async (ward: string): Promise<Pt[]> => {
  const res = await axios.get(`/api/v1/patients/view-patient-by-ward/${encodeURIComponent(ward)}`, { headers: authHeaders() });
  const rows: Record<string, unknown>[] = res.data?.success ? (res.data.data ?? []) : [];
  return rows
    .map(r => ({ an: String(r.an ?? ''), bed: String(r.bed ?? r.bedno ?? ''), name: String(r.ptname ?? r.name ?? r.patient_name ?? ''), row: r }))
    .filter(r => r.an)
    .sort((a, b) => a.bed.localeCompare(b.bed, undefined, { numeric: true }));
};

/*
  มีข้อความค้างไหม — เก็บนอกคอมโพเนนต์ เพราะปุ่มอยู่ใน Navbar ที่แบบบันทึกเป็นคนวาด
  Navbar ถูกวาดใหม่ได้ (โหลดเสร็จ หมุนจอ) ถ้าเก็บในปุ่ม ค่าจะหายและไม่ถามก่อนทิ้งข้อความ
*/
let unsaved = false;

/* คลิกที่ถือว่าเป็นการกรอก — คะแนน ตัวเลือก ปุ่มข้อความสำเร็จรูป รูปวาด (ปุ่มพวกนี้ไม่ยิง input/change) */
const INPUT_CLICK = 'button, label, canvas, svg, [role=button], [role=radio], [role=checkbox], [role=switch], [role=option], .ant-select-item, .ant-picker-dropdown';
/* คลิกที่แค่ดูหรือเปลี่ยนหน้า ไม่ได้กรอกอะไร · ปุ่มใหม่ที่แค่ดู ใส่ data-view-only */
const VIEW_CLICK = 'nav, aside, a, .pt-nav-picker, .swal2-container, .ant-tabs-nav, .ant-pagination, .ant-popconfirm, .ant-modal-confirm, .ant-modal-close, .ant-drawer-header, .ant-collapse-header, .ant-btn-dangerous, [data-view-only]';
/* คำขอในกลุ่มแบบบันทึกที่ไม่ใช่การบันทึกฟอร์มที่กรอกค้างอยู่ */
const NOT_A_SAVE = /suggest|approve|verify|discontinue|analytics/;

/**
 * เรียกที่หน้าแบบบันทึก: พิมพ์ เลือก หรือกดปุ่มในฟอร์ม = ค้าง · บันทึกแบบบันทึกสำเร็จ = ไม่ค้าง
 * แยกไม่ได้ทุกปุ่มว่ากรอกหรือแค่ดู จึงเลือกให้ถามเกินดีกว่าปล่อยให้ข้อมูลหาย
 * enabled = false: หน้าที่ไม่มีอะไรให้กรอก (เวชระเบียนทั้งชุด)
 */
export function useUnsavedWatch(an: string, enabled = true) {
  useEffect(() => {
    unsaved = false;
    if (!enabled) return;
    const el = (e: Event) => (e.target instanceof Element ? e.target : null);
    /* ช่องค้นหาในรายชื่อเตียงและตัวสลับมุมมองไม่ใช่ข้อมูลของแบบบันทึก */
    const mark = (e: Event) => { if (!el(e)?.closest('.pt-nav-picker, [data-view-only]')) unsaved = true; };
    const click = (e: Event) => {
      const t = el(e);
      const hit = t?.closest(INPUT_CLICK);
      if (!t || !hit || t.closest(VIEW_CLICK)) return;
      if (/^พิมพ์/.test((hit.getAttribute('aria-label') || hit.textContent || '').trim())) return;
      unsaved = true;
    };
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    document.addEventListener('click', click, true);
    const id = axios.interceptors.response.use(res => {
      const m = String(res.config?.method ?? 'get').toLowerCase();
      const url = String(res.config?.url ?? '');
      if ((m === 'post' || m === 'put') && url.includes('/nursing-records/') && !NOT_A_SAVE.test(url)) unsaved = false;
      return res;
    });
    return () => {
      document.removeEventListener('input', mark, true);
      document.removeEventListener('change', mark, true);
      document.removeEventListener('click', click, true);
      axios.interceptors.response.eject(id);
    };
  }, [an, enabled]);
}

export default function PatientNav({ an, module, onSelect }: {
  an: string;
  /** หน้าเต็ม: เปลี่ยนคน = เปิด URL แบบบันทึกเดิมของคนนั้น */
  module?: string;
  /** ลิ้นชักในทะเบียนผู้ป่วย: เปลี่ยนคนในลิ้นชักเดิม ไม่เปลี่ยนหน้า */
  onSelect?: (row: Record<string, unknown>, wardName: string) => void;
}) {
  const inDrawer = !!onSelect;
  /* ชื่อหอของรายชื่อที่กำลังเลือกอยู่ — ส่งให้ลิ้นชักแสดงหัวให้ถูกหอ */
  const wardNameRef = useRef('');
  const { modal } = App.useApp();
  const router = useRouter();
  /** หอของผู้ป่วยที่เปิดอยู่ — ลูกศร ◀ ▶ เลื่อนในหอนี้ */
  const [home, setHome] = useState<WardPatients>({ ward: '', wardName: '', list: [] });
  const list = home.list;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await axios.post('/api/v1/patients/patient-by-an', { an }, { headers: authHeaders() });
        const row = Array.isArray(p.data?.data) ? p.data.data[0] : p.data?.data;
        const ward = String(row?.ward ?? '');
        if (!ward) return;
        const rows = await wardPatients(ward);
        if (alive) setHome({ ward, wardName: String(row?.ward_name ?? row?.wardName ?? ''), list: rows });
      } catch {
        /* ดึงรายชื่อไม่ได้ = ไม่แสดงปุ่ม แบบบันทึกยังใช้ได้ตามปกติ */
      }
    })();
    return () => { alive = false; };
  }, [an]);

  const idx = list.findIndex(r => r.an === an);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  const goTo = useCallback((t: Pt | null, wardName?: string) => {
    if (!t) return;
    const go = () => (onSelect
      ? onSelect(t.row, wardName ?? wardNameRef.current)
      : router.push(`/ipd/nursing-records/${encodeURIComponent(module ?? '')}/${encodeURIComponent(t.an)}`));
    if (!unsaved) { go(); return; }
    modal.confirm({
      title: 'ยังไม่ได้บันทึก',
      content: `ข้อความที่กรอกไว้ของผู้ป่วยรายนี้จะหายไป ต้องการไปเตียง ${t.bed || '-'} หรือไม่?`,
      okText: 'ไปต่อโดยไม่บันทึก', cancelText: 'อยู่หน้านี้', okButtonProps: { danger: true }, onOk: go,
    });
  }, [modal, module, router, onSelect]);

  /* ── รายชื่อเตียงให้เลือกเอง: กดปุ่มค้าง / กดกลางแถบ / กดลูกศรบนแป้นค้าง ── */
  const [pickOpen, setPickOpen] = useState(false);
  const [q, setQ] = useState('');
  /* สลับดูหออื่นในรายชื่อ — ยังไม่เปลี่ยนหน้าจนกว่าจะกดเลือกผู้ป่วย */
  const [wards, setWards] = useState<Ward[]>([]);
  const [browse, setBrowse] = useState('');
  const [other, setOther] = useState<WardPatients>({ ward: '', wardName: '', list: [] });
  const viewWard = browse || home.ward;
  const viewingHome = viewWard === home.ward;
  const viewLoading = !viewingHome && other.ward !== viewWard;
  const viewList = viewingHome ? list : viewLoading ? [] : other.list;
  const homeName = wards.find(w => w.his_code === home.ward)?.ward_name || home.wardName || (home.ward ? `หอ ${home.ward}` : '');

  useEffect(() => {
    let alive = true;
    axios.get('/api/v1/system/wardsV1', { headers: authHeaders() })
      .then(res => { if (alive) setWards(Array.isArray(res.data) ? res.data : res.data?.data ?? []); })
      .catch(() => { /* ไม่มีรายชื่อหอ = สลับหอไม่ได้ แต่เลื่อนเตียงในหอเดิมได้ */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (viewingHome || !viewWard) return;
    let alive = true;
    wardPatients(viewWard)
      .catch(() => [] as Pt[])
      .then(rows => { if (alive) setOther({ ward: viewWard, wardName: '', list: rows }); });
    return () => { alive = false; };
  }, [viewWard, viewingHome]);

  const openPicker = useCallback(() => { setQ(''); setBrowse(''); setPickOpen(true); }, []);
  useEffect(() => { wardNameRef.current = homeName; }, [homeName]);
  const pick = (t: Pt) => {
    setPickOpen(false);
    if (t.an !== an) goTo(t, wards.find(w => w.his_code === viewWard)?.ward_name ?? homeName);
  };
  const shown = viewList.filter(r => {
    const k = q.trim().toLowerCase();
    return !k || r.bed.toLowerCase().includes(k) || r.name.toLowerCase().includes(k);
  });
  /* เลื่อนให้เห็นเตียงปัจจุบันเมื่อเปิดรายชื่อ */
  const curRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { if (pickOpen) setTimeout(() => {
    const el = curRef.current;
    const box = el?.parentElement;
    /* เลื่อนเฉพาะในรายชื่อ — scrollIntoView จะพาหน้าแบบบันทึกข้างหลังเลื่อนตาม */
    if (el && box) box.scrollTop = el.offsetTop - box.offsetTop - (box.clientHeight - el.clientHeight) / 2;
  }, 50); }, [pickOpen]);

  /* กดปุ่มค้าง ≥ 450 ms = เปิดรายชื่อ (ไม่เลื่อนคน) */
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const pressStart = () => {
    longPressed.current = false;
    pressTimer.current = setTimeout(() => { longPressed.current = true; openPicker(); }, 450);
  };
  const pressEnd = () => { if (pressTimer.current) clearTimeout(pressTimer.current); };
  /* ปล่อยหลังกดค้างจะยิง click ตามมา — กินทิ้ง ไม่ให้เลื่อนคน */
  const onArrowClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (longPressed.current) { longPressed.current = false; return; }
    goTo(e.currentTarget.dataset.dir === 'prev' ? prev : next);
  };

  /*
    แป้นพิมพ์: แตะ ← → = เลื่อนคน (ทำตอนปล่อยแป้น) · กดค้าง (แป้นส่งซ้ำ) = เปิดรายชื่อ
    ไม่ได้พิมพ์อยู่เท่านั้น · Alt+← → ใช้ได้ทุกที่
  */
  useEffect(() => {
    let held = false;
    let armed: 'ArrowLeft' | 'ArrowRight' | null = null;
    const blocked = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      if ((typing && !e.altKey) || e.ctrlKey || e.metaKey || e.defaultPrevented) return true;
      /* มีหน้าต่าง/ลิ้นชัก/รายชื่อเปิดอยู่ ลูกศรเป็นของหน้าต่างนั้น */
      /* อยู่ในลิ้นชัก: ลิ้นชักของตัวเองเปิดอยู่ได้หนึ่งอัน มีซ้อนอีกอันจึงนับว่าถูกบัง */
      return document.querySelectorAll('.ant-drawer-open').length > (inDrawer ? 1 : 0)
        || !!document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-image-preview-wrap, .pt-nav-picker');
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (blocked(e)) { armed = null; return; }
      e.preventDefault();
      if (e.repeat) { if (!held) { held = true; openPicker(); } return; }
      held = false;
      armed = e.key;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key !== armed) return;
      armed = null;
      if (held) { held = false; return; }
      goTo(e.key === 'ArrowLeft' ? prev : next);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); };
  }, [goTo, prev, next, openPicker, inDrawer]);

  if (idx < 0) return null;
  const current = list[idx];
  const btn = 'inline-flex min-h-9 min-w-11 cursor-pointer justify-center select-none [-webkit-touch-callout:none] items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-white';

  const picker = (
    <div className="pt-nav-picker" style={{ width: 'min(300px, calc(100vw - 48px))' }}>
      {wards.length > 0 && (
        /* เมนูของ Select ต้องอยู่ในกล่องนี้ ไม่งั้นกดเลือกหอจะนับเป็นคลิกนอกกล่อง รายชื่อปิดก่อนได้เลือก */
        <Select size="small" showSearch optionFilterProp="label" aria-label="เลือกหอผู้ป่วย" style={{ width: '100%', marginBottom: 6 }}
          value={viewWard || undefined} onChange={v => { setBrowse(v); setQ(''); }}
          getPopupContainer={el => el.parentElement as HTMLElement}
          options={wards.map(w => ({ value: w.his_code, label: w.ward_name }))} />
      )}
      <Input autoFocus allowClear size="small" placeholder="ค้นหาเตียง หรือชื่อ" value={q} onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && shown[0]) pick(shown[0]); if (e.key === 'Escape') setPickOpen(false); }} />
      <div role="listbox" aria-label="ผู้ป่วยในหอ" style={{ maxHeight: 360, overflowY: 'auto', marginTop: 6 }}>
        {viewLoading && <div style={{ padding: 12, textAlign: 'center' }}><Spin size="small" /></div>}
        {!viewLoading && shown.length === 0 && (
          <div style={{ padding: 12, textAlign: 'center', opacity: 0.6, fontSize: 13 }}>{viewList.length ? 'ไม่พบ' : 'หอนี้ไม่มีผู้ป่วย'}</div>
        )}
        {shown.map(r => {
          const cur = r.an === an;
          return (
            <button key={r.an} type="button" role="option" aria-selected={cur} ref={cur ? curRef : undefined} onClick={() => pick(r)}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors ${cur ? 'bg-teal-500/15 font-semibold' : 'hover:bg-slate-500/10'}`}>
              <span className={`inline-flex min-w-12 justify-center rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${cur ? 'bg-[#006b5f] text-white' : 'bg-slate-500/15'}`}>
                {r.bed || '-'}
              </span>
              <span className="min-w-0 flex-1 truncate">{r.name || r.an}</span>
              {cur && <span className="text-[11px] opacity-70">อยู่ที่นี่</span>}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 11, opacity: 0.6, marginTop: 6 }}>Enter = เลือกรายการแรก · Esc = ปิด</div>
    </div>
  );

  return (
    <nav aria-label="เลื่อนไปผู้ป่วยเตียงอื่น"
      className="flex items-center gap-0.5 rounded-full border border-white/25 bg-white/10 p-0.5 text-white print:hidden">
        <button type="button" className={btn} disabled={!prev} data-dir="prev" title={prev ? `เตียง ${prev.bed || '-'} · ${prev.name} (←) · กดค้างเพื่อเลือกเตียง` : 'คนแรกของหอ'} onPointerDown={pressStart} onPointerUp={pressEnd} onPointerLeave={pressEnd} onContextMenu={e => e.preventDefault()} onClick={onArrowClick} aria-label="ผู้ป่วยเตียงก่อนหน้า (กดค้างเพื่อเลือกเตียง)">
          <PiCaretLeftBold /> {prev ? prev.bed || '-' : ''}
        </button>
      <Popover open={pickOpen} onOpenChange={o => (o ? openPicker() : setPickOpen(false))} trigger="click" placement="bottom"
        content={picker} title={viewLoading ? 'กำลังโหลดรายชื่อ…' : `ผู้ป่วยในหอ (${viewList.length} ราย)${viewingHome ? '' : ' · คนละหอกับที่เปิดอยู่'}`} destroyOnHidden>
        <button type="button" className={`${btn} font-normal`} aria-haspopup="listbox" aria-expanded={pickOpen}
          title={`${homeName} · เตียง ${current.bed || '-'} · ${current.name} (${idx + 1}/${list.length})`}
          aria-label={`${homeName} เตียง ${current.bed || '-'} ${current.name} — เปลี่ยนผู้ป่วยหรือหอ`}>
          <PiListBulletsBold className="shrink-0" />
          {/* สองบรรทัด: หอ / เตียง + ชื่อ — ยาวเกินตัดด้วย … ดูเต็มได้จาก title และในรายชื่อ */}
          <span className="flex min-w-0 max-w-40 flex-col text-left leading-tight min-[1440px]:max-w-64 max-sm:max-w-44">
            <span className="truncate text-[11px] opacity-80">{homeName}</span>
            <span className="truncate font-semibold tabular-nums">เตียง {current.bed || '-'} · {current.name || an}</span>
          </span>
        </button>
      </Popover>
        <button type="button" className={btn} disabled={!next} data-dir="next" title={next ? `เตียง ${next.bed || '-'} · ${next.name} (→) · กดค้างเพื่อเลือกเตียง` : 'คนสุดท้ายของหอ'} onPointerDown={pressStart} onPointerUp={pressEnd} onPointerLeave={pressEnd} onContextMenu={e => e.preventDefault()} onClick={onArrowClick} aria-label="ผู้ป่วยเตียงถัดไป (กดค้างเพื่อเลือกเตียง)">
          {next ? next.bed || '-' : ''} <PiCaretRightBold />
        </button>
    </nav>
  );
}
