import { describe, test, expect } from 'vitest';
import {
    MAX_SOURCES,
    SOURCE_ACCEPT,
    canPickStored,
    MAX_BROWSER_PDF_BYTES,
    MAX_PICTURES as CLIENT_MAX_PICTURES,
    MAX_PICTURE_BYTES as CLIENT_MAX_PICTURE_BYTES,
    limitMessage,
    pageTextBlob,
    passwordProblem,
    pdfSizeProblem,
    pictureRoom,
    problemsMessage,
    readNotes,
    reviewerPayload,
    sourceCounter,
    sourceProblem,
    takeSources,
    unreadPdfProblem,
    usableSources,
} from '../../client/src/features/study/reviewerForm.js';
import {
    MAX_PICTURES, MAX_PICTURE_BYTES, MAX_SOURCES_BYTES, MAX_SOURCE_BYTES, SourceError, readingWeight,
} from '../utils/reviewerSource.js';
import { questionWeight, QUESTION_COUNTS } from '../utils/reviewerContent.js';
import { parseSourceManifest } from '../utils/readPdfSource.js';

const MB = 1024 * 1024;
const file = (name, size = 1000) => ({ name, size });
// A PDF the browser read, with `picturePages` pictures of `pictureSize` bytes each.
const readPdf = ({ name = 'r.pdf', picturePages = [], pictureSize = 10, ...rest } = {}) => ({
    readPdf: true,
    name,
    size: 1000,
    originalSize: 5 * MB,
    pages: 3,
    pageTexts: ['one', '', 'three'],
    pictures: picturePages.map((page) => ({ page, blob: new Blob(['x'.repeat(pictureSize)]) })),
    leftOut: 0,
    truncated: false,
    ...rest,
});
const entriesOf = (...files) => files.map((f, id) => ({ id, file: f }));
const firstPages = (n) => Array.from({ length: n }, (_, i) => i + 1);

describe('New reviewer form: the numbers match the server', () => {
    test('caps are the same as reviewerSource.js', () => {
        expect(MAX_SOURCES).toBe(10);
        expect(takeSources([], [file('a.pdf', MAX_SOURCE_BYTES)]).entries).toHaveLength(1);
        expect(sourceProblem(file('a.pdf', MAX_SOURCE_BYTES + 1))).toMatch(/too big/);
        expect(sourceCounter([file('a.pdf', MAX_SOURCES_BYTES)])).toBe('1 file · 80 MB of 80 MB');
        expect(CLIENT_MAX_PICTURES).toBe(MAX_PICTURES);
        expect(CLIENT_MAX_PICTURE_BYTES).toBe(MAX_PICTURE_BYTES);
    });

    test('accept lists every kind a reviewer can read, and none it cannot', () => {
        const accepted = SOURCE_ACCEPT.split(',');
        for (const ext of ['.pdf', '.docx', '.pptx', '.png', '.jpg', '.jpeg', '.webp']) expect(accepted).toContain(ext);
        for (const ext of ['.xlsx', '.txt', '.md']) expect(accepted).not.toContain(ext);
    });
});

describe('sourceProblem', () => {
    test('PDF, Word, PowerPoint and photos pass, whatever the letter case', () => {
        for (const name of ['a.pdf', 'A.DOCX', 'slides.pptx', 'p.png', 'p.JPG', 'p.jpeg', 'p.webp']) {
            expect(sourceProblem(file(name))).toBe('');
        }
    });

    test('Excel, text and unknown files are refused by name', () => {
        expect(sourceProblem(file('grades.xlsx'))).toBe(
            "grades.xlsx can't be made into a reviewer. Use PDF, Word or PowerPoint files, or photos (PNG, JPG or WebP).",
        );
        expect(sourceProblem(file('notes.txt'))).toMatch(/^notes\.txt can't be made/);
        expect(sourceProblem(file('noextension'))).toMatch(/^noextension can't be made/);
    });

    test('a file over 50 MB is refused by name', () => {
        expect(sourceProblem(file('big.pdf', 50 * MB))).toBe('');
        expect(sourceProblem(file('big.pdf', 50 * MB + 1))).toBe('big.pdf is too big. Each file can be up to 50 MB.');
    });
});

describe('takeSources', () => {
    test('adds the good files and leaves the bad one out with its message', () => {
        const { entries, problems } = takeSources([], [file('a.pptx'), file('b.xlsx'), file('c.jpg')]);
        expect(entries.map((entry) => entry.file.name)).toEqual(['a.pptx', 'c.jpg']);
        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatch(/^b\.xlsx can't be made/);
    });

    test('keeps what was there and gives every entry its own id', () => {
        const first = takeSources([], [file('a.pdf')]).entries;
        const second = takeSources(first, [file('b.pdf'), file('c.pdf')]).entries;
        expect(second.map((entry) => entry.file.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
        expect(new Set(second.map((entry) => entry.id)).size).toBe(3);
        expect(first).toHaveLength(1);
    });

    test('the 11th file is refused, once, and the first ten stay', () => {
        const many = Array.from({ length: 12 }, (_, i) => file(`f${i}.pdf`));
        const { entries, problems } = takeSources([], many);
        expect(entries).toHaveLength(10);
        expect(problems).toEqual(['You can add up to 10 files to one reviewer.']);
    });

    test('files past 80 MB together are refused; a smaller one that still fits is added', () => {
        const current = takeSources([], [file('a.pdf', 45 * MB), file('b.pdf', 33 * MB)]).entries;
        const { entries, problems } = takeSources(current, [file('c.pdf', 3 * MB), file('d.pdf', MB)]);
        expect(entries.map((entry) => entry.file.name)).toEqual(['a.pdf', 'b.pdf', 'd.pdf']);
        expect(problems).toEqual(['Those files are too big together. The limit is 80 MB for one reviewer.']);
    });

    test('a read PDF may be 200 MB, and only what will be sent counts toward 80 MB', () => {
        const big = readPdf({ originalSize: MAX_BROWSER_PDF_BYTES, size: 30 * MB });
        const { entries, problems } = takeSources([], [big, file('a.pptx', 50 * MB), file('b.pdf', MB)]);
        expect(entries.map((entry) => entry.file.name)).toEqual(['r.pdf', 'a.pptx']);
        expect(problems).toEqual(['Those files are too big together. The limit is 80 MB for one reviewer.']);
    });

    test('a read PDF over 200 MB is refused by name', () => {
        const { entries, problems } = takeSources([], [readPdf({ originalSize: 201 * MB })]);
        expect(entries).toEqual([]);
        expect(problems).toEqual(['r.pdf is too big. Each PDF can be up to 200 MB.']);
    });

    test('a photo past the 60 pictures a read PDF took is refused as it is added', () => {
        const current = takeSources([], [readPdf({ picturePages: firstPages(60) })]).entries;
        const { entries, problems } = takeSources(current, [file('a.jpg'), file('b.docx')]);
        expect(entries.map((entry) => entry.file.name)).toEqual(['r.pdf', 'b.docx']);
        expect(problems).toEqual(["That's a lot to read. Use up to 60 photos or picture pages in one reviewer."]);
    });

    test('a photo that would pass the 40 MB of pictures is refused', () => {
        const current = takeSources([], [file('a.png', 39 * MB)]).entries;
        const { entries, problems } = takeSources(current, [file('b.jpg', 2 * MB), file('c.jpg', MB)]);
        expect(entries.map((entry) => entry.file.name)).toEqual(['a.png', 'c.jpg']);
        expect(problems).toEqual(['Those photos and scans are too big to read together. Use fewer in one reviewer.']);
    });

    test('picking nothing changes nothing', () => {
        expect(takeSources([], [])).toEqual({ entries: [], problems: [] });
    });
});

describe('PDFs read in the browser: what a student is told', () => {
    test('the messages match the server', () => {
        expect(passwordProblem('a.pdf')).toBe(new SourceError('pdf_password', 'a.pdf').message);
        const current = takeSources([], [readPdf({ picturePages: firstPages(60) })]).entries;
        expect(takeSources(current, [file('a.jpg')]).problems).toEqual([new SourceError('too_many_pictures').message]);
    });

    test('only a PDF over 200 MB is too big to read', () => {
        expect(pdfSizeProblem('a.pdf', 200 * MB)).toBe('');
        expect(pdfSizeProblem('a.pdf', 200 * MB + 1)).toBe('a.pdf is too big. Each PDF can be up to 200 MB.');
    });

    test('one the browser cannot read goes to the server only up to 50 MB', () => {
        expect(unreadPdfProblem(file('a.pdf', 50 * MB))).toBe('');
        expect(unreadPdfProblem(file('a.pdf', 50 * MB + 1))).toBe(
            "We couldn't read a.pdf on this device. Try it on a computer, or use a copy under 50 MB.",
        );
    });
});

describe('problemsMessage', () => {
    test('nothing, one problem, or the first and how many more', () => {
        expect(problemsMessage([])).toBe('');
        expect(problemsMessage(['One.'])).toBe('One.');
        expect(problemsMessage(['One.', 'Two.', 'Three.'])).toBe("One. 2 more couldn't be added.");
    });
});

describe('stored files', () => {
    const stored = [
        { id: '1', ext: 'pdf', size: 1 },
        { id: '2', ext: 'xlsx', size: 1 },
        { id: '3', ext: 'docx', size: 1 },
        { id: '4', ext: 'txt', size: 1 },
        { id: '5', ext: 'webp', size: 1 },
        { id: '6', ext: 'pptx', size: 1 },
    ];

    test('usableSources keeps only the kinds a reviewer can read', () => {
        expect(usableSources(stored).map((f) => f.id)).toEqual(['1', '3', '5', '6']);
        expect(usableSources([])).toEqual([]);
    });

    test('canPickStored stops at 10 files and at 80 MB', () => {
        const ten = Array.from({ length: 10 }, (_, i) => ({ id: String(i), size: 1 }));
        expect(canPickStored(ten.slice(0, 9), { size: 1 })).toBe(true);
        expect(canPickStored(ten, { size: 1 })).toBe(false);
        expect(canPickStored([{ size: 75 * MB }], { size: 5 * MB })).toBe(true);
        expect(canPickStored([{ size: 75 * MB }], { size: 5 * MB + 1 })).toBe(false);
    });
});

describe('sourceCounter', () => {
    test('reads "3 files · 14.2 MB of 80 MB"', () => {
        const items = [file('a', 4 * MB), file('b', 5 * MB), file('c', 5.2 * MB)];
        expect(sourceCounter(items)).toBe('3 files · 14.2 MB of 80 MB');
        expect(sourceCounter([file('a', 890 * 1024)])).toBe('1 file · 890 KB of 80 MB');
    });
});

describe('limitMessage', () => {
    test('blocks when reviewers are off or the day is used up', () => {
        expect(limitMessage(null)).toBe('');
        expect(limitMessage({ enabled: true, dailyLimit: 5, usedToday: 4 })).toBe('');
        expect(limitMessage({ enabled: false, dailyLimit: 5, usedToday: 0 })).toMatch(/aren't set up/);
        expect(limitMessage({ enabled: true, dailyLimit: 5, usedToday: 5 })).toMatch(/today's limit/);
    });
});

describe('reviewerPayload', () => {
    const fields = { title: '  Week 3 ', subject: 'abc', count: 20 };

    test('an upload sends each file as a repeated `files` field and no fileIds', () => {
        const form = reviewerPayload({ ...fields, kind: 'upload', files: [new File(['a'], 'a.pdf'), new File(['b'], 'b.pptx')] });
        expect(form.get('title')).toBe('Week 3');
        expect(form.get('subject')).toBe('abc');
        expect(form.get('questionCount')).toBe('20');
        expect(form.getAll('files').map((f) => f.name)).toEqual(['a.pdf', 'b.pptx']);
        expect(form.has('fileIds')).toBe(false);
        expect(form.has('pdf')).toBe(false);
    });

    test('stored files send one comma-separated `fileIds` field and no files', () => {
        const form = reviewerPayload({ ...fields, kind: 'stored', files: [new File(['a'], 'a.pdf')], fileIds: ['1', '2'] });
        expect(form.get('fileIds')).toBe('1,2');
        expect(form.has('files')).toBe(false);
    });

    test('no subject leaves the field out', () => {
        const form = reviewerPayload({ ...fields, subject: '', kind: 'upload', files: [] });
        expect(form.has('subject')).toBe(false);
    });
});

describe('pictureRoom', () => {
    test('photos and picture pages use it up, plain PDFs and documents do not', () => {
        expect(pictureRoom([])).toEqual({ count: 60, bytes: 40 * MB });
        const entries = entriesOf(file('a.JPG', 2 * MB), file('b.pdf', 9 * MB), file('c.docx', MB),
            readPdf({ picturePages: [1, 2, 3], pictureSize: 100 }));
        expect(pictureRoom(entries)).toEqual({ count: 56, bytes: 38 * MB - 300 });
    });

    test('never goes below nothing', () => {
        const entries = entriesOf(readPdf({ picturePages: firstPages(60) }), file('a.png', 41 * MB));
        expect(pictureRoom(entries)).toEqual({ count: 0, bytes: 0 });
    });
});

describe('readNotes', () => {
    test('nothing for plain files or a few picture pages', () => {
        expect(readNotes(entriesOf(file('a.pdf'), readPdf({ picturePages: firstPages(15) })))).toEqual([]);
    });

    test('says which pictures were left out, and that many pages cost more', () => {
        const notes = readNotes(entriesOf(readPdf({ name: 'slides.pdf', picturePages: firstPages(60), leftOut: 12 })));
        expect(notes).toEqual([
            "We'll read the pictures on 60 of 72 picture pages in slides.pdf. The rest is read as text only.",
            'This has 60 picture pages, so it counts as 2 reviewers today.',
        ]);
    });

    test('the cost said is the cost the server takes, for every question count', () => {
        const entries = entriesOf(readPdf({ picturePages: firstPages(8) }), readPdf({ picturePages: firstPages(8) }));
        for (const count of QUESTION_COUNTS) {
            const weight = questionWeight(count) + readingWeight(16);
            expect(readNotes(entries, count)).toEqual([`This has 16 picture pages, so it counts as ${weight} reviewers today.`]);
        }
    });
});

describe('reviewerPayload with a read PDF', () => {
    const fields = { title: '', count: 15, kind: 'upload' };

    test('names every source in order and sends each part in that order', async () => {
        const files = [
            new File(['a'], 'a.docx'),
            readPdf({ name: 'one.pdf', picturePages: [1, 3], truncated: true }),
            new File(['b'], 'b.png'),
            readPdf({ name: 'two.pdf', picturePages: [2], pageTexts: ['x\fy', 'z'], pages: 2 }),
        ];
        const form = reviewerPayload({ ...fields, files });
        expect(JSON.parse(form.get('sources'))).toEqual([
            { kind: 'file' },
            { kind: 'readPdf', name: 'one.pdf', pages: 3, picturePages: [1, 3], truncated: true },
            { kind: 'file' },
            { kind: 'readPdf', name: 'two.pdf', pages: 2, picturePages: [2], truncated: false },
        ]);
        expect(form.getAll('files').map((f) => f.name)).toEqual(['a.docx', 'b.png']);
        expect(form.getAll('pdfText').map((f) => f.name)).toEqual(['one.pdf.txt', 'two.pdf.txt']);
        expect(form.getAll('pdfPages').map((f) => f.name)).toEqual(['p1.jpg', 'p3.jpg', 'p2.jpg']);
        // One segment per page, whatever the page's own text holds.
        const texts = await Promise.all(form.getAll('pdfText').map((part) => part.text()));
        expect(texts).toEqual(['one\f\fthree', 'x y\fz']);
        expect(pageTextBlob(['one', '', 'three']).size).toBe(texts[0].length);
    });

    test('a very long name and page count still make a manifest the server takes', () => {
        const form = reviewerPayload({ ...fields, files: [readPdf({ name: `${'n'.repeat(300)}.pdf`, pages: 9000 })] });
        const [entry] = parseSourceManifest(form.get('sources'));
        expect(entry.name).toHaveLength(200);
        expect(entry.pages).toBe(5000);
    });

    test('without one there is no manifest', () => {
        const form = reviewerPayload({ ...fields, files: [new File(['a'], 'a.pdf')] });
        expect([...form.keys()]).toEqual(['title', 'questionCount', 'questionType', 'files']);
    });
});
