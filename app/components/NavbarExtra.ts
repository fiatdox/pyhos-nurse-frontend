'use client';

import { createContext, useSyncExternalStore, type ReactNode } from 'react';

/**
 * ของเฉพาะหน้าที่จะวางใน Navbar (เช่น ปุ่มเลื่อนเตียงของแบบบันทึก)
 * อยู่ในแถบหัวซึ่งมีที่ของตัวเอง จึงไม่ลอยทับช่องกรอกหรือปุ่มบันทึกของหน้า
 */
export const NavbarExtra = createContext<ReactNode>(null);

/* จอกว้างพอให้อยู่แถวเดียวกับเมนู · แคบกว่านั้นเป็นแถวที่สองใต้หัว */
const WIDE = '(min-width: 1280px)';
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
export const useWideNavbar = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => true);
