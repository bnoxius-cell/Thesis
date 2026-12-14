// Starts the API on port 5070 against a throwaway in-memory MongoDB, seeded with a realistic
// student and a brand-new one, so the UI can be checked without touching the real database.
//
//   node server/scripts/uiHarness.js
//   VITE_BACKEND_URL=http://localhost:5070 npx vite --port 5174 --strictPort   (in client/)
//
// With --fake-ai, reviewers are made by a fake Gemini that answers after 4 seconds, so "Making it" shows
// and a retry can finish. Without it there is no Gemini key and a retry answers 503.
//
// Accounts (password Password123): maria@student.fatima.edu.ph (full data),
// ana@student.fatima.edu.ph (empty), jose@student.fatima.edu.ph (a friend),
// admin@student.fatima.edu.ph (the only admin: opens /admin, which has seeded numbers to draw),
// teacher@student.fatima.edu.ph (faculty: teaches IT 301, with two students, three class moods and three
// class sessions).
// Never use port 5000: that is the real dev server.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { startFakeGemini } from '../tests/helpers/fakeGemini.js';
import { REVIEWER, TARGETED, isTargetedPrompt, transcriptionFor } from '../tests/helpers/reviewerAnswers.js';
import { makeJpeg } from '../tests/helpers/fileFixtures.js';

process.env.JWT_SECRET = 'ui-harness-secret';
process.env.CLIENT_URL = 'http://localhost:5174';
process.env.NODE_ENV = 'development';
process.env.FILES_DEV_MEMORY = 'true'; // files on, in memory, with the dev link route
process.env.ADMIN_EMAILS = 'admin@student.fatima.edu.ph';
delete process.env.GEMINI_API_KEY;

const PORT = 5070;
const base = `http://localhost:${PORT}`;

if (process.argv.includes('--fake-ai')) {
    const gemini = await startFakeGemini();
    process.env.GOOGLE_GEMINI_BASE_URL = gemini.url;
    process.env.GEMINI_API_KEY = 'harness';
    gemini.reply(({ prompt }) => ({ json: transcriptionFor(prompt) ?? (isTargetedPrompt(prompt) ? TARGETED : REVIEWER), delayMs: 4000 }));
}

const mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri());

const { default: app } = await import('../app.js');
const { default: userModel } = await import('../models/userModel.js');
const { default: reviewerModel } = await import('../models/reviewerModel.js');
const { default: flashcardModel } = await import('../models/flashcardModel.js');
const { default: notificationModel } = await import('../models/notificationModel.js');
const { LEGAL_VERSION } = await import('../utils/legal.js');
const { pledgeAccepted } = await import('../utils/honesty.js');
const { FACULTY_AGREEMENT_VERSION } = await import('../utils/facultyAccess.js');
const { MOOD_NOTICE_VERSION } = await import('../utils/classMood.js');

app.listen(PORT, () => console.log(`UI harness API on ${base}`));

const hash = await bcrypt.hash('Password123', 8);
const makeUser = (name, email, extra = {}) => userModel.create({
    name, email, password: hash, isAccountVerified: true, termsVersion: LEGAL_VERSION, termsAcceptedAt: new Date(),
    ...pledgeAccepted(), ...extra,
});

const maria = await makeUser('Maria Santos', 'maria@student.fatima.edu.ph', {
    studyHoursPerDay: 4, sleepHours: 7, usualSleepStart: '23:30', usualWakeTime: '06:30', travelMinutesPerDay: 60,
    lastPSSSubmission: new Date(Date.now() - 3 * 86400000), latestPSSScore: 22,
    lastWHOSubmission: new Date(Date.now() - 2 * 86400000), latestWHOScore: 48,
});
await makeUser('Ana Cruz', 'ana@student.fatima.edu.ph');
const jose = await makeUser('Jose Reyes', 'jose@student.fatima.edu.ph');
const lia = await makeUser('Lia Gomez', 'lia@student.fatima.edu.ph');
await makeUser('Admin Reyes', 'admin@student.fatima.edu.ph');
await makeUser('Teacher Dela Cruz', 'teacher@student.fatima.edu.ph', {
    isFaculty: true, facultyAgreementAt: new Date(), facultyAgreementVersion: FACULTY_AGREEMENT_VERSION,
});

const login = async (email) => {
    const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Password123' }),
    });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    // A FormData body goes as multipart; anything else as JSON.
    return async (path, method = 'GET', body) => {
        const form = body instanceof FormData;
        const r = await fetch(`${base}${path}`, {
            method,
            headers: form ? { cookie } : { 'content-type': 'application/json', cookie },
            body: form || !body ? body : JSON.stringify(body),
        });
        return r.json();
    };
};

const api = await login('maria@student.fatima.edu.ph');
const joseApi = await login('jose@student.fatima.edu.ph');
const liaApi = await login('lia@student.fatima.edu.ph');

const day = (offset) => {
    const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(12, 0, 0, 0);
    return d.toISOString().slice(0, 10);
};

// Subjects first, so tasks whose course text matches one are linked to it.
for (const name of ['Capstone Project', 'Information Assurance', 'Web Systems']) {
    await api('/api/subjects', 'POST', { name });
}

const { schedule } = await api('/api/schedules', 'POST', { title: 'My 1st Sem', theme: 'classic' });
const classes = [
    ['Capstone Project', [1, 3], '07:30', '09:00', 'Room 402'],
    ['Information Assurance', [2, 4], '09:30', '11:00', 'Room 305'],
    ['Systems Integration', [1, 3], '13:00', '14:30', 'Lab 2'],
    ['Web Systems', [2, 4], '13:00', '15:00', 'Lab 1', { meetingUrl: 'https://meet.google.com/abc-defg-hij', notes: 'Bring the lab manual.' }],
    ['Social Issues', [5], '08:00', '10:00', 'Room 210'],
    ['Network Admin', [5], '10:30', '12:00', 'Lab 3'],
];
for (const [title, days, startTime, endTime, location, extra] of classes) {
    await api(`/api/schedules/${schedule._id}/entries`, 'POST', { title, kind: 'class', days, startTime, endTime, location, ...extra });
}
await api(`/api/schedules/${schedule._id}/entries`, 'POST', { title: 'Midterm: Information Assurance', kind: 'exam', date: day(3), startTime: '09:30', endTime: '11:00', prepHours: 6 });
await api(`/api/schedules/${schedule._id}/entries`, 'POST', { title: 'Midterm: Web Systems', kind: 'exam', date: day(6), startTime: '13:00', endTime: '15:00', prepHours: 5 });
await api(`/api/schedules/${schedule._id}/entries`, 'POST', { title: 'Org meeting', kind: 'event', date: day(2), startTime: '16:00', endTime: '17:00' });

const tasks = [
    ['Chapter 3 draft', 'Capstone Project', day(2), 5, 4, 5, 'Methodology section, at least five sources.'],
    ['Risk assessment report', 'Information Assurance', day(3), 4, 4, 4],
    ['REST API activity', 'Web Systems', day(1), 3, 3, 3],
    ['Reflection essay', 'Social Issues', day(5), 2, 2, 2],
    ['Network diagram', 'Network Admin', day(-1), 2, 3, 3],
    ['Integration quiz review', 'Systems Integration', day(7), 3, 3, 4],
    ['Buy lab gown', undefined, day(4), 1],
];
for (const [title, course, dueDate, hours, difficulty, importance, description] of tasks) {
    await api('/api/tasks', 'POST', { title, course, dueDate, hours, difficulty, importance, description });
}

await api('/api/friends/request', 'POST', { userId: String(jose._id) });
const pending = await joseApi('/api/friends/pending');
void pending;
const friendList = await joseApi('/api/friends/pending');
if (friendList.requests?.[0]) await joseApi(`/api/friends/accept/${friendList.requests[0]._id}`, 'PUT');
await liaApi('/api/friends/request', 'POST', { userId: String(maria._id) });

// Two timetables Jose shares with Maria, one she can only read and one she can edit. Maria counts
// both in her week so they show up in My week.
const shareWithMaria = async (title, entries, role) => {
    const { schedule: shared } = await joseApi('/api/schedules', 'POST', { title });
    for (const entry of entries) await joseApi(`/api/schedules/${shared._id}/entries`, 'POST', entry);
    await joseApi(`/api/schedules/${shared._id}/share`, 'POST', { userId: String(maria._id), role });
    await api(`/api/schedules/${shared._id}/membership`, 'PUT', { countInWorkload: true });
};
// Each also holds a class named like one of Maria's subjects, which her subject pages pick up by name.
await shareWithMaria('Org officers', [
    { title: 'Officers meeting', kind: 'event', days: [3], startTime: '17:00', endTime: '18:00' },
    { title: 'Capstone Project', kind: 'class', days: [5], startTime: '15:00', endTime: '16:00' },
], 'viewer');
await shareWithMaria('Study group', [
    { title: 'Group study', kind: 'activity', days: [6], startTime: '14:00', endTime: '16:00' },
    { title: 'Information Assurance', kind: 'class', days: [4], startTime: '10:00', endTime: '11:00' },
], 'editor');
const webSystems = (await api('/api/subjects')).subjects.find((s) => s.name === 'Web Systems');
await api(`/api/subjects/${webSystems._id}`, 'PATCH', { notes: 'Lab 3 is due next week.\nAsk Sir about the REST rubric.' });

const groupIds = [];
for (const name of ['Capstone Team 4', 'Study Buddies']) {
    const made = await api('/api/groups', 'POST', { name, description: `${name} group chat` });
    groupIds.push(made.group._id);
    await api(`/api/groups/${made.group._id}/messages`, 'POST', { text: 'Hi everyone, meeting at 3 tomorrow?' });
}

// Two unread rows in the shape the old site wrote them, with the old link paths (/groups?g=<id> and
// /dashboard), to check that the inbox still opens them. The real routes now write the new paths.
await notificationModel.create([
    { recipient: maria._id, sender: jose._id, type: 'group_message', title: 'Capstone Team 4', message: 'Jose: Hi everyone, see you at 3.', link: `/groups?g=${groupIds[0]}`, group: groupIds[0] },
    { recipient: maria._id, type: 'task_reminder', title: 'Task reminder', message: 'Lab report is due tomorrow.', link: '/dashboard' },
]);

// A ready reviewer for Maria, written straight to the model (no Gemini key here), so the Study page
// and the open-reviewer view can be checked.
const EXPLANATION = 'Because it follows from the notes.';
const question = (topic, prompt, options, correctIndex) => ({ topic, prompt, options, correctIndex, explanation: EXPLANATION });
const trueFalse = (topic, prompt, isTrue) => ({ topic, type: 'tf', prompt, options: ['True', 'False'], correctIndex: isTrue ? 0 : 1, explanation: EXPLANATION });
const typed = (type, topic, prompt, answer, accepted = []) => ({ topic, type, prompt, answer, accepted, explanation: EXPLANATION });
const enumeration = (topic, prompt, answers) => ({
    topic, type: 'enum', prompt, items: answers.map((answer) => ({ answer, accepted: [] })), explanation: EXPLANATION,
});
const networkNotes = await reviewerModel.create({
    owner: maria._id, title: 'Network Security notes', course: 'Information Assurance',
    source: { fileName: 'network-security.pdf', pages: 12, chars: 18000 },
    status: 'ready', version: 1, generatedAt: new Date(), aiModel: 'harness', questionType: 'mixed',
    summary: 'How networks are protected: firewalls, encryption in transit and the principle of least privilege.',
    keyPoints: ['A firewall filters traffic by rule.', 'TLS protects data in transit.', 'Give each account only the access it needs.'],
    keyTerms: [{ term: 'Firewall', definition: 'A device or software that filters network traffic.' }, { term: 'TLS', definition: 'A protocol that encrypts data between client and server.' }],
    topics: [{ name: 'Firewalls', summary: 'Rule-based filtering.', parts: [1] }, { name: 'Encryption', summary: 'Protecting data in transit.', parts: [1] }],
    questions: [
        question('Firewalls', 'What does a firewall mainly do?', ['Filters traffic by rule', 'Stores passwords', 'Speeds up Wi-Fi', 'Backs up files'], 0),
        question('Firewalls', 'Where is a network firewall usually placed?', ['At the network edge', 'Inside the printer', 'On the keyboard', 'In the BIOS'], 0),
        question('Encryption', 'What does TLS protect?', ['Data in transit', 'Screen brightness', 'Disk fragmentation', 'Cable length'], 0),
        question('Encryption', 'Least privilege means', ['Only the access that is needed', 'Everyone is admin', 'No passwords', 'Weekly resets'], 0),
        trueFalse('Firewalls', 'A firewall decides what to let through using rules.', true),
        trueFalse('Encryption', 'TLS makes data in transit readable to anyone on the network.', false),
        typed('id', 'Firewalls', 'What do we call a device or software that filters network traffic by rule?', 'Firewall'),
        typed('id', 'Encryption', 'Which protocol encrypts data between a client and a server?', 'TLS', ['Transport Layer Security']),
        typed('fill', 'Firewalls', 'A network firewall is usually placed at the network _____.', 'edge'),
        typed('fill', 'Encryption', 'Data is protected in transit by _____.', 'TLS', ['Transport Layer Security']),
        enumeration('Firewalls', 'Give the 3 things a firewall rule usually checks.', ['Source', 'Destination', 'Port']),
        enumeration('Encryption', 'Give the 3 parts of the CIA triad.', ['Confidentiality', 'Integrity', 'Availability']),
    ],
});

// Two failed reviewers for Maria, to check Try again. "Biology chapter 4" kept its notes, so a retry makes
// new questions. "Shared lab notes" has no stored notes, so a retry asks for the files again.
const BIOLOGY_NOTES = [
    'Photosynthesis happens in the chloroplasts. Chlorophyll in the thylakoid membranes captures light energy and splits water, which releases oxygen. The energy is stored as ATP and NADPH and used in the Calvin cycle, in the stroma, to fix carbon dioxide into sugar.',
    'Cellular respiration breaks glucose down to release energy. Glycolysis runs in the cytoplasm and makes a small amount of ATP. Pyruvate then enters the mitochondria, where the Krebs cycle and the electron transport chain make most of the ATP, with oxygen as the final electron acceptor.',
    'Without oxygen, cells can still make a little ATP through fermentation, which regenerates NAD+ so that glycolysis can keep going.',
].join('\n\n');
const TOO_LONG = 'This took too long, so we stopped. Try again.';
await reviewerModel.create([
    {
        owner: maria._id, title: 'Biology chapter 4', source: { fileName: 'biology-ch4.pdf', pages: 9, chars: BIOLOGY_NOTES.length },
        status: 'failed', version: 0, error: TOO_LONG, sourceText: BIOLOGY_NOTES, questionTarget: 20,
    },
    { owner: maria._id, title: 'Shared lab notes', source: { type: 'notes' }, status: 'failed', version: 0, error: TOO_LONG, sourceText: '' },
]);

// Two decks for Maria: one from her reviewer through the real route, and a hand-made one where
// half the cards were learned and come back in 2 days (so the tab shows due today and due later).
await api('/api/flashcards/decks/from-reviewer', 'POST', { reviewerId: String(networkNotes._id) });
const { deck: subnetting } = await api('/api/flashcards/decks', 'POST', { title: 'Subnetting' });
const subnettingCards = [
    ['CIDR', 'Classless Inter-Domain Routing: writing a network as an address and a prefix length, like 192.168.1.0/24.'],
    ['Subnet mask', 'Marks which bits of an IPv4 address name the network and which name the host.'],
    ['Default gateway', 'The router a device sends traffic to when the destination is outside its own subnet.'],
    ['Broadcast address', 'The last address in a subnet, used to reach every host on it.'],
    ['Usable hosts in a /26', '62: 64 addresses, minus the network and broadcast addresses.'],
    ['Private ranges', '10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16.'],
];
for (const [term, answer] of subnettingCards) {
    await api(`/api/flashcards/decks/${subnetting.id}/cards`, 'POST', { term, answer });
}
const inTwoDays = new Date(Date.now() + 2 * 86400000);
const learned = (await flashcardModel.find({ deck: subnetting.id }).sort({ createdAt: 1 }).limit(3)).map((card) => card._id);
await flashcardModel.updateMany({ _id: { $in: learned } }, { $set: { box: 4, dueAt: inTwoDays, reviewedAt: new Date(), reviews: 4 } });

// The admin dashboard's numbers: made-up counters for the last 30 days and 26 weeks, and past check-ins from
// the four students above. Weeks 4 and 5 back have only two people, so their averages are gaps ("too few").
const { default: activityStatModel } = await import('../models/activityStatModel.js');
const { PSSResponse, WHOResponse } = await import('../models/Survey.js');
const { manilaDay, manilaWeek } = await import('../utils/activity.js');
const { addDaysIso } = await import('../utils/weekOverview.js');
// Upserts, because signing in above already made today's and this week's rows.
const stat = (period, key, counts) => ({ updateOne: { filter: { period, key }, update: { $set: counts }, upsert: true } });
await activityStatModel.bulkWrite([
    ...Array.from({ length: 30 }, (_, i) => stat('day', addDaysIso(manilaDay(), -i), { activeUsers: 2 + ((i * 7) % 4), signIns: 3 + ((i * 5) % 5) })),
    ...Array.from({ length: 26 }, (_, i) => stat('week', addDaysIso(manilaWeek(), -7 * i), { activeUsers: 3 + ((i * 3) % 2) })),
]);
const checkinPeople = [maria, jose, lia, await userModel.findOne({ email: 'ana@student.fatima.edu.ph' })];
for (let weeksBack = 1; weeksBack <= 10; weeksBack++) {
    const midWeek = new Date(`${addDaysIso(manilaWeek(), -7 * weeksBack + 2)}T12:00:00+08:00`);
    const people = weeksBack === 4 || weeksBack === 5 ? checkinPeople.slice(0, 2) : checkinPeople;
    for (const [i, person] of people.entries()) {
        await PSSResponse.create({ user: person._id, score: 14 + ((weeksBack + i) % 5) * 2, responses: Array(10).fill(2), createdAt: midWeek });
        await WHOResponse.create({ user: person._id, score: 44 + ((weeksBack * 2 + i) % 6) * 4, responses: Array(5).fill(3), createdAt: midWeek });
    }
}

// A class the teacher runs, with two students in it and three class mood readings. Their photos are a
// JPEG header with no picture in it, so the viewer shows a broken image; a reading taken in the app has a
// real one.
const teacherApi = await login('teacher@student.fatima.edu.ph');
const { class: it301 } = await teacherApi('/api/classes/teaching', 'POST', { name: 'IT 301', section: 'BSIT 3-1' });
for (const studentApi of [joseApi, liaApi]) await studentApi('/api/classes/join', 'POST', { code: it301.joinCode });
const moodReadings = [
    ['before', 'Before the quiz', { relaxed: 14, neutral: 11, tense: 4, unsure: 3 }],
    ['during', 'Midterm', { relaxed: 5, neutral: 12, tense: 13, unsure: 2 }],
    ['after', '', { relaxed: 18, neutral: 9, tense: 2, unsure: 1 }],
];
for (const [moment, note, counts] of moodReadings) {
    const form = new FormData();
    form.append('reading', JSON.stringify({
        noticeConfirmed: true, noticeVersion: MOOD_NOTICE_VERSION, moment, note, counts, engineVersion: 'harness',
    }));
    form.append('photo', new Blob([makeJpeg(1600, 1200)], { type: 'image/jpeg' }), 'class-mood.jpg');
    const saved = await teacherApi(`/api/classes/teaching/${it301.id}/moods`, 'POST', form);
    // Only a 201 answers with the reading.
    if (!saved.mood) throw new Error(`Seeding a class mood failed: ${saved.message}`);
}

// Three class sessions in IT 301: yesterday's with 3 photos 5 minutes apart, today's with 2 a minute apart,
// and one from before photos, recorded as video. Each photo session starts through the real route, so the
// confirm is recorded, is moved back through the model, and gets its photos and its end through the real
// routes. The photos are the same picture-less JPEG as the moods'.
const { default: classSessionModel } = await import('../models/classSessionModel.js');
const { SESSION_NOTICE_VERSION, totalsOf } = await import('../utils/classSession.js');
const { PHOTO_DAYS } = await import('../utils/classScan.js');
const MINUTE_MS = 60 * 1000;
const DAY_MINUTES = 24 * 60;
const photoSession = async ({ minutesAgo, intervalSeconds, note, photos, endedAfterMinutes }) => {
    const sessions = `/api/classes/teaching/${it301.id}/sessions`;
    const { session, message } = await teacherApi(sessions, 'POST', {
        noticeConfirmed: true, noticeVersion: SESSION_NOTICE_VERSION, engineVersion: 'harness', intervalSeconds, note,
    });
    if (!session) throw new Error(`Seeding a class session failed: ${message}`);
    const startedAt = new Date(Date.now() - minutesAgo * MINUTE_MS);
    const photoExpiresAt = new Date(startedAt.getTime() + PHOTO_DAYS * DAY_MINUTES * MINUTE_MS);
    await classSessionModel.updateOne({ _id: session.id }, { $set: { startedAt, noticeConfirmedAt: startedAt, photoExpiresAt } });
    for (const [i, counts] of photos.entries()) {
        const form = new FormData();
        form.append('sample', JSON.stringify({ t: i * intervalSeconds, ...counts }));
        form.append('photo', new Blob([makeJpeg(1600, 1200)], { type: 'image/jpeg' }), 'class-session.jpg');
        const saved = await teacherApi(`${sessions}/${session.id}/photos`, 'POST', form);
        if (!saved.photoSaved) throw new Error(`Seeding a class session photo failed: ${saved.message}`);
    }
    await teacherApi(`${sessions}/${session.id}/finish`, 'POST', {});
    // Finishing ends it now; an older session ended soon after its last photo.
    if (endedAfterMinutes) {
        const endedAt = new Date(startedAt.getTime() + endedAfterMinutes * MINUTE_MS);
        await classSessionModel.updateOne({ _id: session.id }, { $set: { endedAt } });
    }
};
await photoSession({
    minutesAgo: DAY_MINUTES + 50, intervalSeconds: 300, note: 'Midterm review', endedAfterMinutes: 12,
    photos: [
        { relaxed: 16, neutral: 8, tense: 3, unsure: 2, smiling: 7 },
        { relaxed: 6, neutral: 9, tense: 12, unsure: 3, smiling: 2 },
        { relaxed: 12, neutral: 11, tense: 5, unsure: 1, smiling: 5 },
    ],
});
await photoSession({
    minutesAgo: 3, intervalSeconds: 60, note: '',
    photos: [
        { relaxed: 10, neutral: 12, tense: 6, unsure: 2, smiling: 3 },
        { relaxed: 14, neutral: 10, tense: 4, unsure: 2, smiling: 6 },
    ],
});
// A reading every 15 s for 10 minutes. Written past the schema, which no longer has `video`.
const videoStart = new Date(Date.now() - 3 * DAY_MINUTES * MINUTE_MS);
const videoEnd = new Date(videoStart.getTime() + 10 * MINUTE_MS);
const videoSamples = Array.from({ length: 40 }, (_, i) => ({
    t: i * 15, relaxed: 12 + (i % 5), neutral: 9, tense: 3 + (i % 4), unsure: i % 3, smiling: i % 6,
}));
await classSessionModel.collection.insertOne({
    class: new mongoose.Types.ObjectId(it301.id),
    faculty: (await userModel.findOne({ email: 'teacher@student.fatima.edu.ph' }))._id,
    note: 'First week',
    noticeVersion: SESSION_NOTICE_VERSION,
    noticeConfirmedAt: videoStart,
    engineVersion: 'harness',
    state: 'ended',
    endReason: 'stopped',
    startedAt: videoStart,
    endedAt: videoEnd,
    lastSampleAt: videoEnd,
    lastT: videoSamples.at(-1).t,
    sampleCount: videoSamples.length,
    samples: videoSamples,
    totals: totalsOf(videoSamples),
    video: { state: 'onDevice', device: 'Chrome on Windows' },
    createdAt: videoStart,
    updatedAt: videoEnd,
});

console.log('Seeded. Log in as maria@student.fatima.edu.ph / Password123 (or ana@ for an empty account, teacher@ for faculty).');
