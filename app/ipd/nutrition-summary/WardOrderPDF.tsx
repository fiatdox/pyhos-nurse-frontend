import { Document, Page, View, StyleSheet, Font } from '@react-pdf/renderer';
import { Text } from '@/app/lib/pdfThai';
import { HospitalHeader, PDF_BRAND } from '@/app/lib/pdfHeader';
import { isNpoFood as isNpoName } from '@/app/components/nutrition/dietTotals';
import { menuByType, TYPE_COLUMNS, type TypeKey } from '@/app/components/nutrition/menuByType';

Font.register({
    family: 'Sarabun',
    fonts: [
        { src: '/fonts/Sarabun/Sarabun-Regular.ttf', fontWeight: 'normal' },
        { src: '/fonts/Sarabun/Sarabun-Bold.ttf', fontWeight: 'bold' },
        { src: '/fonts/Sarabun/Sarabun-SemiBold.ttf', fontWeight: 600 },
    ],
});

/*
  สีและขนาดตัวอักษรชุดเดียวกับสรุปเวชระเบียน (SummaryIPDbyAN)
  เนื้อหา 8 pt · หัวข้อส่วน 10 pt พื้นเทา · ตารางเส้นเทา หัวตารางพื้นเทาอ่อน · ท้ายกระดาษ 6.5 pt
*/
const GRID = '#bfbfbf';
const C = {
    ...PDF_BRAND,
    text: '#1a1a1a',
    warn: '#b42318',
    head: '#f0f0f0',
    section: '#e9ecef',
};

const cellBorder = { borderRightWidth: 1, borderRightColor: GRID, borderBottomWidth: 1, borderBottomColor: GRID } as const;

const styles = StyleSheet.create({
    page: {
        fontFamily: 'Sarabun',
        fontSize: 8,
        color: C.text,
        paddingTop: 22,
        paddingBottom: 42,
        paddingHorizontal: 28,
    },

    /* หัวข้อส่วน แบบ subHeader ของสรุปเวชระเบียน */
    sectionLabel: {
        fontSize: 10,
        fontWeight: 'bold',
        marginTop: 8,
        marginBottom: 4,
        backgroundColor: C.section,
        padding: 3,
    },

    table: { width: '100%', borderTopWidth: 1, borderTopColor: GRID, borderLeftWidth: 1, borderLeftColor: GRID },
    tableHeader: { flexDirection: 'row', backgroundColor: C.head },
    tableRow: { flexDirection: 'row' },
    tableRowEven: {},
    tableRowLast: {},
    tableRowTotal: { backgroundColor: C.brandLight },
    thCell: { ...cellBorder, fontWeight: 'bold', fontSize: 8, padding: 4 },
    /* ระยะบรรทัดตั้งเฉพาะในตาราง ถ้าตั้งทั้งหน้า หัวกระดาษที่ล็อกความสูงไว้จะตัวอักษรซ้อนกัน */
    /* ระยะบนล่าง 3 pt (สรุปเวชระเบียนใช้ 4) ให้หอ 50 เตียงจบใน 2 หน้าพร้อมช่องลงชื่อ */
    tdCell: { ...cellBorder, fontSize: 8, paddingVertical: 3, paddingHorizontal: 4, lineHeight: 1.4 },
    tdBold: { fontWeight: 'bold' },
    tdMuted: { color: C.muted },
    tdWarn: { color: C.warn, fontWeight: 'bold' },
    centerText: { textAlign: 'center' },
    tdDiet: { color: C.brand, fontWeight: 'bold' },
    rowDiet: { backgroundColor: C.brandLight },

    signRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 },
    signBox: { width: '45%', alignItems: 'center' },
    signLine: { borderTopWidth: 1, borderTopColor: C.muted, width: '100%', marginBottom: 4 },
    signLabel: { fontSize: 8, color: C.muted },

    footer: {
        position: 'absolute',
        bottom: 14,
        left: 28,
        right: 28,
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderTopWidth: 0.6,
        borderTopColor: C.line,
        paddingTop: 3,
    },
    footerText: { fontSize: 6.5, color: C.muted },
});

const COL_QTY = '12%';
const COL_BED = { no: '6%', bed: '9%', name: '25%', food: '28%', cat: '14%', addon: '18%' };
const COL_ADDON = { no: '7%', bed: '11%', name: '30%', food: '27%', addon: '25%' };

export interface WardOrderPDFProps {
    wardName: string;
    dateLabel: string;
    mealLabel: string;
    printedAt: string;
    /**
     * food_type_id ใช้แยกคอลัมน์ จำนวนสามัญ / พิเศษ / VIP / สายยาง (ไม่ส่งมา = ไปคอลัมน์ "อื่น ๆ")
     * categories = หมวดอาหารเฉพาะโรค ใช้ตัดออกจากชื่อเพื่อรวมเป็นชื่อรายการเดียว
     */
    menus: { food_name: string; qty: number; food_type_id?: number | null; categories?: string[] }[];
    addons: { bedno: string | null; patient_name: string | null; food_name: string; addon: string }[];
    /** รายการครบทุกเตียง ถ้าส่งมาจะแสดงแทนตารางหมายเหตุ (ซึ่งมีแค่เตียงที่มีของเพิ่ม) */
    beds?: { bedno: string | null; patient_name: string | null; food_name: string; categories: string[]; addon: string | null }[];
    /** ไม่พิมพ์ในใบแล้ว (เอาแถบสถานะออก) คงไว้ให้ผู้เรียกเดิมส่งมาได้ */
    status?: {
        total: number;
        received: number;
        pending: number;
        reciever_name: string | null;
        received_at: string | null;
    };
}

export default function WardOrderPDF({
    wardName, dateLabel, mealLabel, printedAt, menus, addons, beds,
}: WardOrderPDFProps) {
    const total = menus.reduce((s, m) => s + m.qty, 0);

    /*
      NPO (งดอาหาร) นับรวมในยอดทั้งหมดที่หัวใบ แต่ไม่อยู่ในตารางที่ต้องจัดส่ง
      เพราะจำนวนที่ต้องตั้งหม้อไม่เท่ากับจำนวนคนไข้ที่มีรายการ
    */

    /* เมนูเดียวกันที่ต่างแค่ห้องรวมเป็นบรรทัดเดียว จำนวนแยกตามประเภท (ดู menuByType) */
    const byType = menuByType(menus);
    const qtyCols = [
        ...TYPE_COLUMNS.map(c => ({ key: c.key as TypeKey, label: `จำนวน${c.label}` })),
        ...(byType.hasOther ? [{ key: 'other' as TypeKey, label: 'อื่น ๆ' }] : []),
    ];
    const nameWidth = `${100 - 8 - qtyCols.length * 12}%`;
    const qtyText = (n: number) => (n > 0 ? String(n) : '-');

    return (
        <Document title={`ใบรายการอาหาร ${wardName} ${mealLabel} ${dateLabel}`}>
            <Page size="A4" style={styles.page}>

                {/* หัวกระดาษชุดเดียวกับสรุปเวชระเบียน (SummaryIPDbyAN) ดู app/lib/pdfHeader */}
                <HospitalHeader
                    title="ใบรายการอาหารผู้ป่วย"
                    titleEn="PATIENT MEAL ORDER"
                    band={`หอผู้ป่วย ${wardName}`}
                    bandRight={`${mealLabel} · วันที่ ${dateLabel} · ทั้งหมด ${total} ที่`}
                />

                <Text style={styles.sectionLabel}>รายการอาหารที่ต้องจัดส่ง</Text>
                <View style={styles.table}>
                    <View style={styles.tableHeader} fixed>
                        <Text style={[styles.thCell, { width: '8%', textAlign: 'center' }]}>ลำดับ</Text>
                        <Text style={[styles.thCell, { width: nameWidth }]}>ชื่อรายการอาหาร</Text>
                        {qtyCols.map(c => (
                            <Text key={c.key} style={[styles.thCell, { width: COL_QTY, textAlign: 'center' }]}>{c.label}</Text>
                        ))}
                    </View>
                    {byType.rows.map((r, i) => (
                        <View key={r.name} wrap={false} style={styles.tableRow}>
                            <Text style={[styles.tdCell, styles.tdMuted, styles.centerText, { width: '8%' }]}>{i + 1}</Text>
                            <Text style={[styles.tdCell, { width: nameWidth }]}>{r.name}</Text>
                            {qtyCols.map(c => (
                                <Text key={c.key} style={[styles.tdCell, styles.centerText, r.qty[c.key] ? styles.tdBold : styles.tdMuted, { width: COL_QTY }]}>
                                    {qtyText(r.qty[c.key])}
                                </Text>
                            ))}
                        </View>
                    ))}
                    <View style={[styles.tableRow, styles.tableRowTotal]} wrap={false}>
                        <Text style={[styles.tdCell, { width: '8%' }]}></Text>
                        <Text style={[styles.tdCell, styles.tdBold, { width: nameWidth }]}>รวม (ที่ต้องจัดส่ง {total - byType.npo} ที่)</Text>
                        {qtyCols.map(c => (
                            <Text key={c.key} style={[styles.tdCell, styles.tdBold, styles.centerText, { width: COL_QTY }]}>{byType.sum[c.key]}</Text>
                        ))}
                    </View>
                    {byType.npo > 0 && (
                        <View style={styles.tableRow} wrap={false}>
                            <Text style={[styles.tdCell, { width: '8%' }]}></Text>
                            <Text style={[styles.tdCell, styles.tdWarn, { width: nameWidth }]}>NPO งดอาหาร (ไม่ต้องจัดส่ง)</Text>
                            <Text style={[styles.tdCell, styles.tdWarn, styles.centerText, { width: `${qtyCols.length * 12}%` }]}>{byType.npo} ที่</Text>
                        </View>
                    )}
                </View>

                {beds && beds.length > 0 && (
                    <>
                        <Text style={[styles.sectionLabel, { marginTop: 14 }]}>
                            รายการรายเตียง ({beds.length} ที่)
                        </Text>
                        <View style={styles.table}>
                            <View style={styles.tableHeader} fixed>
                                <Text style={[styles.thCell, { width: COL_BED.no, textAlign: 'center' }]}>#</Text>
                                <Text style={[styles.thCell, { width: COL_BED.bed, textAlign: 'center' }]}>เตียง</Text>
                                <Text style={[styles.thCell, { width: COL_BED.name }]}>ชื่อผู้ป่วย</Text>
                                <Text style={[styles.thCell, { width: COL_BED.food }]}>อาหาร</Text>
                                <Text style={[styles.thCell, { width: COL_BED.cat }]}>เฉพาะโรค</Text>
                                <Text style={[styles.thCell, { width: COL_BED.addon }]}>หมายเหตุ</Text>
                            </View>
                            {beds.map((b, i) => (
                                <View
                                    key={`${b.bedno}-${i}`}
                                    wrap={false}
                                    style={[
                                        styles.tableRow,
                                        b.categories.length ? styles.rowDiet : i % 2 === 1 ? styles.tableRowEven : {},
                                        i === beds.length - 1 ? styles.tableRowLast : {},
                                    ]}
                                >
                                    <Text style={[styles.tdCell, styles.tdMuted, styles.centerText, { width: COL_BED.no }]}>{i + 1}</Text>
                                    <Text style={[styles.tdCell, styles.tdBold, styles.centerText, { width: COL_BED.bed }]}>{b.bedno || '-'}</Text>
                                    <Text style={[styles.tdCell, { width: COL_BED.name }]}>{b.patient_name || '-'}</Text>
                                    <Text style={[styles.tdCell, isNpoName(b.food_name) ? styles.tdWarn : {}, { width: COL_BED.food }]}>{b.food_name}</Text>
                                    <Text style={[styles.tdCell, b.categories.length ? styles.tdDiet : styles.tdMuted, { width: COL_BED.cat }]}>
                                        {b.categories.length ? b.categories.join(' · ') : '-'}
                                    </Text>
                                    <Text style={[styles.tdCell, b.addon ? styles.tdWarn : styles.tdMuted, { width: COL_BED.addon }]}>{b.addon || '-'}</Text>
                                </View>
                            ))}
                        </View>
                    </>
                )}

                {!beds && addons.length > 0 && (
                    <>
                        <Text style={[styles.sectionLabel, { marginTop: 14 }]}>
                            หมายเหตุพิเศษรายผู้ป่วย ({addons.length} ราย)
                        </Text>
                        <View style={styles.table}>
                            <View style={styles.tableHeader}>
                                <Text style={[styles.thCell, { width: COL_ADDON.no, textAlign: 'center' }]}>#</Text>
                                <Text style={[styles.thCell, { width: COL_ADDON.bed, textAlign: 'center' }]}>เตียง</Text>
                                <Text style={[styles.thCell, { width: COL_ADDON.name }]}>ชื่อผู้ป่วย</Text>
                                <Text style={[styles.thCell, { width: COL_ADDON.food }]}>อาหาร</Text>
                                <Text style={[styles.thCell, { width: COL_ADDON.addon }]}>หมายเหตุ</Text>
                            </View>
                            {addons.map((a, i) => (
                                <View
                                    key={`${a.bedno}-${i}`}
                                    style={[
                                        styles.tableRow,
                                        i % 2 === 1 ? styles.tableRowEven : {},
                                        i === addons.length - 1 ? styles.tableRowLast : {},
                                    ]}
                                >
                                    <Text style={[styles.tdCell, styles.tdMuted, styles.centerText, { width: COL_ADDON.no }]}>{i + 1}</Text>
                                    <Text style={[styles.tdCell, styles.tdBold, styles.centerText, { width: COL_ADDON.bed }]}>{a.bedno || '-'}</Text>
                                    <Text style={[styles.tdCell, { width: COL_ADDON.name }]}>{a.patient_name || '-'}</Text>
                                    <Text style={[styles.tdCell, { width: COL_ADDON.food }]}>{a.food_name}</Text>
                                    <Text style={[styles.tdCell, styles.tdWarn, { width: COL_ADDON.addon }]}>{a.addon}</Text>
                                </View>
                            ))}
                        </View>
                    </>
                )}

                <View style={styles.signRow} wrap={false}>
                    <View style={styles.signBox}>
                        <View style={styles.signLine} />
                        <Text style={styles.signLabel}>ผู้จัดอาหาร (งานโภชนาการ)</Text>
                    </View>
                    <View style={styles.signBox}>
                        <View style={styles.signLine} />
                        <Text style={styles.signLabel}>ผู้รับอาหาร (หอผู้ป่วย)</Text>
                    </View>
                </View>

                <View style={styles.footer} fixed>
                    <Text style={styles.footerText}>พิมพ์เมื่อ: {printedAt}</Text>
                    <Text style={styles.footerText} render={({ pageNumber, totalPages }) => `หน้า ${pageNumber} / ${totalPages}`} />
                </View>

            </Page>
        </Document>
    );
}
