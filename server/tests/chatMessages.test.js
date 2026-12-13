import { describe, expect, it } from 'vitest';
import { mergeIncoming } from '../../client/src/features/people/chatMessages.js';

const card = { _id: 'a1', type: 'task', addedByMe: false, added: { count: 0, of: 3 } };
const change = { _id: 'a1', deleted: false, live: { added: { count: 2, of: 3 } } };

describe('mergeIncoming live state', () => {
    it('copies a change\'s live state onto its message and keeps the rest', () => {
        const [merged] = mergeIncoming([card], { changes: [change] }, { fresh: true });
        expect(merged).toEqual({ ...card, added: { count: 2, of: 3 } });
    });

    it('gives the same answer when the overlap repeats a change', () => {
        const once = mergeIncoming([card], { changes: [change] }, { fresh: true });
        expect(mergeIncoming(once, { changes: [change] }, { fresh: true })).toEqual(once);
    });

    it('ignores a message it does not hold, and leaves a removed one removed', () => {
        const removed = { _id: 'a1', type: 'deleted', deleted: true };
        expect(mergeIncoming([removed], { changes: [change, { ...change, _id: 'zz' }] }, { fresh: true })).toEqual([removed]);
    });
});
