'use client';

import TaskMembersPage from '../../components/TaskMembersPage';

export default function OrManagersPage() {
    return (
        <TaskMembersPage task="or_manager" role="ผู้ดูแลห้องผ่าตัด" title="ตั้งค่าผู้ดูแลห้องผ่าตัด"
            description="ผู้ดูแลห้องผ่าตัดแก้ห้อง อุปกรณ์ ประเภทเคส บุคลากร และทีมได้ · จองห้องได้ทุกคนในกลุ่มงานพยาบาลอยู่แล้ว"
            backHref="/or/booking" backLabel="กลับหน้าจองห้องผ่าตัด" notReady="ยังไม่ได้ติดตั้งตารางงานเฉพาะกิจ" />
    );
}
