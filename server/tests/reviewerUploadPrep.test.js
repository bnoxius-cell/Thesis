import { describe, test, expect, vi, beforeEach } from 'vitest';
import { randomBytes } from 'node:crypto';
import stripOfficeMedia from '../../client/src/features/files/stripOfficeMedia.js';
import shrinkPhoto from '../../client/src/features/files/shrinkPhoto.js';
import prepareSources, { refillPictures } from '../../client/src/features/study/prepareSources.js';
import readPdf from '../../client/src/features/study/readPdf.js';
import { extractDocxText, extractPptxText } from '../utils/officeText.js';
import { MIN_SOURCE_CHARS } from '../utils/pdfText.js';
import { detectFileType } from '../utils/fileTypes.js';
import { listZipEntries } from '../utils/zipEntries.js';
import { makeDocx, makePng, makePptx } from './helpers/fileFixtures.js';

// pdf.js needs a browser, so reading a PDF is stood in for.
vi.mock('../../client/src/features/study/readPdf.js', () => ({ default: vi.fn() }));

const MB = 1024 * 1024;
const MODIFIED = 1_700_000_000_000;

// Pictures don't compress, so random bytes stand in for them.
const picture = (name, size = 2 * MB) => ({ name, data: randomBytes(size) });
const file = (bytes, name, type = '') => new File([bytes], name, { type, lastModified: MODIFIED });
const bytesOf = async (f) => Buffer.from(await f.arrayBuffer());
const entryNames = async (f) => listZipEntries(await bytesOf(f)).map((entry) => entry.name);

const SLIDES = [['Cell biology', 'The nucleus holds the DNA.'], ['Photosynthesis', 'Plants turn light into sugar.']];
const LINES = ['The mitochondria make energy for the cell.', 'Ribosomes build proteins.'];

describe('stripOfficeMedia', () => {
    test('a deck of pictures shrinks to a fraction and its slides read the same', async () => {
        const original = file(
            makePptx(SLIDES, { extra: [picture('ppt/media/image1.png'), picture('ppt/media/image2.jpeg'), picture('ppt/embeddings/oleObject1.bin'), picture('docProps/thumbnail.jpeg', 20_000)] }),
            'lecture.pptx',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        );
        const stripped = await stripOfficeMedia(original);

        expect(original.size).toBeGreaterThan(6 * MB);
        expect(stripped.size).toBeLessThan(original.size / 50);
        expect(await entryNames(stripped)).not.toContainEqual(expect.stringMatching(/media|embeddings|thumbnail/));
        expect(stripped).toMatchObject({ name: 'lecture.pptx', type: original.type, lastModified: MODIFIED });

        const before = extractPptxText(await bytesOf(original));
        const after = extractPptxText(await bytesOf(stripped));
        expect(after).toMatchObject({ text: before.text, slides: 2, chars: before.chars });
        expect(after.text).toContain('The nucleus holds the DNA.');
    });

    test('the stripped deck is still a PowerPoint file to the server', async () => {
        const stripped = await stripOfficeMedia(file(makePptx(SLIDES, { extra: [picture('ppt/media/image1.png')] }), 'a.pptx'));
        expect(detectFileType(await bytesOf(stripped), 'a.pptx')).toMatchObject({ ext: 'pptx' });
    });

    test('a Word file loses word/media and keeps its text and page count', async () => {
        const app = { name: 'docProps/app.xml', data: '<Properties><Pages>7</Pages></Properties>', deflate: true };
        const original = file(makeDocx(LINES, { extra: [app, picture('word/media/image1.png'), picture('word/media/image2.jpeg')] }), 'notes.docx');
        const stripped = await stripOfficeMedia(original);

        expect(stripped.size).toBeLessThan(original.size / 50);
        expect(await entryNames(stripped)).toEqual(['[Content_Types].xml', 'word/document.xml', 'docProps/app.xml']);
        expect(detectFileType(await bytesOf(stripped), 'notes.docx')).toMatchObject({ ext: 'docx' });
        const { text, pages } = extractDocxText(await bytesOf(stripped));
        expect(text).toBe(LINES.join('\n'));
        expect(pages).toBe(7);
    });

    test('a deck that is only pictures reads as too little text, as the server reports', async () => {
        const stripped = await stripOfficeMedia(file(makePptx([[], []], { extra: [picture('ppt/media/image1.png')] }), 'scans.pptx'));
        expect(extractPptxText(await bytesOf(stripped)).chars).toBeLessThan(MIN_SOURCE_CHARS);
    });

    test('a file that is not a valid zip is sent unchanged', async () => {
        const broken = file(randomBytes(5000), 'broken.pptx');
        expect(await stripOfficeMedia(broken)).toBe(broken);
        const truncated = file(makePptx(SLIDES, { extra: [picture('ppt/media/image1.png', 50_000)] }).subarray(0, 4000), 'cut.pptx');
        expect(await stripOfficeMedia(truncated)).toBe(truncated);
    });

    test('a file with no pictures to remove is sent unchanged', async () => {
        const plain = file(makeDocx(LINES), 'plain.docx');
        expect(await stripOfficeMedia(plain)).toBe(plain);
    });

    test('other file kinds are not opened', async () => {
        const pdf = file(Buffer.from('%PDF-1.4 not really'), 'book.pdf');
        expect(await stripOfficeMedia(pdf)).toBe(pdf);
        const xlsx = file(makeDocx(LINES, { extra: [picture('word/media/image1.png')] }), 'sheet.xlsx');
        expect(await stripOfficeMedia(xlsx)).toBe(xlsx);
    });
});

describe('shrinkPhoto', () => {
    test('a photo at or under the limit is left as it is', async () => {
        const small = file(makePng(), 'shot.png', 'image/png');
        expect(await shrinkPhoto(small)).toBe(small);
        const edge = file(Buffer.alloc(4 * MB), 'edge.jpg', 'image/jpeg');
        expect(await shrinkPhoto(edge)).toBe(edge);
    });

    test('a big file that is not a photo is left as it is', async () => {
        const pdf = file(Buffer.alloc(5 * MB), 'book.pdf', 'application/pdf');
        expect(await shrinkPhoto(pdf)).toBe(pdf);
    });

    test('a big photo the browser cannot decode comes back unchanged', async () => {
        // There is no image decoder here, which is the same as a browser failing on a damaged photo.
        const broken = file(Buffer.alloc(5 * MB), 'broken.jpg', 'image/jpeg');
        expect(await shrinkPhoto(broken)).toBe(broken);
    });
});

describe('prepareSources', () => {
    // A read PDF with `pictures` picture pages, as readPdf answers it.
    const entry = (name, pictures = 0) => ({
        readPdf: true, name, size: 100, originalSize: 100,
        pictures: Array.from({ length: pictures }, (_, i) => ({ page: i + 1, blob: new Blob(['x']) })),
    });
    const prepare = (files, options = {}) =>
        prepareSources(files, { entries: [], signal: new AbortController().signal, onProgress: () => {}, ...options });
    const rooms = () => vi.mocked(readPdf).mock.calls.map(([, { room }]) => room.count);

    beforeEach(() => {
        vi.mocked(readPdf).mockReset();
    });

    test('keeps the order, reads the PDF, strips Word and PowerPoint, leaves the rest', async () => {
        const deck = file(makePptx(SLIDES, { extra: [picture('ppt/media/image1.png')] }), 'deck.pptx');
        const pdf = file(Buffer.from('%PDF-1.4 text'), 'a.PDF');
        const photo = file(makePng(), 'p.png', 'image/png');
        const notes = file(makeDocx(LINES, { extra: [picture('word/media/image1.png')] }), 'notes.docx');
        vi.mocked(readPdf).mockResolvedValue(entry('a.PDF'));
        const onProgress = vi.fn();

        const { prepared, problems } = await prepare([pdf, deck, photo, notes], { onProgress });

        expect(problems).toEqual([]);
        expect(prepared.map((f) => f.name)).toEqual(['a.PDF', 'deck.pptx', 'p.png', 'notes.docx']);
        expect(prepared[0].readPdf).toBe(true);
        expect(prepared[2]).toBe(photo);
        expect(prepared[1].size).toBeLessThan(deck.size / 50);
        expect(prepared[3].size).toBeLessThan(notes.size / 50);
        expect(onProgress).toHaveBeenLastCalledWith(null);
    });

    test('each PDF gets the picture room the files before it left', async () => {
        vi.mocked(readPdf).mockResolvedValueOnce(entry('a.pdf', 16)).mockResolvedValueOnce(entry('b.pdf', 2));
        const listed = [{ id: 0, file: file(makePng(), 'listed.png') }];

        await prepare([{ name: 'a.pdf', size: MB }, { name: 'b.pdf', size: MB }], { entries: listed });

        expect(rooms()).toEqual([59, 43]);
    });

    test('a PDF the browser cannot read is sent as it is, unless it is over 50 MB', async () => {
        vi.mocked(readPdf).mockResolvedValue({ fallback: true });
        const small = { name: 'small.pdf', size: 50 * MB };

        const { prepared, problems } = await prepare([small, { name: 'big.pdf', size: 60 * MB }]);

        expect(prepared).toEqual([small]);
        expect(problems).toEqual(["We couldn't read big.pdf on this device. Try it on a computer, or use a copy under 50 MB."]);
    });

    test('a PDF with a password or over 200 MB is left out, and the big one is never opened', async () => {
        vi.mocked(readPdf).mockResolvedValue({ problem: 'locked.pdf is password protected.' });

        const { prepared, problems } = await prepare([{ name: 'huge.pdf', size: 201 * MB }, { name: 'locked.pdf', size: MB }]);

        expect(prepared).toEqual([]);
        expect(problems).toEqual(['huge.pdf is too big. Each PDF can be up to 200 MB.', 'locked.pdf is password protected.']);
        expect(readPdf).toHaveBeenCalledTimes(1);
    });

    test('once the dialog is closed the rest is not read', async () => {
        const controller = new AbortController();
        vi.mocked(readPdf).mockImplementation(async () => {
            controller.abort();
            return null;
        });

        const { prepared } = await prepare([{ name: 'a.pdf', size: MB }, { name: 'b.pdf', size: MB }], { signal: controller.signal });

        expect(prepared).toEqual([]);
        expect(readPdf).toHaveBeenCalledTimes(1);
    });

    test('nothing in, nothing out', async () => {
        expect(await prepare([])).toEqual({ prepared: [], problems: [] });
    });

    test('a read PDF keeps its file and the room it was read with', async () => {
        vi.mocked(readPdf).mockResolvedValue(entry('a.pdf', 2));
        const pdf = { name: 'a.pdf', size: MB };

        const { prepared } = await prepare([pdf]);

        expect(prepared[0].original).toBe(pdf);
        expect(prepared[0].room).toEqual({ count: 60, bytes: 40 * MB });
    });
});

describe('refillPictures', () => {
    const FULL = { count: 60, bytes: 40 * MB };
    // A listed PDF that was read with `room`, took `pictures` picture pages and had `leftOut` more.
    const listed = (id, { pictures = 0, leftOut = 0, room = FULL, pictureSize = 1, size = 100 } = {}) => ({
        id,
        file: {
            readPdf: true, name: `${id}.pdf`, size, originalSize: size, leftOut, room, original: { name: `${id}.pdf` },
            pictures: Array.from({ length: pictures }, (_, i) => ({ page: i + 1, blob: { size: pictureSize } })),
        },
    });
    // What reading it again answers: as many of `total` picture pages as the room takes.
    const reads = (total) => async (original, { room }) => {
        const taken = Math.min(total, room.count);
        return listed(0, { pictures: taken, leftOut: total - taken }).file;
    };
    const refill = (entries, signal = new AbortController().signal) => refillPictures(entries, { signal, onProgress: () => {} });
    const counts = (entries) => entries.map(({ file }) => file.pictures?.length);

    beforeEach(() => {
        vi.mocked(readPdf).mockReset();
    });

    test('a PDF that found no room is read again once it is freed, keeping its place and id', async () => {
        vi.mocked(readPdf).mockImplementation(reads(70));
        const second = listed(2, { leftOut: 70, room: { count: 0, bytes: 40 * MB } });
        const notes = { id: 3, file: file(makeDocx(LINES), 'notes.docx') };

        const after = await refill([second, notes]);

        expect(after.map((e) => e.id)).toEqual([2, 3]);
        expect(after[0].file.pictures).toHaveLength(60);
        expect(after[0].file.original).toBe(second.file.original);
        expect(after[0].file.room.count).toBe(60);
        expect(after[1]).toBe(notes);
        expect(vi.mocked(readPdf).mock.calls[0][0]).toBe(second.file.original);
    });

    test('the freed room goes down the list, each PDF getting what the others leave', async () => {
        vi.mocked(readPdf).mockImplementationOnce(reads(50)).mockImplementationOnce(reads(30));

        const after = await refill([
            listed(1, { leftOut: 50, room: { count: 0, bytes: 40 * MB } }),
            listed(2, { leftOut: 30, room: { count: 0, bytes: 40 * MB } }),
        ]);

        expect(counts(after)).toEqual([50, 10]);
    });

    test('nothing is read again when no PDF left pages out or a removal freed nothing for it', async () => {
        const whole = listed(1, { pictures: 4 });
        const full = listed(2, { pictures: 56, leftOut: 5, room: { count: 56, bytes: 40 * MB } });
        const photo = { id: 3, file: file(makePng(), 'p.png') };

        await refill([whole, listed(4, { leftOut: 3, room: FULL })]);
        await refill([whole, full]);
        await refill([photo]);

        expect(readPdf).not.toHaveBeenCalled();
    });

    test('the pictures are held to what the other files leave of the upload', async () => {
        vi.mocked(readPdf).mockImplementation(reads(20));
        const big = { id: 1, file: { name: 'big.docx', size: 50 * MB } };
        const other = { id: 2, file: { name: 'other.docx', size: 25 * MB } };

        await refill([big, other, listed(3, { leftOut: 20, room: { count: 0, bytes: 0 } })]);

        expect(vi.mocked(readPdf).mock.calls[0][1].room).toEqual({ count: 60, bytes: 5 * MB - 100 });
    });

    test.each([[{ fallback: true }], [{ problem: 'locked' }]])('a PDF that reads as %o this time stays as it was', async (answer) => {
        vi.mocked(readPdf).mockResolvedValue(answer);
        const before = listed(1, { leftOut: 5, room: { count: 0, bytes: 40 * MB } });

        expect(await refill([before])).toEqual([before]);
    });

    test('once the dialog is closed nothing else is read', async () => {
        const controller = new AbortController();
        vi.mocked(readPdf).mockImplementation(async () => {
            controller.abort();
            return null;
        });
        const entries = [1, 2].map((id) => listed(id, { leftOut: 5, room: { count: 0, bytes: 40 * MB } }));

        expect(await refill(entries, controller.signal)).toEqual(entries);
        expect(readPdf).toHaveBeenCalledTimes(1);
    });
});
