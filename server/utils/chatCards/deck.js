import flashcardDeckModel from '../../models/flashcardDeckModel.js';
import { isId } from '../httpErrors.js';
import { deckSnapshot, deckTexts, saveDeck } from '../deckShare.js';
import { notFound } from './notFound.js';

export const type = 'deck';
export const bodyKey = 'deckId';
export const fields = ['deck'];
export const hidden = ['deckContent'];
export const copies = [flashcardDeckModel, 'copiedFrom'];
export const texts = deckTexts;
export const save = saveDeck;

export const build = async (userId, deckId) => {
    const deck = isId(deckId) ? await flashcardDeckModel.findOne({ _id: deckId, owner: userId }) : null;
    if (!deck) return notFound('Deck');
    const snapshot = await deckSnapshot(deck);
    return snapshot.error ? snapshot : { fields: { type, ...snapshot } };
};

export const notice = (message) => ({ type: 'group_share', what: 'a flashcard deck', title: message.deck.title });
