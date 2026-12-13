// Only a one-off exam or event that hasn't gone by can be posted in a group, and only from the student's own
// timetable (the caller checks whose it is). `todayIso` is "YYYY-MM-DD".
export const isUpcomingOneOff = (entry, todayIso) => ["exam", "event"].includes(entry.kind) && entry.date >= todayIso;
