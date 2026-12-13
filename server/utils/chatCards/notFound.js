import { refusal } from '../httpErrors.js';

// For an item that isn't there or isn't the sender's to share.
export const notFound = (what) => refusal(`${what} not found`, 404);
