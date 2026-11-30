export interface QuestCompletionEntry {
    questId: string;
    completedAt: string;
}

export interface LanguageQuestProgress {
    totalXp: number;
    streak: number;
    lastCompletedOn?: string | null;
    updatedAt?: string | null;
    completedToday?: QuestCompletionEntry[];
}

export type QuestProgressByLanguage = Record<string, LanguageQuestProgress>;

export interface User {
    vocabIDs: string[];
    nativeLanguage: string; // language code e.g. "en", "es", "fr"
    name: string;
    tier: "free" | "paid";
    questProgress?: QuestProgressByLanguage;
    publicDeckIDs?: string[];
    // Maps accepted public deck ID to the access hash proving the password was entered.
    acceptedPublicDecks?: Record<string, string>;
}

export type PublicWord = Omit<Word, 'accuracy'>;

export interface PublicDeck {
    id: string;
    ownerId: string;
    ownerName: string;
    name: string;
    study: string;
    language: string;
    vocabDeckId: string;
    hasPassword: boolean;
    wordCount: number;
    sourcePublicDeckId?: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface PublicDeckContent {
    wordKeys: string[];
    words: PublicWord[];
}

export interface Deck {
    id: string;
    name: string;
    description: string;
    study: string; // Language code to study e.g. "DK", "ES"
    language: string; // Native language code e.g. "EN", "ES"
    words: Word[];
    createdAt: Date;
}

export interface Word {
    word: string; // Word to study
    translation: string;
    example?: string; // Sentence where word is used
    picture?: string; // Image URL from Pixabay
    pronunciation?: string;
    contextNote?: string;
    accuracy: number; // Number from 0 to 1, shows how often you guess correctly
}
