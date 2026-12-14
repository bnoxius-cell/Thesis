// The wording of the Terms of Service and Privacy Policy. Keep it in step with what the
// app really does (server/models, server/controllers). When it changes in a way users
// should re-accept, bump LEGAL_VERSION in server/utils/legal.js as well, so everyone
// sees the consent prompt again.

export const LEGAL_UPDATED = "December 14, 2026";
export const SUPPORT_EMAILS = [
  "tkishore1434val@student.fatima.edu.ph",
  "amreniva0131val@student.fatima.edu.ph",
];
export const SUPPORT_EMAIL = SUPPORT_EMAILS[0];

// Blocks: { p } a paragraph, { ul } a bullet list, { mail } a paragraph ending in the support address.
export const TERMS = {
  title: "Terms of Service",
  intro:
    "These terms are the ground rules for using StressCare. They're written to be read, so please give them a couple of minutes.",
  sections: [
    {
      id: "agreement",
      title: "Agreeing to these terms",
      blocks: [
        { p: "By creating an account or signing in to StressCare, you agree to these Terms of Service and to our Privacy Policy. If you don't agree, please don't use the app." },
        { p: "StressCare is meant for college students. If you're under 18, check with a parent or guardian before you sign up. Class mood, class sessions and class face scans are only for classes where everyone is 18 or older, and only people 18 or older can set up class face scans or send a face check report to a teacher." },
      ],
    },
    {
      id: "what-it-is",
      title: "What StressCare is, and what it isn't",
      blocks: [
        { p: "StressCare is a web app that helps you plan tasks, keep a class schedule, work with classmates and keep an eye on your workload and well-being, and turn your study notes into reviewers and practice questions. It was built as a student thesis project." },
        { p: "It is not a medical service. The workload score, the check-ins (PSS-10 and WHO-5) and the tips are there to help you notice patterns. They don't diagnose anything, and they don't replace a doctor, a counsellor or a psychologist." },
        { p: "If you feel unsafe, or you're worried about hurting yourself, contact your local emergency services or your school's guidance office right away. Please don't wait for an app to tell you it's serious." },
      ],
    },
    {
      id: "accounts",
      title: "Your account",
      blocks: [
        { ul: [
          "Give us accurate information, and keep it up to date.",
          "Keep your password to yourself. What happens under your account is on you, so tell us quickly if you think someone else got in.",
          "One person, one account. Please don't sign up on behalf of somebody else.",
        ] },
      ],
    },
    {
      id: "faculty",
      title: "Faculty accounts",
      blocks: [
        { p: "A StressCare admin can give faculty access to a verified account. Faculty can create classes, read how a class looks from a photo in two ways or from a class session, and receive face check reports that students choose to send. Class mood gives totals for everyone in the photo, with no names, and keeps the photo for 30 days for you to look back at. Class sessions take up to 3 photos of your class at the interval you pick and count how faces looked in each, with no names; the photos are kept for 30 days for you to look back at. Class scans give results by name, only for students who switched them on for that class. If you're faculty, you agree to the following:" },
        { ul: [
          "Use class mood, class sessions and class scans only for your own classes, and only when everyone in view is 18 or older.",
          "Before every class mood photo, tell the class what it is for and that the photo is kept for 30 days, and let anyone who does not want to be included step out of the shot. Students may also say no to class scans and to sending reports. Saying no must change nothing for them.",
          "Before every class session, tell the class you're taking up to 3 photos, how often, and that they're kept for 30 days, and let anyone who doesn't want to be in them sit out of view. Keep StressCare on screen while the camera is on; never take photos secretly.",
          "A result is an estimate from facial expression in a photo. It can be wrong, and it is not a stress level or a diagnosis.",
          "Never try to work out one person's result from class mood or from a class session, for example by comparing it with a class scan, by putting a class mood or class session photo through a class scan or any other face tool, or by comparing photos of almost the same group. Never write students' names in class mood or class session notes.",
          "Never use results for grades or discipline, or to single anyone out.",
          "Class mood and class session photos are kept for 30 days and only you can open them. If a student asks for a photo to be removed, delete it. Do not keep or share your own copies of class photos or of anything a student sent you. If your phone saved a copy, delete it.",
          "Every time you open a class scan's results, a class photo or a sent report, it is logged.",
        ] },
        { p: "An admin can remove faculty access at any time." },
      ],
    },
    {
      id: "use",
      title: "Using StressCare respectfully",
      blocks: [
        { p: "Groups, chat, friends and shared schedules put you in touch with other people. Please don't:" },
        { ul: [
          "harass, threaten, bully or impersonate anyone;",
          "post anything unlawful, hateful or sexually explicit;",
          "share other people's private information;",
          "try to break, overload or get around the app's security, or use another person's account;",
          "use the app to spam people or to send them things they didn't ask for.",
        ] },
        { p: "We can remove content and suspend accounts that break these rules." },
      ],
    },
    {
      id: "content",
      title: "What you put in",
      blocks: [
        { p: "Your tasks, schedules, reviewers, pictures, messages and check-in answers stay yours. You give StressCare permission to store them and to show them to the people you choose to share them with, because that's how the app works." },
        { p: "Only add things you have the right to add. If you upload a picture, it should be yours or something you're allowed to use." },
      ],
    },
    {
      id: "reviewers",
      title: "Reviewers made by AI",
      blocks: [
        { ul: [
          "When you make a reviewer from PDFs, Word or PowerPoint files, photos, files from your Study files, or notes you paste, Google's Gemini AI receives the text, and for photos, scanned pages and PDF pages that are mostly pictures, the pictures themselves. It writes the summary, key terms and practice questions. A PDF you add from your device is normally read on your device, so only its text and those picture pages are sent, not the whole file.",
          "AI can get things wrong. Check a reviewer against your notes and your teacher's materials, and don't make it your only way to study.",
          "Only use material you're allowed to use, like your own notes or handouts given to your class. Photos can show more than you mean to, so leave out faces, names and other personal information about you or anyone else.",
          "So the service keeps working for everyone, each account can make up to 10 reviewers a day.",
        ] },
      ],
    },
    {
      id: "sharing",
      title: "Sharing with others",
      blocks: [
        { ul: [
          "When you share a schedule you choose what each person can do. Viewers can see it and every change you make. Editors can also change it, and everyone on it is told what changed. Anyone you share with can make their own copy, and changing a copy never changes yours.",
          "Tasks, exams and events, timetables, subjects, reviewers and flashcard decks you post in a group can be added by your groupmates to their own. Your groupmates see how many of them added each one, not who.",
          "Group plans: every member sees the group's tasks and timetable. The group's owner and admins change them for everyone. On any timetable shared with you, you can hide classes you don't take or keep your own version of a class; that only changes your own schedule.",
          "Anyone who has a schedule's share code or link can open that schedule as a viewer or an editor, whichever you picked. Turn the code off, make a new one, or make the schedule private if it ends up somewhere it shouldn't.",
          "Your friends can see your name, email, avatar and profile tag.",
        ] },
      ],
    },
    {
      id: "availability",
      title: "Availability, and the fine print about it",
      blocks: [
        { p: "StressCare is a student project running on free hosting. It might be slow, go down, or change without notice, and it might stop running one day. We'll do our best, but we can't promise it will always be available or that nothing will ever be lost." },
        { p: "Please don't rely on StressCare as the only place your deadlines live." },
      ],
    },
    {
      id: "liability",
      title: "Responsibility",
      blocks: [
        { p: "StressCare is provided as is. As far as the law allows, the people who built it aren't liable for losses that come from using it, including missed deadlines or decisions you make based on the workload score or the tips. Nothing here limits rights you have under Philippine law that can't be limited." },
      ],
    },
    {
      id: "ending",
      title: "Ending things",
      blocks: [
        { p: "You can stop using StressCare whenever you like. You can delete your account yourself any time in Settings, under Account. That deletes your account and the data tied to it straight away." },
        { p: "We may suspend or close accounts that break these terms, or the whole service if the project ends." },
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      blocks: [
        { p: "If we change these terms in a way that matters, we'll update the date at the top and ask you to agree again the next time you open the app." },
        { p: "These terms are governed by the laws of the Republic of the Philippines." },
      ],
    },
    {
      id: "contact",
      title: "Contact",
      blocks: [{ mail: "Questions about these terms? Write to" }],
    },
  ],
};

export const PRIVACY = {
  title: "Privacy Policy",
  intro:
    "This explains what StressCare collects, why, who can see it and what you can do about it. We try to collect only what the app needs, and we don't sell your data.",
  sections: [
    {
      id: "who",
      title: "Who's responsible",
      blocks: [
        { p: "StressCare is run by the student team behind this thesis project. We handle your personal information in line with the Data Privacy Act of 2012 (Republic Act No. 10173) of the Philippines." },
        { p: "Data Protection Officer: not named yet. Until one is, send data questions to the address at the bottom of this page." },
      ],
    },
    {
      id: "collect",
      title: "What we collect",
      blocks: [
        { ul: [
          "Account details: your name, your email and a scrambled (hashed) version of your password. If you use Google sign-in, we get your name, email and profile picture from Google.",
          "Profile details you add: bio, program, the hours you can study per day, how much sleep you aim for, your usual bedtime and wake time, your travel time on school days, your pace setting (lighter, balanced or fuller) and a picture.",
          "Check-in results: your answers and scores for the PSS-10 stress scale and the WHO-5 well-being index, with dates, and a short history of your recent results.",
          "Your tasks: titles, courses, descriptions, due dates, estimated hours, difficulty and importance, and the time you mark a task as done.",
          "Your schedules: classes and activities with times, places, online class links and notes, any pictures you attach, days you mark off, who you share each one with, and a short log of recent changes on shared schedules.",
          "The subjects you add (name, code, term and colour) and which of your tasks and reviewers belong to them.",
          "Social features: friend connections, groups you belong to, group messages, reactions and tasks, exams, events, subjects, flashcard decks and reviewers shared in groups, and how many groupmates added each one (a count, never names). A shared reviewer includes its questions and answers, so groupmates can save a copy. A copy someone saves stays in their Study even if you delete the message. Group plans: tasks and the timetable in a group's plan, with the name of who last changed each task; which shared classes you take or changed for yourself (others only ever see how many members use their own time, never who); and while you have a group's plan open, your groupmates can see that you're there and which task you're editing. When you propose a change to a shared class, the people who can edit that timetable see your name and the change.",
          "Files and pictures you upload to a chat or to your Study files, kept until you or the group delete them.",
          "Reviewers: the text taken from the files, photos or notes you give us (we don't keep the files, photos or PDF page pictures you send for a reviewer, only files you save in your Study files), the reviewer and questions made from it, and your Learning Mode answers and scores.",
          "Flashcards: the decks and cards you make, and when you last reviewed each card.",
          "Notifications: your inbox and your notification preferences. If you turn on phone or computer alerts, we keep the address your browser gives us for sending them.",
          "Feedback you send: what you write, the kind you picked, the page you were on, whether you're on a phone or computer, and whether we may email you about it.",
          "Your agreements: when you accepted these terms, when you promised to answer check-ins honestly and understand they are not a diagnosis (at sign-up and before each check-in), when you agreed to class face scans and said you're 18 or older, when a teacher accepted the faculty agreement, when a teacher confirmed they had told the class before a class mood photo, when a teacher confirmed their class knew before a class session, and which wording you saw.",
          "Classes: the classes you create or join, and which of them you let scan your face. A teacher sees the names and pictures of the people in their class. The class list doesn't show who set up class scans. When a teacher takes a class mood, we keep how many faces looked each way, with no names, and the photo for 30 days (see Class mood). When a teacher runs a class session, we keep up to 3 photos of the class for 30 days and how many faces looked each way in each, with no names (see Class sessions).",
          "Light usage counts: the last day and week you opened the app (we keep no history of when you used it), and a daily count of how many people used it. The team only sees combined numbers, never one person's answers, and small groups are hidden.",
          "Your progress: one workload number for each day you open Home or Wellbeing, kept so you can see how it changes over time. The team only sees combined numbers, never one person's.",
          "Face check, only if you turn it on: the camera is read on your device while you do the check and no picture or video leaves it. We keep only a few numbers per check (how tense your face looked, how often you blinked, how clear the view was, which version of the tool read it) and the date, and the check-in it belongs to if you add one. It is an estimate, not a diagnosis, and it never changes your check-in scores or workload score. You can turn it off or delete your readings any time in Settings, and turning it off deletes them. You can also send a teacher a report made from them (see Reports you send to a teacher).",
          "Class face scans, class mood, class sessions and reports sent to teachers (see the four sections below). Scans and reports happen only if you choose them. Class mood and class sessions read everyone in view, after the teacher tells the class.",
          "Technical basics: a login cookie, plus a few settings saved in your browser (see Cookies and storage).",
        ] },
      ],
    },
    {
      id: "sensitive",
      title: "Check-ins are sensitive",
      blocks: [
        { p: "Your stress and well-being answers say something about your health, so we treat them as sensitive personal information. They are used to show you your own results and to shape your own workload score and tips. They are not shown to your friends, group members or anyone else using the app, unless you choose to include your latest scores in a report you send to a teacher." },
        { p: "Class scan results and face check reports are sensitive too, because they say something about your health. We only process class face scans and send reports with your consent, given for that purpose before it happens (Republic Act No. 10173, Section 13(a))." },
        { p: "Class mood photos show people who didn't each agree to them. We keep them for 30 days at most, only the teacher can open them in the app, and we rely on the teacher telling the class first (see Class mood)." },
        { p: "Class session photos show people who didn't each agree to them. We keep them only for 30 days, only the teacher can open them, and we rely on the teacher telling the class first (see Class sessions)." },
        { p: "The team that runs StressCare can technically access the database, and we keep that to what's needed to run and fix the app. The same goes for stored files, including class photos." },
      ],
    },
    {
      id: "class-scans",
      title: "Class face scans",
      blocks: [
        { p: "Class face scans are separate from class mood (below): scans give a teacher results by name, but only for students who chose to take part." },
        { p: "A teacher can take one photo of their class and get an estimate, from facial expression, of how tense each included student's face looked. The aim is to help a teacher decide whether to check in with the class. Teachers agree never to use it for grades or discipline, or to single anyone out." },
        { p: "It's off unless you turn it on. You choose twice: first you set up your face (18 or older only), then you switch it on for each class. Saying no changes nothing about your classes, your grades or your account." },
        { ul: [
          "Setting up: your camera takes three frames. Your device turns them into numbers that describe your face and sends only those numbers. We store them encrypted. No picture of you is sent or saved at this step.",
          "Matching: the teacher's device finds the faces in the photo and sends face numbers, not pictures, for every face large enough to match, including people who never set this up. The server compares them with the students who switched scans on for that class. Numbers that match nobody are dropped and not saved.",
          "Blurring: only after matching, the app on the teacher's device pixelates everything except the matched faces, then sends that picture. The original photo isn't uploaded. The server can't check the pixels itself.",
          "Reading: expressions are read only for matched faces. We save a tension number, a result (looked relaxed, neutral, tense, or couldn't tell), a few quality numbers such as face size and light, and the date.",
          "Who sees it: the class's teacher sees the pixelated photo and the names and results of matched students (including how each compares with their earlier scans in that class), so being listed there shows you switched scans on. StressCare admins can see these results and photos too.",
          "What you see: your class page shows your own results with the date, and the moment and note the teacher added to the scan. You don't see the photo, because it can show other students.",
          "Logging: each time a teacher or admin opens a scan's results or photo, we record who, when and which students it showed. We keep that record for a year.",
          "How long: the photo is deleted 30 days after the scan (it can take a few hours longer). Results stay until the teacher deletes the scan or the class, you leave or are removed from it, you switch scans off, or your account or the teacher's is deleted.",
          "Stopping one class: switch scans off on the class's page. This deletes your results there and every saved class scan photo from that class that shows you clearly. Your face numbers stay, even if you switch every class off this way.",
          "Stopping everywhere: turn off class face scans in Settings under Privacy. This deletes your face numbers, switches scans off in every class you're in, and deletes all your results and every saved class scan photo that shows you clearly. It also covers a class you can no longer open, for example when its teacher has lost teacher access.",
        ] },
        { p: "The matching and the reading are done by software, and both can be wrong. A wrong match could show another person's face clearly under your name. Facial expression isn't a reliable sign of how someone feels, and tools like this can work worse for some skin tones, ages and genders. We haven't validated its accuracy. If a result looks wrong, tell your teacher or write to us, or switch scans off for that class to delete it." },
        { p: "Outside the Philippines, the European Union's AI law bans AI that reads emotions in schools. That law doesn't govern StressCare, but it's why this is optional, shown only as an estimate, and never meant for grading." },
      ],
    },
    {
      id: "class-mood",
      title: "Class mood",
      blocks: [
        { p: "A teacher can take one photo of their class to get an estimate, from facial expression, of how the faces in it looked overall: how many looked relaxed, neutral or tense, and how many couldn't be read. The result also shows a one-line summary: how the one face looked, or the group's overall mood. It's meant to help a teacher decide whether to check in with the class, for example after giving an assignment or during an exam. It isn't a stress level or a diagnosis, and teachers agree never to use it for grades or discipline." },
        { ul: [
          "The photo is read on the teacher's device. When the teacher saves the result, the photo is sent to StressCare and kept for 30 days so the teacher can look back at it. It's the plain photo: no boxes, marks or results are added to it or saved with it.",
          "Only that teacher can open the photo, through a link that works for about a minute, and each time they do, we record it and keep that record for a year. Students and StressCare admins can't open it.",
          "The photo is deleted 30 days after the result is saved (it can take a few hours longer), or sooner if the teacher deletes the reading or the class, or the teacher's account is deleted. If a teacher loses teacher access, they can't open it any more and it's still deleted at 30 days.",
          "There are no names, no face matching and no face setup. The app doesn't know who is in the photo, and class mood has nothing to do with class face scans.",
          "We save the totals, the date, the moment and note the teacher picks, what the teacher confirmed before the photo, which version of the tool read it, and the photo for 30 days. Only that teacher can see them. Students and StressCare admins can't.",
          "A result is shown and saved even if only one face can be read. With only a few faces, or one, the totals can point to a particular person, who is then not anonymous to the teacher. Because the photo is kept, the teacher can see who that is. If no face can be read, nothing is shown or saved.",
          "Before each photo, the teacher confirms in the app that they told the class what it's for and that the photo is kept for 30 days, and that anyone who didn't want to be included is out of the shot. If you don't want to be in it, say so or step out of the photo. That changes nothing about your grades or your account.",
          "A teacher can't take a class mood and a class face scan of the same class within 12 hours of each other. This makes it harder to compare the two and work out the results of people who said no to class scans, but it doesn't rule it out. Teachers agree not to try, and never to put a class mood photo through a class scan or any other face tool.",
          "It's only for classes where everyone is 18 or older.",
          "The totals and the photo have no names attached, so we can't tell which part is you. Switching class scans off, leaving a class or deleting your account doesn't remove you from a class mood photo or change the totals. The totals stay until the teacher deletes the reading or the class, or the teacher's account is deleted. To have a photo deleted sooner, ask your teacher to delete that reading, or write to us and we'll delete it.",
        ] },
        { p: "Class mood reads faces and keeps the photo for 30 days, but it keeps no names. The reading is done by software and can be wrong. Facial expression isn't a reliable sign of how someone feels, and tools like this can work worse for some skin tones, ages and genders. We haven't validated its accuracy." },
        { p: "We rely on the teacher telling the class and on everyone being free to stay out of the photo. Our adviser and data protection officer are reviewing whether that is enough before class mood is used outside our own testing." },
        { p: "Outside the Philippines, the European Union's AI law bans AI that reads emotions in schools. That law doesn't govern StressCare, but it's why class mood keeps no names, keeps the photo only for 30 days, and is never meant for grading." },
      ],
    },
    {
      id: "class-sessions",
      title: "Class sessions",
      blocks: [
        { p: "A teacher can turn on their device's camera for a class session and pick how often it takes a photo (from every 30 seconds to every 10 minutes). It takes up to 3 photos, the first as soon as the camera is ready. For each photo, the teacher's device reads the faces and counts how many looked relaxed, neutral or tense, how many were smiling, and how many couldn't be read. The teacher sees these counts on screen and in a report afterwards. It's meant to help a teacher see how a session went and decide whether to check in with the class. It isn't a stress level or a diagnosis." },
        { ul: [
          "Each photo is sent to StressCare and kept for 30 days so the teacher can look back at it. It's the plain photo: no boxes, marks or results are added to it. A photo where no face could be read isn't kept. No video and no sound are recorded.",
          "Only that teacher can open the photos, through a link that works for about a minute, and each time they do, we record it. Students and StressCare admins can't open them.",
          "The photos are deleted 30 days after the session started (it can take a few hours longer), or sooner if the teacher deletes a photo, the report or the class, or the teacher's account is deleted. If a teacher loses teacher access, they can't open them any more and they're still deleted at 30 days.",
          "We keep the counts for each photo, when the session started and ended, how often it took photos, the teacher's note, which version of the tool read the faces, and that the teacher confirmed the class knew. No names and no face matching.",
          "Only that teacher can open the report in the app. StressCare admins can't. Your class page shows you how many class sessions your teacher ran in your class and the date of the last one, but not the reports or the photos.",
          "Before each session, the teacher confirms in the app that they told the class about the photos, that anyone who didn't want to be in them is out of view and that everyone in view is 18 or older. The app shows a camera sign on the teacher's screen and takes no photos whenever the page isn't on screen.",
          "If you don't want to be in the photos, say so or move out of view. That changes nothing about your grades or your account. To have a photo deleted sooner, ask your teacher, or write to us and we'll delete it.",
          "A teacher can't run a class session and take a class face scan of the same class within 12 hours of each other.",
          "It's only for classes where everyone is 18 or older.",
          "The photos and counts have no names, so leaving a class or deleting your account doesn't change them. The counts stay until the teacher deletes the report or the class, or the teacher's account is deleted.",
          "Class sessions recorded before December 2026 made a video that stayed on the teacher's device and never reached us. For those, we keep only the counts and the kind of device used. StressCare removes those videos from a teacher's browser the next time they open their classes there.",
        ] },
        { p: "The counts are estimates from facial expression and can be wrong. 'Relaxed' means no sign of tension was seen, not that someone felt calm, and a smile isn't the same as being happy. The same person is counted in every photo, so the counts describe the faces in view at that moment, not how many students felt a certain way. Tools like this can work worse for some skin tones, ages and genders, and we haven't validated its accuracy." },
        { p: "We rely on the teacher telling the class and on everyone being free to stay out of view. Our adviser and data protection officer are reviewing whether that is enough before class sessions are used outside our own testing." },
      ],
    },
    {
      id: "sent-reports",
      title: "Reports you send to a teacher",
      blocks: [
        { p: "From your face check report you can send the last 30 days of readings to a teacher of a class you're in. It's your choice each time, you must be 18 or older, and nothing is sent on its own." },
        { ul: [
          "The teacher sees your name, the date and tension number of each check, how each compared with your usual, and a summary (count, latest, median, average blink rate and trend). Your latest PSS-10 and WHO-5 scores are added only if you tick that box.",
          "The teacher can see it for 30 days. Then it's deleted.",
          "You can take it back any time in Settings, under Privacy.",
          "Turning off face check or deleting your readings does not delete reports you already sent. Take them back to remove them.",
          "A report is also deleted if you leave or are removed from that teacher's class, unless you're still in another of their classes, or if you or the teacher delete your account.",
          "Each time the teacher opens it, we record it.",
        ] },
      ],
    },
    {
      id: "why",
      title: "Why we use it",
      blocks: [
        { ul: [
          "To run your account and the features you use.",
          "To work out your workload score, weekly plan and guidance, using your tasks, schedule and check-ins.",
          "To make reviewers and practice questions from the files, photos and notes you give us, and to show you which topics you know well and which need more review.",
          "To send the emails and notifications the app needs, like verification codes, password resets and deadline reminders.",
          "To read your feedback and make StressCare better.",
          "To keep the service secure and fix problems.",
        ] },
        { p: "StressCare was built for a thesis. If results are reported, they'll be combined and anonymized, and they won't name you or show your individual answers." },
      ],
    },
    {
      id: "share",
      title: "Who else sees it",
      blocks: [
        { p: "Other people: friends can see your name, email, avatar and profile tag. Group members see your name and avatar and what you post in the group. People you share a schedule with can see it, and editors can change it. Teachers see class face scans, class mood totals and photos, class session reports and photos, and sent reports only as described in the sections above. StressCare admins can see class face scans and the record of who opened them, but not class mood or class sessions." },
        { p: "Services that help run the app. They only handle data to do their job:" },
        { ul: [
          "MongoDB Atlas stores the database.",
          "Render runs the server, and Vercel hosts the website and passes requests to the server.",
          "Brevo sends our emails.",
          "Cloudflare R2 stores the files you upload and class photos (pixelated class scan photos, class mood photos and class session photos, each for 30 days).",
          "Google handles Google sign-in, and serves the fonts the site uses, which means Google sees your IP address when the page loads.",
          "Nager.Date provides public holidays. It only receives a country and a year.",
          "Google's Gemini API writes your reviewers. It receives the text of the files and notes you use, the pictures if you use photos, scanned pages or PDF pages that are mostly pictures, plus the title and course you give them, and nothing else about you. We use Gemini's free tier, so Google may keep that text for a while, use it to improve its products, and have people review it. Don't upload anything private.",
          "Your browser's push service (run by Google, Apple or Mozilla) delivers phone and computer alerts if you turn them on.",
        ] },
        { p: "We don't sell your information and we don't show ads. We may share information if the law requires it." },
      ],
    },
    {
      id: "cookies",
      title: "Cookies and storage",
      blocks: [
        { p: "StressCare uses one login cookie. It's kept for a day, or up to 30 days if you tick Remember me. It stays out of reach of page scripts (httpOnly) and it's what keeps you signed in." },
        { p: "Your browser also stores a few settings so the app feels right: your light or dark choice, and whether alerts are on for this device. We don't use advertising or tracking cookies." },
      ],
    },
    {
      id: "keep",
      title: "How long we keep it",
      blocks: [
        { p: "We keep your information while your account exists. When you delete your account (Settings, then Account), we delete it and the data tied to it straight away. Copies in backups may take a little longer to disappear." },
        { p: "A few things stay for the people you shared them with. Messages you sent in a group stay, without your name. Copies others saved of things you shared stay theirs. Groups you made pass to another member, or are deleted if you were the only one in them. If you teach classes, they're deleted with their scans, class mood readings and photos, and class session reports and photos. Timetables you made for yourself are deleted for everyone you shared them with." },
        { p: "Feedback you send is deleted with your account." },
        { p: "Deleting a reviewer deletes its text, its questions and your scores on it straight away." },
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      blocks: [
        { p: "Under the Data Privacy Act you have the right to:" },
        { ul: [
          "be informed about how your data is used (that's this page);",
          "see the data we hold about you, and get a copy;",
          "correct anything that's wrong;",
          "object to how it's used, or withdraw your consent;",
          "have it blocked, removed or deleted;",
          "make a complaint to the National Privacy Commission (privacy.gov.ph) if you think your data was mishandled.",
        ] },
        { p: "You can edit most of your details yourself on your Profile and Settings pages, and delete your account in Settings. For anything else, write to us." },
      ],
    },
    {
      id: "security",
      title: "Keeping it safe",
      blocks: [
        { p: "Passwords are stored hashed, never as plain text. Face numbers are stored encrypted. Connections to the site use HTTPS. No system is perfectly safe, so if we learn of a breach that affects you, we'll tell you and the authorities as the law requires." },
      ],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      blocks: [
        { p: "If this policy changes in a way that matters, we'll update the date above and ask you to review it the next time you open the app." },
      ],
    },
    {
      id: "contact",
      title: "Contact",
      blocks: [{ mail: "To ask about your data, write to" }],
    },
  ],
};
