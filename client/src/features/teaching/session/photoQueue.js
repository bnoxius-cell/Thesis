// A class session's photos on their way to the server (plan 51), oldest first and one at a time. A photo not
// sent yet lives only in this tab's memory.
import { sendSessionPhoto } from "../../../shared/api/classes.js";

// Answers that would be the same however often the photo is sent again.
const REFUSED = new Set([400, 413]);

// `onChange(change)` gets { photos: [{ t, counts, status: "sending" | "kept" | "failed" }] } (never the
// picture) and { notice } with the server's message about a photo or its picture that it didn't keep.
export function createPhotoQueue({ classId, sessionId, onChange }) {
  let photos = [];
  let sending = null;

  const publish = () => onChange({ photos: photos.map(({ counts, status }) => ({ t: counts.t, counts, status })) });
  const unsent = () => photos.find((photo) => photo.status !== "kept");

  const upload = ({ counts, image }) => {
    const form = new FormData();
    form.append("sample", JSON.stringify(counts));
    form.append("photo", image, "class-session.jpg");
    return sendSessionPhoto(classId, sessionId, form);
  };

  // "sent" (nothing is waiting), "failed" (try again later), "ended" (the session was closed) or "gone".
  // For the last two the unsent photos are dropped, as they can never be saved.
  async function send() {
    for (let photo = unsent(); photo; photo = unsent()) {
      let answer = await upload(photo);
      // Another photo got in first.
      if (answer.code === "retry") answer = await upload(photo);
      const { data, code, status, error } = answer;
      if (data || code === "photos_full") {
        photo.status = "kept";
        photo.image = null;
        if (data?.message) onChange({ notice: data.message });
      } else if (code === "session_ended" || status === 404) {
        photos = photos.filter((other) => other.status === "kept");
        publish();
        return status === 404 ? "gone" : "ended";
      } else if (REFUSED.has(status)) {
        photos = photos.filter((other) => other !== photo);
        onChange({ notice: error });
      } else {
        photo.status = "failed";
        publish();
        return "failed";
      }
      publish();
    }
    return "sent";
  }

  return {
    // Kept and waiting together: what counts toward MAX_PHOTOS.
    get count() {
      return photos.length;
    },
    get waiting() {
      return photos.filter((photo) => photo.status !== "kept").length;
    },
    add({ counts, image }) {
      photos.push({ counts, image, status: "sending" });
      publish();
    },
    // Sends what's waiting. A call while one is running shares it.
    flush() {
      sending ??= send().finally(() => {
        sending = null;
      });
      return sending;
    },
  };
}
