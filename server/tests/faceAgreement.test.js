import { describe, test, expect } from 'vitest';
import { disagreesWithSurvey } from '@/features/facecheck/surveyAgreement.js';

describe('disagreesWithSurvey', () => {
    test('a low PSS-10 with a more tense face disagrees', () => {
        expect(disagreesWithSurvey('pss', 9, 'more-tense')).toBe(true);
    });

    test('a high PSS-10 with a more relaxed face disagrees', () => {
        expect(disagreesWithSurvey('pss', 30, 'more-relaxed')).toBe(true);
    });

    test('a good WHO-5 with a more tense face disagrees, a hard stretch with a relaxed one too', () => {
        expect(disagreesWithSurvey('who', 70, 'more-tense')).toBe(true);
        expect(disagreesWithSurvey('who', 20, 'more-relaxed')).toBe(true);
    });

    test('the same direction, a usual face and a first reading never disagree', () => {
        expect(disagreesWithSurvey('pss', 9, 'more-relaxed')).toBe(false);
        expect(disagreesWithSurvey('pss', 30, 'more-tense')).toBe(false);
        expect(disagreesWithSurvey('pss', 9, 'usual')).toBe(false);
        expect(disagreesWithSurvey('pss', 9, 'learning')).toBe(false);
    });

    test('a middle score disagrees with nothing', () => {
        expect(disagreesWithSurvey('pss', 17, 'more-tense')).toBe(false);
        expect(disagreesWithSurvey('who', 40, 'more-relaxed')).toBe(false);
    });
});
