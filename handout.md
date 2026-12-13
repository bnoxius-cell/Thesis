# Session handout

Read this, then `roadmap.md` (ordered open work) and `next-prompt.md` (only if it exists). Subagents skip all three unless told. Rewrite this file, don't append; 60 lines at most. History: `.claude/docs/archive/` (2026-11-13, 2026-11-14, 2026-12-13).

## State (2026-12-13, end of day)
- `production` = `main` = d755db7: browser PDF reading (plan 48), its two edge bugs, subject-page reviewer list styles, legal 2026-12-13. 2895 server tests passed on 9ab1fa1; the styles fix after it was build-checked only.
- Not confirmed: the Render and Vercel deploys, a browser look at the style fix, real Gemini on a large upload (owner's 4 files, 230 pages showed "Making it"), a real phone.
- Re-defense is January 2027.

## Chats and sharing (plan 49, owner 2026-12-13 "do it all")
- Merged, not on `production`: A1 (Groups tab is now Chats), A2 (+ picker), A3 (`#` search; tester passed twice).
- B1 (server card registry in `server/utils/chatCards/`) merged, 2900 tests pass.
- B2, B3 (exam and event cards) and C1 (counts, Shared list, server; reviewed) merged; 2922 server tests pass.
- Next: C2 (frames F49-3, F49-4 drawn), then the Release 1 gate (What's new note, owner pushes). Owner answers are at the end of plan section 6 (polls show who voted).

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
