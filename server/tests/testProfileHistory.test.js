import { test, expect } from 'vitest';
import { createProfiles, advanceProfile, comparePair, readSnapshot } from '@/features/facecheck/testProfileHistory.js';


test('a full rotation preserves one independent score per account', () => {
    let session = createProfiles();
    for (let i = 0; i < 12; i++) {
        expect(session.index).toBe(i);
        expect(session.histories[i]).toEqual([]);
        session = advanceProfile(session, { tension: i, quality: 1 }, true);
    }
    expect(session.index).toBe(0);
    session.histories.forEach((history, i) => expect(history).toEqual([{ tension: i }]));
    expect(createProfiles().histories.every(history => !history.length)).toBe(true);
});

test('a single picture produces a score and unusable photos give no score', async () => {
    const detect = async () => ({ expressions: { sad: 0.5, neutral: 0.5 } });
    expect(await readSnapshot({}, detect, () => 120)).toEqual({ reading: { tension: 40 } });
    expect(await readSnapshot({}, detect, () => 0)).toEqual({ failure: 'too-dark' });
    expect(await readSnapshot({}, async () => null, () => 120)).toEqual({ failure: 'no-face' });
});

test('all 12 accounts compare against their own first picture and reject a third', () => {
    let session = createProfiles();
    for (let i = 0; i < 12; i++) session = advanceProfile(session, { tension: i }, true);
    for (let i = 0; i < 12; i++) session = advanceProfile(session, { tension: i + 20 }, true);
    for (let i = 0; i < 12; i++) session = advanceProfile(session, { tension: 99 }, true);
    session.histories.forEach((pair, i) => {
        expect(pair).toEqual([{ tension: i }, { tension: i + 20 }]);
        expect(comparePair(...pair)).toBe('More tense');
        expect(comparePair(pair[1], pair[0])).toBe('More relaxed');
    });
});

test('a cancelled second picture keeps the first score', () => {
    const first = advanceProfile(createProfiles(), { tension: 0 }, false);
    expect(first.index).toBe(0);
    expect(advanceProfile(first, null, true).histories[0]).toEqual([{ tension: 0 }]);
    expect(comparePair(first.histories[0][0], { tension: 10 })).toBe('About the same');
});
