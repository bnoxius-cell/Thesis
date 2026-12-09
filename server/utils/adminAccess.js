// Who can open the admin pages: verified accounts whose email is listed in ADMIN_EMAILS
// (comma separated, any case). The list is read on every call, so it can only change through the
// server's environment, never through the app. Unset or empty means nobody is an admin.
export const adminEmails = (env = process.env) => (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

export const isAdminUser = (user, env = process.env) => Boolean(user?.isAccountVerified)
    && adminEmails(env).includes(String(user.email ?? '').trim().toLowerCase());
