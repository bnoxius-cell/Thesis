# Session handout

Read this, then `roadmap.md` (ordered open work) and `next-prompt.md` (only if it exists). Subagents skip all three unless told. Rewrite this file, don't append; 60 lines at most. History: `.claude/docs/archive/` (2026-11-13, 2026-11-14, 2026-12-13).

## State (2026-12-13, end of day)
- `production` = 067a13b (2026-12-14): class session photos; before it, chats and sharing Release 1, on top of the 2026-12-13 PDF work. Deploys not confirmed.
- Not confirmed: the Render and Vercel deploys, a browser look at the style fix, real Gemini on a large upload (owner's 4 files, 230 pages showed "Making it"), a real phone.
- Re-defense is January 2027.

## Class session photos (plan 51, 2026-12-14)
- On `production` (067a13b, owner said ship 2026-12-14). No video: up to 3 photos at the teacher's interval (default 5 min), stored on the server 30 days; only faculty re-accept (`LEGAL_VERSION` unchanged on purpose).
- Tester passed with a fake camera. Owner should try a real phone's rear camera.
- Left: an expired photo shows View until the hourly job (answers 410); class scan and mood photos have the same before-the-job gap; "Stop camera" has no confirm.

## Chats and sharing (plan 49, owner 2026-12-13 "do it all")
- Release 1 (A1 to C2) is on `production`: Chats rename, + picker, `#` search, exam and event cards, counts, Shared tab, legal 2026-12-14, What's new note 2026-12-14.
- Next: D1 file shares (builder-opus + code-reviewer and security-review). 2927 server tests pass. Unsorted-query order matters: see the index comments in taskModel and scheduleModel. Owner answers are at the end of plan section 6 (polls show who voted).

## Thesis paper
- Newest: `Downloads/StressCare_ver7.docx` = ver6 (`TO_PRINT_StressCare_ver6.pdf`) plus section 4.4.1 (algorithm comparison), Tables 13-14, later tables now 15-23, four new references. Live Google Doc not updated.
- ver7 owed: page numbers for the new rows and everything after p78; a visual check of the new tables.
- Validity check owed: 3 people rate 30 weeks (`documents/school/thesis/f1/RATING.md`); then `f1.mjs rated.csv`, then `build_ver7.py`. F1 against the current rubric is not validity (Claude wrote the rubric).
- Panel may ask: processor demand beats the algorithm against the rubric; equal weights rank weeks almost the same; new references are older than the 2022-2026 rule.
- Pre/post data can't be paired (collected the same evening): see memory `prepost-data-problem` and `.claude/docs/thesis/review-2026-12-12.md`. Deviation form due about 12-18.
- Google Docs editing: use Find and replace (set inputs by JS for tabs); Delete may not remove an image (right-click > Delete); check every edit with a PDF export.

## Owner owes
- New `FACE_TEMPLATE_KEY` on both Render accounts (the old one appeared in a screenshot); `ADMIN_EMAILS` on live Render.
- Real camera and phone tries: face check, class mood photo, class session recorder.

## Open decisions
- Class scan consent says turning scans off deletes every photo showing you; mood photos aren't covered (fix bumps the consent version, so opt-ins redo).
- The paper still says the class mood photo is never saved.
- Guidance office contact and DPO line are placeholders.

## Small follow-ups (not in the roadmap)
- Reviewer uploads: refused uploads can hold sockets until the deadline; no total cap across `pdfText` parts; row X buttons look enabled but ignore presses while a PDF is re-read.
- Class mood: delete-photo-only button, student photo count, "photo until" line, guard against repeated Save in `useClassMood.js`.
