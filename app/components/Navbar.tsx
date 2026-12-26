'use client';

import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Drawer, Menu, ConfigProvider, Checkbox, Alert, Spin, Typography, Segmented } from 'antd';
import type { IconType } from 'react-icons';
import {
    PiSparkleBold, PiListChecksBold, PiMoonBold, PiUserCircleBold, PiSignOutBold,
    PiMoneyWavyBold, PiCalendarXBold, PiBuildingsBold, PiHouseBold, PiSquaresFourBold, PiEyeBold, PiXBold,
} from 'react-icons/pi';
import { useThemeMode, type ThemeMode } from '../lib/theme';
import Link from 'next/link';
import { MENU, BASE_LINKS, MENU_ACCESS_ITEM, RX_RETENTION_ITEM, RX_MISSING_HN_ITEM, RX_OCR_ITEM, RX_FILE_VIEW_ITEM, RX_CHEMO_ITEM, LOGIN_OTP_ITEM, SERVER_MONITOR_ITEM } from '../lib/menu';
import { useMenuAccess } from '../lib/useMenuAccess';
import { FormSkeleton } from './Skeletons';
import { getUserProfile } from '../lib/auth';
import { setViewAs, viewAsLabel } from '../lib/viewAs';
import { NavbarExtra, useWideNavbar } from './NavbarExtra';

interface AiSetting {
    enabled: boolean;
    updated_at: string | null;
    updated_by: string | null;
    /** ผู้ใช้คนนี้เป็นผู้ดูแลระบบหรือไม่ — เซิร์ฟเวอร์เป็นคนบอก */
    can_manage: boolean;
}

/**
 * หัวข้อคั่นกลุ่มเมนูในลิ้นชักตั้งค่า
 *
 * เมนูตั้งค่ายาวขึ้นเรื่อยๆ จนหาของไม่เจอ จึงแบ่งเป็นหมวดตามลำดับที่ใช้งานจริง
 * เส้นคั่นอยู่บนหัวข้อ ไม่ใช่ใต้ เพราะหัวข้อควรติดกับรายการที่มันคุมอยู่
 */
const DrawerSection = ({ label }: { label: string }) => (
    <div className="mt-4 mb-1 pt-3 px-2 border-t border-white/15 text-[11px] font-semibold tracking-wide text-white/70">
        {label}
    </div>
);

/*
  ลิ้นชักทั้งสองข้างเป็นพื้นเขียวเข้มเสมอ ไม่ว่าจะโหมดสว่างหรือมืด สีข้างในจึงต้องเป็นค่าตายตัว
  (ขาว ขาวโปร่ง หรือ hex) ห้ามใช้สเกลสีของ Tailwind เพราะโหมดมืดพลิกสเกลพวกนั้นทั้งชุด (globals.css)
  เดิม text-red-100 ของปุ่มออกจากระบบกลายเป็นแดงเข้มเกือบมองไม่เห็นในโหมดมืด

  ตัวที่ชนกับ antd ต้องมี ! เพราะ CSS ของ antd ไม่ได้อยู่ใน layer จึงชนะคลาส Tailwind ธรรมดา
  เดิมปุ่มปิด (X) จึงเป็นสีเทาเข้มบนพื้นเขียวในโหมดสว่าง

  ปลายล่างของพื้นไล่สีเข้มขึ้นจาก #008f7f เป็น #00786b ตัวหนังสือขาวบนสีเดิมได้แค่ 4:1
  เมนูกลุ่มผู้ดูแลระบบที่อยู่ล่างสุดจึงอ่านยากกว่าข้างบน

  พื้นเขียวต้องยืดตามเนื้อหา (min-h-full ไม่ใช่ h-full) — จอเตี้ยหรือเมนูยาวจนต้องเลื่อน
  แถวที่ล้นจะหลุดออกนอกพื้นเขียวไปอยู่บนพื้นของลิ้นชักซึ่งเป็นสีขาว
  เดิมปุ่มออกจากระบบ (ชมพูอ่อน) จึงแทบมองไม่เห็นตอนเลื่อนลงไปสุด
  พื้นของส่วนที่เลื่อนได้ก็ตั้งเป็นเขียวไว้อีกชั้น เผื่อเลื่อนเกินขอบ (overscroll บนจอสัมผัส)
  แถบเลื่อนเป็นขาวโปร่งบนพื้นใส แทนแถบเทาอ่อนของเบราว์เซอร์ที่ดูหลุดจากพื้นเขียว
*/
const DRAWER_CLASS = '[&_.ant-drawer-body]:p-0 [&_.ant-drawer-body]:bg-[#00786b]! [&_.ant-drawer-body]:[scrollbar-color:rgba(255,255,255,0.35)_transparent] [&_.ant-drawer-body]:[scrollbar-width:thin] [&_.ant-drawer-content]:bg-transparent [&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-header]:border-b-white/10! [&_.ant-drawer-close]:text-white!';
const DRAWER_STYLES = { body: { padding: 0 }, mask: { backgroundColor: 'rgba(0, 0, 0, 0.2)' }, wrapper: { boxShadow: 'none' } };
const DRAWER_PANEL = 'flex flex-col min-h-full bg-linear-to-b from-[#005a50] to-[#00786b] p-4 text-white';

/*
  ลิ้นชักเมนู (ซ้าย) — พื้นมีมิติ: เขียวเข้มไล่ลง + แสงเรืองมุมบนซ้าย (teal) และมุมล่างขวา (emerald) + ลายจุดจาง
  แสงเรืองโปร่ง ≤ 0.3 และพื้นปลายล่างยังเข้มกว่า #00786b ตัวหนังสือขาวจึงยังอ่านได้ ≥ 4.5:1 ทั้งแผง
  สีทั้งหมดเป็นค่าตายตัว (ดูหมายเหตุด้านบน) · ลายจุดเลื่อนตามเนื้อหา (background-attachment: local)
*/
const LEFT_DRAWER_CLASS = DRAWER_CLASS.replace('[&_.ant-drawer-header]:bg-[#005a50]', '[&_.ant-drawer-header]:bg-[linear-gradient(100deg,#003b35_0%,#00584e_100%)]!') + ' [&_.ant-drawer-header]:shadow-[0_6px_16px_-8px_rgba(0,0,0,0.45)] [&_.ant-drawer-header]:relative [&_.ant-drawer-header]:z-10';
const LEFT_PANEL_STYLE: React.CSSProperties = {
    backgroundImage: [
        'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1.2px)',
        'radial-gradient(130% 45% at 0% 0%, rgba(45,212,191,0.30) 0%, transparent 60%)',
        'radial-gradient(110% 40% at 100% 100%, rgba(16,185,129,0.28) 0%, transparent 65%)',
        'linear-gradient(180deg, #00433c 0%, #005a50 45%, #006c60 100%)',
    ].join(', '),
    backgroundSize: '16px 16px, 100% 100%, 100% 100%, 100% 100%',
    backgroundAttachment: 'local',
};

/** ตัวเลือกบนพื้นเขียว — ค่าเริ่มต้นของ antd เป็นแถบขาว (สว่าง) หรือแถบดำ (มืด) ซึ่งดูหลุดออกจากลิ้นชัก */
const DRAWER_THEME = {
    components: {
        Segmented: {
            trackBg: 'rgba(255, 255, 255, 0.12)',
            itemColor: 'rgba(255, 255, 255, 0.85)',
            itemHoverColor: '#ffffff',
            itemHoverBg: 'rgba(255, 255, 255, 0.10)',
            itemActiveBg: 'rgba(255, 255, 255, 0.18)',
            itemSelectedBg: '#ffffff',
            itemSelectedColor: '#005a50',
        },
    },
};

/** แถวลิงก์ในลิ้นชักตั้งค่า — ไอคอนชุดเดียวกัน (Phosphor Bold) ทุกแถว ไอคอนเส้นบางจะดูเป็นสีเทาทั้งที่เป็นสีขาว */
const DrawerLink = ({ href, icon: Icon, label, onClick }: { href: string; icon: IconType; label: string; onClick: () => void }) => (
    <Link href={href} onClick={onClick}>
        <div className="flex items-center gap-3 p-2 hover:bg-white/10 rounded cursor-pointer transition-colors text-white">
            <Icon className="w-5 h-5 shrink-0" />
            <span>{label}</span>
        </div>
    </Link>
);

/**
 * ลิงก์บนแถบเขียว — หน้าที่อยู่ตอนนี้มีพื้นสว่างกว่าและขีดขาวด้านล่าง
 * เดิมมีแค่พื้นโปร่ง 15% ซึ่งแทบไม่ต่างจากตอนเอาเมาส์ชี้ ผู้ใช้จึงไม่รู้ว่าอยู่หน้าไหน
 */
const topLinkClass = (active: boolean) =>
    `relative px-3 py-2 rounded-md text-sm font-medium text-white! hover:text-white! transition-colors hover:bg-white/10
     focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white
     ${active ? 'bg-white/20 after:absolute after:left-3 after:right-3 after:-bottom-1.5 after:h-0.5 after:rounded-full after:bg-[#ffffff]' : ''}`;

/** ปุ่มไอคอนบนแถบเขียว — มีกรอบโฟกัสให้คนที่ใช้คีย์บอร์ดเห็นว่าอยู่ปุ่มไหน (เดิมปิดกรอบโฟกัสทิ้ง) */
const ICON_BTN = 'p-2 rounded-md text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/** ตัวอักษรแรกของชื่อ (ข้ามคำนำหน้า) ใช้เป็นรูปประจำตัวแบบง่าย */
const initialOf = (name: string) => {
    const bare = name.replace(/^(นางสาว|นาง|นาย|น\.ส\.|ดร\.|นพ\.|พญ\.|ภก\.|ภญ\.)\s*/, '').trim();
    return bare.charAt(0) || '?';
};

/** true = หน้านี้ถูกเปิดอยู่ในลิ้นชัก (เช่น แบบบันทึกจากทะเบียนผู้ป่วย) — ไม่แสดงแถบเมนูซ้ำ */
export const NavbarHiddenContext = createContext(false);

const NavbarBar = () => {
    const [openLeft, setOpenLeft] = useState(false);
    const [openRight, setOpenRight] = useState(false);
    const { mode, resolved, setMode } = useThemeMode();
    const router = useRouter();
    const pathname = usePathname();

    /* อยู่หน้าใดหน้าหนึ่งในหมวดเมนู — ใช้ไฮไลต์ปุ่ม "ระบบงาน" บนแถบ */
    const inSection = MENU.some(sec => sec.items.some(i => i.href === pathname));

    /* ชื่อจาก sessionStorage มีแค่ฝั่งเบราว์เซอร์ อ่านหลัง mount กันวาดไม่ตรงกับเซิร์ฟเวอร์ */
    const [profile, setProfile] = useState<{ name: string; position: string }>({ name: '', position: '' });
    useEffect(() => {
        const p = getUserProfile();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- อ่าน sessionStorage ครั้งเดียวหลัง mount
        setProfile({ name: String(p?.name ?? ''), position: String(p?.position_name ?? '') });
    }, []);

    const showLeftDrawer = () => setOpenLeft(true);
    const onCloseLeft = () => setOpenLeft(false);

    const showRightDrawer = () => setOpenRight(true);
    const onCloseRight = () => setOpenRight(false);

    /**
     * ค่าตั้งผู้ช่วย AI ระดับระบบ
     *
     * can_manage มาจากเซิร์ฟเวอร์ (ตารางบทบาทใน core_kon) ไม่ได้เดาจากตำแหน่งฝั่งหน้าจอ
     * และการซ่อนเมนูเป็นแค่ความสะดวก การกันจริงอยู่ที่เซิร์ฟเวอร์ซึ่งตรวจสิทธิ์ทุกครั้งที่บันทึก
     */
    const [aiSetting, setAiSetting] = useState<AiSetting | null>(null);
    const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
    const [aiSaving, setAiSaving] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);

    const authHeaders = useCallback((): Record<string, string> => {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        return token ? { Authorization: `Bearer ${token}` } : {};
    }, []);

    useEffect(() => {
        (async () => {
            try {
                const res = await fetch('/api/v1/system/ai-setting', { headers: authHeaders() });
                const json = await res.json();
                if (json?.success) setAiSetting(json.data);
            } catch {
                // อ่านค่าไม่ได้ก็แค่ไม่แสดงเมนู ไม่ต้องรบกวนผู้ใช้
            }
        })();
    }, [authHeaders]);

    /**
     * สิทธิ์งานโภชนาการ — ผูกกับกลุ่มงานจริงในทะเบียนบุคลากร ไม่ได้เดาจากฝั่งหน้าจอ
     * ซ่อนเมนูเป็นแค่ความสะดวก การกันจริงอยู่ที่เซิร์ฟเวอร์ซึ่งตรวจทุกครั้งที่กดรับรายการ
     */
    /*
      กลุ่มของผู้ใช้เป็นตัวตัดสินว่าเมนูไหนขึ้น (ดู lib/useMenuAccess)
      ของเดิมถามเฉพาะ "เป็นเจ้าหน้าที่โภชนาการไหม" ซึ่งตอบได้แค่เมนูเดียว
      ตอนนี้ทุกหมวดใช้กลไกเดียวกัน และผู้ดูแลระบบเปิด/ปิดรายหมวดได้เอง
    */
    const access = useMenuAccess();
    const settingsItems = access.sections.find(s => s.section.key === 'settings')?.items ?? [];
    const fteLink = BASE_LINKS.find(l => l.key === 'base.fte')!;

    const toggleAi = async (enabled: boolean) => {
        setAiSaving(true);
        setAiError(null);
        try {
            const res = await fetch('/api/v1/system/ai-setting', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify({ enabled }),
            });
            const json = await res.json();
            if (json?.success) setAiSetting(json.data);
            else setAiError(json?.message || 'บันทึกไม่สำเร็จ');
        } catch {
            setAiError('บันทึกไม่สำเร็จ กรุณาลองใหม่');
        } finally {
            setAiSaving(false);
        }
    };

    const handleLogout = async () => {
        const token = document.cookie.split('; ').find(row => row.startsWith('token='))?.split('=')[1];
        await fetch('/api/v1/logout', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} });
        document.cookie = 'token=; Max-Age=0; path=/';
        sessionStorage.clear();
        router.push("/");
    };

    const extra = useContext(NavbarExtra);
    const wide = useWideNavbar();
    const secondRow = !!extra && !wide;
    /* แถวที่สองทำให้หัวสูงขึ้น — แผงที่ตรึง (sticky) ในหน้าใช้ค่านี้เลื่อนลงตาม จะได้ไม่มุดใต้หัว */
    useEffect(() => {
        if (!secondRow) return;
        document.documentElement.style.setProperty('--nav-extra', '48px');
        return () => { document.documentElement.style.removeProperty('--nav-extra'); };
    }, [secondRow]);

    return (
        <nav className="bg-[#006b5f] shadow-lg sticky top-0 z-50">
            <div className="max-w-full mx-auto px-2 sm:px-6 lg:px-8">
                <div className="relative flex items-center justify-between h-16">
                    {/* Hamburger Menu (Left) - Visible on Mobile only */}
                    <div className="absolute inset-y-0 left-0 flex items-center sm:hidden">
                        <button
                            onClick={showLeftDrawer}
                            aria-label="เปิดเมนูทั้งหมด"
                            className={ICON_BTN}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                            </svg>
                        </button>
                    </div>

                    <div className="flex-1 flex items-center justify-center sm:items-stretch sm:justify-start">
                        {/* Hamburger Menu (Left) */}
                        <div className="hidden sm:flex items-center mr-2">
                            <button
                                onClick={showLeftDrawer}
                                aria-label="เปิดเมนูทั้งหมด"
                                title="เมนูทั้งหมด"
                                className={ICON_BTN}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                                </svg>
                            </button>
                        </div>

                        <div className="shrink-0 flex items-center">

                            {/* ชื่อระบบ = ทางกลับหน้าหลัก */}
                            <Link href="/main" aria-label="หน้าหลัก" aria-current={pathname === '/main' ? 'page' : undefined}
                                title="หน้าหลัก · SAPA⁷ — System for Admission, Progress & Assessment (ระบบสารสนเทศทางการพยาบาล)"
                                className="ml-2 rounded-md px-1 py-1 text-xl font-bold text-white! transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
                                PYHOS x SAPA⁷
                            </Link>

                        </div>
                        <div className="hidden sm:block sm:ml-6">
                            <div className="flex space-x-4">
                                {/* เมนูย่อยแบบเดิม เปลี่ยนแค่รายการข้างในให้เป็นหน้าที่มีจริง */}
                                <div className="group">
                                    {/* อยู่หน้าใดหน้าหนึ่งในเมนูย่อย = ไฮไลต์ "ระบบงาน" ให้รู้ว่าอยู่ในหมวดนี้ */}
                                    <button className={`${topLinkClass(inSection)} flex items-center`} aria-haspopup="true">
                                        ระบบงาน
                                        <svg className="ml-1 h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                            <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                        </svg>
                                    </button>
                                    <div className="absolute left-0 top-16 w-full bg-white border-b border-gray-200 shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 z-50 before:absolute before:-top-4 before:h-4 before:w-full">
                                        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                                            {/* จำนวนคอลัมน์ตามกลุ่มที่มองเห็นจริง ไม่งั้นกลุ่มที่ 4 จะตกไปอยู่แถวล่างตัวเดียว */}
                                            <div className={`grid grid-cols-1 gap-8 p-6 ${
                                                access.sections.length >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'
                                            }`}>
                                                {access.sections.map(({ section, items }) => (
                                                    <div key={section.key}>
                                                        <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                                            <section.icon className="w-5 h-5 text-[var(--brand-text)]" />
                                                            {section.heading}
                                                        </h3>
                                                        <ul className="space-y-3">
                                                            {items.map(item => {
                                                                const active = pathname === item.href;
                                                                return (
                                                                    <li key={item.key}>
                                                                        <Link href={item.href} className="flex items-center gap-2 group/item">
                                                                            {/* ไอคอนจางกว่าตัวหนังสือ ให้ตายังอ่านชื่อเมนูก่อน */}
                                                                            <item.icon className={`w-4 h-4 shrink-0 ${
                                                                                active ? 'text-[var(--brand-text)]' : 'text-gray-400 group-hover/item:text-[var(--brand-text)]'
                                                                            }`} />
                                                                            <span className={`group-hover/item:text-[var(--brand-text)] ${
                                                                                active ? 'font-semibold text-[var(--brand-text)]' : 'text-gray-600'
                                                                            }`}>
                                                                                {item.label}
                                                                            </span>
                                                                        </Link>
                                                                    </li>
                                                                );
                                                            })}
                                                        </ul>
                                                    </div>
                                                ))}
                                                {/*
                                                  คนที่ไม่ได้อยู่กลุ่มไหนเลย (แพทย์ การเงิน พัสดุ ฯลฯ)
                                                  ต้องรู้ว่าทำไมไม่มีเมนู ไม่ใช่เจอกล่องเปล่าแล้วเดาว่าระบบพัง
                                                */}
                                                {access.ready && access.sections.length === 0 && (
                                                    <div className="text-sm text-gray-500 py-2">
                                                        บัญชีนี้ยังไม่ได้อยู่ในกลุ่มผู้ใช้ใด จึงเห็นเฉพาะเมนูพื้นฐาน
                                                        {access.majorName ? ` (กลุ่มงาน: ${access.majorName})` : ''}
                                                        <div className="text-xs text-gray-400 mt-1">
                                                            ถ้าต้องใช้เมนูของหน่วยงาน แจ้งผู้ดูแลระบบเพื่อเปิดให้กลุ่มงานนี้
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {access.baseLinks.map(item => (
                                    <Link
                                        key={item.key}
                                        href={item.href}
                                        aria-current={pathname === item.href ? 'page' : undefined}
                                        className={`${topLinkClass(pathname === item.href)} flex items-center gap-1.5`}
                                    >
                                        <item.icon className="w-4 h-4" aria-hidden />
                                        {item.label}
                                    </Link>
                                ))}
                            </div>
                        </div>
                    </div>
                    {extra && wide && <div className="ml-4 flex shrink-0 items-center">{extra}</div>}
                    <div className="absolute inset-y-0 right-0 flex items-center pr-2 sm:static sm:inset-auto sm:ml-6 sm:pr-0">
                        {/* แอดมินกำลังดูมุมมองของกลุ่มอื่น — เห็นทุกหน้าว่าอยู่มุมมองไหน กดเพื่อกลับ (มือถืออยู่ในลิ้นชักซ้าย) */}
                        {access.viewAs && (
                            <button
                                type="button"
                                onClick={() => setViewAs(null)}
                                title="กลับไปมุมมองของตัวเอง"
                                aria-label={`กำลังดูมุมมองของ ${viewAsLabel(access.viewAs)} กดเพื่อกลับไปมุมมองของตัวเอง`}
                                className="mr-2 hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#fde68a] px-3 py-1.5 text-xs font-semibold text-[#713f12] whitespace-nowrap cursor-pointer border-0 hover:bg-[#fcd34d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                            >
                                <PiEyeBold aria-hidden /> มุมมอง: {viewAsLabel(access.viewAs)} <PiXBold aria-hidden />
                            </button>
                        )}
                        {/*
                          ปุ่มบัญชีผู้ใช้ — เดิมเป็นไอคอนคนเปล่า ๆ ไม่รู้ว่ากดแล้วได้อะไร
                          จอกว้างแสดงชื่อด้วย จะได้เห็นว่าเข้าระบบในชื่อใคร (เครื่องของหอใช้ร่วมกันหลายคน)
                        */}
                        <button
                            onClick={showRightDrawer}
                            aria-label="บัญชีผู้ใช้และตั้งค่า"
                            title="บัญชีผู้ใช้และตั้งค่า"
                            className={`${ICON_BTN} flex items-center gap-2 rounded-full! md:rounded-lg! md:pl-1.5 md:pr-3`}
                        >
                            <span className="w-8 h-8 rounded-full bg-white/20 border border-white/40 grid place-items-center text-sm font-bold" aria-hidden>
                                {profile.name ? initialOf(profile.name) : <PiUserCircleBold className="w-5 h-5" />}
                            </span>
                            {profile.name && (
                                <span className="hidden md:block max-w-44 truncate text-sm font-medium">{profile.name}</span>
                            )}
                        </button>
                    </div>
                </div>
                {secondRow && <div className="flex h-12 items-center justify-center border-t border-white/15">{extra}</div>}
            </div>

            {/* Left Drawer (Menu) */}
            <Drawer focusable={{ trap: false }}
                title={
                    <div className="flex items-center gap-2.5">
                        <span className="w-9 h-9 rounded-xl grid place-items-center bg-white/15 ring-1 ring-white/25 shadow-inner" aria-hidden>
                            <PiSquaresFourBold className="w-5 h-5 text-white" />
                        </span>
                        <div className="leading-tight">
                            <div className="text-white font-bold text-lg">เมนู</div>
                            <div className="text-[11px] font-medium text-white/70">PYHOS x SAPA⁷ · ระบบสารสนเทศทางการพยาบาล</div>
                        </div>
                    </div>
                }
                placement="left"
                onClose={onCloseLeft}
                open={openLeft}
                className={LEFT_DRAWER_CLASS}
                styles={DRAWER_STYLES}
            >
                <div className="flex flex-col min-h-full p-3 text-white" style={LEFT_PANEL_STYLE}>
                    <div className="flex-1">
                        {access.viewAs && (
                            <button
                                type="button"
                                onClick={() => setViewAs(null)}
                                className="mb-3 flex w-full items-center gap-2 rounded-lg bg-[#fde68a] px-3 py-2 text-left text-xs font-semibold text-[#713f12] cursor-pointer border-0"
                            >
                                <PiEyeBold className="shrink-0" aria-hidden />
                                <span className="flex-1">กำลังดูมุมมอง: {viewAsLabel(access.viewAs)} · กดเพื่อกลับเป็นของตัวเอง</span>
                            </button>
                        )}
                        {/*
                          หน้าหลักกับลิงก์ทั่วไปอยู่บนแถบบนเฉพาะจอกว้าง บนมือถือไม่มีทางไปอื่นนอกจากลิ้นชักนี้
                          จึงใส่ไว้บนสุดของลิ้นชักด้วย
                        */}
                        <div className="flex flex-col gap-0.5 p-1.5 mb-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 backdrop-blur-[2px]">
                            {[{ key: 'home', href: '/main', label: 'หน้าหลัก', icon: PiHouseBold as IconType }, ...access.baseLinks].map(item => {
                                const active = pathname === item.href;
                                const Icon = item.icon;
                                return (
                                    <Link key={item.key} href={item.href} onClick={onCloseLeft}
                                        aria-current={active ? 'page' : undefined}
                                        className={`relative flex items-center gap-3 px-2.5 py-2 rounded-xl text-white! transition-colors hover:bg-white/10
                                            ${active ? 'bg-white/20 font-semibold shadow-sm before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-full before:bg-[#5eead4]' : ''}`}>
                                        <Icon className="w-5 h-5 shrink-0 text-[#ccfbf1]" aria-hidden />
                                        <span>{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>
                        <ConfigProvider
                            theme={{
                                components: {
                                    Menu: {
                                        darkItemBg: 'transparent',
                                        darkSubMenuItemBg: 'transparent',
                                        darkItemSelectedBg: 'rgba(255, 255, 255, 0.2)',
                                        darkItemHoverBg: 'rgba(255, 255, 255, 0.1)',
                                        darkItemColor: '#fff',
                                        itemPaddingInline: 8,
                                        itemMarginInline: 0,
                                        itemBorderRadius: 10,
                                        itemHeight: 38,
                                    }
                                }
                            }}
                        >
                            <Menu
                                mode="inline"
                                theme="dark"
                                inlineIndent={12}
                                /*
                                  กางทุกหมวดไว้ก่อน เดิมพับหมดต้องกดสองครั้งกว่าจะถึงหน้าที่ต้องการ
                                  เมนูรวมราว 20 กว่ารายการ เลื่อนดูในลิ้นชักได้สบาย ยังพับเองได้ถ้าต้องการ
                                */
                                defaultOpenKeys={access.sections.map(({ section }) => section.key)}
                                /* ไฮไลต์ทุกรายการที่ชี้มาหน้านี้ หน้าที่อยู่สองหมวดจะสว่างทั้งสองที่ ซึ่งถูกแล้ว */
                                selectedKeys={access.sections.flatMap(({ items }) =>
                                    items.filter(i => i.href === pathname).map(i => i.key))}
                                style={{ background: 'transparent', borderRight: 'none', padding: 0 }}
                                /*
                                  หัวหมวด = แถบโปร่งมีขอบ (ไอคอนในชิป) แยกหมวดชัดโดยไม่ต้องใช้เส้นคั่น
                                  รายการที่เลือก = พื้นขาวโปร่ง + แถบเน้นสีฟ้าอมเขียวด้านซ้าย
                                */
                                className="mt-2 [&_.ant-menu-submenu]:mb-2 [&_.ant-menu-submenu-title]:px-2! [&_.ant-menu-submenu-title]:rounded-xl! [&_.ant-menu-submenu-title]:bg-white/[0.08]! [&_.ant-menu-submenu-title]:ring-1 [&_.ant-menu-submenu-title]:ring-white/10 [&_.ant-menu-submenu-title]:font-bold [&_.ant-menu-submenu-title]:text-white [&_.ant-menu-submenu-title:hover]:bg-white/[0.14]! [&_.ant-menu-title-content]:text-left [&_.ant-menu-sub]:pt-1 [&_.ant-menu-item]:relative [&_.ant-menu-item_.anticon]:text-[#ccfbf1] [&_.ant-menu-item>svg]:text-[#ccfbf1] [&_.ant-menu-item-selected]:font-semibold [&_.ant-menu-item-selected]:shadow-sm [&_.ant-menu-item-selected]:before:absolute [&_.ant-menu-item-selected]:before:left-0 [&_.ant-menu-item-selected]:before:top-2 [&_.ant-menu-item-selected]:before:bottom-2 [&_.ant-menu-item-selected]:before:w-1 [&_.ant-menu-item-selected]:before:rounded-full [&_.ant-menu-item-selected]:before:bg-[#5eead4]"
                                /* key ของทุกรายการต้องเป็น path จริง เพราะ selectedKeys เทียบกับ pathname
                                   ของเดิมกลุ่ม IPD ใช้ชื่อสั้นๆ ทำให้ไม่เคยไฮไลต์ว่าอยู่หน้าไหน

                                   รายการมาจากสารบัญเดียวกับแถบบน (lib/menu.tsx) ไม่ได้พิมพ์ซ้ำอีกชุด
                                   ของเดิมพิมพ์แยกกัน แล้วลิ้นชักก็ขาดเมนูที่แถบบนมีอยู่หลายรายการ */
                                items={access.sections.map(({ section, items }) => ({
                                    key: section.key,
                                    icon: (
                                        <span className="w-7 h-7 rounded-lg grid place-items-center bg-white/15 shrink-0" aria-hidden>
                                            <section.icon className="w-4.5 h-4.5 text-white" />
                                        </span>
                                    ),
                                    label: <span className="text-white text-left block w-full">{section.heading}</span>,
                                    children: items.map(item => ({
                                        /* รหัสเมนู ไม่ใช่ URL เพราะหน้าเดียวอยู่ได้หลายหมวด
                                           (/ipd/order-food อยู่ทั้ง IPD และงานโภชนาการ) แล้ว key จะซ้ำกัน */
                                        key: item.key,
                                        icon: <item.icon className="w-5 h-5" />,
                                        label: (
                                            <Link href={item.href} onClick={onCloseLeft} className="block w-full text-left">
                                                <span className="text-white">{item.label}</span>
                                            </Link>
                                        ),
                                    })),
                                }))}
                            />
                        </ConfigProvider>

                    </div>

                </div>
            </Drawer>

            {/* Right Drawer (User Profile) */}
            <Drawer focusable={{ trap: false }}
                title={<span className="text-white font-bold text-lg">บัญชีและตั้งค่า</span>}
                placement="right"
                onClose={onCloseRight}
                open={openRight}
                className={DRAWER_CLASS}
                styles={DRAWER_STYLES}
            >
                <div className={DRAWER_PANEL}>
                    <div className="flex-1">
                        {/* ผู้ที่เข้าระบบอยู่ — เครื่องของหอใช้ร่วมกัน ต้องเห็นชัดว่าเป็นบัญชีใครก่อนกดอะไร */}
                        <div className="flex items-center gap-3 p-2 pb-3 border-b border-white/15">
                            <span className="w-11 h-11 rounded-full bg-white/20 border border-white/40 grid place-items-center text-lg font-bold shrink-0" aria-hidden>
                                {profile.name ? initialOf(profile.name) : <PiUserCircleBold className="w-6 h-6" />}
                            </span>
                            <div className="min-w-0">
                                <div className="font-bold leading-tight truncate">{profile.name || 'ผู้ใช้งาน'}</div>
                                {profile.position && <div className="text-xs text-white/80 truncate">{profile.position}</div>}
                            </div>
                        </div>
                        {/* เห็นเมนูไม่เท่ากันเพราะอยู่คนละกลุ่ม · กลุ่มงานที่ชื่อซ้ำกับกลุ่มผู้ใช้ไม่ต้องขึ้นอีกบรรทัด */}
                        {access.ready && (
                            <div className="px-2 pt-2 text-xs text-white/80 leading-snug">
                                กลุ่มผู้ใช้: {access.groupLabels.length > 0 ? access.groupLabels.join(' · ') : 'ยังไม่ได้จัดกลุ่ม'}
                                {access.majorName && !access.groupLabels.includes(access.majorName) && (
                                    <div>กลุ่มงาน: {access.majorName}</div>
                                )}
                            </div>
                        )}
                        {/* เรียงตามลำดับที่ต้องตั้งค่าจริง — ตำแหน่งต้องมาก่อน
                            เพราะหน้าหอผู้ป่วยดึงรายชื่อจากตำแหน่งที่จับคู่ไว้
                            รายการ ไอคอน และสิทธิ์มาจากหมวด "ตั้งค่า" ในสารบัญเดียวกับแถบบน จะได้ไม่ขัดกันเอง
                            (เดิมพิมพ์ซ้ำไว้ที่นี่ ไอคอนเลยคนละชุดกับแถบบน) */}
                        {settingsItems.length > 0 && <DrawerSection label="บุคลากรและเวร" />}
                        {settingsItems.map(item => (
                            <DrawerLink key={item.key} href={item.href} icon={item.icon} label={item.label} onClick={onCloseRight} />
                        ))}

                        <DrawerSection label="รายงานภาระงาน" />
                        <DrawerLink href={fteLink.href} icon={fteLink.icon} label="Full-Time Equivalent (FTE)" onClick={onCloseRight} />

                        <DrawerSection label="การแสดงผล" />
                        {/* โหมดสว่าง/มืด — ทุกคนตั้งได้ เป็นความชอบส่วนตัวรายเครื่อง
                            ไม่ใช่นโยบายระดับระบบแบบสวิตช์ผู้ช่วย AI */}
                        <div className="p-2 text-white">
                            <div className="flex items-center gap-3 mb-2">
                                <PiMoonBold className="w-5 h-5" />
                                <span>โหมดการแสดงผล</span>
                            </div>
                            <ConfigProvider theme={DRAWER_THEME}>
                                <Segmented
                                    block
                                    size="small"
                                    value={mode}
                                    onChange={v => setMode(v as ThemeMode)}
                                    options={[
                                        { value: 'light', label: 'สว่าง' },
                                        { value: 'dark', label: 'มืด' },
                                        { value: 'system', label: 'ตามเครื่อง' },
                                    ]}
                                />
                            </ConfigProvider>
                            {mode === 'system' && (
                                <div className="text-xs text-white/70 mt-1">
                                    ตอนนี้เครื่องตั้งเป็นโหมด{resolved === 'dark' ? 'มืด' : 'สว่าง'}
                                </div>
                            )}
                        </div>

                        {/* งานออกแบบเนื้อหาวิชาการ คนละเรื่องกับการดูแลระบบ จึงแยกหมวดกัน
                            สิทธิ์เข้าถึงยังผูกกับ can_manage เหมือนเดิม (ADMIN ใน core_kon)
                            การเปิดให้หัวหน้าพยาบาลเข้าได้ต้องแก้ที่ฝั่งเซิร์ฟเวอร์ ไม่ใช่ที่เมนู */}
                        {aiSetting?.can_manage && access.viewAs === null && (
                            <>
                                <DrawerSection label="งานวิชาการการพยาบาล" />
                                <DrawerLink href="/ipd/care-plan-templates" icon={PiListChecksBold} label="ออกแบบแม่แบบแผนการพยาบาล" onClick={onCloseRight} />

                                <DrawerSection label="ผู้ดูแลระบบ" />
                                <DrawerLink href={MENU_ACCESS_ITEM.href} icon={MENU_ACCESS_ITEM.icon} label={MENU_ACCESS_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={RX_RETENTION_ITEM.href} icon={RX_RETENTION_ITEM.icon} label={RX_RETENTION_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={RX_MISSING_HN_ITEM.href} icon={RX_MISSING_HN_ITEM.icon} label={RX_MISSING_HN_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={RX_OCR_ITEM.href} icon={RX_OCR_ITEM.icon} label={RX_OCR_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={RX_FILE_VIEW_ITEM.href} icon={RX_FILE_VIEW_ITEM.icon} label={RX_FILE_VIEW_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={RX_CHEMO_ITEM.href} icon={RX_CHEMO_ITEM.icon} label={RX_CHEMO_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={LOGIN_OTP_ITEM.href} icon={LOGIN_OTP_ITEM.icon} label={LOGIN_OTP_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href={SERVER_MONITOR_ITEM.href} icon={SERVER_MONITOR_ITEM.icon} label={SERVER_MONITOR_ITEM.label} onClick={onCloseRight} />
                                <DrawerLink href="/ipd/holidays" icon={PiCalendarXBold} label="จัดการวันหยุด" onClick={onCloseRight} />
                                <DrawerLink href="/ipd/food-prices" icon={PiMoneyWavyBold} label="ตั้งราคาอาหารตามประเภท" onClick={onCloseRight} />
                                <DrawerLink href="/ipd/vendors" icon={PiBuildingsBold} label="บัญชีบริษัทผู้รับจ้างทำอาหาร" onClick={onCloseRight} />
                                <button
                                    onClick={() => setAiDrawerOpen(true)}
                                    className="flex items-center gap-3 p-2 hover:bg-white/10 rounded cursor-pointer transition-colors text-white w-full text-left"
                                >
                                    <PiSparkleBold className="w-5 h-5 shrink-0" />
                                    <span className="flex-1">ผู้ช่วย AI</span>
                                    {/* ป้ายสถานะใช้ขาวตายตัว (bg-[#ffffff] ไม่ใช่ bg-white ซึ่ง globals.css เปลี่ยนเป็นพื้นมืดในโหมดมืด) ไม่ใช่ emerald ที่โหมดมืดพลิกเป็นเขียวเข้มจนกลืนกับพื้น */}
                                    <span className={`text-xs px-2 py-0.5 rounded ${aiSetting.enabled ? 'bg-[#ffffff] text-[#005a50] font-semibold' : 'bg-white/10 text-white/70'}`}>
                                        {aiSetting.enabled ? 'เปิด' : 'ปิด'}
                                    </span>
                                </button>
                            </>
                        )}

                    </div>
                    <button onClick={handleLogout} className="flex items-center gap-3 p-2 mt-auto pt-3 border-t border-white/15 hover:bg-white/10 rounded-b text-[#ffd9d6] hover:text-white transition-colors w-full text-left">
                        <PiSignOutBold className="w-5 h-5 shrink-0" />
                        <span>ออกจากระบบ</span>
                    </button>
                </div>
            </Drawer>

            {/* ตั้งค่าผู้ช่วย AI — เฉพาะผู้ดูแลระบบ */}
            <Drawer focusable={{ trap: false }}
                title="ผู้ช่วย AI"
                placement="right"
                size={420}
                onClose={() => setAiDrawerOpen(false)}
                open={aiDrawerOpen}
            >
                {!aiSetting ? (
                    <FormSkeleton rows={4} />
                ) : (
                    <div className="flex flex-col gap-4">
                        <Checkbox
                            checked={aiSetting.enabled}
                            disabled={aiSaving}
                            onChange={e => toggleAi(e.target.checked)}
                        >
                            <span className="font-semibold">เปิดโหมดผู้ช่วย AI</span>
                        </Checkbox>

                        <Typography.Text type="secondary" className="text-xs">
                            เปลี่ยนแล้วมีผลกับทุกคนทันที เพราะเซิร์ฟเวอร์ตรวจค่านี้ทุกครั้งที่มีการเรียกใช้ผู้ช่วย
                            ไม่ได้จำไว้ตอนเปิดโปรแกรม ปิดแล้วคำขอที่ยิงเข้ามาจะถูกปฏิเสธทันทีแม้หน้าจอจะเปิดค้างอยู่
                        </Typography.Text>

                        {aiSaving && <Spin size="small" />}

                        {aiError && <Alert type="error" showIcon title={aiError} />}

                        <Alert
                            type={aiSetting.enabled ? 'success' : 'info'}
                            showIcon
                            title={aiSetting.enabled ? 'กำลังเปิดใช้งาน' : 'ปิดใช้งานอยู่'}
                            description={
                                aiSetting.enabled
                                    ? 'ปุ่มช่วยร่างในหน้าแผนการพยาบาลใช้งานได้ ผลที่ได้เป็นร่างที่พยาบาลต้องตรวจแก้ก่อนบันทึกเสมอ'
                                    : 'ปุ่มช่วยร่างจะไม่แสดงในหน้าแผนการพยาบาล'
                            }
                        />

                        {aiSetting.updated_at && (
                            <Typography.Text type="secondary" className="text-xs">
                                แก้ไขล่าสุด {new Date(aiSetting.updated_at).toLocaleString('th-TH')}
                                {aiSetting.updated_by ? ` โดย ${aiSetting.updated_by}` : ''}
                            </Typography.Text>
                        )}

                        <Typography.Text type="secondary" className="text-xs">
                            โมเดลรันในเครือข่ายโรงพยาบาล ข้อมูลที่ส่งมีเฉพาะข้อความทางคลินิก อายุ เพศ และสัญญาณชีพ
                            ไม่มี HN AN ชื่อ หรือเตียง
                        </Typography.Text>
                    </div>
                )}
            </Drawer>
        </nav>
    )
}

const Navbar = () => (useContext(NavbarHiddenContext) ? null : <NavbarBar />);

export default Navbar