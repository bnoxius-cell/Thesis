// A coarse name for the device a session was recorded on, like "Chrome on Windows", so another device
// can say where the video is. Always fits the server's DEVICE_PATTERN. Pure.

// First match wins: most browsers also name the ones they're built on.
const BROWSERS = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|SamsungBrowser\//, "Browser"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Version\/.*Safari\//, "Safari"],
];
// An iPhone says "like Mac OS X" and Android says "Linux", so they come first. An iPad asking for the
// desktop site looks like a Mac.
const SYSTEMS = [
  [/iPhone|iPod/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/CrOS/, "ChromeOS"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "Mac"],
  [/Linux/, "Linux"],
];

const nameIn = (table, userAgent, otherwise) => table.find(([pattern]) => pattern.test(userAgent))?.[1] ?? otherwise;
const browserOf = (userAgent) => nameIn(BROWSERS, userAgent, "Browser");

export const deviceLabel = (userAgent) => `${browserOf(userAgent)} on ${nameIn(SYSTEMS, userAgent, "a device")}`;

export const isSafari = (userAgent) => browserOf(userAgent) === "Safari";
