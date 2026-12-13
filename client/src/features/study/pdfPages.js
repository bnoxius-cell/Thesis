// Which pages of a PDF read in the browser are mostly pictures, so they are sent as JPEGs for the AI to
// read (plan 48). Pure, with pdf.js's operator codes passed in, so the server tests can load it.

// Under this many characters a page is a scan or a picture-only slide as soon as it paints any real image.
export const BARE_PAGE_CHARS = 40;
// Under this many, a page is a picture page when pictures also cover much of it. From this many up it is
// a text page, and its images are never looked at (listing a page's operators decodes them).
export const FEW_TEXT_CHARS = 200;
const BARE_PAGE_AREA = 0.1;
const CONTENT_AREA = 0.25;
// Images smaller than this are specks, and larger ones are page-size backgrounds that slide templates
// paint behind the text. Neither counts as content.
const MIN_CONTENT_AREA = 0.02;
const MAX_CONTENT_AREA = 0.9;

// A page's text from pdf.js's getTextContent items: a new line where a line ends, else a space.
export const pageText = (items) =>
  items.map((item) => (typeof item.str === "string" ? item.str + (item.hasEOL ? "\n" : " ") : "")).join("");

export const pageCharCount = (text) => text.replace(/\s+/g, " ").trim().length;

export const needsImageCheck = (chars) => chars < FEW_TEXT_CHARS;

// `chars` is pageCharCount of the page's text, `areas` is what imageAreas answered for it.
export function isPicturePage({ chars, areas }) {
  if (chars < BARE_PAGE_CHARS) return areas.some((area) => area >= BARE_PAGE_AREA);
  if (!needsImageCheck(chars)) return false;
  const content = areas
    .filter((area) => area >= MIN_CONTENT_AREA && area <= MAX_CONTENT_AREA)
    .reduce((sum, area) => sum + area, 0);
  return Math.min(content, 1) >= CONTENT_AREA;
}

const IDENTITY = [1, 0, 0, 1, 0, 0];

// The matrix that applies `next` first and then `current`, as a canvas transform() does.
const multiply = (current, next) => [
  current[0] * next[0] + current[2] * next[1],
  current[1] * next[0] + current[3] * next[1],
  current[0] * next[2] + current[2] * next[3],
  current[1] * next[2] + current[3] * next[3],
  current[0] * next[4] + current[2] * next[5] + current[4],
  current[1] * next[4] + current[3] * next[5] + current[5],
];

// How much of the page the unit square (what an image is painted on) covers through `matrix`: its
// bounding box, clipped to the page.
function coveredShare([a, b, c, d, e, f], [x0, y0, x1, y1]) {
  const xs = [e, a + e, c + e, a + c + e];
  const ys = [f, b + f, d + f, b + d + f];
  const width = Math.max(0, Math.min(x1, Math.max(...xs)) - Math.max(x0, Math.min(...xs)));
  const height = Math.max(0, Math.min(y1, Math.max(...ys)) - Math.max(y0, Math.min(...ys)));
  return (width * height) / ((x1 - x0) * (y1 - y0));
}

// The share of the page (0 to 1) each painted image covers. `fnArray` and `argsArray` are a page's
// operator list, `ops` is pdfjs.OPS and `view` is the page's box [x0, y0, x1, y1].
export function imageAreas(fnArray, argsArray, ops, view) {
  const areas = [];
  const saved = [];
  let matrix = IDENTITY;
  const single = new Set(
    [ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject].filter((op) => op !== undefined),
  );

  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (fn === ops.save) {
      saved.push(matrix);
    } else if (fn === ops.restore || fn === ops.paintFormXObjectEnd) {
      matrix = saved.pop() ?? IDENTITY;
    } else if (fn === ops.transform) {
      matrix = multiply(matrix, args);
    } else if (fn === ops.paintFormXObjectBegin) {
      saved.push(matrix);
      if (args?.[0]) matrix = multiply(matrix, args[0]);
    } else if (single.has(fn)) {
      areas.push(coveredShare(matrix, view));
    } else if (fn === ops.paintImageXObjectRepeat) {
      // pdf.js folds one image painted many times into [id, scaleX, scaleY, [x, y, x, y, ...]].
      const [, scaleX, scaleY, positions] = args;
      for (let p = 0; p < positions.length; p += 2) {
        areas.push(coveredShare(multiply(matrix, [scaleX, 0, 0, scaleY, positions[p], positions[p + 1]]), view));
      }
    }
  });
  return areas;
}
