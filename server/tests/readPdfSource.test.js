import { describe, test, expect } from 'vitest';
import { parseSourceManifest, readPdfItem } from '../utils/readPdfSource.js';
import { MAX_SOURCE_CHARS } from '../utils/pdfText.js';
import { MAX_READ_TEXT_BYTES, readSources } from '../utils/reviewerSource.js';
import { makeJpeg } from './helpers/fileFixtures.js';

const entry = (over = {}) => ({ kind: 'readPdf', name: 'slides.pdf', pages: 3, picturePages: [], truncated: false, ...over });
const textPart = (...pages) => Buffer.from(pages.join('\f'));
const badUpload = expect.objectContaining({ code: 'bad_upload', status: 400 });

describe('parseSourceManifest', () => {
    test('gives the entries back in order', () => {
        const entries = [{ kind: 'file' }, entry({ picturePages: [1, 3] })];
        expect(parseSourceManifest(JSON.stringify(entries))).toEqual(entries);
    });

    test.each([
        ['a repeated field', ['[]', '[]']],
        ['over 16 KB', JSON.stringify([{ kind: 'file' }]).padEnd(16 * 1024 + 1)],
        ['not an array', '{"kind":"file"}'],
        ['an empty array', '[]'],
        ['null as an entry', '[null]'],
        ['an unknown kind', '[{"kind":"toString"}]'],
        ['a missing key', JSON.stringify([{ kind: 'readPdf', name: 'a.pdf', pages: 1, picturePages: [] }])],
        ['a long name', JSON.stringify([entry({ name: 'a'.repeat(201) })])],
        ['no pages', JSON.stringify([entry({ pages: 0 })])],
        ['5001 pages', JSON.stringify([entry({ pages: 5001 })])],
        ['a page number twice', JSON.stringify([entry({ picturePages: [2, 2] })])],
        ['a page number as text', JSON.stringify([entry({ picturePages: ['1'] })])],
        ['truncated as text', JSON.stringify([entry({ truncated: 'no' })])],
    ])('refuses %s', (_, value) => {
        expect(() => parseSourceManifest(value)).toThrow(badUpload);
    });
});

describe('readPdfItem', () => {
    test('pairs each picture with its page and counts what was received', async () => {
        const text = textPart('First page', '', 'Third page');
        const pictures = [makeJpeg(100, 100), makeJpeg(200, 100)];
        const item = readPdfItem(entry({ name: 'a\nb.pdf', picturePages: [2, 3] }), text, pictures);
        expect(item).toMatchObject({
            name: 'a b.pdf', kind: 'pdf', bytes: text.length + pictures[0].length + pictures[1].length, file: null,
            preRead: {
                pages: 3, text: 'First page\n\nThird page', chars: 22, truncated: false, pageTexts: ['First page', '', 'Third page'],
                pagePictures: [{ page: 2, data: pictures[0] }, { page: 3, data: pictures[1] }],
            },
        });
        const [source] = await readSources([item]);
        expect(source).toMatchObject({ kind: 'pdf', fileName: 'a b.pdf', pages: 3, slides: 0, read: 'picture', picture: null });
    });

    test('cuts text past the cap and says so', () => {
        const long = 'word '.repeat(MAX_SOURCE_CHARS / 5 + 100);
        const { preRead } = readPdfItem(entry(), textPart(long), []);
        expect(preRead.text).toHaveLength(MAX_SOURCE_CHARS);
        expect(preRead.chars).toBeGreaterThan(MAX_SOURCE_CHARS);
        expect(preRead.truncated).toBe(true);
        expect(readPdfItem(entry({ truncated: true }), textPart('short'), []).preRead.truncated).toBe(true);
    });

    test('refuses more text pages than the PDF has, a picture past the last one, and too big a text part', () => {
        expect(() => readPdfItem(entry({ pages: 1 }), textPart('a', 'b'), [])).toThrow(badUpload);
        expect(() => readPdfItem(entry({ picturePages: [3] }), textPart('a', 'b'), [makeJpeg(100, 100)])).toThrow(badUpload);
        expect(() => readPdfItem(entry(), Buffer.alloc(MAX_READ_TEXT_BYTES + 1, 'a'), [])).toThrow(badUpload);
    });
});
