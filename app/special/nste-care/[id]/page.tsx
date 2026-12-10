'use client';

import { useParams, useRouter } from 'next/navigation';
import Navbar from '../../../components/Navbar';
import CaseWorkspace from '../CaseWorkspace';

/** ลิงก์ตรงของเคส — เปิด Workspace เต็มจอ ปิดแล้วกลับรายการเคส */
export default function NsteCasePage() {
    const params = useParams();
    const router = useRouter();
    const id = Number(params?.id);
    return (
        <div className="bg-slate-50 dark:bg-[#141414] min-h-screen font-sans">
            <Navbar />
            <CaseWorkspace open caseId={Number.isInteger(id) && id > 0 ? id : null} onClose={() => router.push('/special/nste-care')} />
        </div>
    );
}
