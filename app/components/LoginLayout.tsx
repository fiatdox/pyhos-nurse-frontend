import type { ReactNode } from "react";

/*
  กรอบหน้าเข้าระบบที่ใช้ร่วมกัน — หน้าเจ้าหน้าที่ (/) กับหน้าบริษัทผู้รับจ้างทำอาหาร (/vendor/login)
  สองหน้าต่างกันแค่ภาพพื้นหลัง หัวข้อ และฟอร์มข้างใน ส่วนโครงหน้าจอต้องเหมือนกันทุกจุด
  แก้ที่นี่ที่เดียวทั้งสองหน้าจะเปลี่ยนตาม ไม่ต้องตามแก้สองที่แล้วหลุดกัน

  สีในกรอบนี้เขียนเป็นค่าคงที่ ไม่ใช้ text-gray-* / text-slate-* / teal-*

  กรอบนี้เป็นพื้นมืดตายตัวทั้งสองโหมด (#0f1117 กับ #1a1d27) แต่ globals.css
  กลับด้านเฉดสีกลางทั้งชุดเมื่อ <html> มีคลาส .dark เฉดเดียวกันจึงให้ค่าคนละสี
  คนละโหมด ผลคือ text-gray-500 เหลือความต่าง 3.5:1 ในโหมดสว่าง
  ส่วน hover:text-gray-200 เหลือ 1.4:1 ในโหมดมืด คือหายไปเลยตอนเอาเมาส์ชี้

  เฉดเขียวก็กลับด้านเหมือนกัน teal-200 ในโหมดมืดคือ #144848 ซึ่งเข้มกว่า
  ม่านเขียวที่อยู่ข้างหลัง เหลือความต่างแค่ 1.6:1 คำว่า "โรงพยาบาลพะเยา" จึงหายไป

  ค่าคงที่ไม่ผูกกับโหมด พื้นหลังตรงนี้ก็ไม่เปลี่ยน สิ่งที่เห็นจึงเหมือนกันทุกเครื่อง
*/

export interface LoginLayoutProps {
  /** ภาพพื้นหลังครึ่งซ้าย (จอกว้าง) และเต็มจอ (มือถือ) */
  bgUrl: string;
  /** ไอคอนในกรอบสี่เหลี่ยม ใช้ทั้งมุมซ้ายบน หัวการ์ด และโลโก้บนมือถือ */
  icon: ReactNode;
  /** หัวข้อใหญ่ครึ่งซ้าย — แยกบรรทัดเองตามความหมาย */
  headline: [string, string];
  /** บรรทัดรองใต้หัวข้อ และใต้ชื่อระบบบนมือถือ */
  subline: string;
  /** คำอธิบายใต้คำว่า "เข้าสู่ระบบ" ในการ์ด (จอกว้าง) */
  hint: string;
  /** บรรทัดล่างสุด */
  caption: string;
  children: ReactNode;
}

const BRAND = "PYHOS x SAPA⁷";

export default function LoginLayout({ bgUrl, icon, headline, subline, hint, caption, children }: LoginLayoutProps) {
  return (
    <div className="min-h-screen flex font-sans">

      {/* ── Left panel (desktop only) ── */}
      <div
        className="hidden lg:flex w-1/2 relative flex-col justify-between p-12"
        style={{ backgroundImage: `url(${bgUrl})`, backgroundSize: "cover", backgroundPosition: "center" }}
      >
        {/* overlay gradient */}
        <div className="absolute inset-0 bg-linear-to-br from-[#003d36]/90 via-[#006b5f]/70 to-black/60" />

        {/* top branding */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-white">
            {icon}
          </div>
          <span className="text-white font-bold text-lg tracking-wide">{BRAND}</span>
        </div>

        {/* center headline */}
        <div className="relative z-10">
          <h1 className="text-5xl font-bold text-white leading-tight mb-4">
            {/* ตัดบรรทัดเองตามความหมาย ปล่อยเบราว์เซอร์ตัดจะได้ "...ทางการ / พยาบาล" ซึ่งอ่านเป็นคำว่า "ทางการ" */}
            <span className="block whitespace-nowrap">{headline[0]}</span>
            <span className="block whitespace-nowrap">{headline[1]}</span>
          </h1>
          <p className="text-xl text-[#ccfbf1] mb-6">{subline}</p>
          <div className="h-1 w-16 rounded-full bg-[#2dd4bf]" />
        </div>

        {/* bottom caption */}
        <div className="relative z-10">
          <p className="text-white/75 text-sm">{caption}</p>
        </div>
      </div>

      {/* ── Right panel ── */}
      <div
        className="flex-1 relative flex items-center justify-center p-6"
        style={{
          backgroundColor: "#0f1117",
          backgroundImage: `
            linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)
          `,
          backgroundSize: "32px 32px",
        }}
      >
        {/* mobile background */}
        <div
          className="lg:hidden absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${bgUrl})` }}
        >
          <div className="absolute inset-0 bg-linear-to-b from-black/70 via-black/60 to-black/80" />
        </div>

        {/* card */}
        <div className="relative z-10 w-full max-w-sm">
          {/* mobile logo */}
          <div className="lg:hidden text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[#0d9488]/30 border border-[#14b8a6]/40 backdrop-blur-sm mb-4 text-white">
              {icon}
            </div>
            <h1 className="text-3xl font-bold text-white">{BRAND}</h1>
            <p className="text-[#99f6e4] mt-1 text-sm">{subline}</p>
          </div>

          {/* form card */}
          <div className="bg-white/5 lg:bg-[#1a1d27] backdrop-blur-md border border-white/10 rounded-2xl p-8 shadow-2xl">
            <div className="hidden lg:block mb-6">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0d9488]/20 border border-[#14b8a6]/30 mb-5">
                <span className="text-[#2dd4bf]">{icon}</span>
              </div>
              <h2 className="text-2xl font-bold text-white mb-1">เข้าสู่ระบบ</h2>
              <p className="text-white/70 text-sm">{hint}</p>
            </div>

            {children}
          </div>

          <p className="text-center text-white/55 text-xs mt-6">{caption}</p>
        </div>
      </div>
    </div>
  );
}
