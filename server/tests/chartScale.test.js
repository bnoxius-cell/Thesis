import { describe, test, expect } from 'vitest';
import {
    areaPath, barPath, barWidth, labelSlots, linePath, niceMax, plotBox, runsOf, slotAt, slotCenter, valueY, yTicks,
} from '@/shared/ui/charts/chartScale.js';

const box = plotBox(330, 170); // left 30, right 322, top 8, bottom 144

describe('plotBox', () => {
    test('leaves room for the y labels and, unless told not to, the x labels', () => {
        expect(box).toMatchObject({ left: 30, right: 322, top: 8, bottom: 144, width: 292, height: 136 });
        expect(plotBox(330, 100, { xLabels: false }).bottom).toBe(92);
    });

    test('a chart not measured yet (width 0) gets an empty box, never a negative one', () => {
        const empty = plotBox(0, 170);
        expect(empty.width).toBe(0);
        expect(empty.right).toBeGreaterThanOrEqual(empty.left);
    });
});

describe('niceMax and yTicks', () => {
    test('rounds up to a round top with a whole middle tick', () => {
        expect([0, 3, 4, 5, 14, 33, 40, 41, 100].map((v) => niceMax(v))).toEqual([4, 4, 4, 6, 20, 40, 40, 60, 100]);
        expect(yTicks(40)).toEqual([0, 20, 40]);
    });

    test('an empty or all-zero series still gets a usable scale', () => {
        expect(niceMax(Math.max(0, ...[]))).toBe(4);
        expect(niceMax(NaN)).toBe(4);
    });
});

describe('valueY', () => {
    test('0 sits on the baseline, the top value on the top, and anything higher is held there', () => {
        expect(valueY(0, 40, box)).toBe(144);
        expect(valueY(40, 40, box)).toBe(8);
        expect(valueY(99, 40, box)).toBe(8);
    });
});

describe('slots', () => {
    test('points are centred in equal slots, so lines and bars over the same weeks line up', () => {
        expect(slotCenter(0, 4, box)).toBe(30 + 36.5);
        expect(slotCenter(3, 4, box)).toBe(322 - 36.5);
        expect(slotCenter(0, 1, box)).toBe(30 + 146);
    });

    test('bars are narrower than their slot and never wider than 28px', () => {
        expect(barWidth(12, box)).toBeLessThan(292 / 12);
        expect(barWidth(2, box)).toBe(28);
    });

    test('a pointer finds its slot, held inside the first and last', () => {
        expect(slotAt(0, 4, box)).toBe(0);
        expect(slotAt(30 + 73 + 1, 4, box)).toBe(1);
        expect(slotAt(999, 4, box)).toBe(3);
        expect(slotAt(100, 0, box)).toBe(-1);
    });
});

describe('runsOf and linePath', () => {
    const at = (x) => ({ x, y: x * 2 });

    test('a missing value breaks the line, so nothing is drawn across the gap', () => {
        const runs = runsOf([at(1), at(2), null, null, at(5), at(6), at(7)]);
        expect(runs.map((run) => run.length)).toEqual([2, 3]);
        expect(linePath(runs[0])).toBe('M1 2 L2 4');
    });

    test('bridging joins what is there into one run, for readings taken now and then', () => {
        expect(runsOf([at(1), null, at(5), null], { bridge: true })).toEqual([[at(1), at(5)]]);
        expect(runsOf([null, null], { bridge: true })).toEqual([]);
    });

    test('empty and all-null series have no runs', () => {
        expect(runsOf([])).toEqual([]);
        expect(runsOf([null, null, null])).toEqual([]);
    });

    test('a single point is a run with no line to draw', () => {
        const runs = runsOf([null, at(3), null]);
        expect(runs).toHaveLength(1);
        expect(linePath(runs[0])).toBe('');
        expect(areaPath(runs[0], 144)).toBe('');
    });

    test('the area closes down to the baseline', () => {
        expect(areaPath([at(1), at(2)], 100)).toBe('M1 2 L2 4 L2 100 L1 100 Z');
    });
});

describe('barPath', () => {
    test('rounds the top corners only and never rounds more than the bar can take', () => {
        expect(barPath(10, 20, 8, 30)).toContain('Q10 20 13 20');
        expect(barPath(10, 20, 8, 2)).toContain('Q10 20 12 20');
    });
});

describe('labelSlots', () => {
    test('always labels the newest slot, then steps back far enough apart that labels never touch', () => {
        expect(labelSlots(12, 22.75)).toEqual([2, 5, 8, 11]);
        expect(labelSlots(12, 72)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    });

    test('empty and single-slot charts', () => {
        expect(labelSlots(0, 40)).toEqual([]);
        expect(labelSlots(1, 40)).toEqual([0]);
    });
});
