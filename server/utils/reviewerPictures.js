// Photos, scanned PDFs and the picture pages of PDFs read in the browser become text with Gemini before any
// questions are written (plan 21, 3.5; plan 48): one call per photo or scan, one per few picture pages, a
// couple at a time. A source that gives too little text is left out and named in a note, as long as the
// other sources still have enough. The bytes of a picture live only in the job's memory and are dropped as
// soon as its call is done.
import { generateJson } from './gemini.js';
import { friendlyError, describeError } from './aiErrors.js';
import { cleanPageText, MAX_SOURCE_CHARS } from './pdfText.js';
import {
    TRANSCRIBE_PAGES_SCHEMA, TRANSCRIBE_PROMPT, TRANSCRIBE_SCHEMA, TRANSCRIBE_SYSTEM, transcribePagesPrompt,
} from './reviewerContent.js';

const AT_ONCE = 2;
// Picture pages sent in one call: few enough calls for the free tier's requests a minute.
const PAGES_PER_CALL = 5;
// Less than this from one picture and it isn't worth studying.
export const MIN_PICTURE_CHARS = 50;

// A failure while reading pictures whose message is already fit for the student.
export class PictureError extends Error {
    constructor(message) {
        super(message);
        this.name = 'PictureError';
    }
}

// Results in the order of `items`, with at most `limit` calls of `work` running at once.
export const mapLimit = async (items, limit, work) => {
    const results = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await work(items[index], index);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
};

// One transcription request. An answer `usable` turns down is asked again, like any other unusable answer.
const ask = async (retry, request, usable) => {
    const { data } = await retry(async () => {
        const answer = await generateJson({ system: TRANSCRIBE_SYSTEM, temperature: 0, ...request });
        if (!usable(answer.data)) {
            throw Object.assign(new Error('Gemini answered without the text it was asked for.'), { code: 'invalid_output' });
        }
        return answer;
    });
    return data;
};

const transcribePicture = async (picture, retry) => {
    const data = await ask(
        retry,
        { prompt: TRANSCRIBE_PROMPT, schema: TRANSCRIBE_SCHEMA, files: [picture] },
        (answer) => typeof answer?.text === 'string',
    );
    return [cleanPageText(data.text)];
};

// One text per page picture, in order. When the count is off they can't be matched to their pages, so
// everything read is returned as the first page's.
const transcribePages = async (pictures, retry) => {
    const data = await ask(
        retry,
        { prompt: transcribePagesPrompt(pictures.length), schema: TRANSCRIBE_PAGES_SCHEMA, files: pictures },
        (answer) => Array.isArray(answer?.pages) && answer.pages.every((text) => typeof text === 'string'),
    );
    const texts = data.pages.map(cleanPageText);
    if (texts.length === pictures.length) return texts;
    const all = texts.filter(Boolean).join('\n\n');
    return all ? [all] : pictures.map(() => '');
};

// How many pictures a source still has to be read: a photo or a scanned PDF is one, a PDF read in the
// browser one per picture page.
const unitsIn = (source) => (source.picture ? 1 : source.pagePictures?.length ?? 0);
export const pictureUnits = (sources) => sources.reduce((total, source) => total + unitsIn(source), 0);

// One job per Gemini call. `pages` names the PDF pages its `files` show, null for a photo or scan.
const pictureJobs = (sources) => sources.flatMap((source) => {
    if (source.picture) return [{ source, pages: null, files: [source.picture] }];
    const pictures = source.pagePictures ?? [];
    return Array.from({ length: Math.ceil(pictures.length / PAGES_PER_CALL) }, (_, i) => {
        const group = pictures.slice(i * PAGES_PER_CALL, (i + 1) * PAGES_PER_CALL);
        return {
            source,
            pages: group.map(({ page }) => page),
            files: group.map(({ data }) => ({ mimeType: 'image/jpeg', data })),
        };
    });
});

// What one job read, or in `failure` the error its last try ended with. Its bytes are let go either way.
const runJob = async (job, retry) => {
    const { source, pages } = job;
    try {
        const texts = pages ? await transcribePages(job.files, retry) : await transcribePicture(job.files[0], retry);
        return { source, pages, texts };
    } catch (error) {
        console.error('Reading a picture failed:', describeError(error));
        return { source, pages, texts: [], failure: error };
    } finally {
        job.files = null;
    }
};

// A picture page's transcription takes the place of its text layer, which stays when nothing was read.
const mergePageTexts = (pageTexts, transcribed) => pageTexts
    .map((text, i) => transcribed.get(i + 1) || text)
    .filter(Boolean)
    .join('\n\n');

// The source with what its jobs read. A browser-read PDF also says how many of its picture pages gave
// nothing (`unreadPages` of `picturePages`).
const withReadText = (source, outcomes) => {
    const { pageTexts, ...rest } = source;
    const failure = outcomes.findLast((outcome) => outcome.failure)?.failure;
    const transcribed = new Map();
    let picturePages = 0;
    let unreadPages = 0;
    if (pageTexts) {
        for (const { pages, texts, failure: failed } of outcomes) {
            texts.forEach((text, i) => transcribed.set(pages[i], text));
            picturePages += pages.length;
            unreadPages += failed ? pages.length : texts.filter((text) => !text).length;
        }
    }
    const text = pageTexts ? mergePageTexts(pageTexts, transcribed) : outcomes[0].texts[0] ?? '';
    return {
        ...rest,
        text,
        chars: text.length,
        skipped: text.length < MIN_PICTURE_CHARS,
        ...(failure && { failure }),
        ...(pageTexts && { truncated: source.truncated || text.length > MAX_SOURCE_CHARS, picturePages, unreadPages }),
    };
};

// Reads every picture among `sources` (`picture`, or `pagePictures`) and returns all sources in the same
// order, those with pictures now with their text. `retry` wraps one request in the job's retries;
// `onProgress(done, total)` counts pictures, is told after each call, read or not, and answers whether the
// run still wants the rest. When it doesn't, no further call is started (one already under way is never cut
// off) and this returns null.
export const transcribeSources = async (sources, { retry, onProgress }) => {
    const jobs = pictureJobs(sources);
    const total = pictureUnits(sources);
    // From here only the jobs hold the bytes, each until its own call is done.
    dropPictures(sources);
    let done = 0;
    let stopped = false;
    const outcomes = await mapLimit(jobs, AT_ONCE, async (job) => {
        if (stopped) return null;
        const outcome = await runJob(job, retry);
        done += job.pages?.length ?? 1;
        if (!(await onProgress(done, total))) stopped = true;
        return outcome;
    });
    if (stopped) return null;
    return sources.map((source) => {
        const own = outcomes.filter((outcome) => outcome.source === source);
        return own.length ? withReadText(source, own) : source;
    });
};

// Frees whatever picture bytes are still held, for a job that stops early.
export const dropPictures = (sources) => {
    for (const source of sources) {
        source.picture = null;
        source.pagePictures = null;
    }
};

const NOTHING_FOUND = {
    image: "We couldn't find enough text in this photo. Try a clearer, closer photo of your notes.",
    pdf: "We couldn't find enough text in this PDF, even reading the pages as pictures. Try a clearer scan.",
    several: "We couldn't find enough text in these files. Try clearer photos or scans.",
};

// Why a reviewer can't be made after reading: a picture that couldn't be read at all, or too little text.
export const unreadableError = (sources) => {
    const failed = sources.find((source) => source.failure);
    if (failed) return new PictureError(friendlyError(failed.failure, { reading: true }));
    return new PictureError(NOTHING_FOUND[sources.length === 1 ? sources[0].kind : 'several']);
};

const skippedSourcesNote = (sources) => {
    const pictures = sources.filter((source) => source.read === 'picture');
    const skipped = pictures.filter((source) => source.skipped);
    if (!skipped.length) return '';
    const noun = pictures.every((source) => source.kind === 'image') ? 'photo' : 'file';
    const label = pictures.length === 1 ? noun : `${noun}s`;
    const names = skipped.map((source) => source.fileName).join(', ');
    return `We couldn't read ${skipped.length} of ${pictures.length} ${label} (${names}), so ${skipped.length === 1 ? 'it was' : 'they were'} left out.`;
};

const unreadPagesNote = ({ unreadPages, picturePages, fileName }) =>
    `We couldn't read the pictures on ${unreadPages} of ${picturePages} ${picturePages === 1 ? 'page' : 'pages'} in ${fileName}, so they were left out.`;

// What a reviewer that is ready left out: whole pictures, and picture pages of a PDF that was otherwise
// used; '' when nothing was.
export const skippedNote = (sources) => [
    skippedSourcesNote(sources),
    ...sources.filter((source) => !source.skipped && source.unreadPages).map(unreadPagesNote),
].filter(Boolean).join(' ');
