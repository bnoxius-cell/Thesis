import { deleteMoodPhotos, deleteScanPhotos, deleteSessionPhotos } from './classCascade.js';
import { endStale } from './classSessionEnd.js';
import { forgetOrphanReportNotices } from './sharedReports.js';

// Class scan, class mood and class session photos are kept PHOTO_DAYS (utils/classScan.js), then deleted;
// the scan with its results, the mood's totals and the session's counts stay. The same job ends class
// sessions left recording (plan 47) and clears teachers' notifications for face check reports that expired.
const INTERVAL_MS = 60 * 60 * 1000;

// Deletes every photo whose time is up. Answers how many went.
export const expireScanPhotos = (now = new Date()) => deleteScanPhotos({ photoExpiresAt: { $lte: now } }, now);
export const expireMoodPhotos = (now = new Date()) => deleteMoodPhotos({ photoExpiresAt: { $lte: now } }, now);
export const expireSessionPhotos = (now = new Date()) => deleteSessionPhotos({ photoExpiresAt: { $lte: now } }, now);

// Hourly. unref() so it never keeps a process alive.
export const startClassScanJob = () => setInterval(() => {
    expireScanPhotos().catch((error) => console.error('[class scans] photo expiry failed:', error.message));
    expireMoodPhotos().catch((error) => console.error('[class moods] photo expiry failed:', error.message));
    expireSessionPhotos().catch((error) => console.error('[class sessions] photo expiry failed:', error.message));
    endStale({}).catch((error) => console.error('[class sessions] ending stale sessions failed:', error.message));
    forgetOrphanReportNotices().catch((error) => console.error('[face reports] notification cleanup failed:', error.message));
}, INTERVAL_MS).unref();
