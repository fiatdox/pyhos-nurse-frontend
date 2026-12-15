'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Drawer, Skeleton, Steps, Table, Tag } from 'antd';
import axios from 'axios';
import { PiCheckBold, PiXBold, PiClipboardTextBold, PiFileTextBold } from 'react-icons/pi';
import SectionHead from '@/app/components/SectionHead';
import {
  type Level, type CodingStatus, LEVEL_TAG, LEVEL_NAME, STATUS_META, StatusTag, beDT, authHeaders,
} from './shared';

interface Round {
  round: number; at: string | null; ward_name: string | null; score: number; level: Level;
  weight_kg: number | null; height_cm: number | null; bmi: number | null; albumin_gdl: number | null; tlc: number | null;
  nurse_name: string | null; initial_diagnosis: string | null; note: string | null;
  items: { label: string; answer: string; score: number }[];
}
interface Dx { icd10: string; raw: string; diagtype: string | null; diagtype_name: string | null; name: string | null; tname: string | null; entry_at: string | null; is_e4: boolean; matches?: boolean }
interface Detail {
  an: string; hn: string | null; name: string | null; first_reg: string | null;
  body: { weight_kg: number | null; height_cm: number | null; bmi: number | null } | null;
  his: { reg_at: string | null; dch_at: string | null; ward_name: string | null; dchstts: string | null } | null; his_ok: boolean;
  rounds: Round[]; worst: Level; expected: { code: string | null; label: string }; status: CodingStatus;
  e4: Dx[] | null; diagnoses: Dx[] | null;
}

export default function IcdDrawer({ an, open, onClose }: { an: string | null; open: boolean; onClose: () => void }) {
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (target: string) => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/v1/nutrition/naf-icd/${encodeURIComponent(target)}`, { headers: authHeaders() });
      setData(res.data.data);
      setError(null);
    } catch (e) {
      setData(null);
      setError((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !an) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- เปิดลิ้นชักคนใหม่ ล้างของเดิมแล้วโหลดใหม่
    setData(null);
    load(an);
  }, [open, an, load]);

  const d = data;
  const e4 = d?.e4 ?? [];
  const coded = e4.length > 0;
  const steps = d ? [
    { title: 'รับเข้า', content: beDT(d.his?.reg_at ?? d.first_reg), status: 'finish' as const },
    {
      title: 'น้ำหนัก/ส่วนสูง',
      content: d.body && (d.body.weight_kg || d.body.height_cm) ? `${d.body.weight_kg ?? '–'} กก. · ${d.body.height_cm ?? '–'} ซม.` : 'ไม่ได้ลงตอนรับ',
      status: d.body && (d.body.weight_kg || d.body.height_cm) ? 'finish' as const : 'wait' as const,
    },
    { title: `ประเมิน NAF ${d.rounds.length} ครั้ง`, content: `สูงสุดระดับ ${d.worst}`, status: 'finish' as const },
    { title: 'จำหน่าย', content: d.his?.dch_at ? beDT(d.his.dch_at) : d.his ? 'ยังนอนอยู่' : 'ไม่ทราบ', status: d.his?.dch_at ? 'finish' as const : 'process' as const },
    {
      title: 'ลงรหัส ICD-10',
      content: !d.his_ok ? 'ตรวจ HIS ไม่ได้' : d.worst === 'A' && !coded ? 'ไม่ต้องลง (A)' : coded ? e4.map(x => x.icd10).join(', ') : 'ยังไม่มีรหัส',
      status: !d.his_ok ? 'wait' as const
        : d.status === 'missing_discharged' ? 'error' as const
        : d.status === 'coded_review' ? 'error' as const
        : coded || d.worst === 'A' ? 'finish' as const : 'wait' as const,
    },
  ] : [];

  return (
    <Drawer focusable={{ trap: false }}
      title={<span className="text-white font-bold text-lg">ประวัติ NAF และการลงรหัส ICD-10</span>}
      placement="right" size="min(820px, 100vw)" open={open} onClose={onClose} destroyOnHidden
      className="[&_.ant-drawer-header]:bg-[#005a50] [&_.ant-drawer-close]:text-white! [&_.ant-drawer-close:hover]:bg-white/15!"
    >
      {error && <Alert type="error" showIcon title="โหลดไม่สำเร็จ" description={error} />}
      {loading && !d && <Skeleton active paragraph={{ rows: 10 }} />}
      {d && (
        <div className="flex flex-col gap-4">
          {/* ผู้ป่วย */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
            <div className="min-w-0">
              <div className="truncate text-base font-bold">{d.name ?? '–'}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-gray-600 tabular-nums">
                <span>HN <b className="text-gray-800">{d.hn ?? '–'}</b></span>
                <span>AN <b className="text-gray-800">{d.an}</b></span>
                {d.his?.ward_name && <span>{d.his.ward_name}</span>}
                {d.his?.dchstts && <span>จำหน่าย: {d.his.dchstts}</span>}
              </div>
            </div>
            <StatusTag s={d.status} />
          </div>

          {/* workflow ของคนนี้ */}
          <Steps size="small" current={-1} items={steps} responsive titlePlacement="vertical" />

          {/* NAF 3 ครั้ง */}
          <section aria-label="ประวัติ NAF">
            <SectionHead className="border-sky-200 bg-sky-100 text-sky-800" icon={<PiClipboardTextBold />} title="ผลประเมิน NAF"
              right={<span className="text-xs font-normal text-sky-800">ระดับที่ใช้เทียบรหัส = รุนแรงที่สุด ({d.worst})</span>} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[1, 2, 3].map(n => {
                const r = d.rounds.find(x => x.round === n);
                if (!r) return (
                  <div key={n} className="flex min-h-24 items-center justify-center rounded-xl border border-dashed border-gray-300 text-sm text-gray-400">
                    ครั้งที่ {n} · ยังไม่ประเมิน
                  </div>
                );
                return (
                  <div key={n} className={`rounded-xl border p-3 ${r.level === d.worst && d.worst !== 'A' ? 'border-gray-400' : 'border-gray-200'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">ครั้งที่ {n}</span>
                      <Tag color={LEVEL_TAG[r.level]} className="m-0 font-semibold">{r.level} · {r.score} คะแนน</Tag>
                    </div>
                    <div className="mt-1 text-xs text-gray-500 tabular-nums">{beDT(r.at)} · {r.ward_name ?? '–'}</div>
                    <div className="text-xs text-gray-500">ผู้ประเมิน {r.nurse_name ?? '–'}</div>
                    <div className="mt-2 grid grid-cols-3 gap-1 text-center text-xs">
                      <div className="rounded-md bg-gray-50 py-1"><div className="text-gray-500">นน.</div><b className="tabular-nums">{r.weight_kg ?? '–'}</b></div>
                      <div className="rounded-md bg-gray-50 py-1"><div className="text-gray-500">สส.</div><b className="tabular-nums">{r.height_cm ?? '–'}</b></div>
                      <div className="rounded-md bg-gray-50 py-1"><div className="text-gray-500">BMI</div><b className="tabular-nums">{r.bmi ?? '–'}</b></div>
                    </div>
                    {(r.albumin_gdl !== null || r.tlc !== null) && (
                      <div className="mt-1 text-xs text-gray-500">Albumin {r.albumin_gdl ?? '–'} · TLC {r.tlc ?? '–'}</div>
                    )}
                    <ul className="mt-2 flex flex-col gap-1 text-xs">
                      {r.items.length === 0 && <li className="text-gray-400">ไม่มีข้อที่ได้คะแนน</li>}
                      {r.items.map((it, i) => (
                        <li key={i} className="flex items-start justify-between gap-2">
                          <span className="min-w-0"><span className="text-gray-700">{it.label}</span>{it.answer && <span className="text-gray-500"> · {it.answer}</span>}</span>
                          <b className="shrink-0 tabular-nums">+{it.score}</b>
                        </li>
                      ))}
                    </ul>
                    {r.initial_diagnosis && <div className="mt-2 border-t border-gray-100 pt-1.5 text-xs text-gray-500">Dx แรกรับ: {r.initial_diagnosis}</div>}
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 text-xs text-gray-500">ระดับ: {(['A', 'B', 'C'] as Level[]).map(l => `${l} = ${LEVEL_NAME[l]}`).join(' · ')}</div>
          </section>

          {/* รหัส ICD-10 */}
          <section aria-label="รหัส ICD-10">
            <SectionHead className="border-violet-200 bg-violet-100 text-violet-800" icon={<PiFileTextBold />} title="รหัส ICD-10 ใน HIS" />
            {!d.his_ok ? <Alert type="warning" showIcon title="อ่านรหัสวินิจฉัยจาก HIS ไม่ได้ในขณะนี้" /> : (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-gray-200 p-3">
                    <div className="text-xs text-gray-500">รหัสที่ควรลงตามระดับ {d.worst}</div>
                    <div className="mt-0.5 font-semibold">{d.expected.label}</div>
                  </div>
                  <div className="rounded-xl border border-gray-200 p-3">
                    <div className="text-xs text-gray-500">รหัส E40–E46 ที่พบ</div>
                    {e4.length === 0
                      ? <div className="mt-0.5 font-semibold text-gray-500">ยังไม่มี</div>
                      : <ul className="mt-0.5 flex flex-col gap-0.5">
                        {e4.map((x, i) => (
                          <li key={i} className="flex items-center gap-1.5 text-sm">
                            {x.matches ? <PiCheckBold className="text-green-600" aria-label="ตรงระดับ" /> : <PiXBold className="text-orange-600" aria-label="ไม่ตรงระดับ" />}
                            <b className="tabular-nums">{x.icd10}</b>
                            <span className="truncate text-gray-600" title={x.tname ?? x.name ?? ''}>{x.tname ?? x.name}</span>
                            <span className="ml-auto shrink-0 text-xs text-gray-500">{x.matches ? 'ตรงระดับ' : 'ไม่ตรงระดับ'}</span>
                          </li>
                        ))}
                      </ul>}
                  </div>
                </div>
                <Alert className="mt-2" showIcon
                  type={d.status === 'missing_discharged' ? 'error' : d.status === 'coded_review' ? 'warning' : d.status === 'coded_match' ? 'success' : 'info'}
                  title={STATUS_META[d.status].label} description={STATUS_META[d.status].hint} />
                <div className="mt-3 text-xs font-semibold">รหัสวินิจฉัยทั้งหมดของ admit นี้</div>
                <Table<Dx> rowKey={r => `${r.raw}-${r.diagtype ?? ''}-${r.entry_at ?? ''}`} size="small" pagination={false} className="mt-1"
                  dataSource={d.diagnoses ?? []} locale={{ emptyText: 'ยังไม่มีการลงรหัสวินิจฉัย' }}
                  rowClassName={r => (r.is_e4 ? 'bg-violet-50/60' : '')}
                  columns={[
                    { title: 'รหัส', dataIndex: 'icd10', width: 80, render: (v, r) => <b className={r.is_e4 ? 'text-violet-700' : ''}>{v}</b> },
                    { title: 'ชื่อโรค', key: 'name', render: (_, r) => <span className="text-xs">{r.tname || r.name || '–'}</span> },
                    { title: 'ประเภท', dataIndex: 'diagtype_name', width: 140, render: v => <span className="text-xs text-gray-500">{(v ?? '').replace(/\s*\(.*\)$/, '') || '–'}</span> },
                    { title: 'ลงเมื่อ', dataIndex: 'entry_at', width: 110, render: v => <span className="text-xs tabular-nums">{beDT(v)}</span> },
                  ]} />
              </>
            )}
          </section>

        </div>
      )}
    </Drawer>
  );
}
