import { Document, Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { HospitalHeader, SummaryCards, PDF_BRAND } from '@/app/lib/pdfHeader';

/**
 * ใบรายการอาหารรายเตียง (PDF) — หัวกระดาษและตารางแบบเดียวกับรายงานยอดอาหารตามตึกของบริษัท
 *
 * บอกว่าเตียงไหน ชื่ออะไร สั่งอาหารอะไร มื้อไหน หมายเหตุอะไร
 * ไม่พิมพ์ HN / AN เพราะใบนี้ส่งต่อให้ครัว/บริษัทได้ และบริษัทต้องไม่ได้รับเลขผู้ป่วย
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

export interface BedOrderRow {
    bed: string;
    name: string;
    meal: string;
    /** ลำดับมื้อ ใช้เรียง (1 เช้า 2 กลางวัน 3 เย็น) */
    mealNo: number;
    food: string;
    addon: string | null;
    received: boolean;
}

export interface BedOrderPDFProps {
    wardName: string;
    dateLabel: string;
    /** "มื้อกลางวัน" หรือ "ทั้งวัน (เช้า · กลางวัน · เย็น)" */
    scopeLabel: string;
    rows: BedOrderRow[];
    printedBy: string;
    printedAt: string;
}

const C = { ...PDF_BRAND, text: '#111827', head: '#e7f1eb', sum: '#eefaf2', grid: '#b9c8bf', warn: '#9a3412' };
const s = StyleSheet.create({
    page: { fontFamily: 'Sarabun', fontSize: 10, color: C.text, paddingTop: 26, paddingBottom: 44, paddingHorizontal: 34 },
    h2: { fontSize: 11, fontWeight: 'bold', color: C.brandDark, marginTop: 10, marginBottom: 4 },
    note: { fontSize: 8, color: C.muted, marginTop: 4, lineHeight: 1.4 },
    table: { borderWidth: 1, borderColor: C.grid, borderBottomWidth: 0 },
    tr: { flexDirection: 'row', borderBottomWidth: 1, borderColor: C.grid },
    th: { backgroundColor: C.head, color: C.brandDark, fontWeight: 'bold', fontSize: 8.5, paddingVertical: 3.5, paddingHorizontal: 3, borderRightWidth: 1, borderColor: C.grid, textAlign: 'center' },
    td: { fontSize: 9, paddingVertical: 2.5, paddingHorizontal: 4, borderRightWidth: 1, borderColor: C.grid },
    c: { textAlign: 'center' },
    r: { textAlign: 'right' },
    b: { fontWeight: 'bold' },
    groupRow: { backgroundColor: '#f7f9f8' },
    sumRow: { backgroundColor: C.sum },
    signRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 20 },
    sign: { width: 200, alignItems: 'center', fontSize: 9.5 },
    footer: { position: 'absolute', bottom: 18, left: 34, right: 34, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: C.muted, borderTopWidth: 0.5, borderColor: C.line, paddingTop: 4 },
});

const W = { no: '6%', bed: '8%', name: '24%', meal: '11%', food: '29%', addon: '22%' };
const n = (v: number) => v.toLocaleString('th-TH');
const isNpo = (f: string) => f.toUpperCase().includes('NPO');

export default function BedOrderPDF(p: BedOrderPDFProps) {
    const rows = [...p.rows].sort((a, b) => a.mealNo - b.mealNo
        || a.bed.localeCompare(b.bed, 'th', { numeric: true }));
    const meals = [...new Map(rows.map(r => [r.mealNo, r.meal])).entries()].sort((a, b) => a[0] - b[0]);
    const multiMeal = meals.length > 1;

    const patients = new Set(rows.map(r => `${r.bed}|${r.name}`)).size;
    const npo = rows.filter(r => isNpo(r.food)).length;
    const withAddon = rows.filter(r => r.addon).length;

    /* ยอดรวมตามรายการอาหาร ให้ครัวนับของได้จากใบเดียวกัน */
    const byFood = [...rows.reduce((m, r) => m.set(r.food, (m.get(r.food) ?? 0) + 1), new Map<string, number>()).entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'));

    const head = (
        <View style={s.tr} fixed>
            <Text style={[s.th, { width: W.no }]}>ลำดับ</Text>
            <Text style={[s.th, { width: W.bed }]}>เตียง</Text>
            <Text style={[s.th, { width: W.name }]}>ชื่อ-สกุล</Text>
            <Text style={[s.th, { width: W.meal }]}>มื้อ</Text>
            <Text style={[s.th, { width: W.food }]}>รายการอาหาร</Text>
            <Text style={[s.th, { width: W.addon }]}>เพิ่มเติม / หมายเหตุ</Text>
        </View>
    );

    let i = 0;
    return (
        <Document title={`ใบรายการอาหารรายเตียง ${p.wardName} ${p.dateLabel}`}>
            <Page size="A4" style={s.page}>
                <HospitalHeader title="ใบรายการอาหารผู้ป่วยรายเตียง" titleEn="PATIENT MEAL ORDER BY BED"
                    band={`หอผู้ป่วย ${p.wardName}`} bandRight={`วันที่ ${p.dateLabel} · ${p.scopeLabel}`} />
                <SummaryCards items={[
                    { label: 'ผู้ป่วย', value: n(patients), unit: 'ราย' },
                    { label: 'รายการอาหาร', value: n(rows.length), unit: 'ที่', strong: true },
                    { label: 'NPO งดอาหาร', value: n(npo), unit: 'ที่' },
                    { label: 'มีหมายเหตุเพิ่มเติม', value: n(withAddon), unit: 'รายการ' },
                ]} />

                <Text style={s.h2}>รายชื่อผู้ป่วยและอาหารที่สั่ง</Text>
                <View style={s.table}>
                    {head}
                    {meals.map(([no, label]) => (
                        <View key={no}>
                            {multiMeal && (
                                <View style={[s.tr, s.groupRow]} wrap={false}>
                                    <Text style={[s.td, s.b, { width: '100%', color: C.brandDark }]}>
                                        {label} ({n(rows.filter(r => r.mealNo === no).length)} ที่)
                                    </Text>
                                </View>
                            )}
                            {rows.filter(r => r.mealNo === no).map(r => (
                                <View key={`${no}-${r.bed}-${r.name}`} style={s.tr} wrap={false}>
                                    <Text style={[s.td, s.c, { width: W.no }]}>{++i}</Text>
                                    <Text style={[s.td, s.c, s.b, { width: W.bed }]}>{r.bed}</Text>
                                    <Text style={[s.td, { width: W.name }]}>{r.name}</Text>
                                    <Text style={[s.td, s.c, { width: W.meal }]}>{r.meal}</Text>
                                    <Text style={[s.td, isNpo(r.food) ? { color: C.warn, fontWeight: 'bold' } : {}, { width: W.food }]}>{r.food}</Text>
                                    <Text style={[s.td, { width: W.addon }, r.addon ? { color: C.warn } : { color: C.muted }]}>{r.addon ?? '-'}</Text>
                                </View>
                            ))}
                        </View>
                    ))}
                </View>

                <Text style={s.h2}>รวมตามรายการอาหาร</Text>
                <View style={s.table}>
                    <View style={s.tr} wrap={false}>
                        <Text style={[s.th, { width: '80%' }]}>รายการอาหาร</Text>
                        <Text style={[s.th, { width: '20%' }]}>จำนวน (ที่)</Text>
                    </View>
                    {byFood.map(([food, qty]) => (
                        <View key={food} style={s.tr} wrap={false}>
                            <Text style={[s.td, { width: '80%' }]}>{food}</Text>
                            <Text style={[s.td, s.r, { width: '20%' }]}>{n(qty)}</Text>
                        </View>
                    ))}
                    <View style={[s.tr, s.sumRow]} wrap={false}>
                        <Text style={[s.td, s.b, { width: '80%' }]}>รวมทั้งสิ้น{npo ? ` (เป็น NPO งดอาหาร ${n(npo)} ที่)` : ''}</Text>
                        <Text style={[s.td, s.r, s.b, { width: '20%' }]}>{n(rows.length)}</Text>
                    </View>
                </View>
                <Text style={s.note}>ไม่แสดง HN / AN · ชื่อเมนูมีหมวดอาหารเฉพาะโรคและประเภทห้องอยู่ในชื่อ เช่น &quot;อาหารอ่อน เบาหวาน (สามัญ)&quot;</Text>

                <View style={s.signRow} wrap={false}>
                    {['ผู้สั่งอาหาร (พยาบาลหอผู้ป่วย)', 'ผู้รับรายการ (งานโภชนาการ / บริษัท)'].map(role => (
                        <View key={role} style={s.sign}>
                            <Text>ลงชื่อ ...........................................</Text>
                            <Text style={{ marginTop: 4 }}>(...........................................)</Text>
                            <Text style={{ marginTop: 3 }}>{role}</Text>
                        </View>
                    ))}
                </View>

                <View style={s.footer} fixed>
                    <Text>หอผู้ป่วย {p.wardName} · พิมพ์เมื่อ {p.printedAt} โดย {p.printedBy}</Text>
                    <Text render={({ pageNumber, totalPages }) => `หน้า ${pageNumber}/${totalPages}`} />
                </View>
            </Page>
        </Document>
    );
}
