/**
 * PM2 — frontend ระบบสารสนเทศทางการพยาบาล (Next.js โหมด production)
 *
 *   npm ci && npm run build                 ต้อง build ก่อนทุกครั้งที่อัปเดตโค้ด
 *   pm2 start ecosystem.config.cjs          เริ่ม
 *   pm2 reload nurse-web                    โหลด build ใหม่
 *   pm2 logs nurse-web                      ดู log
 *   pm2 save && pm2 startup                 ให้เริ่มเองหลังรีบูตเครื่อง
 *
 * เรียก next ตรง ๆ ด้วย node แทน "npm start" — ใช้ได้ทั้ง Linux และ Windows
 * (บน Windows PM2 สั่ง npm.cmd ไม่ได้) และ PM2 ส่งสัญญาณปิดถึง Next.js โดยตรง
 *
 * พอร์ตตรงกับสคริปต์ start ใน package.json (4022) — ถ้าเปลี่ยน ต้องเปลี่ยนทั้งสองที่
 * ค่าที่ต้องรู้ตอน build (NEXT_PUBLIC_*) ต้องอยู่ใน .env ก่อนสั่ง npm run build ไม่ใช่ที่นี่
 */
module.exports = {
  apps: [
    {
      name: 'nurse-web',
      cwd: __dirname,
      script: 'node_modules/next/dist/bin/next',
      args: 'start --port 4022',
      exec_mode: 'fork',
      instances: 1,

      env: {
        NODE_ENV: 'production',
      },

      autorestart: true,
      exp_backoff_restart_delay: 200,
      max_restarts: 30,
      min_uptime: '20s',
      max_memory_restart: '1G',
      kill_timeout: 10000,
      watch: false,

      /* ใช้โฟลเดอร์ log ของ PM2 (~/.pm2/logs) — โฟลเดอร์โปรเจกต์นี้ไม่ได้กัน *.log ออกจาก git */
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
