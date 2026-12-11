import { Camera, CameraOff, RefreshCw, ScanFace, SunDim } from "lucide-react";

// Every way a face check can end without a reading, by the code useFaceCheck reports (plus "no-camera"
// from useHasCamera). None of them saves anything. The screen shows the icon, the title and the lead;
// `steps` is an optional numbered list; `retry` is the main button's label (none means the only way
// on is back out).
const COULD_NOT_START = {
  icon: RefreshCw,
  title: "The face check couldn't start",
  lead: "Something didn't load. Check your connection and try again, or skip it for now.",
  retry: "Try again",
};

export const FAILURES = Object.freeze({
  "no-camera": {
    icon: CameraOff,
    title: "Your device has no camera we can use",
    lead: "The face check needs a camera, and this browser couldn't find one. Everything else works as usual.",
  },
  denied: {
    icon: CameraOff,
    eyebrow: "Camera blocked",
    title: "We could not use your camera",
    lead: "Your browser has blocked the camera for this site. Nothing was recorded or saved. You can allow it and try again, or skip the face check.",
    steps: [
      "Tap the camera or lock icon in the address bar.",
      "Set Camera to Allow for this site.",
      "Come back here and try again.",
    ],
    retry: "Try again",
    skip: "Skip the face check",
  },
  "camera-busy": {
    icon: Camera,
    title: "Your camera is busy",
    lead: "Another app or browser tab may be using it. Close that one, then try again.",
    retry: "Try again",
  },
  "too-dark": {
    icon: SunDim,
    title: "It was too dark to read",
    lead: "Face a window or turn on a lamp so your face is lit evenly, then try again.",
    retry: "Try again",
  },
  "no-face": {
    icon: ScanFace,
    title: "We couldn't see your face",
    lead: "Sit so your whole face is in the oval, look at the screen and try again. Take off anything covering your face if you can.",
    retry: "Try again",
  },
  interrupted: {
    icon: RefreshCw,
    title: "The check was stopped",
    lead: "The camera turns off when you switch tabs or apps, so this one wasn't kept. Try again when you're ready.",
    retry: "Try again",
  },
  "camera-failed": COULD_NOT_START,
  "load-failed": COULD_NOT_START,
  "check-failed": COULD_NOT_START,
  "too-slow": {
    icon: RefreshCw,
    title: "This device was too slow",
    lead: "It couldn't read enough of the picture for a fair result. Close other tabs or apps and try again, or skip it for now.",
    retry: "Try again",
  },
});

// A code this file doesn't know still gets the plain "couldn't start" screen.
export const failureCopy = (code) => FAILURES[code] ?? COULD_NOT_START;
