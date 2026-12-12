// Who a student can reach when things feel like too much. Shown only in Me > Help and more,
// never on a check-in result.
//
// A detail starting with "[" is a PLACEHOLDER the owner still has to fill in. Do not invent numbers,
// offices or names. The concierge and hotline details are the ones in the thesis paper.
// The OLFU Guidance and Counseling Office's own contact was not found online.
export const PLACEHOLDER_PREFIX = "[";

export const HELP_CONTACTS = [
  { name: "OLFU Guidance and Counseling Office", detail: "[Contact details to be added]" },
  {
    name: "OLFU Online Concierge (Valenzuela Campus)",
    detail: "Zoom, Monday to Saturday, 8:00 AM to 4:00 PM. Meeting ID 949 7984 3076, no password.",
  },
  { name: "NCMH Crisis Hotline", detail: "Call 1553, open 24/7." },
];

export const isPlaceholder = (detail) => detail.trim().startsWith(PLACEHOLDER_PREFIX);
