// Reads a picked PDF in the browser for New reviewer (plan 48): every page's text, and a JPEG of each page
// that is mostly pictures. pdf.js is loaded only here, so it stays out of the main bundle, and it reads the
// file in the ranges it asks for, so a big PDF is never held whole in memory. Browser only.
import { toJpeg } from "../files/shrinkPhoto.js";
import { imageAreas, isPicturePage, needsImageCheck, pageCharCount, pageText } from "./pdfPages.js";
import { pageTextBlob, passwordProblem } from "./reviewerForm.js";

// The server's MAX_READ_PAGES and MAX_SOURCE_CHARS.
const MAX_PAGES = 500;
const MAX_CHARS = 360_000;
// A bigger picture inside a PDF is skipped instead of crashing a phone's tab.
const MAX_IMAGE_PIXELS = 16_777_216;
// A picture page's JPEG. The server takes up to 1 MB and 1600 px a side, and at least 16 px.
const LONGEST_SIDE = 1400;
const SHORTEST_SIDE = 16;
const QUALITY = 0.75;
const LOW_QUALITY = 0.6;
const RETRY_ABOVE_BYTES = 900 * 1024;
const MAX_JPEG_BYTES = 1024 * 1024;

async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

// Hands pdf.js the byte ranges it asks for, sliced from the File. A read that fails would leave pdf.js
// waiting for ever, so it rejects `failed` instead.
function fileRanges(pdfjs, file) {
  let fail;
  const failed = new Promise((_, reject) => {
    fail = reject;
  });
  class FileRanges extends pdfjs.PDFDataRangeTransport {
    requestDataRange(begin, end) {
      file
        .slice(begin, end)
        .arrayBuffer()
        .then((buffer) => this.onDataRange(begin, new Uint8Array(buffer)), fail);
    }
  }
  return { range: new FileRanges(file.size, new Uint8Array(0)), failed };
}

// The page as a JPEG, or null when it can't be made small enough.
async function pagePicture(page, canvas) {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: LONGEST_SIDE / Math.max(width, height) });
  canvas.width = Math.max(SHORTEST_SIDE, Math.floor(viewport.width));
  canvas.height = Math.max(SHORTEST_SIDE, Math.floor(viewport.height));
  // pdf.js fills the page white first. "print" draws without waiting for animation frames, which stop
  // while the tab is in the background.
  await page.render({ canvasContext: canvas.getContext("2d"), viewport, intent: "print" }).promise;
  let blob = await toJpeg(canvas, QUALITY);
  if (blob && blob.size > RETRY_ABOVE_BYTES) blob = await toJpeg(canvas, LOW_QUALITY);
  return blob && blob.size <= MAX_JPEG_BYTES ? blob : null;
}

// Listing a page's images decodes them, so only a page with little text is looked at.
async function mostlyPictures(pdfjs, page, text) {
  const chars = pageCharCount(text);
  if (!needsImageCheck(chars)) return false;
  const { fnArray, argsArray } = await page.getOperatorList();
  return isPicturePage({ chars, areas: imageAreas(fnArray, argsArray, pdfjs.OPS, page.view) });
}

// The opened document as a New reviewer entry. `room` is what the reviewer can still take in picture
// pages ({ count, bytes }); the ones past it are counted in `leftOut` and go as text only.
async function readPages(pdfjs, doc, file, { room, signal, onProgress }) {
  const pages = Math.min(doc.numPages, MAX_PAGES);
  const canvas = document.createElement("canvas");
  const pageTexts = [];
  const pictures = [];
  let chars = 0;
  let bytesLeft = room.bytes;
  let leftOut = 0;
  let truncated = doc.numPages > pages;

  for (let number = 1; number <= pages; number += 1) {
    if (signal.aborted) return null;
    onProgress({ page: number, pages });
    const page = await doc.getPage(number);
    const text = pageText((await page.getTextContent()).items);
    const kept = text.slice(0, MAX_CHARS - chars);
    chars += kept.length;
    truncated ||= kept.length < text.length;
    pageTexts.push(kept);
    if (await mostlyPictures(pdfjs, page, text)) {
      const blob = pictures.length < room.count ? await pagePicture(page, canvas) : null;
      if (blob && blob.size <= bytesLeft) {
        pictures.push({ page: number, blob });
        bytesLeft -= blob.size;
      } else {
        leftOut += 1;
      }
    }
    page.cleanup();
  }
  canvas.width = 0; // iOS keeps a canvas's memory until it is emptied

  // Nothing at all to send (every picture too big to decode, say): let the server have the file.
  if (!pictures.length && !leftOut && !pageTexts.some((text) => text.trim())) return { fallback: true };

  const size = pictures.reduce((sum, picture) => sum + picture.blob.size, pageTextBlob(pageTexts).size);
  return {
    readPdf: true,
    name: file.name,
    size,
    originalSize: file.size,
    pages: doc.numPages,
    pageTexts,
    pictures,
    leftOut,
    truncated,
  };
}

// Answers the entry to list (see reviewerForm.sourceProblem), or { problem } for a PDF that needs a
// password, or { fallback: true } when this browser can't read it, or null once `signal` is aborted.
export default async function readPdf(file, { room, signal, onProgress }) {
  let loading;
  try {
    const pdfjs = await loadPdfjs();
    const { range, failed } = fileRanges(pdfjs, file);
    loading = pdfjs.getDocument({
      range,
      disableAutoFetch: true,
      disableStream: true,
      isEvalSupported: false,
      maxImageSize: MAX_IMAGE_PIXELS,
    });
    const read = loading.promise.then((doc) => readPages(pdfjs, doc, file, { room, signal, onProgress }));
    return await Promise.race([read, failed]);
  } catch (error) {
    if (error?.name === "PasswordException") return { problem: passwordProblem(file.name) };
    console.error("Reading the PDF in the browser failed", error);
    return { fallback: true };
  } finally {
    await loading?.destroy();
  }
}
