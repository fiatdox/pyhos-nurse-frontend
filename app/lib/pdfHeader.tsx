/* eslint-disable jsx-a11y/alt-text -- Image ของ @react-pdf ไม่ใช่ <img> ของ HTML ไม่มี prop alt */
import { View, Image, StyleSheet } from '@react-pdf/renderer';
import { Text } from './pdfThai';

/**
 * หัวกระดาษโรงพยาบาลสำหรับรายงาน PDF (ค่าอาหาร / ใบเบิก ฯลฯ)
 * ชื่อ สังกัด ที่อยู่ ชุดเดียวกับหัวกระดาษสรุปเวชระเบียน (SummaryIPDbyAN) ให้เอกสารของโรงพยาบาลหน้าตาเดียวกัน
 */
export const HOSPITAL = {
    nameTh: 'โรงพยาบาลพะเยา',
    nameEn: 'Phayao Hospital',
    affiliation: 'สำนักงานปลัดกระทรวงสาธารณสุข',
    address: '269 หมู่ 11 ต.บ้านต๋อม อ.เมืองพะเยา จ.พะเยา 56000',
    phone: 'โทร 054-409-300',
    /* public/assets/images — เขียนชื่อไฟล์จริงรวมช่องว่าง เบราว์เซอร์เข้ารหัสให้เอง */
    logo: '/assets/images/logo MOPH.png',
};

export const PDF_BRAND = { brand: '#0b6b37', brandDark: '#143d26', brandLight: '#eefaf2', muted: '#5f6b66', line: '#cfdad3' };
const C = PDF_BRAND;

const s = StyleSheet.create({
    /* ล็อกความสูงแถว ไม่งั้นแถว flex ใน react-pdf ยืดเต็มหน้าแล้วโลโก้หลุดกระดาษ (ดู SummaryIPDbyAN) */
    row: { flexDirection: 'row', alignItems: 'center', height: 50, borderBottomWidth: 1.5, borderBottomColor: C.brand, paddingBottom: 6 },
    logo: { width: 44, height: 44, marginRight: 10 },
    grow: { flexGrow: 1, flexShrink: 1 },
    nameTh: { fontSize: 15, fontWeight: 'bold', color: C.brand, lineHeight: 1.25 },
    meta: { fontSize: 7.5, color: C.muted, lineHeight: 1.45 },
    right: { width: 210, alignItems: 'flex-end' },
    title: { fontSize: 12.5, fontWeight: 'bold', color: C.brandDark, textAlign: 'right' },
    titleEn: { fontSize: 7, color: C.muted, textAlign: 'right', letterSpacing: 1, marginTop: 2 },
    band: { flexDirection: 'row', alignItems: 'center', minHeight: 18, marginTop: 6, backgroundColor: C.brandLight },
    bar: { width: 3, alignSelf: 'stretch', backgroundColor: C.brand, marginRight: 7 },
    bandText: { fontSize: 10, fontWeight: 'bold', color: C.brandDark, flexGrow: 1, paddingVertical: 3 },
    bandRight: { fontSize: 8, color: C.muted, paddingRight: 6 },
    cards: { flexDirection: 'row', marginTop: 8, marginBottom: 4 },
    card: { flexGrow: 1, flexBasis: 0, borderWidth: 1, borderColor: C.line, borderRadius: 4, paddingVertical: 5, paddingHorizontal: 7, marginRight: 6 },
    cardLast: { marginRight: 0 },
    cardStrong: { backgroundColor: C.brand, borderColor: C.brand },
    cardLabel: { fontSize: 7.5, color: C.muted },
    cardValue: { fontSize: 13, fontWeight: 'bold', color: C.brandDark, marginTop: 1 },
    cardUnit: { fontSize: 7.5, fontWeight: 'normal', color: C.muted },
});

export interface HeaderProps {
    /** ชื่อแบบฟอร์ม (ขวาบน) */
    title: string;
    titleEn?: string;
    /** แถบใต้หัว: เรื่อง / ผู้ออกรายงาน */
    band?: string;
    /** ข้อความขวาของแถบ เช่น ช่วงวันที่ */
    bandRight?: string;
}

/** หัวกระดาษ: โลโก้ + ชื่อโรงพยาบาล | ชื่อแบบฟอร์ม · แถบเรื่อง */
export function HospitalHeader({ title, titleEn, band, bandRight }: HeaderProps) {
    return (
        <View>
            <View style={s.row}>
                <Image src={HOSPITAL.logo} style={s.logo} />
                <View style={s.grow}>
                    <Text style={s.nameTh}>{HOSPITAL.nameTh}</Text>
                    <Text style={s.meta}>{HOSPITAL.nameEn} · {HOSPITAL.affiliation}</Text>
                    <Text style={s.meta}>{HOSPITAL.address} · {HOSPITAL.phone}</Text>
                </View>
                <View style={s.right}>
                    <Text style={s.title}>{title}</Text>
                    {titleEn && <Text style={s.titleEn}>{titleEn}</Text>}
                </View>
            </View>
            {band && (
                <View style={s.band}>
                    <View style={s.bar} />
                    <Text style={s.bandText}>{band}</Text>
                    {bandRight && <Text style={s.bandRight}>{bandRight}</Text>}
                </View>
            )}
        </View>
    );
}

export interface SummaryCard { label: string; value: string; unit?: string; strong?: boolean }

/** แถบตัวเลขสรุปใต้หัวกระดาษ — การ์ดสุดท้ายที่ strong = ยอดเงินรวม (พื้นเขียว ตัวขาว) */
export function SummaryCards({ items }: { items: SummaryCard[] }) {
    return (
        <View style={s.cards} wrap={false}>
            {items.map((c, i) => (
                <View key={c.label} style={[s.card, i === items.length - 1 ? s.cardLast : {}, c.strong ? s.cardStrong : {}]}>
                    <Text style={[s.cardLabel, c.strong ? { color: '#d7f0df' } : {}]}>{c.label}</Text>
                    <Text style={[s.cardValue, c.strong ? { color: '#ffffff' } : {}]}>
                        {c.value}{c.unit ? <Text style={[s.cardUnit, c.strong ? { color: '#d7f0df' } : {}]}> {c.unit}</Text> : null}
                    </Text>
                </View>
            ))}
        </View>
    );
}
