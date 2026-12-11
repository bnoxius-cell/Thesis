// The class session's moving parts with the browser and the server faked (plan 47, C1 and C2): the readings
// queue, closing a session, and the recorder's pause, resume, away limit, stop and video failures.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishSession, sendSamples } from '@/shared/api/classes.js';
import { stopCamera } from '@/features/facecheck/engine/camera.js';
import { forgetRecorded } from '@/features/teaching/session/recordedHere.js';
import { takeSample } from '@/features/teaching/session/takeSample.js';
import {
    addChunk, addPending, deleteVideo, dropPending, endRecording, storageRoom,
} from '@/features/teaching/session/videoStore.js';
import { createSampleQueue } from '@/features/teaching/session/sampleQueue.js';
import { closeSession, onSessionClosed } from '@/features/teaching/session/closeSession.js';
import { createSessionRecorder } from '@/features/teaching/session/sessionRecorder.js';
import { SESSION_FAILURES, nothingReadMessage } from '@/features/teaching/session/sessionCopy.js';
import { AWAY_MINUTES, MAX_BATCH } from '@/features/teaching/session/sessionRules.js';

vi.mock('@/shared/api/classes.js', () => ({ finishSession: vi.fn(), sendSamples: vi.fn() }));
vi.mock('@/features/facecheck/engine/camera.js', () => ({ stopCamera: vi.fn(), detachCamera: vi.fn() }));
vi.mock('@/features/teaching/session/recordedHere.js', () => ({ forgetRecorded: vi.fn() }));
vi.mock('@/features/teaching/session/takeSample.js', () => ({ takeSample: vi.fn() }));
vi.mock('@/features/teaching/session/videoStore.js', () => ({
    addChunk: vi.fn(), addPending: vi.fn(), deleteVideo: vi.fn(), dropPending: vi.fn(), endRecording: vi.fn(),
    storageRoom: vi.fn(),
}));

const sample = (t) => ({ t, relaxed: 1, neutral: 0, tense: 0, unsure: 0, smiling: 0 });
// sendSamples' answer when the server stored everything up to `lastT`.
const stored = (lastT) => ({ data: { lastT }, status: 200 });

beforeEach(() => {
    vi.resetAllMocks();
    addPending.mockResolvedValue();
    dropPending.mockResolvedValue();
    deleteVideo.mockResolvedValue();
    endRecording.mockResolvedValue();
    addChunk.mockResolvedValue();
    storageRoom.mockResolvedValue({ free: null, persisted: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('sample queue', () => {
    const queueOf = (count) => {
        const queue = createSampleQueue({ classId: 'c', sessionId: 's' });
        for (let i = 0; i < count; i += 1) queue.add(sample(i * 15));
        return queue;
    };

    it('keeps each reading on the device and sends them in batches', async () => {
        const queue = queueOf(MAX_BATCH + 1);
        sendSamples.mockImplementation(async (classId, sessionId, batch) => stored(batch.at(-1).t));
        expect(addPending).toHaveBeenCalledTimes(MAX_BATCH + 1);
        expect(await queue.flush()).toBe('sent');
        expect(sendSamples.mock.calls.map(([, , batch]) => batch.length)).toEqual([MAX_BATCH, 1]);
        expect(dropPending).toHaveBeenLastCalledWith('s', MAX_BATCH * 15);
        expect(await queue.flush()).toBe('sent');
        expect(sendSamples).toHaveBeenCalledTimes(2);
    });

    it('sends a batch once more when another got in first', async () => {
        const queue = queueOf(2);
        sendSamples.mockResolvedValueOnce({ code: 'retry', status: 409 }).mockResolvedValueOnce(stored(15));
        expect(await queue.flush()).toBe('sent');
        expect(sendSamples).toHaveBeenCalledTimes(2);
    });

    it('keeps readings the server did not store for the next try', async () => {
        const queue = queueOf(2);
        sendSamples.mockResolvedValueOnce({ error: 'offline', status: 0 });
        expect(await queue.flush()).toBe('failed');
        sendSamples.mockResolvedValueOnce(stored(0));
        expect(await queue.flush()).toBe('failed');
        sendSamples.mockResolvedValueOnce(stored(15));
        expect(await queue.flush()).toBe('sent');
        expect(sendSamples.mock.calls[2][2].map(({ t }) => t)).toEqual([0, 15]);
    });

    it('says when the session ended or is gone', async () => {
        sendSamples.mockResolvedValueOnce({ code: 'session_ended', status: 409 });
        expect(await queueOf(1).flush()).toBe('ended');
        sendSamples.mockResolvedValueOnce({ status: 404 });
        expect(await queueOf(1).flush()).toBe('gone');
    });

    it('shares a flush on its way, and drain sends what came after it', async () => {
        const queue = queueOf(1);
        let answer;
        sendSamples.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
        const first = queue.flush();
        expect(queue.flush()).toBe(first);
        queue.add(sample(15));
        const drained = queue.drain();
        answer(stored(0));
        sendSamples.mockResolvedValueOnce(stored(15));
        expect(await drained).toBe('sent');
        expect(sendSamples.mock.calls.map(([, , batch]) => batch.map(({ t }) => t))).toEqual([[0], [15]]);
    });
});

describe('closing a session', () => {
    const queue = (answer) => ({ drain: vi.fn().mockResolvedValue(answer) });
    const close = (answer, seconds) => closeSession({ classId: 'c', sessionId: 's', queue: queue(answer), seconds });

    it('tells listeners once a session has ended, not when it failed', async () => {
        const listener = vi.fn();
        const stop = onSessionClosed(listener);
        await close('failed');
        expect(listener).not.toHaveBeenCalled();
        await close('gone');
        expect(listener).toHaveBeenCalledTimes(1);
        stop();
        await close('gone');
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('changes nothing when the last readings could not be sent', async () => {
        expect(await close('failed')).toBe('failed');
        expect(finishSession).not.toHaveBeenCalled();
        expect(endRecording).not.toHaveBeenCalled();
    });

    it('keeps the video when the session is gone', async () => {
        expect(await close('gone', 90)).toBe('gone');
        expect(finishSession).not.toHaveBeenCalled();
        finishSession.mockResolvedValueOnce({ status: 404 });
        expect(await close('sent')).toBe('gone');
        expect(endRecording.mock.calls).toEqual([['s', { seconds: 90 }], ['s', { seconds: 0 }]]);
        expect(deleteVideo).not.toHaveBeenCalled();
    });

    it('fails when the server could not be reached', async () => {
        finishSession.mockResolvedValueOnce({ error: 'offline', status: 0 });
        expect(await close('sent')).toBe('failed');
        expect(endRecording).not.toHaveBeenCalled();
    });

    it('drops the video when nothing was read', async () => {
        finishSession.mockResolvedValueOnce({ data: { deleted: true }, status: 200 });
        expect(await close('sent', 600)).toBe('deleted');
        expect(deleteVideo).toHaveBeenCalledWith('s');
        expect(forgetRecorded).toHaveBeenCalledWith('s');
    });

    it('stores the video length, or the session time when it is unknown', async () => {
        finishSession.mockResolvedValue({ data: { session: { seconds: 300 } }, status: 200 });
        expect(await close('sent', 120)).toBe('saved');
        expect(await close('sent')).toBe('saved');
        expect(endRecording.mock.calls).toEqual([['s', { seconds: 120 }], ['s', { seconds: 300 }]]);
    });

    it('tells the teacher plainly when a long recording kept nothing', () => {
        expect(nothingReadMessage(61)).toBe('No faces could be read in this recording, so no report or video was kept.');
        expect(nothingReadMessage(60)).toBeUndefined();
        expect(nothingReadMessage(undefined)).toBeUndefined();
        expect(SESSION_FAILURES.nothingRead[1]).toBeTruthy();
    });
});

// A page whose visibility a test can change.
function fakePage() {
    const listeners = new EventTarget();
    const page = {
        hidden: false,
        addEventListener: (...args) => listeners.addEventListener(...args),
        removeEventListener: (...args) => listeners.removeEventListener(...args),
        show(hidden) {
            page.hidden = hidden;
            listeners.dispatchEvent(new Event('visibilitychange'));
        },
    };
    return page;
}

// MediaRecorder as far as the video writer uses it; `latest` is the last one made.
class FakeMediaRecorder extends EventTarget {
    static latest = null;

    constructor() {
        super();
        this.state = 'inactive';
        FakeMediaRecorder.latest = this;
    }

    start() { this.state = 'recording'; }

    pause() { this.state = 'paused'; }

    resume() { this.state = 'recording'; }

    stop() {
        this.state = 'inactive';
        queueMicrotask(() => this.dispatchEvent(new Event('stop')));
    }

    piece() { this.ondataavailable({ data: new Blob(['frame']) }); }
}

describe('session recorder', () => {
    let page;
    let track;
    let onChange;
    let onStop;
    let queue;

    const changes = (key) => onChange.mock.calls.map(([change]) => change).filter((change) => key in change);
    const lastSeconds = () => changes('seconds').at(-1)?.seconds;

    function startRecorder({ mimeType = 'video/webm' } = {}) {
        const stream = { getVideoTracks: () => [track] };
        const recorder = createSessionRecorder({
            stream, video: { play: () => Promise.resolve() }, sessionId: 's', mimeType, queue, engine: {}, onChange, onStop,
        });
        recorder.start();
        return recorder;
    }

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
        page = fakePage();
        track = Object.assign(new EventTarget(), { readyState: 'live' });
        onChange = vi.fn();
        onStop = vi.fn();
        queue = { add: vi.fn(), flush: vi.fn().mockResolvedValue('sent') };
        takeSample.mockImplementation(async ({ t }) => sample(t));
        vi.stubGlobal('document', page);
        vi.stubGlobal('window', new EventTarget());
        vi.stubGlobal('navigator', {});
        vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('takes readings and counts recorded time', async () => {
        startRecorder();
        await vi.advanceTimersByTimeAsync(31_000);
        expect(lastSeconds()).toBe(31);
        expect(queue.add.mock.calls.map(([counts]) => counts.t)).toEqual([0, 15, 30]);
    });

    it('pauses off screen, leaving that time out, and resumes on return', async () => {
        startRecorder();
        await vi.advanceTimersByTimeAsync(10_000);
        page.show(true);
        expect(changes('step').at(-1)).toEqual({ step: 'paused' });
        expect(FakeMediaRecorder.latest.state).toBe('paused');
        expect(queue.flush).toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(lastSeconds()).toBe(10);
        const readings = queue.add.mock.calls.length;
        page.show(false);
        expect(changes('step').at(-1)).toEqual({ step: 'recording' });
        expect(FakeMediaRecorder.latest.state).toBe('recording');
        await vi.advanceTimersByTimeAsync(5_000);
        expect(lastSeconds()).toBe(15);
        expect(queue.add.mock.calls.length).toBeGreaterThan(readings);
        expect(onStop).not.toHaveBeenCalled();
    });

    it('stops as away after enough time off screen', async () => {
        startRecorder();
        page.show(true);
        await vi.advanceTimersByTimeAsync(AWAY_MINUTES * 60_000 - 1);
        expect(onStop).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(onStop).toHaveBeenCalledWith('away');
    });

    it('stops as away on return when a slowed timer has not fired yet', () => {
        startRecorder();
        page.show(true);
        // The clock moves on without the timer running, as in a throttled or sleeping tab.
        vi.setSystemTime(Date.now() + AWAY_MINUTES * 60_000);
        page.show(false);
        expect(onStop).toHaveBeenCalledWith('away');
        expect(changes('step').at(-1)).toEqual({ step: 'paused' });
    });

    it('stops as away when the camera is gone on return', () => {
        startRecorder();
        page.show(true);
        track.readyState = 'ended';
        page.show(false);
        expect(onStop).toHaveBeenCalledWith('away');
    });

    it('stops once: camera off, video finished, no more readings', async () => {
        const recorder = startRecorder();
        await vi.advanceTimersByTimeAsync(20_000);
        const stopping = recorder.stop();
        expect(recorder.stop()).toBe(stopping);
        expect(stopCamera).toHaveBeenCalledTimes(1);
        expect(FakeMediaRecorder.latest.state).toBe('inactive');
        expect(await stopping).toEqual({ videoSeconds: 20, seconds: 20 });
        const readings = queue.add.mock.calls.length;
        await vi.advanceTimersByTimeAsync(AWAY_MINUTES * 60_000);
        page.show(true);
        page.show(false);
        expect(queue.add).toHaveBeenCalledTimes(readings);
        expect(onStop).not.toHaveBeenCalled();
    });

    it('stops the video on a failed write, notes it and keeps the length it reached', async () => {
        const recorder = startRecorder();
        await vi.advanceTimersByTimeAsync(10_000);
        addChunk.mockRejectedValueOnce(new Error('QuotaExceededError'));
        // The second piece is queued behind the first before that one fails.
        FakeMediaRecorder.latest.piece();
        FakeMediaRecorder.latest.piece();
        await vi.advanceTimersByTimeAsync(0);
        expect(addChunk).toHaveBeenCalledTimes(1);
        expect(FakeMediaRecorder.latest.state).toBe('inactive');
        const notes = changes('videoNote');
        expect(notes).toHaveLength(1);
        expect(notes[0].videoNote.stoppedAt).toBeInstanceOf(Date);
        // The readings go on without the video.
        await vi.advanceTimersByTimeAsync(20_000);
        FakeMediaRecorder.latest.piece();
        await vi.advanceTimersByTimeAsync(0);
        expect(addChunk).toHaveBeenCalledTimes(1);
        expect(await recorder.stop()).toEqual({ videoSeconds: 10, seconds: 30 });
    });

    it('stops the video when the device runs low on room', async () => {
        storageRoom.mockResolvedValue({ free: 1024, persisted: false });
        const recorder = startRecorder();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(FakeMediaRecorder.latest.state).toBe('inactive');
        expect(changes('videoNote')).toHaveLength(1);
        expect(await recorder.stop()).toEqual({ videoSeconds: 60, seconds: 60 });
    });
});
