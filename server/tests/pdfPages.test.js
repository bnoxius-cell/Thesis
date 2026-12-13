import { describe, test, expect } from 'vitest';
import {
    imageAreas, isPicturePage, needsImageCheck, pageCharCount, pageText,
} from '../../client/src/features/study/pdfPages.js';

// Made-up operator codes: imageAreas takes pdf.js's table as an argument.
const OPS = {
    save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5,
    paintImageXObject: 6, paintInlineImageXObject: 7, paintImageMaskXObject: 8, paintImageXObjectRepeat: 9,
};
const PAGE = [0, 0, 600, 800];
const areasOf = (steps, ops = OPS, view = PAGE) => imageAreas(steps.map(([fn]) => fn), steps.map(([, args]) => args), ops, view);

const image = [OPS.paintImageXObject, ['img']];
const scale = (w, h, x = 0, y = 0) => [OPS.transform, [w, 0, 0, h, x, y]];

describe('imageAreas', () => {
    test('one image on half the page', () => {
        expect(areasOf([scale(600, 400), image])).toEqual([0.5]);
    });

    test('every way of painting one image counts', () => {
        const steps = [scale(600, 800), image, [OPS.paintInlineImageXObject, [{}]], [OPS.paintImageMaskXObject, [{}]]];
        expect(areasOf(steps)).toEqual([1, 1, 1]);
    });

    test('transforms add up, and restore undoes them', () => {
        const steps = [
            [OPS.save], scale(600, 800), scale(0.5, 0.5), image, [OPS.restore],
            scale(60, 80), image,
        ];
        expect(areasOf(steps)).toEqual([0.25, 0.01]);
    });

    test('a form applies its own matrix until it ends, with or without one', () => {
        const steps = [
            scale(600, 800),
            [OPS.paintFormXObjectBegin, [[0.5, 0, 0, 0.5, 0, 0], [0, 0, 1, 1]]], image, [OPS.paintFormXObjectEnd],
            image,
            [OPS.paintFormXObjectBegin, [null, null]], scale(0.5, 1), image, [OPS.paintFormXObjectEnd],
            image,
        ];
        expect(areasOf(steps)).toEqual([0.25, 1, 0.5, 1]);
    });

    test('an image hanging off the page is clipped, and one outside it covers nothing', () => {
        expect(areasOf([[OPS.save], scale(600, 800, 300, 400), image, [OPS.restore], scale(600, 800, 700, 0), image]))
            .toEqual([0.25, 0]);
    });

    test('a flipped or turned image covers its bounding box, on a page that does not start at 0', () => {
        expect(areasOf([[OPS.transform, [600, 0, 0, -400, 0, 400]], image])).toEqual([0.5]);
        expect(areasOf([[OPS.transform, [0, 400, -600, 0, 600, 0]], image])).toEqual([0.5]);
        expect(areasOf([scale(600, 400, 100, 100), image], OPS, [100, 100, 700, 900])).toEqual([0.5]);
    });

    test('one image repeated counts at each place', () => {
        const steps = [[OPS.paintImageXObjectRepeat, ['img', 300, 400, [0, 0, 300, 400]]]];
        expect(areasOf(steps)).toEqual([0.25, 0.25]);
    });

    test('unknown operators, and codes this pdf.js lacks, are ignored', () => {
        const without = { ...OPS };
        delete without.paintInlineImageXObject;
        delete without.paintImageXObjectRepeat;
        expect(areasOf([[99, []], scale(600, 800), image], without)).toEqual([1]);
    });
});

describe('isPicturePage', () => {
    // Measured on the owner's sample PDFs (plan 48, section 3).
    test.each([
        [0, [1], true],
        [0, [], false],
        [66, [1, 0.5, 0.4, 0.3], true],
        [162, [1, 0.35], true],
        [246, [1, 0.5], false],
        [126, [0.52, 0.05], true],
        [84, [0.09], false],
        [117, [0.14, 0.14, 0.02, 0.02], true],
    ])('%i characters and images %j: %s', (chars, areas, expected) => {
        expect(isPicturePage({ chars, areas })).toBe(expected);
    });

    test('a page background alone does not make a captioned page a picture page', () => {
        expect(isPicturePage({ chars: 100, areas: [1] })).toBe(false);
        expect(isPicturePage({ chars: 39, areas: [1] })).toBe(true);
    });

    test('only pages under 200 characters have their images looked at', () => {
        expect(needsImageCheck(199)).toBe(true);
        expect(needsImageCheck(200)).toBe(false);
    });

    test('pageText breaks where a line ends and skips marked content', () => {
        const items = [{ str: 'Noli', hasEOL: false }, { str: 'Me', hasEOL: true }, { type: 'beginMarkedContent' }, { str: 'Tangere' }];
        expect(pageText(items)).toBe('Noli Me\nTangere ');
        expect(pageText([])).toBe('');
    });

    test('pageCharCount collapses and trims whitespace', () => {
        expect(pageCharCount('  a \n\n  b\t ')).toBe(3);
        expect(pageCharCount(' \n ')).toBe(0);
    });
});
