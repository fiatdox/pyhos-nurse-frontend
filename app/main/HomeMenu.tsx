'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import type { IconType } from 'react-icons';
import { PiStarBold, PiStarFill } from 'react-icons/pi';
import type { MenuItem } from '../lib/menu';

/**
 * หน้าหลัก — "ทำบ่อย" (เมนูที่ปักหมุด ★) + "เมนูทั้งหมด" แยกแท็บตามหมวด
 * รูปแบบเดียวกับหน้าโฮมของ PYHOS-EXP
 *
 * รายการเมนูและการกรองตามสิทธิ์อยู่ที่ page.tsx ไฟล์นี้แค่จัดวาง
 * ที่ปักหมุดจำไว้ในเบราว์เซอร์ (localStorage) แยกแต่ละเครื่อง ไม่ได้เก็บที่เซิร์ฟเวอร์
 * เก็บเป็น key ของเมนู (ไม่ใช่ URL) เพราะ URL เดียวอยู่ได้หลายเมนู และ key ไม่เปลี่ยนเมื่อย้ายหน้า
 */

export interface HomeGroup {
  key: string;
  title: string;
  /** คำอธิบายสั้นข้างหัวข้อ "เมนูทั้งหมด" ว่าหมวดนี้ใครเห็น */
  hint: string;
  icon: IconType;
  /** [โหมดสว่าง, โหมดมืด] ใช้กับไอคอนเท่านั้น */
  color: [string, string];
  items: MenuItem[];
}

const PIN_KEY = 'nurse-home-pins-v1';
const PIN_EVENT = 'nurse-home-pins-change';
const MAX_PINS = 8;
/** ยังไม่เคยปักหมุด = แสดงเมนูแรก ๆ ที่ผู้ใช้เห็น จะได้ไม่เป็นช่องว่างตอนเข้าครั้งแรก */
const DEFAULT_COUNT = 4;
/** เมนูที่ต้องอยู่ใน "ทำบ่อย" ตั้งแต่แรกเสมอถ้าผู้ใช้เห็นเมนูนั้น แม้ไม่ได้อยู่ใน 4 ลำดับแรก */
const DEFAULT_ALWAYS = ['ipd.rx-order'];

const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb);
  window.addEventListener(PIN_EVENT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(PIN_EVENT, cb); };
};
const snapshot = () => { try { return localStorage.getItem(PIN_KEY); } catch { return null; } };
/** รอบเซิร์ฟเวอร์ไม่รู้ว่าปักอะไรไว้ ใช้ค่า "ยังไม่เคยปัก" ให้ HTML ตรงกันตอน hydrate */
const serverSnapshot = () => null;
const parsePins = (raw: string | null): string[] | null => {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
};
const writePins = (pins: string[]) => {
  try { localStorage.setItem(PIN_KEY, JSON.stringify(pins)); } catch { /* โหมดส่วนตัวบางเบราว์เซอร์เขียนไม่ได้ */ }
  window.dispatchEvent(new Event(PIN_EVENT));
};

/** ตัวแปรสีให้คลาส text-(--c) / dark:text-(--cd) อ่าน สีพื้นใต้ไอคอนเป็นสีเดียวกันแบบโปร่ง */
const colorVars = ([light, dark]: [string, string]) => ({
  '--c': light, '--cd': dark, '--cb': `${light}1f`, '--cbd': `${dark}26`,
}) as React.CSSProperties;

const iconBox = 'grid place-items-center shrink-0 text-(--c) bg-(--cb) dark:text-(--cd) dark:bg-(--cbd)';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006a5a]';

/** preview = แอดมินกำลังดูมุมมองของกลุ่มอื่น: แสดง "ทำบ่อย" ค่าเริ่มต้นของกลุ่มนั้น และไม่แตะที่ปักไว้ของแอดมินเอง */
export default function HomeMenu({ groups, preview = false }: { groups: HomeGroup[]; preview?: boolean }) {
  const own = parsePins(useSyncExternalStore(subscribe, snapshot, serverSnapshot));
  const saved = preview ? null : own;
  const [tab, setTab] = useState<string | null>(null);

  /* เมนูเดียวกันอาจอยู่หลายหมวด ใช้ของหมวดแรกที่พบ (สีไอคอนตามหมวดนั้น) */
  const all = new Map<string, { item: MenuItem; color: [string, string] }>();
  for (const g of groups) for (const item of g.items) if (!all.has(item.key)) all.set(item.key, { item, color: g.color });

  /* เมนูที่ปักไว้แต่ตอนนี้ไม่เห็นแล้ว (สิทธิ์เปลี่ยน/เมนูถูกซ่อน) ข้ามไป ไม่ลบทิ้ง เผื่อได้สิทธิ์คืน */
  const defaults = [...new Set([...[...all.keys()].slice(0, DEFAULT_COUNT), ...DEFAULT_ALWAYS])];
  const pins = (saved ?? defaults).filter(k => all.has(k)).slice(-MAX_PINS);
  const quick = pins.map(k => all.get(k)!);
  const active = groups.find(g => g.key === tab) ?? groups[0];

  if (!active) {
    return <p className="text-sm text-gray-500 m-0">ไม่มีเมนูที่ใช้ได้</p>;
  }

  const togglePin = (key: string) => {
    if (pins.includes(key)) writePins(pins.filter(k => k !== key));
    else writePins([...pins, key].slice(-MAX_PINS));
  };

  return (
    <>
      <section aria-labelledby="home-quick">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 mb-3">
          <h2 id="home-quick" className="m-0 text-[17px] font-bold text-gray-800">ทำบ่อย</h2>
          <span className="text-[13px] text-gray-500">
            {preview ? 'ค่าเริ่มต้นที่กลุ่มนี้เห็นก่อนปักหมุดเอง' : `กด ☆ ที่เมนูด้านล่างเพื่อปักหมุดไว้ตรงนี้ (สูงสุด ${MAX_PINS} เมนู)`}
          </span>
        </div>
        {quick.length > 0 ? (
          /* 5 เมนูเรียงแถวเดียวพอดี ไม่เหลือใบเดียวตกบรรทัด */
          <div className={`grid grid-cols-2 gap-3 ${quick.length === 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'lg:grid-cols-4'}`}>
            {quick.map(({ item, color }) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  style={colorVars(color)}
                  className={`group flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5 p-3.5 sm:p-4 rounded-2xl
                    bg-white border border-gray-200 text-gray-800 no-underline
                    transition-[transform,box-shadow,border-color] duration-150 motion-reduce:transition-none
                    hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:shadow-lg hover:border-(--c) dark:hover:border-(--cd) ${focusRing}`}
                >
                  <span className={`${iconBox} w-12 h-12 rounded-xl text-[22px]`} aria-hidden><Icon /></span>
                  <span className="min-w-0 text-gray-800 text-[15px] sm:text-base font-bold leading-snug text-balance group-hover:text-(--brand-text)">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="text-[13px] text-gray-500 px-4 py-4.5 border border-dashed border-gray-300 rounded-2xl">
            ยังไม่ได้ปักหมุดเมนู กด ☆ หลังชื่อเมนูด้านล่างเพื่อเพิ่มเมนูที่ใช้บ่อย
          </div>
        )}
      </section>

      <section aria-labelledby="home-all">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 mb-3">
          <h2 id="home-all" className="m-0 text-[17px] font-bold text-gray-800">เมนูทั้งหมด</h2>
          <span className="text-[13px] text-gray-500">{active.hint}</span>
        </div>

        {groups.length > 1 && (
          /*
            แท็บหมวด — มือถือเลื่อนซ้ายขวาได้ ไม่ตัดบรรทัด
            สีแท็บที่เลือกเป็นค่าคงที่ เพราะ globals.css พลิกเฉดของ Tailwind ในโหมดมืด
          */
          <div className="mb-3 overflow-x-auto pb-1">
            <div role="tablist" aria-label="หมวดเมนู" className="inline-flex gap-0.5 p-[3px] rounded-lg bg-gray-200">
              {groups.map(g => {
                const on = g.key === active.key;
                return (
                  <button
                    key={g.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(g.key)}
                    className={`whitespace-nowrap px-3 py-1.5 rounded-md text-[13px] font-medium cursor-pointer border-0 transition-colors ${focusRing}
                      ${on ? 'bg-[#006a5a] text-white shadow-sm' : 'bg-transparent text-gray-700 hover:text-gray-900 hover:bg-white/60'}`}
                  >
                    {g.title} <span className={on ? 'text-white/80' : 'text-gray-500'}>{g.items.length}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div role="list" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 bg-white border border-gray-200 rounded-2xl overflow-hidden">
          {active.items.map(item => {
            const color = all.get(item.key)?.color ?? active.color;
            const pinned = pins.includes(item.key);
            const Icon = item.icon;
            return (
              /* -mr-px -mb-px ซ่อนเส้นขอบซ้ำที่ขอบนอกของกรอบ */
              <div
                key={item.key}
                role="listitem"
                style={colorVars(color)}
                className="flex items-center border-b border-r border-gray-200 -mr-px -mb-px hover:bg-gray-50"
              >
                <Link
                  href={item.href}
                  className={`flex-1 min-w-0 flex items-center gap-3 py-3 pl-4 pr-1 text-gray-800 no-underline group ${focusRing}`}
                >
                  <span className={`${iconBox} w-[38px] h-[38px] rounded-[10px] text-lg`} aria-hidden><Icon /></span>
                  <span className="min-w-0 text-gray-800 text-[14.5px] font-semibold leading-snug group-hover:text-(--brand-text)">{item.label}</span>
                </Link>
                {!preview && <button
                  type="button"
                  aria-pressed={pinned}
                  aria-label={pinned ? `เลิกปักหมุด ${item.label}` : `ปักหมุด ${item.label} ไว้ที่ทำบ่อย`}
                  title={pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้ที่ทำบ่อย'}
                  onClick={() => togglePin(item.key)}
                  className={`shrink-0 w-10 h-10 mr-2.5 grid place-items-center rounded-[10px] border cursor-pointer text-lg transition-colors ${focusRing}
                    ${pinned
                      ? 'text-[#d97706] border-[#d97706] bg-[#f59e0b2e]'
                      : 'text-gray-500 border-gray-300 bg-transparent hover:text-[#d97706] hover:border-[#d97706] hover:bg-[#f59e0b24]'}`}
                >
                  {pinned ? <PiStarFill /> : <PiStarBold />}
                </button>}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
