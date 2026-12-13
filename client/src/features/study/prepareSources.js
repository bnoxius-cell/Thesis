import { extensionOf } from "../files/fileRules.js";
import shrinkPhoto from "../files/shrinkPhoto.js";
import stripOfficeMedia from "../files/stripOfficeMedia.js";
import readPdf from "./readPdf.js";
import { pdfSizeProblem, pictureRoom, refillRoom, unreadPdfProblem } from "./reviewerForm.js";

// Makes each file picked for a reviewer as small as its text needs, one after another so only one is
// unpacked in memory at a time: Word and PowerPoint lose their pictures, big photos shrink, a PDF is
// read into its text and picture pages, anything else stays as it is. The list comes back in the same
// order, so the size checks that follow (takeSources) see what will really be sent. `entries` are the
// files already listed, which use up picture room. `onProgress` gets { page, pages } while a PDF is read
// and null after it. Answers { prepared, problems }; once `signal` is aborted the rest is skipped.
export default async function prepareSources(files, { entries, signal, onProgress }) {
  const prepared = [];
  const problems = [];
  for (const file of files) {
    if (signal.aborted) break;
    if (extensionOf(file.name) !== "pdf") {
      prepared.push(await shrinkPhoto(await stripOfficeMedia(file)));
      continue;
    }
    const tooBig = pdfSizeProblem(file.name, file.size);
    if (tooBig) {
      problems.push(tooBig);
      continue;
    }
    const room = pictureRoom([...entries, ...prepared.map((item) => ({ file: item }))]);
    const read = await readPdf(file, { room, signal, onProgress });
    onProgress(null);
    if (!read) break;
    if (read.problem) {
      problems.push(read.problem);
    } else if (read.fallback) {
      const unread = unreadPdfProblem(file);
      if (unread) problems.push(unread);
      else prepared.push(file);
    } else {
      prepared.push({ ...read, original: file, room });
    }
  }
  return { prepared, problems };
}

// After a removal, reads again the listed PDFs that can now take more picture pages (refillRoom), one
// after another from the top, so the first gets the freed room first. Answers the list with the same ids
// in the same order; a PDF that can't be read this time stays as it was.
export async function refillPictures(entries, { signal, onProgress }) {
  const list = [...entries];
  for (let i = 0; i < list.length && !signal.aborted; i += 1) {
    const room = refillRoom(list, list[i]);
    if (!room) continue;
    const { id, file } = list[i];
    const read = await readPdf(file.original, { room, signal, onProgress });
    onProgress(null);
    if (read?.readPdf) list[i] = { id, file: { ...read, original: file.original, room } };
  }
  return list;
}
