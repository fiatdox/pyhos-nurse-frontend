import type { EChartsOption } from 'echarts';
import { baseText } from '../../lib/dashboardKit';
import { PALETTE } from './shared';

/** ตัดบรรทัดที่ขอบคำไทย — echarts ตัดตามตัวอักษร คำไทยไม่มีเว้นวรรคจึงขาดกลางคำ */
const words = new Intl.Segmenter('th', { granularity: 'word' });
const wrapThai = (text: string, max: number) => {
    const lines = [''];
    for (const { segment } of words.segment(text)) {
        const last = lines[lines.length - 1];
        if (last.trim() && last.length + segment.trimEnd().length > max) lines.push(segment.trimStart());
        else lines[lines.length - 1] = last + segment;
    }
    return lines.map(l => l.trim()).join('\n');
};

/** แถว × คอลัมน์ ช่องเข้ม = มาก — บนจอเป็นตาราง กราฟนี้ใช้ตอนส่งออกเป็นรูป */
export function heatOption(rows: { name: string; values: number[] }[], cols: string[], dark: boolean): EChartsOption {
    const pal = dark ? PALETTE.dark : PALETTE.light;
    const max = Math.max(1, ...rows.flatMap(r => r.values));
    return {
        textStyle: baseText(dark),
        grid: { left: 8, right: 8, top: 8, bottom: 56, containLabel: true },
        xAxis: {
            type: 'category', axisTick: { show: false }, data: cols.map(c => wrapThai(c, Math.max(8, Math.floor(110 / Math.max(1, cols.length))))),
            axisLabel: { interval: 0, lineHeight: 17 },
        },
        yAxis: {
            type: 'category', inverse: true, axisTick: { show: false }, data: rows.map(r => wrapThai(r.name, 34)),
            axisLabel: { interval: 0, lineHeight: 15 },
        },
        visualMap: {
            min: 0, max, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 10, itemHeight: 140,
            text: ['มาก', 'น้อย'], inRange: { color: pal.heat },
        },
        series: [{
            type: 'heatmap',
            data: rows.flatMap((r, y) => r.values.map((v, x) => ({
                value: [x, y, v], label: { color: v > max * 0.5 ? '#ffffff' : '#0b0b0b' },
            }))),
            label: { show: true, fontSize: 12 },
            itemStyle: { borderColor: pal.surface, borderWidth: 2, borderRadius: 2 },
        }],
    };
}

/** พื้นน้ำเงินจางของช่องในตาราง ตัวหนังสือสีปกติอ่านได้ทั้งสองโหมด */
export const heatCell = (n: number, max: number) => (
    n ? `rgba(57,135,229,${(0.06 + 0.4 * (n / max)).toFixed(3)})` : undefined
);
