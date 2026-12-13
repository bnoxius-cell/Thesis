// Relative imports with .js, so the server tests can load this file like the other pure client utils.
import { formatSize } from "../../shared/lib/formatSize.js";
import { filesText } from "../files/fileKinds.js";
import { extensionOf } from "../files/fileRules.js";

// The New reviewer form's numbers and checks. They match the server (utils/reviewerContent.js,
// utils/reviewerSource.js and the upload route), which checks them again from the file's bytes.

export const QUESTION_COUNTS = [10, 15, 20, 30, 50, 100];
export const DEFAULT_QUESTION_COUNT = 15;

// What the Question type picker offers (plan 33, 2.1). `value` is the server's `questionType`.
// Essay is built on the server but its AI check isn't merged: flip ESSAY_ENABLED when it is.
export const ESSAY_ENABLED = false;
export const DEFAULT_QUESTION_TYPE = "mixed";
const QUESTION_TYPE_OPTIONS = [
  { value: "mixed", label: "Mixed", hint: "A bit of every kind" },
  { value: "multiple_choice", label: "Multiple choice", hint: "Pick one of four" },
  { value: "true_false", label: "True or false", hint: "Decide if a statement is right" },
  { value: "identification", label: "Identification", hint: "Type the term" },
  { value: "fill_blank", label: "Fill in the blank", hint: "Complete the sentence" },
  { value: "enumeration", label: "Enumeration", hint: "List the items" },
  { value: "essay", label: "Essay", hint: "Explain in your own words. Checked by AI." },
];
export const questionTypeOptions = () =>
  QUESTION_TYPE_OPTIONS.filter((option) => ESSAY_ENABLED || option.value !== "essay");

// Essay sets are 10 or 15 questions only; every other type takes the full list.
export const ESSAY_COUNTS = [10, 15];
export const countOptionsFor = (type) => (type === "essay" ? ESSAY_COUNTS : QUESTION_COUNTS);
// The count to keep when the type changes: a count the new type doesn't allow becomes its largest.
export const clampCount = (type, count) => {
  const allowed = countOptionsFor(type);
  return allowed.includes(count) ? count : allowed[allowed.length - 1];
};

const MB = 1024 * 1024;
export const MAX_SOURCES = 10;
export const MAX_SOURCE_BYTES = 50 * MB;
export const MAX_SOURCES_BYTES = 80 * MB;
// A PDF the browser reads itself may be bigger, since only its text and picture pages are sent.
export const MAX_BROWSER_PDF_BYTES = 200 * MB;
export const MAX_PICTURES = 60;
export const MAX_PICTURE_BYTES = 40 * MB;
// More picture pages than this and the reviewer costs one more of the day's limit (readingWeight on
// the server), on top of what a big set of questions costs (questionWeight).
const HEAVY_PICTURE_PAGES = 15;
const QUESTION_WEIGHTS = { 50: 2, 100: 3 };
// What the server accepts in the `sources` manifest (utils/readPdfSource.js).
const MAX_MANIFEST_NAME_CHARS = 200;
const MAX_MANIFEST_PAGES = 5000;
const PAGE_BREAK = "\f";

// What a reviewer can be made from: PDF, Word, PowerPoint and photos. Excel and text files are
// stored in Files but can't be read here.
export const SOURCE_TYPES_TEXT = "PDF, Word, PowerPoint or photos";
const PHOTO_EXTS = ["png", "jpg", "jpeg", "webp"];
const SOURCE_EXTS = ["pdf", "docx", "pptx", ...PHOTO_EXTS];
// For <input accept>: phones convert other photo formats to JPEG when the type is listed.
export const SOURCE_ACCEPT = [...SOURCE_EXTS.map((ext) => `.${ext}`), "image/jpeg", "image/png", "image/webp"].join(",");

const TOO_MANY = `You can add up to ${MAX_SOURCES} files to one reviewer.`;
const TOO_BIG_TOGETHER = `Those files are too big together. The limit is ${formatSize(MAX_SOURCES_BYTES)} for one reviewer.`;
// The server's too_many_pictures and pictures_too_big.
const TOO_MANY_PICTURES = `That's a lot to read. Use up to ${MAX_PICTURES} photos or picture pages in one reviewer.`;
const PICTURES_TOO_BIG = "Those photos and scans are too big to read together. Use fewer in one reviewer.";

export const passwordProblem = (name) => `${name} is password protected. Remove the password and add it again.`;

// Why a PDF is too big to be read in the browser, or "".
export const pdfSizeProblem = (name, bytes) =>
  bytes > MAX_BROWSER_PDF_BYTES ? `${name} is too big. Each PDF can be up to ${formatSize(MAX_BROWSER_PDF_BYTES)}.` : "";

// For a PDF this browser couldn't read: "" when the file itself can go to the server to read, or why not.
export const unreadPdfProblem = (file) =>
  file.size > MAX_SOURCE_BYTES
    ? `We couldn't read ${file.name} on this device. Try it on a computer, or use a copy under ${formatSize(MAX_SOURCE_BYTES)}.`
    : "";

// A plain message naming the file when it can't be used, or "" when it can.
//
// `file` is a File, or a PDF the browser has already read: { readPdf: true, name, size (what will be
// sent), originalSize, pages, pageTexts, pictures: [{ page, blob }], leftOut, truncated, original (the
// File), room (the picture room it was read with) }.
export function sourceProblem(file) {
  if (file.readPdf) return pdfSizeProblem(file.name, file.originalSize);
  if (!SOURCE_EXTS.includes(extensionOf(file.name))) {
    return `${file.name} can't be made into a reviewer. Use PDF, Word or PowerPoint files, or photos (PNG, JPG or WebP).`;
  }
  if (file.size > MAX_SOURCE_BYTES) {
    return `${file.name} is too big. Each file can be up to ${formatSize(MAX_SOURCE_BYTES)}.`;
  }
  return "";
}

const totalBytes = (items) => items.reduce((sum, item) => sum + item.size, 0);

// Whether one more file of `size` fits next to `count` files of `bytes` together.
const roomProblem = (count, bytes, size) => {
  if (count >= MAX_SOURCES) return TOO_MANY;
  return bytes + size > MAX_SOURCES_BYTES ? TOO_BIG_TOGETHER : "";
};

let nextEntryId = 0;

// Adds the picked files to the list ([{ id, file }]), one by one: a file that can't be used is left out
// with its message and the rest stay. Answers { entries, problems }.
export function takeSources(current, incoming) {
  const entries = [...current];
  const problems = [];
  let bytes = totalBytes(entries.map((entry) => entry.file));
  for (const file of incoming) {
    const problem = sourceProblem(file) || roomProblem(entries.length, bytes, file.size) || pictureProblem(entries, file);
    if (problem) {
      if (!problems.includes(problem)) problems.push(problem);
      continue;
    }
    entries.push({ id: nextEntryId++, file });
    bytes += file.size;
  }
  return { entries, problems };
}

// One line for the picker's problems: the first, and how many more files it left out.
export function problemsMessage(problems) {
  const [first, ...rest] = problems;
  if (!first) return "";
  return rest.length ? `${first} ${rest.length} more couldn't be added.` : first;
}

const sumBy = (items, value) => items.reduce((sum, item) => sum + value(item), 0);

// The pictures and picture bytes one entry uses up. A plain PDF counts as none here: only the server
// knows whether it is a scan, and it checks again.
function picturesOf(file) {
  if (file.readPdf) return { count: file.pictures.length, bytes: sumBy(file.pictures, (picture) => picture.blob.size) };
  return PHOTO_EXTS.includes(extensionOf(file.name)) ? { count: 1, bytes: file.size } : { count: 0, bytes: 0 };
}

// Why the pictures of one more file don't fit, or "". A read PDF only took what there was room for, so
// this is about photos.
function pictureProblem(entries, file) {
  const room = pictureRoom(entries);
  const added = picturesOf(file);
  if (added.count > room.count) return TOO_MANY_PICTURES;
  return added.bytes > room.bytes ? PICTURES_TOO_BIG : "";
}

// What one reviewer still has room for, next to the files already listed: { count, bytes }.
export function pictureRoom(entries) {
  const used = entries.map((entry) => picturesOf(entry.file));
  return {
    count: Math.max(0, MAX_PICTURES - sumBy(used, (pictures) => pictures.count)),
    bytes: Math.max(0, MAX_PICTURE_BYTES - sumBy(used, (pictures) => pictures.bytes)),
  };
}

// The room to read a listed PDF again with, after a removal: { count, bytes } when it left picture pages
// out and could now take more than it was read with, else null.
export function refillRoom(entries, { id, file }) {
  if (!file.readPdf || !file.leftOut) return null;
  const others = entries.filter((entry) => entry.id !== id);
  const room = pictureRoom(others);
  const used = picturesOf(file);
  // Its pictures also have to fit next to the other files and its own text.
  const spare = MAX_SOURCES_BYTES - totalBytes(others.map((entry) => entry.file)) - (file.size - used.bytes);
  const bytes = Math.min(room.bytes, Math.max(0, spare));
  const grew = room.count > file.room.count || bytes > file.room.bytes;
  return grew && room.count > used.count && bytes > used.bytes ? { count: room.count, bytes } : null;
}

// The neutral lines under the list about PDFs the browser read: picture pages there was no room for,
// and a reviewer that costs more of the day's limit. `count` is the number of questions picked.
export function readNotes(entries, count = DEFAULT_QUESTION_COUNT) {
  const read = entries.map((entry) => entry.file).filter((file) => file.readPdf);
  const notes = read
    .filter((file) => file.leftOut > 0)
    .map((file) => `We'll read the pictures on ${file.pictures.length} of ${file.pictures.length + file.leftOut} picture pages in ${file.name}. The rest is read as text only.`);
  const picturePages = sumBy(read, (file) => file.pictures.length);
  if (picturePages > HEAVY_PICTURE_PAGES) {
    const weight = (QUESTION_WEIGHTS[count] ?? 1) + 1;
    notes.push(`This has ${picturePages} picture pages, so it counts as ${weight} reviewers today.`);
  }
  return notes;
}

// The stored files (from a place's listing) a reviewer can use.
export const usableSources = (files) => files.filter((file) => SOURCE_EXTS.includes(file.ext));

// Whether a stored file can still be ticked next to the ones already picked.
export const canPickStored = (picked, file) => roomProblem(picked.length, totalBytes(picked), file.size) === "";

// "3 files · 14.2 MB of 80 MB".
export const sourceCounter = (items) => `${filesText(items.length)} · ${formatSize(totalBytes(items))} of ${formatSize(MAX_SOURCES_BYTES)}`;

// The message that blocks Create, or "" when a reviewer can be made. `limits` is what the list
// answered: { dailyLimit, usedToday, enabled }.
export function limitMessage(limits) {
  if (!limits) return "";
  if (limits.enabled === false) return "Reviewers aren't set up on this server yet.";
  if (limits.usedToday >= limits.dailyLimit) {
    return "You've reached today's limit for making reviewers. You can make more tomorrow.";
  }
  return "";
}

// The text part of a read PDF: its pages with a form feed between them, so one inside a page's own text
// must go. Its size is the text's share of the entry's `size`.
export const pageTextBlob = (pageTexts) =>
  new Blob([pageTexts.map((text) => text.replaceAll(PAGE_BREAK, " ")).join(PAGE_BREAK)], { type: "text/plain" });

// An upload with a read PDF in it: `sources` names every source in order and says which parts are
// whose. The plain files stay in `files`, a read PDF sends `pdfText` and one `pdfPages` per picture.
function appendWithReadPdfs(form, files) {
  const sources = files.map((file) => {
    if (!file.readPdf) return { kind: "file" };
    return {
      kind: "readPdf",
      name: file.name.slice(0, MAX_MANIFEST_NAME_CHARS),
      pages: Math.min(file.pages, MAX_MANIFEST_PAGES),
      picturePages: file.pictures.map((picture) => picture.page),
      truncated: file.truncated,
    };
  });
  form.append("sources", JSON.stringify(sources));
  files.forEach((file) => {
    if (!file.readPdf) return form.append("files", file);
    form.append("pdfText", pageTextBlob(file.pageTexts), `${file.name.slice(0, MAX_MANIFEST_NAME_CHARS)}.txt`);
    file.pictures.forEach(({ page, blob }) => form.append("pdfPages", blob, `p${page}.jpg`));
  });
}

// What is sent. `kind` is the active source: "upload" sends `files` (File objects and read PDFs),
// "stored" sends `fileIds` as one comma-separated field. Never both. Plain files alone go as repeated
// `files` fields with no manifest.
export function reviewerPayload({ kind, files = [], fileIds = [], title, subject, count, questionType = DEFAULT_QUESTION_TYPE }) {
  const form = new FormData();
  form.append("title", title.trim());
  if (subject) form.append("subject", subject);
  form.append("questionCount", String(count));
  form.append("questionType", questionType);
  if (kind === "stored") form.append("fileIds", fileIds.join(","));
  else if (files.some((file) => file.readPdf)) appendWithReadPdfs(form, files);
  else files.forEach((file) => form.append("files", file));
  return form;
}
