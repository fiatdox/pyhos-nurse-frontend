"use client"
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Checkbox, Input, Tag, Spin, Empty, App, Tooltip } from 'antd';
import axios from 'axios';
import dayjs from 'dayjs';
import 'dayjs/locale/th';

/**
 * เลือกคนลงเวรจากช่องตัวเลขในหน้า FTE
 *
 * ช่อง = วัน x เวร x ตำแหน่ง x ชนิด (ปกติ / OT 8 / OT 4)
 * บันทึกลงตารางเวรชุดเดียวกับหน้าจัดเวร แล้วหน้า FTE โหลดตัวเลขใหม่จากเซิร์ฟเวอร์
 */

export type CellKind = 'regular' | 'ot8' | 'ot4';
export type CellPosition = 'RN' | 'TN' | 'PN';

export interface FteCellTarget {
  date: string;          // YYYY-MM-DD
  shiftTypeId: number;   // 1 ดึก 2 เช้า 3 บ่าย
  shiftName: string;
  kind: CellKind;
  position: CellPosition;
  fte: number | null;
}

interface ShiftType { code: string; name: string; admission_change_shift_type_id: number }
interface CellData {
  staff: { staff_id: number; fullname: string }[];
  day: { staff_id: number; fullname: string; position_code: string | null; shift_code: string }[];
  elsewhere: { staff_id: number; shift_code: string; ward_name: string }[];
}

const KIND_LABEL: Record<CellKind, string> = { regular: 'ไม่ใช่ OT', ot8: 'OT 8 ชม.', ot4: 'OT 4 ชม.' };
const KIND_SUFFIX: Record<CellKind, string> = { regular: '', ot8: '_OT', ot4: '_OT4' };
const POSITION_LABEL: Record<CellPosition, string> = { RN: 'พยาบาลวิชาชีพ', TN: 'พยาบาลเทคนิค', PN: 'ผู้ช่วยพยาบาล' };

const authHeaders = () => {
  const token = document.cookie.split('; ').find(r => r.startsWith('token='))?.split('=')[1];
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function FteCellModal({ ward, target, onClose, onSaved }: {
  ward: string | undefined;
  target: FteCellTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [types, setTypes] = useState<ShiftType[]>([]);
  const [data, setData] = useState<CellData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [initial, setInitial] = useState<number[]>([]);
  const [q, setQ] = useState('');

  const code = useMemo(() => {
    if (!target) return null;
    const base = types.find(t => t.admission_change_shift_type_id === target.shiftTypeId && !t.code.includes('_'));
    return base ? base.code + KIND_SUFFIX[target.kind] : null;
  }, [types, target]);

  const nameOf = useMemo(() => new Map(types.map(t => [t.code, t.name])), [types]);

  useEffect(() => {
    if (!target || !ward) return;
    let alive = true;
    (async () => {
      setLoading(true); setData(null); setQ('');
      try {
        const headers = authHeaders();
        const [tRes, cRes] = await Promise.all([
          types.length ? Promise.resolve(null) : axios.get('/api/v1/nurse/nurse-shift-types', { headers }),
          axios.post('/api/v1/nurse/fte-cell', { ward, date: target.date, position: target.position }, { headers }),
        ]);
        if (!alive) return;
        const list: ShiftType[] = tRes ? (tRes.data?.data ?? []) : types;
        if (tRes) setTypes(list);
        const base = list.find(t => t.admission_change_shift_type_id === target.shiftTypeId && !t.code.includes('_'));
        const c = base ? base.code + KIND_SUFFIX[target.kind] : null;
        const d: CellData = cRes.data?.data ?? { staff: [], day: [], elsewhere: [] };
        setData(d);
        const now = d.day.filter(x => x.shift_code === c && x.position_code === target.position).map(x => x.staff_id);
        setPicked(now); setInitial(now);
      } catch {
        if (alive) message.error('โหลดรายชื่อเจ้าหน้าที่ไม่สำเร็จ');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, ward]);

  /* รายชื่อ = คนของหอในตำแหน่งนี้ + คนที่อยู่ในช่องนี้อยู่แล้วแม้ย้ายหอไปแล้ว (จะได้เอาออกได้) */
  const rows = useMemo(() => {
    if (!data || !target) return [];
    const map = new Map<number, string>(data.staff.map(s => [s.staff_id, s.fullname]));
    for (const d of data.day) if (initial.includes(d.staff_id) && !map.has(d.staff_id)) map.set(d.staff_id, d.fullname);
    const base = code?.split('_')[0];
    return [...map.entries()].map(([id, name]) => {
      const mine = data.day.filter(d => d.staff_id === id && d.shift_code !== code);
      const sameBase = mine.find(d => d.shift_code !== 'OFF' && d.shift_code.split('_')[0] === base);
      return {
        id, name,
        others: mine.map(d => d.shift_code),
        sameBase: sameBase?.shift_code ?? null,
        elsewhere: data.elsewhere.filter(e => e.staff_id === id),
        inCell: initial.includes(id),
      };
    }).sort((a, b) => Number(b.inCell) - Number(a.inCell) || a.name.localeCompare(b.name, 'th'));
  }, [data, target, code, initial]);

  const shown = q.trim() ? rows.filter(r => r.name.includes(q.trim())) : rows;
  const changed = picked.length !== initial.length || picked.some(id => !initial.includes(id));

  const toggle = (id: number, on: boolean) =>
    setPicked(p => (on ? [...new Set([...p, id])] : p.filter(x => x !== id)));

  const save = async () => {
    if (!target || !ward || !code) return;
    setSaving(true);
    try {
      const res = await axios.put('/api/v1/nurse/fte-cell',
        { ward, date: target.date, shift_code: code, position: target.position, staff_ids: picked },
        { headers: authHeaders() });
      const r = res.data?.data ?? {};
      const parts = [r.added && `เพิ่ม ${r.added}`, r.moved && `ย้ายชนิดเวร ${r.moved}`, r.removed && `เอาออก ${r.removed}`].filter(Boolean);
      message.success(`บันทึกเวรแล้ว${parts.length ? ` (${parts.join(' · ')} คน)` : ''}`);
      onSaved();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      message.error(msg || 'บันทึกเวรไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const tag = (c: string) => nameOf.get(c) ?? c;

  return (
    <Modal
      open={!!target}
      onCancel={onClose}
      onOk={save}
      okText={`บันทึก (${picked.length} คน)`}
      cancelText="ยกเลิก"
      okButtonProps={{ disabled: !changed || !code, loading: saving }}
      width={560}
      destroyOnHidden
      title={target && (
        <div>
          <div className="text-base">
            เวร{target.shiftName} · {target.position} {KIND_LABEL[target.kind]}
          </div>
          <div className="text-xs font-normal text-gray-500 mt-0.5">
            {dayjs(target.date).locale('th').format('dddd D MMMM')} {dayjs(target.date).year() + 543}
            {target.fte !== null && <> · FTE เวรนี้ {target.fte}</>}
            {' · '}{POSITION_LABEL[target.position]}
          </div>
        </div>
      )}
    >
      {loading ? (
        <div className="py-10 text-center"><Spin /></div>
      ) : rows.length === 0 ? (
        <Empty description={`ยังไม่มี${POSITION_LABEL[target?.position ?? 'RN']}ในรายชื่อหอนี้ — เพิ่มได้ที่หน้าตั้งค่าเจ้าหน้าที่ประจำหอ`} />
      ) : (
        <>
          <Input.Search allowClear placeholder="ค้นหาชื่อ" value={q} onChange={e => setQ(e.target.value)} className="mb-2" />
          <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-800">
            {shown.map(r => {
              const on = picked.includes(r.id);
              return (
                <Checkbox key={r.id} checked={on} onChange={e => toggle(r.id, e.target.checked)}
                  className={`flex! items-start! w-full m-0! px-3! py-2.5! min-h-11 [&>span:last-child]:flex-1 [&>.ant-checkbox]:self-start! [&>.ant-checkbox]:mt-1! ${on ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'hover:bg-gray-50 dark:hover:bg-white/5'}`}>
                  <div className="min-w-0">
                    <div className="font-medium">{r.name}</div>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {r.others.map(c => (
                        <Tag key={c} className="m-0!" color={c === 'OFF' ? 'default' : 'blue'}>{tag(c)}</Tag>
                      ))}
                      {r.elsewhere.map(e => (
                        <Tooltip key={e.ward_name + e.shift_code} title="ลงเวรไว้ที่หออื่นในวันเดียวกัน">
                          <Tag className="m-0!" color="orange">{e.ward_name}: {tag(e.shift_code)}</Tag>
                        </Tooltip>
                      ))}
                    </div>
                    {on && !r.inCell && r.sameBase && (
                      <div className="text-xs text-amber-600 mt-0.5">
                        ลงเวร {tag(r.sameBase)} ไว้แล้ว — บันทึกแล้วจะเปลี่ยนเป็น {tag(code ?? '')}
                      </div>
                    )}
                    {on && !r.inCell && r.others.includes('OFF') && (
                      <div className="text-xs text-amber-600 mt-0.5">วันนี้ลง OFF ไว้ — บันทึกแล้ว OFF จะถูกลบ</div>
                    )}
                  </div>
                </Checkbox>
              );
            })}
          </div>
          <div className="text-xs text-gray-500 mt-2">
            บันทึกลงตารางเวรเดียวกับหน้าจัดเวร · ตัวเลข FTE และ product จะคำนวณใหม่หลังบันทึก
          </div>
        </>
      )}
    </Modal>
  );
}
