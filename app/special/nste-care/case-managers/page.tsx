'use client';

import TaskMembersPage from '../../../components/TaskMembersPage';

export default function CaseManagersPage() {
    return (
        <TaskMembersPage task="nste_cm" role="Case Manager" title="ตั้งค่า Case Manager · NSTE-CARE"
            description="Case Manager รับเคส บันทึกขั้น F4–F12 และปิดเคสได้ · เห็นเมนู NSTE-CARE แม้ไม่อยู่กลุ่มงานพยาบาล"
            backHref="/special/nste-care" backLabel="กลับหน้า NSTE-CARE" notReady="ยังไม่ได้ติดตั้งตาราง NSTE-CARE" />
    );
}
