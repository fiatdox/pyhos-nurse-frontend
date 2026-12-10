import { Document, Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { HospitalHeader, SummaryCards, PDF_BRAND } from '@/app/lib/pdfHeader';
import { formatMoney } from '@/app/lib/money';
import { bahtText } from '@/app/lib/bahtText';
import type { WardMealRow, BillContractRow, SnackContractRow } from './FoodBillingTables';

/**
 * รายงานสรุปยอดอาหารตามตึก (PDF) — ใช้ทั้งหน้าคิดเงินของโรงพยาบาลและหน้าบริษัท
 *
 * หน้า 1 = หัวกระดาษ + แถบสรุป + ตึก × ประเภท + ยอดเงินที่โรงพยาบาลต้องจ่ายตามสัญญา (อาหาร + ของว่างผู้บริจาคโลหิต)
 * หน้าถัดไป = ตึกละหน้า แจกแจงรายวัน
 * นับเฉพาะมื้อที่รับมอบแล้ว · เงินค่าอาหารคิดรวมทุกตึกรายวันแยกประเภท ไม่แตกเงินรายตึก
 * ของว่างผู้บริจาคโลหิตไม่ได้สั่งผ่านตึก: จำนวนชุดที่งานบริจาคโลหิตบันทึก × ราคาต่อชุดตามสัญญา
 */

Font.register({
    family: 'Sarabun',
    fonts: [
        { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
        { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
        { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
    ],
});
Font.registerHyphenationCallback(word => [word]);

export interface WardReportPDFProps {
    /** ผู้ออกรายงาน เช่น ชื่อบริษัท หรือ งานโภชนาการ */
    issuer: string;
    periodLabel: string;
    rows: WardMealRow[];
    /** แสดงเฉพาะตึกนี้ (ไม่ระบุ = ทุกตึก) */
    onlyWard?: string | null;
    printedBy: string;
    printedAt: string;
    /** ยอดเงินค่าอาหารตามสัญญา (รวมทุกตึก) — แสดงท้ายหน้าสรุปเมื่อพิมพ์ทุกตึก */
    contracts?: BillContractRow[];
    /** ค่าของว่างผู้บริจาคโลหิต (จำนวนชุด × ราคาต่อชุด) */
    snacks?: SnackContractRow[];
    /** หน้าตึกละหน้า (รายวัน) */
    perWardPages?: boolean;
}

const C = { ...PDF_BRAND, text: '#111827', head: '#e7f1eb', sum: '#eefaf2', grid: '#b9c8bf' };
const s = StyleSheet.create({
    page: { fontFamily: 'Sarabun', fontSize: 10, color: C.text, paddingTop: 26, paddingBottom: 44, paddingHorizontal: 34 },
    note: { fontSize: 8, color: C.muted, marginTop: 4, marginBottom: 5, lineHeight: 1.4 },
    h2: { fontSize: 11, fontWeight: 'bold', color: C.brandDark, marginTop: 10, marginBottom: 4 },
    table: { borderWidth: 1, borderColor: C.grid, borderBottomWidth: 0 },
    tr: { flexDirection: 'row', borderBottomWidth: 1, borderColor: C.grid },
    th: { backgroundColor: C.head, color: C.brandDark, fontWeight: 'bold', fontSize: 8.5, paddingVertical: 3.5, paddingHorizontal: 3, borderRightWidth: 1, borderColor: C.grid, textAlign: 'center' },
    /* แถวเตี้ยพอให้ 31 วัน + แถวรวม + ช่องลงนาม จบในหน้าเดียวต่อตึก */
    td: { fontSize: 9, paddingVertical: 2, paddingHorizontal: 4, borderRightWidth: 1, borderColor: C.grid },
    r: { textAlign: 'right' },
    b: { fontWeight: 'bold' },
    sumRow: { backgroundColor: C.sum },
    grand: { backgroundColor: C.brand },
    groupRow: { backgroundColor: '#f7f9f8' },
    small: { fontSize: 7.5, color: C.muted },
    words: { fontSize: 9.5, marginTop: 5 },
    signRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 20 },
    sign: { width: 200, alignItems: 'center', fontSize: 9.5 },
    footer: { position: 'absolute', bottom: 18, left: 34, right: 34, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: C.muted, borderTopWidth: 0.5, borderColor: C.line, paddingTop: 4 },
});

const thDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y + 543}`; };
const n = (v: number) => v.toLocaleString('th-TH');
const r2 = (v: number) => Math.round(v * 100) / 100;

function Num({ c, width, bold }: { c: number; width: string; bold?: boolean }) {
    return <Text style={[s.td, s.r, bold ? s.b : {}, { width }]}>{c === 0 ? '-' : n(c)}</Text>;
}

function Signs({ roles }: { roles: string[] }) {
    return (
        <View style={s.signRow} wrap={false}>
            {roles.map(r => (
                <View key={r} style={s.sign}>
                    <Text>ลงชื่อ ...........................................</Text>
                    <Text style={{ marginTop: 4 }}>(...........................................)</Text>
                    <Text style={{ marginTop: 3 }}>{r}</Text>
                </View>
            ))}
        </View>
    );
}

/**
 * ยอดเงินที่โรงพยาบาลต้องจ่ายตามสัญญา
 *   ค่าอาหาร: ครบ 3 มื้อ = วัน × ราคาต่อวัน · เศษ = มื้อ × ราคาต่อมื้อ
 *   ค่าของว่างผู้บริจาคโลหิต: จำนวนชุด × ราคาต่อชุด
 */
function ContractMoney({ food, snacks }: { food: BillContractRow[]; snacks: SnackContractRow[] }) {
    const W = ['25%', '11%', '11%', '19%', '16%', '18%'];
    const pf = food.filter(r => r.has_price);
    const ps = snacks.filter(r => r.has_price);
    const foodAmt = r2(pf.reduce((a, r) => a + (r.amount ?? 0), 0));
    const snackAmt = r2(ps.reduce((a, r) => a + (r.amount ?? 0), 0));
    const total = r2(foodAmt + snackAmt);
    const vendors = [...new Set([...pf, ...ps].map(r => r.vendor_name).filter(Boolean))];
    const sub = (r: { contract_note: string | null; vendor_name?: string | null }) =>
        [vendors.length > 1 ? r.vendor_name : null, r.contract_note].filter(Boolean).join(' · ');
    return (
        <View>
            <Text style={s.h2}>ยอดเงินที่โรงพยาบาลต้องจ่ายตามสัญญา{vendors.length === 1 ? ` — ${vendors[0]}` : ''}</Text>
            <View style={s.table}>
                <View style={s.tr} wrap={false}>
                    {['รายการ / สัญญา', 'ราคา', 'จำนวน', 'ครบ 3 มื้อ (วัน × ราคา)', 'เศษมื้อ × ราคา/มื้อ', 'ยอดเงิน (บาท)']
                        .map((h, i) => <Text key={h} style={[s.th, { width: W[i] }]}>{h}</Text>)}
                </View>

                {food.length > 0 && (
                    <View style={[s.tr, s.groupRow]} wrap={false}>
                        <Text style={[s.td, s.b, { width: '82%', color: C.brandDark }]}>ค่าอาหารผู้ป่วย (คิดรายวันตามประเภท)</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[5] }]}>{formatMoney(foodAmt)}</Text>
                    </View>
                )}
                {food.map((r, i) => (
                    <View key={`f${i}`} style={s.tr} wrap={false}>
                        <View style={[s.td, { width: W[0] }]}>
                            <Text style={s.b}>{r.food_type_name}</Text>
                            {!!sub(r) && <Text style={s.small}>{sub(r)}</Text>}
                        </View>
                        <Text style={[s.td, s.r, { width: W[1] }]}>{r.has_price ? `${formatMoney(r.price_per_day)}/วัน` : '-'}</Text>
                        <Text style={[s.td, s.r, { width: W[2] }]}>{n(r.meals)} มื้อ</Text>
                        <Text style={[s.td, s.r, { width: W[3] }]}>{r.has_price ? `${n(r.full_days)} × ${formatMoney(r.price_per_day)} = ${formatMoney(r.day_amount)}` : '-'}</Text>
                        <Text style={[s.td, s.r, { width: W[4] }]}>{r.has_price ? `${n(r.remainder_meals)} × ${formatMoney(r.price_per_meal)} = ${formatMoney(r.remainder_amount)}` : '-'}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[5] }]}>{r.has_price ? formatMoney(r.amount) : 'ไม่มีราคาในสัญญา'}</Text>
                    </View>
                ))}

                {snacks.length > 0 && (
                    <View style={[s.tr, s.groupRow]} wrap={false}>
                        <Text style={[s.td, s.b, { width: '82%', color: C.brandDark }]}>ค่าของว่างผู้บริจาคโลหิต (จำนวนชุด × ราคาต่อชุด)</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[5] }]}>{formatMoney(snackAmt)}</Text>
                    </View>
                )}
                {snacks.map((r, i) => (
                    <View key={`s${i}`} style={s.tr} wrap={false}>
                        <View style={[s.td, { width: W[0] }]}>
                            <Text style={s.b}>{r.food_type_name}</Text>
                            {!!sub(r) && <Text style={s.small}>{sub(r)}</Text>}
                        </View>
                        <Text style={[s.td, s.r, { width: W[1] }]}>{r.has_price ? `${formatMoney(r.price_per_set)}/ชุด` : '-'}</Text>
                        <Text style={[s.td, s.r, { width: W[2] }]}>{n(r.quantity)} ชุด</Text>
                        {/* จำนวน × ราคาตามสัญญา = ผลรวม — กินสองช่อง (ไม่มีเรื่องวันเต็ม/เศษมื้อ) */}
                        <Text style={[s.td, s.r, { width: '35%' }]}>{r.has_price ? `${n(r.quantity)} ชุด × ${formatMoney(r.price_per_set)} = ${formatMoney(r.amount)}` : '-'}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[5] }]}>{r.has_price ? formatMoney(r.amount) : 'ไม่มีราคาในสัญญา'}</Text>
                    </View>
                ))}

                <View style={[s.tr, s.grand]} wrap={false}>
                    <Text style={[s.td, s.b, { width: '82%', color: '#ffffff', fontSize: 10, paddingVertical: 3.5 }]}>
                        รวมเป็นเงินทั้งสิ้น{snacks.length > 0 ? ` (ค่าอาหาร ${formatMoney(foodAmt)} + ค่าของว่าง ${formatMoney(snackAmt)})` : ''}
                    </Text>
                    <Text style={[s.td, s.r, s.b, { width: W[5], color: '#ffffff', fontSize: 10, paddingVertical: 3.5 }]}>{formatMoney(total)}</Text>
                </View>
            </View>
            <Text style={s.words}>จำนวนเงินที่ต้องจ่ายทั้งสิ้น <Text style={s.b}>{formatMoney(total)} บาท</Text> ({bahtText(total)})</Text>
            <Text style={s.note}>
                เกณฑ์ค่าอาหาร: รวมมื้อที่รับมอบแล้วของทุกตึกรายวันแยกประเภท ครบ 3 มื้อคิดราคาต่อวัน เศษคิดราคาต่อมื้อ (ราคาวัน ÷ 3) จึงไม่แยกเงินรายตึก ·
                ค่าของว่างผู้บริจาคโลหิต: จำนวนชุดที่งานบริจาคโลหิตบันทึกแต่ละวัน × ราคาต่อชุดตามสัญญา
            </Text>
        </View>
    );
}

export default function WardReportPDF(p: WardReportPDFProps) {
    /* นับเฉพาะมื้อที่รับมอบแล้ว — แถวที่มีแต่มื้อรอรับไม่แสดง */
    const rows = (p.onlyWard ? p.rows.filter(r => r.ward === p.onlyWard) : p.rows).filter(r => r.meals > 0);
    const types = [...new Map(rows.map(r => [r.food_type_id ?? 0, r.food_type_name])).entries()].sort((a, b) => a[0] - b[0]);
    const wards = [...new Map(rows.map(r => [r.ward, r.ward_name])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'th'));
    const cellOf = (list: WardMealRow[], typeId?: number) => list
        .filter(r => typeId === undefined || (r.food_type_id ?? 0) === typeId)
        .reduce((a, r) => a + r.meals, 0);

    const showMoney = !p.onlyWard && ((p.contracts?.length ?? 0) > 0 || (p.snacks?.length ?? 0) > 0);
    const foodAmt = r2((p.contracts ?? []).reduce((a, c) => a + (c.has_price ? c.amount ?? 0 : 0), 0));
    const snackAmt = r2((p.snacks ?? []).reduce((a, c) => a + (c.has_price ? c.amount ?? 0 : 0), 0));
    const snackQty = (p.snacks ?? []).reduce((a, c) => a + c.quantity, 0);

    const nameW = '30%';
    const colW = `${(70 / (types.length + 1)).toFixed(2)}%`;
    const footer = (
        <View style={s.footer} fixed>
            <Text>{p.issuer} · พิมพ์เมื่อ {p.printedAt} โดย {p.printedBy}</Text>
            <Text render={({ pageNumber, totalPages }) => `หน้า ${pageNumber}/${totalPages}`} />
        </View>
    );
    const head = (first: string) => (
        <View style={s.tr} fixed>
            <Text style={[s.th, { width: nameW }]}>{first}</Text>
            {types.map(([id, name]) => <Text key={id} style={[s.th, { width: colW }]}>{name}</Text>)}
            <Text style={[s.th, { width: colW }]}>รวม</Text>
        </View>
    );

    return (
        <Document title={`รายงานสรุปยอดอาหารตามตึก ${p.periodLabel}`}>
            <Page size="A4" style={s.page}>
                <HospitalHeader title="รายงานสรุปยอดอาหารผู้ป่วยตามตึก" titleEn="PATIENT MEAL SUMMARY BY WARD"
                    band={p.onlyWard ? `${p.issuer} · ${wards[0]?.[1] ?? ''}` : p.issuer} bandRight={`ช่วงวันที่ ${p.periodLabel}`} />
                <SummaryCards items={[
                    { label: 'จำนวนตึก', value: n(wards.length), unit: 'ตึก' },
                    { label: 'มื้อที่รับมอบแล้ว', value: n(cellOf(rows)), unit: 'มื้อ' },
                    ...(showMoney ? [
                        { label: 'ค่าอาหาร', value: formatMoney(foodAmt), unit: 'บาท' },
                        ...((p.snacks?.length ?? 0) > 0 ? [{ label: `ค่าของว่างผู้บริจาคโลหิต (${n(snackQty)} ชุด)`, value: formatMoney(snackAmt), unit: 'บาท' }] : []),
                        { label: 'ยอดที่ต้องจ่ายทั้งสิ้น', value: formatMoney(r2(foodAmt + snackAmt)), unit: 'บาท', strong: true },
                    ] : []),
                ]} />

                <Text style={s.h2}>จำนวนมื้อที่รับมอบแล้ว แยกตามตึกและประเภทอาหาร</Text>
                <View style={s.table}>
                    {head('ตึก / หอผู้ป่วย')}
                    {wards.map(([id, name]) => {
                        const list = rows.filter(r => r.ward === id);
                        return (
                            <View key={id} style={s.tr} wrap={false}>
                                <Text style={[s.td, { width: nameW }]}>{name}</Text>
                                {types.map(([t]) => <Num key={t} c={cellOf(list, t)} width={colW} />)}
                                <Num c={cellOf(list)} width={colW} bold />
                            </View>
                        );
                    })}
                    <View style={[s.tr, s.sumRow]} wrap={false}>
                        <Text style={[s.td, s.b, { width: nameW }]}>รวม {wards.length} ตึก</Text>
                        {types.map(([t]) => <Num key={t} c={cellOf(rows, t)} width={colW} bold />)}
                        <Num c={cellOf(rows)} width={colW} bold />
                    </View>
                </View>

                {showMoney && <ContractMoney food={p.contracts ?? []} snacks={p.snacks ?? []} />}
                <Signs roles={['ผู้จัดทำ', 'หัวหน้างานโภชนาการ']} />
                {footer}
            </Page>

            {p.perWardPages !== false && wards.map(([id, name]) => {
                const list = rows.filter(r => r.ward === id);
                const dates = [...new Set(list.map(r => r.order_date ?? ''))].filter(Boolean).sort();
                return (
                    <Page key={id} size="A4" style={s.page}>
                        <HospitalHeader title="รายงานยอดอาหารผู้ป่วยรายตึก" titleEn="DAILY MEALS BY WARD"
                            band={name} bandRight={`ช่วงวันที่ ${p.periodLabel}`} />
                        <Text style={s.note}>จำนวนมื้อที่รับมอบแล้วรายวัน แยกประเภทอาหาร · {p.issuer}</Text>
                        <View style={s.table}>
                            {head('วันที่')}
                            {dates.map(d => {
                                const day = list.filter(r => r.order_date === d);
                                return (
                                    <View key={d} style={s.tr} wrap={false}>
                                        <Text style={[s.td, { width: nameW }]}>{thDate(d)}</Text>
                                        {types.map(([t]) => <Num key={t} c={cellOf(day, t)} width={colW} />)}
                                        <Num c={cellOf(day)} width={colW} bold />
                                    </View>
                                );
                            })}
                            <View style={[s.tr, s.sumRow]} wrap={false}>
                                <Text style={[s.td, s.b, { width: nameW }]}>รวม {dates.length} วัน</Text>
                                {types.map(([t]) => <Num key={t} c={cellOf(list, t)} width={colW} bold />)}
                                <Num c={cellOf(list)} width={colW} bold />
                            </View>
                        </View>
                        <Signs roles={['ผู้จัดทำ', 'ผู้ตรวจสอบ (หัวหน้าหอผู้ป่วย)']} />
                        {footer}
                    </Page>
                );
            })}
        </Document>
    );
}
