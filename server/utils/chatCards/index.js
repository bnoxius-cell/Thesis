// The cards a group chat message can carry, by message type. A kind is one file here, its line below and
// its value in the message model's `type` enum. Each one exports:
//   type, bodyKey            the message type, and the `POST /messages` body key that asks for it
//   fields, hidden?          message paths it fills; `hidden` ones are never sent to a client
//   build(userId, value, { group })  answers { fields } to merge into the message, or a refusal
//   texts(messageData)       what the family-friendly filter reads
//   notice(message)          { type, what, title } for the group's notification
//   copies, copyKey?         [model, field] where a member's copy remembers what it came from: `copyKey(message)`,
//                            or 'message:<id>' without one
//   live?(message, context)  state that changes after sending, for the poll's `changes`. Kinds with `copies`
//                            get the added counts without exporting it.
//   liveFields?              message paths `live` reads, besides type and sender
//   save?(message, userId)   for cards saved straight from the chat: what was saved, null when they already
//                            have it, or a refusal
import * as task from './task.js';
import * as schedule from './schedule.js';
import * as reviewer from './reviewer.js';
import * as subject from './subject.js';
import * as deck from './deck.js';
import * as event from './event.js';
import { sameId, isMember } from '../groupRoles.js';

const liveAdded = (message, context) => ({ added: addedCounts(message, context) });

export const CHAT_CARDS = Object.fromEntries([task, schedule, reviewer, subject, deck, event]
    .map((card) => [card.type, card.copies ? { live: liveAdded, ...card } : card]));

const COPY_CARDS = Object.values(CHAT_CARDS).filter((card) => card.copies);
const NOBODY = new Set();

// What a member's own copy of this card would remember it by.
const copyKeyOf = (message) => CHAT_CARDS[message.type].copyKey?.(message) ?? `message:${message._id}`;

// Card type -> copy key -> ids of the members who have a copy. One query per kind, however many messages.
const findHolders = async (messages, memberIds) => new Map(await Promise.all(COPY_CARDS.map(async ({ type, copies: [model, field] }) => {
    const keys = messages.filter((m) => m.type === type).map(copyKeyOf);
    const found = keys.length
        ? await model.find({ owner: { $in: memberIds }, [field]: { $in: keys } }).select(`owner ${field}`).lean()
        : [];
    const byKey = new Map();
    for (const copy of found) {
        for (const key of [copy[field]].flat()) {
            if (!byKey.has(key)) byKey.set(key, new Set());
            byKey.get(key).add(String(copy.owner));
        }
    }
    return [type, byKey];
})));

// What the card helpers below need to know about `messages`, read once for all of them.
export const cardContext = async (messages, group) => ({ group, holders: await findHolders(messages, group.members) });

const holdersOf = (message, { holders }) => holders.get(message.type).get(copyKeyOf(message)) ?? NOBODY;

export const hasCopy = (message, userId, context) => holdersOf(message, context).has(String(userId));

// "3 of 4 added this": how many of the members besides the sender have a copy, never which ones.
// Nothing to count once the sender is out of the group.
export const addedCounts = (message, context) => {
    const { group } = context;
    const senderId = message.sender?._id ?? message.sender;
    if (!isMember(group, senderId)) return { count: 0, of: 0 };
    const others = group.members.filter((member) => !sameId(member, senderId));
    const holders = holdersOf(message, context);
    return { count: others.filter((member) => holders.has(String(member))).length, of: others.length };
};
