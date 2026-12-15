import { test, expect } from 'vitest';
import { createProfiles, updateProfile } from '@/features/facecheck/testProfileHistory.js';
import { compareWithBaseline, compareToUsual, summarize } from '@/features/facecheck/engine/faceSignal.js';

test('each account starts with independent consent and retains the full camera measurement', () => {
    const samples = Array.from({ length: 200 }, (_, i) => ({
        at: i * 100, luma: 140, face: { expressions: { neutral: 1 }, eyeOpenness: 0.3 },
    }));
    const { reading } = summarize(samples, 20000);
    expect(reading).toMatchObject({ quality: 1, blinkPerMin: 0, modelVersion: expect.any(String) });
    let state = createProfiles();
    for (let i = 0; i < 12; i++) {
        expect(state.index).toBe(i);
        expect(state.accounts[i]).toEqual({ consent: false, readings: [] });
        state = updateProfile(state, { type: 'consent' });
        state = updateProfile(state, { type: 'next', reading, time: i });
    }
    expect(state.index).toBe(0);
    state.accounts.forEach((account, i) => {
        expect(account.readings).toEqual([{ ...reading, createdAt: i }]);
    });
});

test('only two completed checks count and only the selected history can be deleted', () => {
    let state = createProfiles();
    state = updateProfile(state, { type: 'consent' });
    for (const tension of [20, 80, 99]) {
        state = updateProfile(state, { type: 'save', reading: { tension }, time: tension });
    }
    const pair = state.accounts[0].readings;
    expect(pair.map(item => item.tension)).toEqual([20, 80]);
    expect(compareWithBaseline(pair[1], pair[0].tension).kind).toBe('more-tense');
    expect(compareWithBaseline(pair[0], pair[1].tension).kind).toBe('more-relaxed');
    expect(compareWithBaseline(pair[0], 30).kind).toBe('usual');
    expect(compareToUsual(pair[1], [pair[0]]).kind).toBe('learning');
    state = updateProfile(state, { type: 'delete' });
    expect(state.accounts[0].readings).toEqual([pair[0]]);
    state = updateProfile(state, { type: 'next', reading: null });
    expect(state.accounts[1].readings).toEqual([]);
    expect(state.accounts[0].readings).toEqual([pair[0]]);
    expect(createProfiles().accounts[0].readings).toEqual([]);
});

test('previous wraps, preserves a completed reading and allows a retake without changing neighbors', () => {
    let state = createProfiles();
    state = updateProfile(state, { type: 'consent' });
    state = updateProfile(state, { type: 'previous', reading: { tension: 23 }, time: 1 });
    expect(state.index).toBe(11);
    expect(state.accounts[11].readings).toEqual([]);
    state = updateProfile(state, { type: 'next' });
    state = updateProfile(state, { type: 'next', reading: { tension: 41 }, time: 2 });
    state = updateProfile(state, { type: 'previous' });
    expect(state.index).toBe(0);
    expect(state.review).toBe(true);
    state = updateProfile(state, { type: 'delete' });
    expect(state.review).toBe(false);
    state = updateProfile(state, { type: 'next', reading: { tension: 18 }, time: 3 });
    expect(state.accounts[0].readings.map(r => r.tension)).toEqual([23, 18]);
    expect(state.accounts[1].readings).toEqual([]);
});
