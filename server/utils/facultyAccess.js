// Who is faculty: only a verified account an admin gave faculty access to (utils/facultyRoles.js).

// The Faculty agreement text a teacher accepted. Bump it (and the client's copy) when that text changes;
// every faculty route then refuses until each teacher accepts the new one.
export const FACULTY_AGREEMENT_VERSION = '2026-12-11.2';

// The user needs `isAccountVerified` and `isFaculty`.
export const isFacultyUser = (user) => Boolean(user?.isAccountVerified && user.isFaculty === true);

// Faculty who haven't accepted the current agreement. The user also needs `facultyAgreementAt` and
// `facultyAgreementVersion`.
export const facultyAgreementNeeded = (user) => isFacultyUser(user)
    && !(user.facultyAgreementAt && user.facultyAgreementVersion === FACULTY_AGREEMENT_VERSION);
