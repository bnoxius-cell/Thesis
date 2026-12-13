// A PDF the browser already read (plan 48). Instead of the file, the client sends a manifest naming it,
// its text page by page and JPEGs of the pages that are mostly pictures. All of it comes from the
// browser, so it is all checked again here. No database and no request objects. Only a tampered client
// gets refused, so every refusal is the plain "try again".
import {
    MAX_PAGE_PICTURE_BYTES, MAX_PAGE_PICTURE_SIDE, MAX_READ_PAGES, MAX_READ_TEXT_BYTES, MAX_SOURCES, SourceError,
    displayName, stripControlChars,
} from './reviewerSource.js';
import { cleanPageText, MAX_SOURCE_CHARS } from './pdfText.js';
import { detectFileType } from './fileTypes.js';
import { imageInfo } from './imageInfo.js';

const MAX_MANIFEST_BYTES = 16 * 1024;
const MAX_NAME_CHARS = 200;
// The page count only shows on the reviewer, so it may be far past what is read.
const MAX_PDF_PAGES = 5000;
const MIN_PAGE_PICTURE_SIDE = 16;
// What separates one page from the next in the text part.
const PAGE_BREAK = '\f';

const check = (ok) => {
    if (!ok) throw new SourceError('bad_upload');
};

const isPageNumber = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;

const hasExactKeys = (value, keys) => Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

const ENTRY_CHECKS = {
    file: (entry) => hasExactKeys(entry, ['kind']),
    readPdf: (entry) => hasExactKeys(entry, ['kind', 'name', 'pages', 'picturePages', 'truncated'])
        && typeof entry.name === 'string' && entry.name.length <= MAX_NAME_CHARS
        && isPageNumber(entry.pages, MAX_PDF_PAGES)
        && Array.isArray(entry.picturePages)
        && entry.picturePages.every((page, i, pages) => isPageNumber(page, MAX_PDF_PAGES) && (i === 0 || page > pages[i - 1]))
        && typeof entry.truncated === 'boolean',
};

const isEntry = (entry) => typeof entry === 'object' && entry !== null
    && Object.hasOwn(ENTRY_CHECKS, entry.kind) && ENTRY_CHECKS[entry.kind](entry);

// The `sources` field: one entry per source, in the student's order.
export const parseSourceManifest = (value) => {
    check(typeof value === 'string' && Buffer.byteLength(value) <= MAX_MANIFEST_BYTES);
    let entries;
    try {
        entries = JSON.parse(value);
    } catch {
        throw new SourceError('bad_upload');
    }
    check(Array.isArray(entries) && entries.length >= 1 && entries.length <= MAX_SOURCES && entries.every(isEntry));
    return entries;
};

const pageTextsOf = (buffer, pages) => {
    check(buffer.length <= MAX_READ_TEXT_BYTES);
    let text;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        throw new SourceError('bad_upload');
    }
    const segments = text.split(PAGE_BREAK);
    check(segments.length <= Math.min(MAX_READ_PAGES, pages));
    return segments.map((segment) => cleanPageText(stripControlChars(segment)));
};

const checkPagePicture = (data) => {
    check(data.length <= MAX_PAGE_PICTURE_BYTES && detectFileType(data)?.ext === 'jpg');
    const size = imageInfo(data);
    check(size && [size.width, size.height].every((side) => side >= MIN_PAGE_PICTURE_SIDE && side <= MAX_PAGE_PICTURE_SIDE));
};

// One `readPdf` entry with its parts, as an item for readSources. `pageTexts` has one cleaned text per
// page read, and each of `pagePictures` says which page it shows.
export const readPdfItem = (entry, textBuffer, pictureBuffers) => {
    const pageTexts = pageTextsOf(textBuffer, entry.pages);
    check(entry.picturePages.every((page) => page <= pageTexts.length));
    pictureBuffers.forEach(checkPagePicture);

    const full = pageTexts.filter(Boolean).join('\n\n');
    const cut = full.length > MAX_SOURCE_CHARS;
    return {
        name: displayName(entry.name),
        kind: 'pdf',
        ext: 'pdf',
        bytes: pictureBuffers.reduce((total, data) => total + data.length, textBuffer.length),
        file: null,
        preRead: {
            pages: entry.pages,
            text: full.slice(0, MAX_SOURCE_CHARS),
            chars: full.length,
            truncated: cut || entry.truncated,
            pageTexts,
            pagePictures: pictureBuffers.map((data, i) => ({ page: entry.picturePages[i], data })),
        },
    };
};
