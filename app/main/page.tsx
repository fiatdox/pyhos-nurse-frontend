'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Select, Skeleton } from 'antd';
import { PiEyeBold, PiShieldCheckBold, PiSquaresFourBold, PiUserBold } from 'react-icons/pi';
import Navbar from '../components/Navbar';
import { useMenuAccess } from '../lib/useMenuAccess';
import { MENU_ACCESS_ITEM, RX_RETENTION_ITEM, RX_MISSING_HN_ITEM, RX_OCR_ITEM, RX_FILE_VIEW_ITEM, RX_CHEMO_ITEM, LOGIN_OTP_ITEM, SERVER_MONITOR_ITEM, GROUPS } from '../lib/menu';
import HomeMenu, { type HomeGroup } from './HomeMenu';
import { getUserProfile } from '../lib/auth';
import { setViewAs, viewAsLabel, VIEW_AS_OPTIONS, type ViewAs } from '../lib/viewAs';

/**
 * หน้าหลักหลังเข้าระบบ — ส่วนหัวทักทาย + "ทำบ่อย" (ปักหมุด) + "เมนูทั้งหมด" แยกแท็บตามหมวด (HomeMenu.tsx)
 *
 * การ์ดทุกใบมาจากสารบัญเมนู (lib/menu.tsx) ผ่านตัวกรองเดียวกับแถบบนและลิ้นชักซ้าย
 * จึงเห็นตรงกันทุกที่เสมอ ถ้าหน้านี้ถือรายการของตัวเอง วันหนึ่งจะมีการ์ดที่พาไปหน้าที่
 * แถบบนซ่อนไว้แล้ว หรือมีเมนูใหม่ที่แถบบนมีแต่หน้านี้ไม่มี
 *
 * การ์ดที่ซ่อนไว้ไม่ใช่การกันสิทธิ์ คนที่รู้ URL ยังพิมพ์เข้าไปได้
 * การกันข้อมูลจริงอยู่ที่ endpoint ฝั่งเซิร์ฟเวอร์
 */

/*
  สีประจำหมวด [โหมดสว่าง, โหมดมืด] ใช้กับไอคอนเท่านั้น ตัวหนังสือใช้สีเทาของระบบ

  ต้องมีสองค่า เพราะเฉดเข้มที่อ่านชัดบนพื้นขาว จมหายไปบนพื้นมืด
  (เขียวเข้มของ IPD กับเทาเข้มของหมวดตั้งค่ามองแทบไม่เห็นตอนลองในโหมดมืด)
  ค่าเป็นสีคงที่ ไม่ใช่ teal-600 / red-400 เพราะ globals.css พลิกไล่เฉดของ Tailwind ในโหมดมืด
  ใช้ชื่อคลาสสีจะได้เฉดที่กลับด้านซ้อนเข้าไปอีกชั้น
*/
const SECTION_COLOR: Record<string, [light: string, dark: string]> = {
  base: ['#0891b2', '#22d3ee'],
  ipd: ['#006b5f', '#2dd4bf'],
  /* Clinical Pathway — อำพัน แยกจากแดงของ IC และชมพูของงานบริจาคโลหิต */
  special: ['#b45309', '#fbbf24'],
  pharmacy: ['#7c3aed', '#a78bfa'],
  ic: ['#dc2626', '#f87171'],
  /* เดิมส้ม #ea580c ใกล้แดงของ IC จนแยกหมวดไม่ออก — หมวดอาหารใช้เขียวมะนาว คัดกรอง/ประเมินใช้น้ำเงิน */
  nutrition: ['#4d7c0f', '#a3e635'],
  'nutrition-care': ['#1d4ed8', '#60a5fa'],
  /* งานบริจาคโลหิต — ชมพูเลือดหมู ไม่ใช้แดงสดซ้ำกับหมวด IC */
  'blood-bank': ['#be185d', '#f472b6'],
  settings: ['#475569', '#94a3b8'],
  admin: ['#334155', '#cbd5e1'],
};
const DEFAULT_COLOR: [string, string] = ['#006b5f', '#2dd4bf'];

const Main = () => {
  const access = useMenuAccess();
  /*
    ชื่ออยู่ใน sessionStorage ซึ่งฝั่งเซิร์ฟเวอร์ไม่มี
    อ่านผ่าน useSyncExternalStore ให้รอบเซิร์ฟเวอร์ได้ค่าว่างแล้วค่อยเติมชื่อตอนอยู่ในเบราว์เซอร์
    โปรไฟล์ไม่เปลี่ยนระหว่างอยู่หน้านี้ จึงไม่ต้องติดตามการเปลี่ยนแปลง
  */
  const name = useSyncExternalStore(
    () => () => {},
    () => String(getUserProfile()?.name ?? ''),
    () => '',
  );

  /* วันเวลาบนส่วนหัว — เริ่มที่ null ให้รอบเซิร์ฟเวอร์กับเบราว์เซอร์ได้ HTML เดียวกัน แล้วเดินทุกนาที */
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);
  const hour = now?.getHours();
  const greeting = hour === undefined ? 'สวัสดี' : hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';

  /* "ใครเห็นหมวดนี้" จากกลุ่มเริ่มต้นของหมวด — ข้อยกเว้นรายคนดูที่หน้าสิทธิ์การมองเห็นเมนู */
  const groupLabel = (keys: string[]) => keys
    .filter(k => k !== 'admin')
    .map(k => GROUPS.find(g => g.key === k)?.label ?? k)
    .join(' · ');

  /*
    หมวดของบริษัทผู้รับจ้างไม่ขึ้นที่นี่ แม้แอดมินจะตั้งให้กลุ่มอื่นเห็นก็ตาม
    หน้าพวกนั้นใช้บัญชีบริษัทซึ่งเป็นคนละคุกกี้กับเจ้าหน้าที่ กดจากตรงนี้ไปจะเปิดไม่ได้
  */
  const groups: HomeGroup[] = [
    ...access.sections
      .filter(({ section }) => section.key !== 'vendor')
      .map(({ section, items }) => ({
        key: section.key,
        title: section.heading,
        hint: groupLabel(section.groups) ? `สำหรับ ${groupLabel(section.groups)}` : '',
        icon: section.icon,
        color: SECTION_COLOR[section.key] ?? DEFAULT_COLOR,
        items,
      })),
    { key: 'base', title: 'ทั่วไป', hint: 'ใช้ได้ทุกคน', icon: PiSquaresFourBold, color: SECTION_COLOR.base, items: access.baseLinks },
    ...(access.showAdmin
      ? [{
        key: 'admin', title: 'ผู้ดูแลระบบ', hint: 'เฉพาะแอดมิน', icon: PiShieldCheckBold, color: SECTION_COLOR.admin,
        items: [MENU_ACCESS_ITEM, RX_RETENTION_ITEM, RX_MISSING_HN_ITEM, RX_OCR_ITEM, RX_FILE_VIEW_ITEM, RX_CHEMO_ITEM, LOGIN_OTP_ITEM, SERVER_MONITOR_ITEM],
      }]
      : []),
  ].filter(g => g.items.length > 0);

  const meta = !access.ready
    ? 'กำลังโหลดเมนูของคุณ...'
    : access.groupLabels.length > 0
      ? `กลุ่มผู้ใช้: ${access.groupLabels.join(' · ')}${access.majorName ? ` · ${access.majorName}` : ''}`
      : access.majorName || 'ยังไม่ได้จัดกลุ่มผู้ใช้';

  return (
    <div className="bg-slate-50 min-h-screen font-sans">
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-5 pt-6 pb-12 flex flex-col gap-7">
        {/*
          ส่วนหัว: ทักทาย + ผู้ใช้ + วันเวลา
          สีบนการ์ดเป็นค่าคงที่ การ์ดเป็นเขียวตายตัวทั้งสองโหมด
          ถ้าใช้คลาสสีของ Tailwind โหมดมืดจะพลิกเป็นเฉดเข้มแล้วจมหายไปกับพื้น (ดู globals.css)
        */}
        <section
          aria-label="ข้อมูลผู้ใช้งาน"
          className="relative overflow-hidden rounded-[18px] px-[18px] py-5 sm:px-7 sm:py-6 text-white
            bg-[linear-gradient(135deg,#053a33_0%,#006a5a_60%,#0b7d6b_100%)]
            after:content-[''] after:absolute after:-right-15 after:-top-15 after:w-60 after:h-60 after:rounded-full after:bg-white/5 after:pointer-events-none"
        >
          <div className="relative z-1 flex items-center gap-4">
            <span
              className="w-12 h-12 sm:w-[58px] sm:h-[58px] shrink-0 grid place-items-center rounded-full text-[22px] bg-white/18 border-2 border-white/40"
              aria-hidden
            >
              <PiUserBold />
            </span>
            <div className="min-w-0">
              <div className="text-sm text-white/80">{greeting}</div>
              <h1 className="m-0 text-xl sm:text-2xl font-bold leading-normal text-white truncate">{name || 'ยินดีต้อนรับ'}</h1>
              <div className="text-[13px] text-white/80">{meta}</div>
            </div>
            <div className="hidden sm:block ml-auto text-right text-[13px] leading-relaxed text-white/85 whitespace-nowrap">
              {now ? (
                <>
                  {now.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  <br />
                  {now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                </>
              ) : '\u00a0'}
            </div>
          </div>
        </section>

        {/* แอดมินเท่านั้น: ดูว่าผู้ใช้แต่ละกลุ่มเห็นเมนูอะไร — เปลี่ยนแค่เมนู ไม่ได้เปลี่ยนสิทธิ์ของบัญชี */}
        {access.isAdmin && (
          <section aria-label="ดูเมนูในมุมมองของผู้ใช้" className="flex flex-col gap-2 -mb-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label htmlFor="view-as" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700">
                <PiEyeBold aria-hidden /> ดูเมนูในมุมมองของ
              </label>
              <Select<ViewAs | 'me'>
                id="view-as" className="w-full sm:w-64"
                value={access.viewAs ?? 'me'}
                onChange={v => setViewAs(v === 'me' ? null : v)}
                options={[{ value: 'me', label: 'ตัวเอง (แอดมิน)' }, ...VIEW_AS_OPTIONS]}
              />
              {access.viewAs && (
                <span className="text-[13px] text-gray-500">
                  เมนูตามที่กลุ่ม{viewAsLabel(access.viewAs)}เห็น · สิทธิ์ของบัญชีคุณยังเป็นแอดมินเหมือนเดิม
                </span>
              )}
            </div>
            {access.viewAsFailed && (
              <Alert type="warning" showIcon title="อ่านตารางสิทธิ์เมนูไม่ได้ จึงยังแสดงเมนูของคุณเอง ลองโหลดหน้าใหม่อีกครั้ง" />
            )}
          </section>
        )}

        {/*
          ยังไม่รู้กลุ่มของผู้ใช้ ให้วาดโครงไว้ก่อน ไม่วาดเมนูทุกอันแล้วค่อยซ่อน
          เพราะเมนูที่โผล่มาครึ่งวินาทีก่อนหายไปก็ถูกกดได้ แล้วผู้ใช้จะงงว่ามันหายไปไหน
        */}
        {!access.ready ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          /* key: สลับมุมมองแล้วเริ่มที่แท็บแรกของกลุ่มนั้น */
          <HomeMenu key={access.viewAs ?? 'me'} groups={groups} preview={access.viewAs !== null} />
        )}

        {/*
          คนที่ไม่อยู่กลุ่มไหนเลย (แพทย์ การเงิน พัสดุ ฯลฯ) ยังมีหมวดทั่วไปให้ใช้
          จึงบอกไว้ตรงนี้ว่าทำไมเห็นน้อย จะได้รู้ว่าต้องติดต่อใคร ไม่ใช่คิดว่าระบบพัง
        */}
        {access.ready && (access.viewAs === 'other' || (access.viewAs === null && access.groupLabels.length === 0)) && (
          <p className="text-sm text-gray-500 m-0">
            บัญชีนี้ยังไม่อยู่ในกลุ่มงานที่ระบบรู้จัก จึงเห็นเฉพาะเมนูทั่วไป
            ถ้าต้องใช้เมนูอื่น ติดต่อผู้ดูแลระบบ
          </p>
        )}
      </div>
    </div>
  );
};

export default Main;
