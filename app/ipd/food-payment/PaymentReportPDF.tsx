import { Document, Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { formatMoney } from '../../lib/money';
import { bahtText } from '../../lib/bahtText';
import { HospitalHeader, SummaryCards, PDF_BRAND } from '@/app/lib/pdfHeader';
import type { BillContractRow, DayBill, SnackContractRow, SnackDayRow } from '../../components/nutrition/FoodBillingTables';

/**
 * ใบสรุปค่าอาหารผู้ป่วยเพื่อขอเบิกจ่ายตามสัญญา — ส่งงานพัสดุ / งานการเงิน
 *
 * หนึ่งฉบับต่อหนึ่งบริษัท (ผู้รับจ้าง) · ตัวเลขทั้งหมดมาจาก server (utils/foodBilling) ชุดเดียวกับหน้าจอ
 * หน้า 1 = สรุปตามประเภท/สัญญา + จำนวนเงินตัวอักษร + ช่องลงนาม · หน้าถัดไป = เอกสารแนบรายวัน
 */

Font.register({
    family: 'Sarabun',
    fonts: [
        { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
        { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
        { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
    ],
});
/* ภาษาไทยไม่ตัดคำด้วยขีด — ปิดตัวตัดคำภาษาอังกฤษของ react-pdf ให้ขึ้นบรรทัดใหม่ที่ช่องว่างเท่านั้น */
Font.registerHyphenationCallback(word => [word]);

/* สระอำทำให้ตัวท้ายหาย — แก้ที่ Text ของ lib/pdfThai */

export interface PaymentReportPDFProps {
    vendorName: string;
    periodLabel: string;
    contracts: BillContractRow[];
    days: DayBill[];
    total: { meals: number; full_days: number; remainder_meals: number; day_amount: number; remainder_amount: number; amount: number };
    pendingMeals: number;
    unpricedMeals: number;
    printedBy: string;
    printedAt: string;
    rule: string;
    /** ค่าของว่างผู้บริจาคโลหิตของบริษัทนี้: จำนวนชุด × ราคาต่อชุด */
    snacks?: SnackContractRow[];
    snackDays?: SnackDayRow[];
}

const C = { text: '#111827', muted: PDF_BRAND.muted, line: '#b9c8bf', head: '#e7f1eb', soft: PDF_BRAND.brandLight, warn: '#b45309', brand: PDF_BRAND.brand, brandDark: PDF_BRAND.brandDark };
const s = StyleSheet.create({
    page: { fontFamily: 'Sarabun', fontSize: 10, color: C.text, paddingTop: 26, paddingBottom: 48, paddingHorizontal: 36 },
    title: { fontSize: 15, fontWeight: 'bold', textAlign: 'center' },
    sub: { fontSize: 11, textAlign: 'center', marginTop: 2 },
    meta: { marginTop: 6, marginBottom: 6 },
    metaRow: { flexDirection: 'row', marginBottom: 3 },
    metaKey: { width: 92, color: C.muted },
    metaVal: { flex: 1, fontWeight: 600 },
    para: { marginBottom: 6, lineHeight: 1.45 },
    table: { borderWidth: 1, borderColor: C.line, borderBottomWidth: 0 },
    tr: { flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line },
    th: { backgroundColor: C.head, color: C.brandDark, fontWeight: 'bold', fontSize: 9, paddingVertical: 3, paddingHorizontal: 3, borderRightWidth: 1, borderColor: C.line, textAlign: 'center' },
    td: { fontSize: 9.5, paddingVertical: 2.5, paddingHorizontal: 3, borderRightWidth: 1, borderColor: C.line },
    r: { textAlign: 'right' },
    c: { textAlign: 'center' },
    b: { fontWeight: 'bold' },
    words: { marginTop: 6, padding: 6, backgroundColor: C.soft, fontWeight: 'bold', color: C.brandDark },
    group: { backgroundColor: '#f7f9f8' },
    grand: { backgroundColor: C.brand },
    note: { fontSize: 8.5, color: C.muted, marginTop: 6, lineHeight: 1.4 },
    warn: { fontSize: 9, color: C.warn, marginTop: 4 },
    signRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 10 },
    sign: { width: 160, alignItems: 'center', fontSize: 9.5 },
    signLine: { marginTop: 14 },
    footer: { position: 'absolute', bottom: 22, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: C.muted },
    h2: { fontSize: 12, fontWeight: 'bold', color: C.brandDark, marginTop: 8, marginBottom: 6 },
});

/* ความกว้างคอลัมน์ตารางสรุป (รวม 100%) */
const W = ['5%', '15%', '10%', '10%', '9%', '12%', '8%', '9%', '10%', '12%'];

function Sign({ role }: { role: string }) {
    return (
        <View style={s.sign}>
            <Text style={s.signLine}>ลงชื่อ ...........................................</Text>
            <Text style={{ marginTop: 4 }}>(...........................................)</Text>
            <Text style={{ marginTop: 3 }}>{role}</Text>
            <Text style={{ marginTop: 3, color: C.muted }}>วันที่ ........../........../..........</Text>
        </View>
    );
}

const thDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y + 543}`; };

const r2 = (v: number) => Math.round(v * 100) / 100;

export default function PaymentReportPDF(p: PaymentReportPDFProps) {
    const snacks = p.snacks ?? [];
    const snackAmt = r2(snacks.reduce((a, c) => a + (c.has_price ? c.amount ?? 0 : 0), 0));
    const snackQty = snacks.reduce((a, c) => a + c.quantity, 0);
    const grand = r2(p.total.amount + snackAmt);
    const refs = [...new Set([...p.contracts, ...snacks].map(c => c.contract_note).filter(Boolean))].join(', ') || '-';
    const types = [...new Map(p.days.flatMap(d => d.types).map(t => [t.food_type_id, t.food_type_name])).entries()].sort((a, b) => a[0] - b[0]);
    const footer = (
        <View style={s.footer} fixed>
            <Text>{p.vendorName} · {p.periodLabel} · พิมพ์เมื่อ {p.printedAt} โดย {p.printedBy}</Text>
            <Text render={({ pageNumber, totalPages }) => `หน้า ${pageNumber}/${totalPages}`} />
        </View>
    );
    const dayW = `${(86 / (types.length + 1)).toFixed(2)}%`;

    return (
        <Document title={`ใบสรุปค่าอาหารเพื่อเบิกจ่าย ${p.vendorName} ${p.periodLabel}`}>
            <Page size="A4" style={s.page}>
                <HospitalHeader title="บันทึกสรุปค่าอาหาร เพื่อขอเบิกจ่ายตามสัญญา" titleEn="MEAL CONTRACT PAYMENT SUMMARY"
                    band={`งานโภชนาการ · ${p.vendorName}`} bandRight={`ช่วงวันที่ ${p.periodLabel}`} />
                <SummaryCards items={[
                    { label: 'มื้อที่รับมอบแล้ว', value: p.total.meals.toLocaleString('th-TH'), unit: 'มื้อ' },
                    { label: 'ค่าอาหาร', value: formatMoney(p.total.amount), unit: 'บาท' },
                    ...(snacks.length > 0 ? [{ label: `ค่าของว่างผู้บริจาคโลหิต (${snackQty.toLocaleString('th-TH')} ชุด)`, value: formatMoney(snackAmt), unit: 'บาท' }] : []),
                    { label: 'ยอดขอเบิกทั้งสิ้น', value: formatMoney(grand), unit: 'บาท', strong: true },
                ]} />

                <View style={s.meta}>
                    <View style={s.metaRow}><Text style={s.metaKey}>เรียน</Text><Text style={s.metaVal}>หัวหน้างานพัสดุ / หัวหน้างานการเงิน</Text></View>
                    <View style={s.metaRow}><Text style={s.metaKey}>ผู้รับจ้าง</Text><Text style={s.metaVal}>{p.vendorName}</Text></View>
                    <View style={s.metaRow}><Text style={s.metaKey}>อ้างอิงสัญญา</Text><Text style={s.metaVal}>{refs}</Text></View>
                    <View style={s.metaRow}><Text style={s.metaKey}>ช่วงเวลา</Text><Text style={s.metaVal}>{p.periodLabel}</Text></View>
                </View>

                <Text style={s.para}>
                    งานโภชนาการได้รับมอบอาหารผู้ป่วย{snacks.length > 0 ? 'และของว่างผู้บริจาคโลหิต' : ''}จากผู้รับจ้างในช่วงเวลาดังกล่าว สรุปยอดตามราคาในสัญญาดังนี้
                </Text>

                <View style={s.table}>
                    <View style={s.tr}>
                        {['ลำดับ', 'ประเภทอาหาร', 'ราคา/วัน', 'มื้อที่รับ', 'วันเต็ม', 'เป็นเงิน (วันเต็ม)', 'เศษมื้อ', 'ราคา/มื้อ', 'เป็นเงิน (เศษมื้อ)', 'รวมเป็นเงิน'].map((h, i) => (
                            <Text key={h} style={[s.th, { width: W[i] }]}>{h}</Text>
                        ))}
                    </View>
                    {p.contracts.map((c, i) => (
                        <View key={`${c.food_type_id}-${c.effective_from}`} style={s.tr} wrap={false}>
                            <Text style={[s.td, s.c, { width: W[0] }]}>{i + 1}</Text>
                            <Text style={[s.td, { width: W[1] }]}>{c.food_type_name}</Text>
                            <Text style={[s.td, s.r, { width: W[2] }]}>{formatMoney(c.price_per_day)}</Text>
                            <Text style={[s.td, s.r, { width: W[3] }]}>{c.meals.toLocaleString('th-TH')}</Text>
                            <Text style={[s.td, s.r, { width: W[4] }]}>{c.full_days.toLocaleString('th-TH')}</Text>
                            <Text style={[s.td, s.r, { width: W[5] }]}>{formatMoney(c.day_amount)}</Text>
                            <Text style={[s.td, s.r, { width: W[6] }]}>{c.remainder_meals.toLocaleString('th-TH')}</Text>
                            <Text style={[s.td, s.r, { width: W[7] }]}>{formatMoney(c.price_per_meal)}</Text>
                            <Text style={[s.td, s.r, { width: W[8] }]}>{formatMoney(c.remainder_amount)}</Text>
                            <Text style={[s.td, s.r, s.b, { width: W[9] }]}>{formatMoney(c.amount)}</Text>
                        </View>
                    ))}
                    <View style={s.tr}>
                        {/* กว้างรวม = ลำดับ + ประเภท + ราคา/วัน (5 + 15 + 10) ให้ตัวเลขตรงคอลัมน์ด้านบน */}
                        <Text style={[s.td, s.b, { width: '30%' }]}>{snacks.length > 0 ? 'รวมค่าอาหาร' : 'รวมทั้งสิ้น'}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[3] }]}>{p.total.meals.toLocaleString('th-TH')}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[4] }]}>{p.total.full_days.toLocaleString('th-TH')}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[5] }]}>{formatMoney(p.total.day_amount)}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[6] }]}>{p.total.remainder_meals.toLocaleString('th-TH')}</Text>
                        <Text style={[s.td, { width: W[7] }]} />
                        <Text style={[s.td, s.r, s.b, { width: W[8] }]}>{formatMoney(p.total.remainder_amount)}</Text>
                        <Text style={[s.td, s.r, s.b, { width: W[9] }]}>{formatMoney(p.total.amount)}</Text>
                    </View>
                    {/* ค่าของว่างผู้บริจาคโลหิต: จำนวน × ราคาตามสัญญา = ผลรวม */}
                    {snacks.length > 0 && (
                        <View style={[s.tr, s.group]} wrap={false}>
                            <Text style={[s.td, s.b, { width: '100%', color: C.brandDark }]}>ค่าของว่างผู้บริจาคโลหิต (จำนวนชุดที่งานบริจาคโลหิตบันทึก × ราคาต่อชุดตามสัญญา)</Text>
                        </View>
                    )}
                    {snacks.map((c, i) => (
                        <View key={`snack-${c.food_type_id}-${c.effective_from}`} style={s.tr} wrap={false}>
                            <Text style={[s.td, s.c, { width: W[0] }]}>{p.contracts.length + i + 1}</Text>
                            {/* ชื่อยาวกินช่องประเภท + ราคา/วัน (คำไทยไม่มีช่องว่างตัดบรรทัดไม่ได้) — ราคาต่อชุดอยู่ในสูตรด้านขวา */}
                            <Text style={[s.td, { width: '25%' }]}>{c.food_type_name}</Text>
                            <Text style={[s.td, s.r, { width: W[3] }]}>{c.quantity.toLocaleString('th-TH')} ชุด</Text>
                            <Text style={[s.td, s.r, { width: '48%' }]}>{c.has_price ? `${c.quantity.toLocaleString('th-TH')} ชุด × ${formatMoney(c.price_per_set)} = ${formatMoney(c.amount)}` : 'ไม่มีสัญญาราคาครอบคลุม'}</Text>
                            <Text style={[s.td, s.r, s.b, { width: W[9] }]}>{c.has_price ? formatMoney(c.amount) : '-'}</Text>
                        </View>
                    ))}
                    {snacks.length > 0 && (
                        <View style={[s.tr, s.grand]} wrap={false}>
                            <Text style={[s.td, s.b, { width: '88%', color: '#ffffff' }]}>รวมทั้งสิ้น (ค่าอาหาร {formatMoney(p.total.amount)} + ค่าของว่าง {formatMoney(snackAmt)})</Text>
                            <Text style={[s.td, s.r, s.b, { width: W[9], color: '#ffffff' }]}>{formatMoney(grand)}</Text>
                        </View>
                    )}
                </View>
                <Text style={s.words}>จำนวนเงินรวมทั้งสิ้น {formatMoney(grand)} บาท ({bahtText(grand)})</Text>

                <Text style={s.note}>เกณฑ์การคิดเงิน: นับเฉพาะมื้อที่งานโภชนาการรับมอบแล้ว · {p.rule} · ราคาตามสัญญาที่มีผล ณ วันที่ส่งอาหาร · รายละเอียดรายวันตามเอกสารแนบ</Text>
                {p.pendingMeals > 0 && <Text style={s.warn}>หมายเหตุ: มีมื้อที่สั่งแล้วแต่ยังไม่ได้รับมอบ {p.pendingMeals.toLocaleString('th-TH')} มื้อ ไม่รวมในยอดนี้</Text>}
                {p.unpricedMeals > 0 && <Text style={s.warn}>หมายเหตุ: มี {p.unpricedMeals.toLocaleString('th-TH')} มื้อในวันที่ไม่มีสัญญาครอบคลุม ไม่รวมในยอดนี้</Text>}

                <Text style={[s.para, { marginTop: 8 }]}>จึงเรียนมาเพื่อโปรดพิจารณาดำเนินการเบิกจ่ายต่อไป</Text>

                <View style={s.signRow} wrap={false}>
                    <Sign role="ผู้จัดทำ" />
                    <Sign role="หัวหน้างานโภชนาการ" />
                </View>
                <View style={s.signRow} wrap={false}>
                    <Sign role="ประธานกรรมการตรวจรับพัสดุ" />
                    <Sign role="กรรมการ" />
                    <Sign role="กรรมการ" />
                </View>
                {footer}
            </Page>

            {/* เอกสารแนบ: รายวัน */}
            <Page size="A4" style={s.page}>
                <Text style={s.h2}>เอกสารแนบ — รายละเอียดค่าอาหารรายวัน ({p.vendorName})</Text>
                <Text style={[s.note, { marginTop: 0, marginBottom: 6 }]}>
                    แต่ละช่อง = มื้อที่รับแล้ว / จำนวนเงินของวันนั้น · คิดรายวันแยกประเภท รวมทุกหอผู้ป่วย · ผลรวมทุกวัน = ยอดในหน้าสรุป
                </Text>
                <View style={s.table}>
                    <View style={s.tr} fixed>
                        <Text style={[s.th, { width: '14%' }]}>วันที่</Text>
                        {types.map(([id, n]) => <Text key={id} style={[s.th, { width: dayW }]}>{n} (มื้อ / บาท)</Text>)}
                        <Text style={[s.th, { width: dayW }]}>รวมวัน (มื้อ / บาท)</Text>
                    </View>
                    {p.days.map(d => (
                        <View key={d.order_date} style={s.tr} wrap={false}>
                            <Text style={[s.td, { width: '14%' }]}>{thDate(d.order_date)}</Text>
                            {types.map(([id]) => {
                                const t = d.types.find(x => x.food_type_id === id);
                                return <Text key={id} style={[s.td, s.r, { width: dayW }]}>{t ? `${t.meals} / ${formatMoney(t.amount)}` : '-'}</Text>;
                            })}
                            <Text style={[s.td, s.r, s.b, { width: dayW }]}>{`${d.total.meals.toLocaleString('th-TH')} / ${formatMoney(d.total.amount)}`}</Text>
                        </View>
                    ))}
                    <View style={s.tr} wrap={false}>
                        <Text style={[s.td, s.b, { width: '14%' }]}>รวม {p.days.length} วัน</Text>
                        {types.map(([id]) => {
                            const meals = p.days.reduce((a, d) => a + (d.types.find(x => x.food_type_id === id)?.meals ?? 0), 0);
                            const amt = p.days.reduce((a, d) => a + (d.types.find(x => x.food_type_id === id)?.amount ?? 0), 0);
                            return <Text key={id} style={[s.td, s.r, s.b, { width: dayW }]}>{`${meals.toLocaleString('th-TH')} / ${formatMoney(Math.round(amt * 100) / 100)}`}</Text>;
                        })}
                        <Text style={[s.td, s.r, s.b, { width: dayW }]}>{`${p.total.meals.toLocaleString('th-TH')} / ${formatMoney(p.total.amount)}`}</Text>
                    </View>
                </View>
                {footer}
            </Page>

            {/* เอกสารแนบ: ค่าของว่างผู้บริจาคโลหิตรายวัน */}
            {(p.snackDays?.length ?? 0) > 0 && (
                <Page size="A4" style={s.page}>
                    <Text style={s.h2}>เอกสารแนบ — ค่าของว่างผู้บริจาคโลหิตรายวัน ({p.vendorName})</Text>
                    <Text style={[s.note, { marginTop: 0, marginBottom: 6 }]}>จำนวนชุดที่นักเทคนิคการแพทย์งานบริจาคโลหิตบันทึก × ราคาต่อชุดตามสัญญาที่มีผล ณ วันที่ใช้</Text>
                    <View style={s.table}>
                        <View style={s.tr} fixed>
                            {['วันที่', 'รายการ', 'จำนวน (ชุด)', 'ราคาต่อชุด', 'เป็นเงิน (บาท)'].map((h, i) => (
                                <Text key={h} style={[s.th, { width: ['18%', '34%', '16%', '16%', '16%'][i] }]}>{h}</Text>
                            ))}
                        </View>
                        {p.snackDays!.map(d => (
                            <View key={`${d.use_date}-${d.food_type_id}`} style={s.tr} wrap={false}>
                                <Text style={[s.td, { width: '18%' }]}>{thDate(d.use_date)}</Text>
                                <Text style={[s.td, { width: '34%' }]}>{d.food_type_name}</Text>
                                <Text style={[s.td, s.r, { width: '16%' }]}>{d.quantity.toLocaleString('th-TH')}</Text>
                                <Text style={[s.td, s.r, { width: '16%' }]}>{d.price_per_set === null ? '-' : formatMoney(d.price_per_set)}</Text>
                                <Text style={[s.td, s.r, { width: '16%' }]}>{d.amount === null ? 'คิดไม่ได้' : formatMoney(d.amount)}</Text>
                            </View>
                        ))}
                        <View style={s.tr} wrap={false}>
                            <Text style={[s.td, s.b, { width: '52%' }]}>รวม {new Set(p.snackDays!.map(d => d.use_date)).size} วัน</Text>
                            <Text style={[s.td, s.r, s.b, { width: '16%' }]}>{snackQty.toLocaleString('th-TH')}</Text>
                            <Text style={[s.td, { width: '16%' }]} />
                            <Text style={[s.td, s.r, s.b, { width: '16%' }]}>{formatMoney(snackAmt)}</Text>
                        </View>
                    </View>
                    {footer}
                </Page>
            )}
        </Document>
    );
}
