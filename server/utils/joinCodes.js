import crypto from 'crypto';

// Join codes for groups and classes. No 0/O/1/I so codes are easy to read out or type from a screenshot.
// 32 letters, so each random byte picks one evenly.
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_CODE_LENGTH = 6;
const TRIES = 8;

const JOIN_CODE_PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);

const generateJoinCode = () => Array.from(
    crypto.randomBytes(JOIN_CODE_LENGTH),
    (byte) => JOIN_CODE_ALPHABET[byte % JOIN_CODE_ALPHABET.length]
).join('');

// A code no document of `model` uses yet in its `joinCode` field.
export const uniqueJoinCode = async (model) => {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
        const joinCode = generateJoinCode();
        if (!(await model.exists({ joinCode }))) return joinCode;
    }
    throw new Error('Unable to generate a unique join code.');
};

// What a person typed, as a code: any case, spaces anywhere. Null when it can't be a code.
export const joinCodeFrom = (value) => {
    const code = typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : '';
    return JOIN_CODE_PATTERN.test(code) ? code : null;
};
