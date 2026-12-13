'use client';

import React from 'react';
import { Button, Input, Select, Tag, Tooltip } from 'antd';
import { PiCheckBold, PiFloppyDiskBold, PiPencilSimpleLineBold, PiWarningBold } from 'react-icons/pi';
import { type DietCategory, type DietHint, type MenuIndex, type MenuInfo, ROOM_CLASSES, menuKey } from './dietMenu';

/*
  แผงกำหนดอาหารให้ผู้ป่วยที่ติ๊กไว้

  เลือกลักษณะอาหาร + หมวดเฉพาะโรค + ประเภทห้อง (พยาบาลเลือกเอง ไม่ดึงจาก HIS เพราะเมนูแยกตามห้องไว้แล้ว)
  ประเภทห้อง (สามัญ / พิเศษ / VIP / สายยาง) คือประเภทที่คิดราคาตามสัญญา จึงให้เห็นทุกตัวเสมอ
  ประเภทที่ไม่มีเมนูนี้กดไม่ได้ และถ้าเมนูนี้มีประเภทเดียว (เช่น BD มีแต่สายยาง) ระบบเลือกให้เลย
  ใช้กับทุกเตียงที่ติ๊ก ถ้าห้องต่างกันให้ติ๊กทีละกลุ่ม · NPO ไม่ต้องเลือก
  หมวดที่ HIS แนะนำแสดงขอบม่วงเส้นประ แต่ไม่ติ๊กให้เอง พยาบาลต้องกดเลือกเอง
  ผลลัพธ์ลงเป็น "ร่าง" ในตารางก่อน ตรวจแล้วค่อยกดบันทึก
*/

export interface ComposerPatient {
  key: React.Key;
  bed: string;
  dxHints: DietHint[];
}

export const NPO_BASE = '__NPO__';

export interface Resolved<P extends ComposerPatient> {
  patient: P;
  cls: string | null;
  info: MenuInfo | null;
}

/** หาเมนูที่ตรงลักษณะ + หมวด + ประเภทห้อง (ไม่เดาประเภทแทน เพราะแต่ละประเภทคิดราคาต่างกัน) */
export const resolveMenu = (idx: MenuIndex, base: string | null, cats: number[], cls: string | null): MenuInfo | null => {
  if (!base) return null;
  if (base === NPO_BASE) return idx.npo;
  return cls ? idx.byKey.get(menuKey(base, cats, cls)) ?? null : null;
};

interface Props<P extends ComposerPatient> {
  selected: P[];
  idx: MenuIndex;
  categories: DietCategory[];
  base: string | null;
  onBase: (v: string | null) => void;
  cats: number[];
  onCats: (v: number[]) => void;
  roomClass: string | null;
  onRoomClass: (v: string | null) => void;
  note: string;
  onNote: (v: string) => void;
  mealLabel: string;
  onApply: (rows: Resolved<P>[]) => void;
  onSave: () => void;
  draftCount: number;
}

const QUICK_NOTES = ['ไม่เผ็ด', 'หั่นชิ้นเล็ก', 'แยกน้ำแกง', 'ไม่ใส่ผงชูรส'];

const chip = (on: boolean, extra = '') =>
  `inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm cursor-pointer select-none transition-colors ${on
    ? 'border-[#006b5f] bg-[#006b5f] text-white font-semibold'
    : `border-gray-300 bg-white hover:border-[#006b5f] ${extra}`}`;

export default function DietComposer<P extends ComposerPatient>(props: Props<P>) {
  const { selected, idx, categories, base, cats, roomClass, note } = props;

  /* หมวดที่ HIS แนะนำจากผู้ป่วยที่เลือก: ชื่อหมวด → เตียงที่มีรหัสโรค */
  const suggested = new Map<string, { beds: string[]; labels: Set<string> }>();
  for (const p of selected) for (const h of p.dxHints) {
    const s = suggested.get(h.category) ?? { beds: [], labels: new Set<string>() };
    s.beds.push(p.bed);
    s.labels.add(h.label);
    suggested.set(h.category, s);
  }

  const isNpo = base === NPO_BASE;
  /* ประเภทที่มีเมนูนี้จริง ถ้ามีประเภทเดียวใช้ตัวนั้นเลยโดยไม่ต้องกด */
  const available = base && !isNpo ? ROOM_CLASSES.filter(c => resolveMenu(idx, base, cats, c)) : [];
  const cls = roomClass && available.includes(roomClass as typeof available[number]) ? roomClass
    : available.length === 1 ? available[0] : null;
  const rows: Resolved<P>[] = selected.map(p => ({ patient: p, cls, info: resolveMenu(idx, base, cats, cls) }));
  const ok = rows.filter(r => r.info);
  const missing = rows.filter(r => !r.info);

  /* รวมผลตามเมนู ให้อ่านว่า "เตียง 3, 4 → ..." */
  const grouped = new Map<number, { name: string; beds: string[] }>();
  for (const r of ok) {
    const g = grouped.get(r.info!.item.food_item_id) ?? { name: r.info!.item.food_name, beds: [] };
    g.beds.push(r.patient.bed);
    grouped.set(r.info!.item.food_item_id, g);
  }

  const toggleCat = (id: number) => props.onCats(cats.includes(id) ? cats.filter(x => x !== id) : [...cats, id]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="font-bold text-[15px] text-gray-800">
          กำหนดอาหาร{props.mealLabel} · {selected.length ? `เลือกไว้ ${selected.length} ราย` : 'ยังไม่ได้เลือกผู้ป่วย'}
        </div>
        {selected.length > 0 ? (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {selected.slice(0, 18).map(p => (
              <Tag key={String(p.key)} className="m-0! rounded-full!" color="green">เตียง {p.bed}</Tag>
            ))}
            {selected.length > 18 && <span className="text-xs text-gray-500">+{selected.length - 18}</span>}
          </div>
        ) : (
          <div className="text-xs text-gray-500 mt-1">ติ๊กผู้ป่วยในตารางก่อน แล้วเลือกอาหารที่นี่</div>
        )}
      </div>

      <div>
        <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
          <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">1</span>
          ลักษณะอาหาร
        </div>
        {/* Select แทนปุ่ม เพราะเมนูจะเพิ่มขึ้นเรื่อย ๆ ปุ่มเรียงกันจะล้นแผง พิมพ์ค้นได้ */}
        <Select
          className="w-full"
          size="large"
          showSearch
          allowClear
          placeholder={idx.bases.length ? 'เลือกหรือพิมพ์ค้นลักษณะอาหาร' : 'ยังไม่มีเมนูที่เปิดให้สั่ง (แจ้งงานโภชนาการ)'}
          value={base ?? undefined}
          onChange={v => props.onBase(v ?? null)}
          optionFilterProp="label"
          aria-label="ลักษณะอาหาร"
          options={[
            ...(idx.npo ? [{ label: 'NPO งดอาหาร', value: NPO_BASE }] : []),
            ...idx.bases.map(b => ({ label: b, value: b })),
          ]}
          optionRender={o => o.value === NPO_BASE
            ? <span className="text-red-700 font-semibold">{o.label}</span>
            : o.label}
          labelRender={o => o.value === NPO_BASE
            ? <span className="text-red-700 font-semibold">{o.label}</span>
            : o.label}
        />
      </div>

      {!isNpo && categories.length > 0 && (
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
            <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">2</span>
            อาหารเฉพาะโรค <span className="font-normal text-xs text-gray-500">เลือกได้หลายข้อ · ไม่เลือก = ทั่วไป</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map(c => {
              const on = cats.includes(c.diet_category_id);
              const sug = suggested.get(c.name);
              return (
                <Tooltip key={c.diet_category_id} title={sug ? `เตียง ${sug.beds.join(', ')} มีรหัสโรค ${[...sug.labels].join(', ')} ใน HIS` : undefined}>
                  <button type="button" aria-pressed={on} onClick={() => toggleCat(c.diet_category_id)}
                    className={chip(on, sug ? 'border-dashed! border-violet-500! bg-violet-50! text-violet-800' : '')}>
                    {on && <PiCheckBold aria-hidden />}
                    {c.name}
                    {sug && !on && <span className="text-[11px]">· แนะนำ {sug.beds.length} ราย</span>}
                  </button>
                </Tooltip>
              );
            })}
          </div>
          {suggested.size > 0 && (
            <div className="text-[11px] text-gray-500 mt-1">ขอบม่วงเส้นประ = แนะนำจากรหัสโรคใน HIS · ต้องกดเลือกเอง</div>
          )}
        </div>
      )}

      {!isNpo && (
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
            <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">3</span>
            เรทค่าอาหาร <span className="font-normal text-xs text-gray-500">ราคาตามสัญญา · ใช้กับทุกเตียงที่ติ๊ก</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="เรทค่าอาหาร">
            {ROOM_CLASSES.map(c => {
              const has = !base || available.includes(c);
              return (
                <Tooltip key={c} title={has ? undefined : `ไม่มีเมนูนี้ในเรท${c}`}>
                  <button type="button" role="radio" aria-checked={cls === c} disabled={!has}
                    onClick={() => props.onRoomClass(roomClass === c ? null : c)}
                    className={`${chip(cls === c)} justify-center whitespace-nowrap px-2! ${has ? '' : 'opacity-40 cursor-not-allowed! line-through'}`}>
                    {cls === c && <PiCheckBold aria-hidden />}{c}
                  </button>
                </Tooltip>
              );
            })}
          </div>

        </div>
      )}

      {base && selected.length > 0 && (
        <div className={`rounded-xl border px-3 py-2.5 ${missing.length ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <div className="text-[11px] text-gray-500 mb-1">จะใส่เป็นร่าง{props.mealLabel}</div>
          {[...grouped.values()].map(g => (
            <div key={g.name} className="text-sm leading-snug">
              เตียง {g.beds.join(', ')} → <b className="text-emerald-800">{g.name}</b>
            </div>
          ))}
          {missing.length > 0 && (
            <div className="text-xs text-amber-800 mt-1 flex gap-1">
              <PiWarningBold className="shrink-0 mt-0.5" aria-hidden />
              <span>
                {available.length === 0
                  ? 'ไม่มีเมนูนี้กับหมวดที่เลือก (แจ้งงานโภชนาการเพิ่มเมนู หรือเลือกอย่างอื่น)'
                  : 'เลือกเรทค่าอาหารก่อน'}
              </span>
            </div>
          )}
        </div>
      )}

      <div>
        <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
          <span className="grid place-items-center h-5 w-5 rounded-full bg-[#006b5f] text-white text-xs">{isNpo ? 2 : 4}</span>
          หมายเหตุถึงครัว <span className="font-normal text-xs text-gray-500">ไม่บังคับ</span>
        </div>
        <Input.TextArea value={note} onChange={e => props.onNote(e.target.value)} rows={2} maxLength={200}
          placeholder={isNpo ? 'เช่น รอผ่าตัด' : 'เช่น ไม่เผ็ด'} aria-label="หมายเหตุถึงครัว" />
        {!isNpo && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {QUICK_NOTES.map(q => (
              <button type="button" key={q}
                className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:border-[#006b5f]"
                onClick={() => props.onNote(note.includes(q) ? note : [note.trim(), q].filter(Boolean).join(' '))}>
                + {q}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-dashed border-gray-200 pt-3">
        <Button size="large" icon={<PiPencilSimpleLineBold />} disabled={ok.length === 0} onClick={() => props.onApply(rows)}
          className={ok.length ? 'bg-sky-600! border-sky-600! text-white! hover:bg-sky-500! hover:border-sky-500! font-semibold' : ''}>
          {ok.length ? `ใส่เป็นร่างให้ ${ok.length} ราย` : 'ใส่เป็นร่าง'}
        </Button>
        <Button type="primary" size="large" icon={<PiFloppyDiskBold />} disabled={props.draftCount === 0}
          className="bg-[#006b5f]! font-bold" onClick={props.onSave}>
          {props.draftCount ? `บันทึกคำสั่ง ${props.draftCount} ราย` : 'บันทึกคำสั่ง'}
        </Button>
        <div className="text-[11px] text-gray-500 text-center">ร่างแสดงในตารางก่อน ตรวจแล้วค่อยบันทึก</div>
      </div>
    </div>
  );
}
