# PYHOS x SAPA⁷ — ระบบสารสนเทศทางการพยาบาล

Frontend of PYHOS x SAPA⁷ (System for Admission, Progress & Assessment), the nursing information system of Phayao Hospital: inpatient ward work, nursing records, staffing and FTE, plus the pharmacy, nutrition and infection-control services around the wards. It utilizes modern web technologies to provide a responsive and efficient user interface.

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19
- **Styling:** Tailwind CSS v4
- **UI Components:** Ant Design 6 (antd)
- **Icons:** React Icons
- **HTTP Client:** Axios
- **Alerts:** SweetAlert2
- **Font:** Sarabun (Google Fonts)

## ติดตั้งและเริ่มใช้งาน

โปรเจกต์นี้ใช้ **npm** และ `package-lock.json` เท่านั้น ห้ามใช้ `bun install`, `pnpm` หรือ `yarn` เพราะจะสร้าง lockfile แยกออกมา (เคยมี `bun.lock` ทำให้ได้แพ็กเกจเวอร์ชันเก่า)

1. ติดตั้งแพ็กเกจตาม lockfile:

   ```bash
   npm ci
   ```

2. สร้างไฟล์ `.env` ที่ราก repo (ไฟล์นี้ไม่อยู่ใน git):

   ```env
   NEXT_PUBLIC_API_URL=http://localhost:4001
   ```

   ค่าที่ใส่คือ URL ของ backend (nurse-pg, Elysia บน Bun) ปกติรันที่พอร์ต 4001

3. รัน development server:

   ```bash
   npm run dev
   ```

   เปิด [http://localhost:4022](http://localhost:4022)

## Build สำหรับ production

```bash
npm run build
npm run start   # พอร์ต 4022
```

## เพิ่มหรืออัปเดตแพ็กเกจ

- ใช้ `npm install <package>` แล้ว commit `package-lock.json` ที่เปลี่ยนด้วย
- เลือกเวอร์ชันที่ออกมาแล้วอย่างน้อย 2 สัปดาห์ เช่น `npm install <package> --before=YYYY-MM-DD`
