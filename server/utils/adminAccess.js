// Who is an admin. Only verified accounts, and only two ways in:
//   'env'      the email is listed in ADMIN_EMAILS (comma separated, any case). Read on every call, so it
//              can only change through the server's environment, and the app can never remove it.
//   'granted'  another admin gave the account admin access in the app (user.isAdmin, see adminRoles.js).
// Unset or empty ADMIN_EMAILS with no granted accounts means nobody is an admin.
export const adminEmails = (env = process.env) => (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

// 'env', 'granted' or null. The user needs `email`, `isAccountVerified` and `isAdmin`.
export const adminSource = (user, env = process.env) => {
    if (!user?.isAccountVerified) return null;
    if (adminEmails(env).includes(String(user.email ?? '').trim().toLowerCase())) return 'env';
    return user.isAdmin === true ? 'granted' : null;
};

export const isAdminUser = (user, env = process.env) => adminSource(user, env) !== null;

// The same rule as query conditions, without the verified check, for `$or` / `$nor`. Run the query with
// ADMIN_EMAIL_COLLATION: older accounts may have stored their email with capitals.
export const adminConditions = (env = process.env) => [{ email: { $in: adminEmails(env) } }, { isAdmin: true }];
export const ADMIN_EMAIL_COLLATION = Object.freeze({ locale: 'en', strength: 2 });
