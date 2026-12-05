'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, App, Button, Card, Radio, Result, Tag, Typography } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import Navbar from '../../components/Navbar';
import { RX_FILE_VIEW_ITEM } from '../../lib/menu';
import { useMenuAccess } from '../../lib/useMenuAccess';
import { RX_FILE_VIEW_API, setCachedRxFileView, type RxFileView } from '../../lib/rxFileView';

const { Text, Title } = Typography;

/**
 * เลือกวิธีแสดงไฟล์ใบสั่งยาที่มีหลายไฟล์ (แท็บทีละไฟล์ / เรียงต่อกัน)
 *
 * ค่าเก็บที่เซิร์ฟเวอร์ (system_settings.rx_file_view) มีผลกับตัวดูไฟล์ทุกหน้า
 * เครื่องที่เปิดหน้าค้างไว้จะได้ค่าใหม่เมื่อโหลดหน้าใหม่
 * เซิร์ฟเวอร์ตรวจสิทธิ์แอดมินเอง หน้านี้ซ่อนปุ่มให้แค่ความสะดวก
 */

interface Setting {
    mode: RxFileView;
    updated_at: string | null;
    updated_by: string | null;
    can_manage: boolean;
}

const MODES: { value: RxFileView; title: string; detail: string[] }[] = [
    {
        value: 'tabs',
        title: 'แท็บ ดูทีละไฟล์ (แบบเดิม)',
        detail: [
            'มีแถบ "หน้า 1 / หน้า 2" ด้านบน กดสลับทีละไฟล์',
            'โหลดเฉพาะไฟล์ที่เปิดดู เปิดใบได้เร็วที่สุด',
            'ต้องสังเกตแถบเองว่ามีมากกว่าหนึ่งหน้า ถ้าไม่สังเกตอาจอ่านไม่ครบ',
        ],
    },
    {
        value: 'stack',
        title: 'ใบยาหน้าต่อกัน เลื่อนอ่านลงมา',
        detail: [
            'ทุกไฟล์ของใบเรียงต่อกันในช่องเดียว มีเส้นคั่นบอกว่าเป็นหน้าไหน',
            'เลื่อนอ่านต่อเนื่องได้ ไม่ต้องกดสลับ จึงไม่พลาดหน้าหลัง',
            'โหลดทีละไฟล์ไล่ลงไป ไฟล์แรกขึ้นก่อน · ปุ่มพิมพ์จะพิมพ์ทุกหน้าในครั้งเดียว',
        ],
    },
];

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

const thaiDateTime = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
};

/* แผ่นเอกสารจำลองในภาพตัวอย่าง: ตราสีแดงบนซ้าย + เส้นข้อความ */
function MiniSheet({ label }: { label: string }) {
    return (
        <div className="relative w-28 h-36 bg-white rounded-sm shadow-sm border border-gray-200 p-2 flex flex-col gap-1.5">
            <span className="self-start ml-3 px-1 border border-red-500 text-red-600 text-[9px] font-bold leading-tight rounded-xs">สแกน</span>
            {[80, 64, 72, 50, 66].map((w, i) => (
                <span key={i} className="h-1 rounded bg-gray-300" style={{ width: `${w}%` }} />
            ))}
            <span className="absolute bottom-1 right-1.5 text-[9px] text-gray-400">{label}</span>
        </div>
    );
}

/* ภาพตัวอย่างของแต่ละแบบ ให้แอดมินเห็นก่อนเลือกว่าหน้าจอห้องยาจะเป็นอย่างไร */
function Preview({ mode }: { mode: RxFileView }) {
    return (
        <div className="rounded border border-gray-200 dark:border-gray-700 bg-slate-100 dark:bg-[#1f1f1f] overflow-hidden" aria-hidden>
            <div className="flex items-center gap-1 px-2 py-1 border-b border-gray-200 dark:border-gray-700 text-[10px]">
                {mode === 'tabs' ? (
                    <>
                        <span className="px-1.5 rounded bg-white dark:bg-gray-700 shadow-xs">หน้า 1</span>
                        <span className="px-1.5 text-gray-500">หน้า 2</span>
                    </>
                ) : (
                    <span className="text-gray-500">2 ไฟล์ เรียงต่อกัน</span>
                )}
                <span className="ml-auto text-gray-400">พิมพ์</span>
            </div>
            <div className="h-48 p-2 flex flex-col items-center gap-2 overflow-hidden">
                {mode === 'tabs' ? (
                    <div className="h-full grid place-items-center"><MiniSheet label="หน้า 1" /></div>
                ) : (
                    <>
                        <div className="w-full flex items-center gap-1 text-[9px] text-gray-500">
                            หน้า 1 <span className="flex-1 border-t border-dashed border-gray-300" />
                        </div>
                        <MiniSheet label="หน้า 1" />
                        <div className="w-full flex items-center gap-1 text-[9px] text-gray-500">
                            หน้า 2 <span className="flex-1 border-t border-dashed border-gray-300" />
                        </div>
                        <MiniSheet label="หน้า 2" />
                    </>
                )}
            </div>
        </div>
    );
}

export default function RxFileViewPage() {
    const { message } = App.useApp();
    const access = useMenuAccess();
    const [setting, setSetting] = useState<Setting | null>(null);
    const [draft, setDraft] = useState<RxFileView>('tabs');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        axios.get(RX_FILE_VIEW_API, { headers: authHeaders() })
            .then(res => {
                const d = res.data?.data as Setting;
                setSetting(d);
                setDraft(d.mode);
            })
            .catch(() => message.error('อ่านค่าตั้งไม่สำเร็จ'));
    }, [message]);

    if (!access.ready || !setting) {
        return (<><Navbar /><div className="p-6 max-w-2xl"><FormSkeleton rows={4} /></div></>);
    }
    if (!access.isAdmin) {
        return (<><Navbar /><Result status="403" title="เฉพาะผู้ดูแลระบบ" /></>);
    }

    const save = async () => {
        setSaving(true);
        try {
            const res = await axios.put(RX_FILE_VIEW_API, { mode: draft }, { headers: authHeaders() });
            const d = res.data.data as Setting;
            setSetting(d);
            setCachedRxFileView(d.mode);
            message.success(res.data.message ?? 'บันทึกแล้ว');
        } catch (err) {
            const r = axios.isAxiosError(err) ? err.response : undefined;
            message.error((r?.data as { message?: string } | undefined)?.message ?? 'บันทึกไม่สำเร็จ');
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <Navbar />
            <div className="p-4 flex flex-col gap-4 max-w-5xl mx-auto">
                <Card size="small">
                    <div className="flex flex-wrap items-center gap-3">
                        <Title level={4} className="m-0! flex items-center gap-2">
                            <RX_FILE_VIEW_ITEM.icon /> {RX_FILE_VIEW_ITEM.label}
                        </Title>
                        <span className="ml-auto text-sm">
                            ใช้อยู่ตอนนี้ <Tag color="green" className="m-0!">
                                {MODES.find(m => m.value === setting.mode)?.title}
                            </Tag>
                        </span>
                    </div>
                </Card>

                <Alert
                    type="info"
                    showIcon
                    title="ใช้กับใบสั่งยาที่หอแนบมามากกว่าหนึ่งไฟล์"
                    description={
                        <ul className="m-0 pl-4 text-sm list-disc">
                            <li>มีผลกับช่องดูไฟล์ทุกหน้า: คิวห้องยา · ใบที่หอส่ง · ใส่ HN ใบที่ขาด HN</li>
                            <li>ใบที่มีไฟล์เดียวหน้าตาเหมือนกันทั้งสองแบบ</li>
                            <li>เครื่องที่เปิดหน้าค้างไว้ จะเปลี่ยนตามเมื่อโหลดหน้าใหม่ ไม่ต้อง restart เซิร์ฟเวอร์</li>
                        </ul>
                    }
                />

                <Card size="small" title="เลือกวิธีแสดง">
                    <Radio.Group value={draft} onChange={e => setDraft(e.target.value)} className="w-full">
                        <div className="grid gap-3 md:grid-cols-2">
                            {MODES.map(m => (
                                <label
                                    key={m.value}
                                    className={`rounded border p-3 cursor-pointer transition-colors flex flex-col gap-2 ${draft === m.value
                                        ? 'border-emerald-500 bg-emerald-50 dark:bg-[#162312]'
                                        : 'border-gray-200 dark:border-gray-700'}`}
                                >
                                    <Radio value={m.value} id={`view-${m.value}`}>
                                        <span className="font-semibold">{m.title}</span>
                                        {setting.mode === m.value && <Tag className="m-0! ml-2!">ใช้อยู่</Tag>}
                                    </Radio>
                                    <Preview mode={m.value} />
                                    <ul className="m-0 pl-5 text-xs text-gray-500 list-disc">
                                        {m.detail.map(d => <li key={d}>{d}</li>)}
                                    </ul>
                                </label>
                            ))}
                        </div>
                    </Radio.Group>
                    <div className="flex items-center gap-3 mt-4">
                        <Button type="primary" onClick={save} loading={saving} disabled={draft === setting.mode}>
                            บันทึก
                        </Button>
                        {setting.updated_at && (
                            <Text type="secondary" className="text-xs">
                                แก้ล่าสุด {thaiDateTime(setting.updated_at)}{setting.updated_by ? ` โดย ${setting.updated_by}` : ''}
                            </Text>
                        )}
                    </div>
                </Card>
            </div>
        </>
    );
}
