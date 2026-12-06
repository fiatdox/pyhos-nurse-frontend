'use client';

import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Alert, App, Button, Card, Result, Select, Switch, Tag, Typography } from 'antd';
import { FormSkeleton } from '@/app/components/Skeletons';
import Navbar from '../../components/Navbar';
import { RX_CHEMO_ITEM } from '../../lib/menu';
import { useMenuAccess } from '../../lib/useMenuAccess';
import { ChemoTag, RX_CHEMO_API, setCachedRxChemo, type RxChemoSetting } from '../../lib/rxChemo';

const { Text, Title } = Typography;

/**
 * ตั้งค่าใบสั่งยาจากงานเคมีบำบัด
 *
 * 1) หอไหนในระบบคืองานเคมีบำบัด — ใบที่ส่งในนามหอนี้ห้องยาเห็นป้าย "เคมีบำบัด"
 * 2) แผนกไหนใน HOSxP — ใช้ตรวจว่าผู้ป่วยนอกมารับบริการวันนี้จริง (ovst.main_dep / cur_dep)
 * หอนี้ส่งได้ทั้งผู้ป่วยนอกวันนี้ และผู้ป่วยในที่นอนอยู่หอใดก็ได้
 * เซิร์ฟเวอร์ตรวจสิทธิ์แอดมินเอง หน้านี้ซ่อนปุ่มให้แค่ความสะดวก
 */

interface Ward { ward: number; ward_name: string; his_code?: string | null; rx_only?: boolean }
interface Department { depcode: string; department: string }

const authHeaders = (): Record<string, string> => {
    const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
    return token ? { Authorization: `Bearer ${token}` } : {};
};

const thaiDateTime = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function RxChemoPage() {
    const { message } = App.useApp();
    const access = useMenuAccess();
    const [setting, setSetting] = useState<RxChemoSetting | null>(null);
    const [wards, setWards] = useState<Ward[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [hisDown, setHisDown] = useState(false);
    const [enabled, setEnabled] = useState(false);
    const [ward, setWard] = useState<number | undefined>();
    const [depcodes, setDepcodes] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const headers = authHeaders();
        axios.get(RX_CHEMO_API, { headers })
            .then(res => {
                const d = res.data?.data as RxChemoSetting;
                setSetting(d);
                setEnabled(d.ward !== null);
                setWard(d.ward ?? undefined);
                setDepcodes(d.departments.map(x => x.depcode));
            })
            .catch(() => message.error('อ่านค่าตั้งไม่สำเร็จ'));
        axios.get('/api/v1/system/wardsV1?scope=rx', { headers })
            .then(res => setWards((Array.isArray(res.data) ? res.data : res.data?.data) ?? []))
            .catch(() => setWards([]));
        axios.get('/api/v1/system/his-departments', { headers })
            .then(res => { setDepartments(res.data?.data ?? []); setHisDown(!!res.data?.his_down); })
            .catch(() => setHisDown(true));
    }, [message]);

    /* แผนกที่เลือกไว้แล้วแต่ไม่อยู่ในรายการ (HIS ล่ม) ยังต้องแสดงเป็นตัวเลือก ไม่งั้นจะหายตอนบันทึก */
    const depOptions = useMemo(() => {
        const known = new Map(departments.map(d => [d.depcode, d.department]));
        for (const d of setting?.departments ?? []) if (!known.has(d.depcode)) known.set(d.depcode, d.department ?? '');
        return [...known].map(([value, name]) => ({ value, label: `${name || '(ไม่ทราบชื่อ)'} · ${value}` }));
    }, [departments, setting]);

    if (!access.ready || !setting) {
        return (<><Navbar /><div className="p-6 max-w-2xl"><FormSkeleton rows={4} /></div></>);
    }
    if (!access.isAdmin) {
        return (<><Navbar /><Result status="403" title="เฉพาะผู้ดูแลระบบ" /></>);
    }

    const dirty = (enabled ? ward ?? null : null) !== setting.ward
        || (enabled && depcodes.join(',') !== setting.departments.map(d => d.depcode).join(','));
    const canSave = dirty && (!enabled || (!!ward && depcodes.length > 0));
    const whyNot = !enabled ? '' : !ward ? 'เลือกหอที่เป็นงานเคมีบำบัด' : depcodes.length === 0 ? 'เลือกแผนกใน HOSxP อย่างน้อย 1 แผนก' : '';

    const save = async () => {
        setSaving(true);
        try {
            const res = await axios.put(RX_CHEMO_API,
                { ward: enabled ? ward ?? null : null, depcodes: enabled ? depcodes : [] },
                { headers: authHeaders() });
            const d = res.data.data as RxChemoSetting;
            setSetting(d);
            setCachedRxChemo(d);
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
            <div className="p-4 flex flex-col gap-4 max-w-4xl mx-auto">
                <Card size="small">
                    <div className="flex flex-wrap items-center gap-3">
                        <Title level={4} className="m-0! flex items-center gap-2">
                            <RX_CHEMO_ITEM.icon /> {RX_CHEMO_ITEM.label}
                        </Title>
                        <span className="ml-auto text-sm">
                            {setting.ward !== null
                                ? <>เปิดใช้อยู่ · หอ <Tag color="purple" className="m-0!">{setting.ward_name ?? setting.ward}</Tag></>
                                : <Tag className="m-0!">ยังไม่เปิดใช้</Tag>}
                        </span>
                    </div>
                </Card>

                <Alert
                    type="info"
                    showIcon
                    title="หองานเคมีบำบัดส่งใบสั่งยาได้กว้างกว่าหอทั่วไป"
                    description={
                        <ul className="m-0 pl-4 text-sm list-disc">
                            <li>หอทั่วไป: ส่งได้เฉพาะผู้ป่วยที่นอนอยู่หอนั้น</li>
                            <li>หองานเคมีบำบัด: ส่งได้ทั้ง <b>ผู้ป่วยนอกที่ลงทะเบียนวันนี้ที่แผนกที่เลือกด้านล่าง</b> และ <b>ผู้ป่วยในที่นอนอยู่หอใดก็ได้</b></li>
                            <li>ใบเข้าคิวห้องยาเดิม มีป้าย <ChemoTag compact /> ให้เห็นชัด · ห้องยากรองดูเฉพาะงานเคมีบำบัดได้ด้วยตัวเลือกตึก</li>
                        </ul>
                    }
                />

                <Card size="small" title="ตั้งค่า">
                    <div className="flex flex-col gap-5">
                        <label className="flex items-center gap-3 cursor-pointer w-fit">
                            <Switch checked={enabled} onChange={setEnabled} />
                            <span className="font-semibold">เปิดให้งานเคมีบำบัดส่งใบสั่งยา</span>
                        </label>

                        <div className={enabled ? '' : 'opacity-50 pointer-events-none'} aria-disabled={!enabled}>
                            <label htmlFor="chemo-ward" className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                                <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">1</span>
                                หอในระบบที่เป็นงานเคมีบำบัด
                            </label>
                            <Select
                                id="chemo-ward"
                                className="w-full max-w-md"
                                size="large"
                                placeholder="เลือกหอ"
                                value={ward}
                                onChange={setWard}
                                showSearch
                                optionFilterProp="label"
                                options={[
                                    /* หน่วยที่ใช้แค่ส่งใบสั่งยา (เช่นงานเคมีบำบัด OPD) ขึ้นก่อน เพราะเป็นตัวเลือกที่ถูกเกือบทุกครั้ง */
                                    ...wards.filter(w => w.rx_only).map(w => ({ value: w.ward, label: `${w.ward_name} · หน่วยส่งใบสั่งยา (OPD)` })),
                                    ...wards.filter(w => !w.rx_only).map(w => ({ value: w.ward, label: w.ward_name })),
                                ]}
                            />
                            <div className="text-xs text-gray-500 mt-1">
                                พยาบาลงานเคมีบำบัดเลือกหน่วยนี้ในหน้า &quot;ส่งใบสั่งยาให้ห้องยา&quot; ·
                                ถ้ายังไม่มี &quot;งานเคมีบำบัด&quot; ในรายการ ต้องรัน sql/2026-12-06_ward_rx_only.sql ก่อน
                            </div>
                        </div>

                        <div className={enabled ? '' : 'opacity-50 pointer-events-none'} aria-disabled={!enabled}>
                            <label htmlFor="chemo-dep" className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                                <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">2</span>
                                แผนกใน HOSxP ที่ใช้ตรวจผู้ป่วยนอก
                            </label>
                            <Select
                                id="chemo-dep"
                                mode="multiple"
                                className="w-full max-w-md"
                                size="large"
                                placeholder="ค้นชื่อแผนก เช่น เคมีบำบัด"
                                value={depcodes}
                                onChange={setDepcodes}
                                showSearch
                                optionFilterProp="label"
                                options={depOptions}
                                maxCount={20}
                            />
                            {hisDown && (
                                <div className="text-xs text-red-600 mt-1">ดึงรายชื่อแผนกจาก HOSxP ไม่ได้ตอนนี้ แผนกที่เลือกไว้แล้วยังอยู่</div>
                            )}
                            <div className="text-xs text-gray-500 mt-1">
                                ผู้ป่วยนอกส่งได้เมื่อวันนี้มี visit ที่แผนกเหล่านี้ (แผนกหลัก หรือแผนกที่ผู้ป่วยอยู่ตอนนี้)
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-5 border-t border-gray-100 pt-3">
                        <Button type="primary" size="large" onClick={save} loading={saving} disabled={!canSave}>
                            บันทึก
                        </Button>
                        {whyNot && <Text type="secondary" className="text-sm">{whyNot}</Text>}
                        {setting.updated_at && (
                            <Text type="secondary" className="text-xs ml-auto">
                                แก้ล่าสุด {thaiDateTime(setting.updated_at)}{setting.updated_by ? ` โดย ${setting.updated_by}` : ''}
                            </Text>
                        )}
                    </div>
                </Card>
            </div>
        </>
    );
}
