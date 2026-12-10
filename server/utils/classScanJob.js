import { deleteScanPhotos } from './classCascade.js';

// Class scan photos are kept PHOTO_DAYS (utils/classScan.js), then deleted; the scan and its results stay.
const INTERVAL_MS = 60 * 60 * 1000;

// Deletes every photo whose time is up. Answers how many went.
export const expireScanPhotos = (now = new Date()) => deleteScanPhotos({ photoExpiresAt: { $lte: now } }, now);

// Hourly. unref() so it never keeps a process alive.
export const startClassScanJob = () => setInterval(() => {
    expireScanPhotos().catch((error) => console.error('[class scans] photo expiry failed:', error.message));
}, INTERVAL_MS).unref();
