// The cards a group chat message can carry, by message type. A kind is one file here, its line below and
// its value in the message model's `type` enum. Each one exports:
//   type, bodyKey            the message type, and the `POST /messages` body key that asks for it
//   fields, hidden?          message paths it fills; `hidden` ones are never sent to a client
//   build(userId, value, { group })  answers { fields } to merge into the message, or a refusal
//   texts(messageData)       what the family-friendly filter reads
//   notice(message)          { type, what, title } for the group's notification
//   copies, copyKey?         [model, field] where a member's copy remembers what it came from: `copyKey(message)`,
//                            or 'message:<id>' without one
//   save?(message, userId)   for cards saved straight from the chat: what was saved, null when they already
//                            have it, or a refusal
import * as task from './task.js';
import * as schedule from './schedule.js';
import * as reviewer from './reviewer.js';
import * as subject from './subject.js';
import * as deck from './deck.js';
import * as event from './event.js';

export const CHAT_CARDS = Object.fromEntries([task, schedule, reviewer, subject, deck, event].map((card) => [card.type, card]));
