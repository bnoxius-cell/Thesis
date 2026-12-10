// The admin "Download CSV": the overview's weekly rows as a spreadsheet, for the thesis tables. It is
// built only from overview(), so the same rules hold: no ids, names or emails, and an average left
// empty where the overview hides it (fewer than MIN_GROUP people, or the week in progress).

// A spreadsheet runs a cell starting with one of these as a formula. Every value here is a number or
// a label the server wrote, but text cells are made safe anyway, so a future label can't slip one in.
const FORMULA_START = /^[=+\-@\t\r]/;

// One cell: numbers as they are, null as empty, text kept from running as a formula and quoted when
// it holds a comma, a quote or a line break (RFC 4180).
export const csvCell = (value) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
    const text = FORMULA_START.test(String(value)) ? `'${value}` : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';

// One row per week of the range, oldest first; the last row is the week in progress.
export const overviewCsv = ({ weekly, usageLabels }) => {
    const usageKeys = Object.keys(usageLabels);
    const header = [
        'Week of (Monday)', 'Sign-ups', 'Active people',
        'PSS-10 check-ins', 'PSS-10 people', 'PSS-10 average',
        'WHO-5 check-ins', 'WHO-5 people', 'WHO-5 average',
        'Workload people', 'Workload average',
        ...usageKeys.map((key) => usageLabels[key]),
    ];
    const rows = weekly.map(({ week, signUps, activeUsers, pss, who, load, usage }) => [
        week, signUps, activeUsers,
        pss.count, pss.people, pss.average,
        who.count, who.people, who.average,
        load.people, load.average,
        ...usageKeys.map((key) => usage[key]),
    ]);
    return toCsv([header, ...rows]);
};
