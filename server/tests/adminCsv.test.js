import { describe, test, expect } from 'vitest';
import { csvCell, overviewCsv, toCsv } from '../utils/adminCsv.js';

describe('csvCell', () => {
    test('writes numbers as they are and leaves null empty', () => {
        expect(csvCell(12)).toBe('12');
        expect(csvCell(11.7)).toBe('11.7');
        expect(csvCell(0)).toBe('0');
        expect(csvCell(null)).toBe('');
        expect(csvCell(undefined)).toBe('');
        expect(csvCell(Number.NaN)).toBe('');
    });

    test('keeps text from running as a formula', () => {
        for (const start of ['=', '+', '-', '@', '\t', '\r']) {
            expect(csvCell(`${start}HYPERLINK("x")`).replace(/^"/, '').startsWith(`'${start}`)).toBe(true);
        }
        expect(csvCell('=1+1')).toBe("'=1+1");
        expect(csvCell('Tasks added')).toBe('Tasks added');
    });

    test('quotes commas, quotes and line breaks', () => {
        expect(csvCell('a,b')).toBe('"a,b"');
        expect(csvCell('say "hi"')).toBe('"say ""hi"""');
        expect(csvCell('two\nlines')).toBe('"two\nlines"');
        expect(csvCell('=a,b')).toBe(`"'=a,b"`);
    });
});

describe('overviewCsv', () => {
    test('one header row, then one row per week with hidden averages left empty', () => {
        const row = (week, average) => ({
            week, signUps: 2, activeUsers: 5,
            pss: { count: 4, people: 3, average }, who: { count: 1, people: 1, average: null },
            load: { people: 0, average: null }, usage: { tasks: 7, notes: 1 },
        });
        const csv = overviewCsv({ weekly: [row('2026-11-30', 14.5), row('2026-12-07', null)], usageLabels: { tasks: 'Tasks added', notes: '=cmd' } });

        expect(csv.endsWith('\r\n')).toBe(true);
        expect(csv.trimEnd().split('\r\n')).toEqual([
            "Week of (Monday),Sign-ups,Active people,PSS-10 check-ins,PSS-10 people,PSS-10 average,WHO-5 check-ins,WHO-5 people,WHO-5 average,Workload people,Workload average,Tasks added,'=cmd",
            '2026-11-30,2,5,4,3,14.5,1,1,,0,,7,1',
            '2026-12-07,2,5,4,3,,1,1,,0,,7,1',
        ]);
    });

    test('toCsv joins rows with CRLF', () => {
        expect(toCsv([['a', 1], ['b', null]])).toBe('a,1\r\nb,\r\n');
    });
});
