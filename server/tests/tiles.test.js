import { describe, test, expect } from 'vitest';
import {
    DEFAULT_TILING, MERGE_IOU, facesFromTile, iou, mergeDetections, tilesFor,
} from '@/features/teaching/engine/tiles.js';

const box = (x, y, width, height, score = 0.9) => ({ x, y, width, height, score });

describe('tilesFor', () => {
    test('a photo that fits in one tile is one tile the size of the photo', () => {
        expect(tilesFor(800, 600)).toEqual([{ x: 0, y: 0, width: 800, height: 600 }]);
        expect(tilesFor(1024, 1024)).toEqual([{ x: 0, y: 0, width: 1024, height: 1024 }]);
    });

    test('a wide photo gets a row of tiles, the last ending at the edge', () => {
        expect(tilesFor(2000, 1000)).toEqual([
            { x: 0, y: 0, width: 1024, height: 1000 },
            { x: 488, y: 0, width: 1024, height: 1000 },
            { x: 976, y: 0, width: 1024, height: 1000 },
        ]);
    });

    test.each([
        [4032, 3024], [4000, 3000], [3000, 4000], [1025, 1025], [2048, 1536], [5712, 4284],
    ])('%i x %i: tiles stay inside, cover every pixel and overlap by at least the share asked for', (width, height) => {
        const { tile, overlap } = DEFAULT_TILING;
        const tiles = tilesFor(width, height);
        for (const { x, y, width: w, height: h } of tiles) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(x + w).toBeLessThanOrEqual(width);
            expect(y + h).toBeLessThanOrEqual(height);
        }
        for (const [side, length] of [['x', width], ['y', height]]) {
            const starts = [...new Set(tiles.map((item) => item[side]))].sort((a, b) => a - b);
            expect(starts[0]).toBe(0);
            expect(starts.at(-1) + Math.min(tile, length)).toBe(length);
            starts.slice(1).forEach((start, index) => {
                expect(starts[index] + tile - start).toBeGreaterThanOrEqual(tile * overlap);
            });
        }
    });

    test('takes another tile size and overlap', () => {
        const tiles = tilesFor(2000, 500, { tile: 500, overlap: 0.5 });
        expect(tiles.map(({ x }) => x)).toEqual([0, 250, 500, 750, 1000, 1250, 1500]);
    });
});

describe('facesFromTile', () => {
    // The middle tile of a 2000 px wide row: it has neighbours left and right, and touches the top and bottom.
    const tile = { x: 488, y: 0, width: 1024, height: 1000 };

    test('moves boxes into photo pixels', () => {
        expect(facesFromTile([box(100, 200, 60, 70)], tile, 2000, 1000)).toEqual([box(588, 200, 60, 70)]);
    });

    test('drops faces cut by an edge shared with another tile', () => {
        const cutLeft = box(0, 300, 40, 60);
        const cutRight = box(990, 300, 34, 60);
        expect(facesFromTile([cutLeft, cutRight], tile, 2000, 1000)).toEqual([]);
    });

    test('keeps faces at the edge of the photo itself', () => {
        const atTop = box(300, 0, 50, 60);
        const atBottom = box(300, 950, 50, 50);
        expect(facesFromTile([atTop, atBottom], tile, 2000, 1000)).toHaveLength(2);
        const first = { x: 0, y: 0, width: 1024, height: 1000 };
        expect(facesFromTile([box(0, 300, 40, 60)], first, 2000, 1000)).toHaveLength(1);
    });
});

describe('iou', () => {
    test('is 1 for the same box, 0 for boxes apart, and shared over combined area otherwise', () => {
        expect(iou(box(0, 0, 10, 10), box(0, 0, 10, 10))).toBe(1);
        expect(iou(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(0);
        expect(iou(box(0, 0, 10, 10), box(5, 0, 10, 10))).toBeCloseTo(50 / 150);
    });
});

describe('mergeDetections', () => {
    test('keeps the best box of a face found twice', () => {
        const fromPhoto = box(100, 100, 50, 50, 0.7);
        const fromTile = box(102, 101, 50, 52, 0.95);
        expect(mergeDetections([fromPhoto, fromTile])).toEqual([fromTile]);
    });

    test('keeps faces that only touch, best score first, without changing the list it was given', () => {
        const left = box(0, 0, 50, 50, 0.6);
        const right = box(40, 0, 50, 50, 0.9);
        const list = [left, right];
        expect(iou(left, right)).toBeLessThan(MERGE_IOU);
        expect(mergeDetections(list)).toEqual([right, left]);
        expect(list).toEqual([left, right]);
    });

    test('an empty list merges to an empty list', () => {
        expect(mergeDetections([])).toEqual([]);
    });
});
