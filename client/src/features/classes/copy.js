// Every word of the student's class pages (plan 44; frames on Figma page "Class scans (44)"). Each claim has to
// stay true to the code: enrolling sends face numbers only, never a picture, and withdrawing deletes what
// section 4 of the plan lists. A reading is "an estimate from facial expression". Pure, so the server's tests
// can import it (relative import for the same reason).
import { dayOf } from "../../shared/lib/dates.js";

// The consent text for enrolling and for each class's opt-in. Keep the version equal to the server's
// CLASS_SCAN_CONSENT_VERSION (a test checks it) and bump both when that text changes.
export const CLASS_SCAN_CONSENT_VERSION = "2026-12-11";

export const CONSENT_TITLE = "Let teachers include you in class scans";
export const CONSENT_POINTS = [
  "Your camera takes three frames. Only numbers describing your face are saved, encrypted. No picture of you is saved here.",
  "Teachers of classes you choose can match your face in a class photo and see your name with an estimate of how tense it looked. StressCare admins can see those results and photos too, and each time they're opened it is logged. The photo is kept for 30 days.",
  "Saying no changes nothing: not your grades, not your account.",
  "You can turn this off any time. That deletes your face numbers, your results and every saved photo that shows you clearly.",
];
export const ADULT_TICK = "I'm 18 or older";
export const AGREE_TICK =
  "I agree that teachers of classes I choose can match my face in class photos and see an estimate of how tense it looked, and that StressCare admins can see those results and photos";

export const CAPTURE_TITLE = "Look at the camera";
// While the camera screen is up, before a frame has been read.
export const CAPTURE_STEPS = {
  loading: "Loading the face tools. About 7 MB the first time; your browser keeps them.",
  starting: "Asking for your camera. Allow it to continue.",
  capturing: "Look straight at the camera.",
  saving: "Saving your face numbers.",
};
// What the last frame said (captureEnrolment's `hint`).
export const CAPTURE_HINTS = {
  ok: "Hold still for a moment.",
  "too-dark": "A bit dark. Face a window or lamp.",
  "no-face": "We can't see your face. Sit so it fills the oval.",
  "many-faces": "More than one face. Keep only yours in view.",
  "too-far": "Move a little closer.",
};

// Why enrolment stopped: [title, body]. `server` takes the server's own message as the body.
const COULD_NOT_START = ["The camera step couldn't start", "Check your connection and try again."];
export const ENROL_FAILURES = {
  "too-dark": ["It was too dark", "Face a window or turn on a lamp so your face is lit evenly, then try again."],
  "no-face": ["We couldn't see your face", "Sit so your whole face is in the oval, look at the camera and try again."],
  "many-faces": ["More than one face", "Keep only your own face in view, then try again."],
  "too-far": ["Your face was too small", "Move closer so your face fills the oval, then try again."],
  "too-still": ["The frames were too alike", "Move your head a little between them, then try again."],
  denied: ["We couldn't use your camera", "Your browser blocked it for this site. Allow the camera in the address bar, then try again."],
  "no-camera": ["No camera we can use", "Setting this up needs a camera. Try again on a phone or laptop that has one."],
  "camera-busy": ["Your camera is busy", "Another app or tab may be using it. Close that one, then try again."],
  "camera-failed": COULD_NOT_START,
  "load-failed": COULD_NOT_START,
  "capture-failed": COULD_NOT_START,
  interrupted: ["The camera was stopped", "It turns off when you switch tabs or apps. Try again when you're ready."],
  server: ["Your face wasn't saved"],
};

export const DONE_TITLE = "You're set up";
export const DONE_TEXT =
  "Your face numbers are saved. No picture of you was saved. You're only included in a class's scans after you turn them on in that class.";

export const CODE_PLACEHOLDER = "6-character code from your teacher";
export const OPT_IN_TITLE = "Include me in this class's scans";
export const optInText = (teacherName) =>
  `${teacherName || "Your teacher"} can match your face in class photos and see your name with an estimate of how tense it looked. StressCare admins can see it too.`;
export const RESULTS_NOTE = "An estimate from facial expression. Not a stress level or a diagnosis.";

// "Dec 11 · a photo with you in it is kept until Jan 10"
export const resultMeta = ({ date, photoKeptUntil }) =>
  [dayOf(date), photoKeptUntil && `a photo with you in it is kept until ${dayOf(photoKeptUntil)}`].filter(Boolean).join(" · ");

// What each way out deletes, said before it happens.
export const OPT_OUT_EFFECT =
  "Your results in this class are deleted, and so is every saved class scan photo of this class that shows you clearly. This can't be undone.";
export const LEAVE_EFFECT =
  "Any results you have in this class are deleted, and so is every saved class scan photo of this class that shows you clearly. Class mood photos aren't linked to you, so they stay until they're deleted after 30 days or sooner. This can't be undone. You can join again with the code.";
export const UNENROL_EFFECT =
  "Your face numbers are deleted and you're taken out of every class's scans. Your results and every saved class scan photo that shows you clearly are deleted too. You stay in your classes. This can't be undone.";

// How many sessions the teacher recorded in this class ({ count, lastAt }); never what they showed.
export const sessionsNote = ({ count, lastAt }) =>
  `Your teacher recorded ${count === 1 ? "1 class session" : `${count} class sessions`} in this class, the last on ${dayOf(lastAt)}. The video stays on your teacher's device. StressCare keeps only counts of how faces looked, with no names.`;
