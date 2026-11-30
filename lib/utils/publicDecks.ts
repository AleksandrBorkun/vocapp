import { db } from '@/lib/firebase';
import { Deck, PublicDeck, PublicDeckContent, PublicWord, Word } from '@/lib/types';
import { getLanguageName, normalizeLanguageCode } from '@/lib/utils/languageMapper';
import {
    DocumentData,
    Firestore,
    addDoc,
    arrayRemove,
    arrayUnion,
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    setDoc,
    updateDoc,
    where,
    writeBatch,
} from 'firebase/firestore';

const PUBLIC_DECKS = 'publicDecks';

type LanguagePair = Pick<Deck, 'study' | 'language'>;

function requireDb(): Firestore {
    if (!db) {
        throw new Error('Firebase not initialized');
    }

    return db;
}

export function toWordKey(word: string) {
    return word.trim().toLowerCase();
}

export function isSameLanguagePair(left: LanguagePair, right: LanguagePair) {
    return (
        normalizeLanguageCode(left.study) === normalizeLanguageCode(right.study) &&
        normalizeLanguageCode(left.language) === normalizeLanguageCode(right.language)
    );
}

// The content doc ID is the hash, so knowing the password is the only way to read it.
export async function hashAccess(publicDeckId: string, password: string) {
    const data = new TextEncoder().encode(`${publicDeckId}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);

    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
}

function toPublicWord(word: Word): PublicWord {
    const result: PublicWord = { word: word.word, translation: word.translation };

    if (word.example) result.example = word.example;
    if (word.picture) result.picture = word.picture;
    if (word.pronunciation) result.pronunciation = word.pronunciation;
    if (word.contextNote) result.contextNote = word.contextNote;

    return result;
}

function buildContent(keys: string[], vocabWords: Word[]): PublicDeckContent {
    const wordsByKey = new Map(vocabWords.map((word) => [toWordKey(word.word), word]));
    const wordKeys = Array.from(new Set(keys)).filter((key) => wordsByKey.has(key));

    return {
        wordKeys,
        words: wordKeys.map((key) => toPublicWord(wordsByKey.get(key)!)),
    };
}

function toDate(value: unknown) {
    if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
        return (value as { toDate: () => Date }).toDate();
    }

    return new Date();
}

function toPublicDeck(id: string, data: DocumentData): PublicDeck {
    return {
        id,
        ownerId: data.ownerId,
        ownerName: data.ownerName ?? '',
        name: data.name,
        study: data.study,
        language: data.language,
        vocabDeckId: data.vocabDeckId,
        hasPassword: Boolean(data.hasPassword),
        wordCount: data.wordCount ?? 0,
        sourcePublicDeckId: data.sourcePublicDeckId,
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
    };
}

function contentRef(publicDeckId: string, accessHash: string) {
    return doc(requireDb(), PUBLIC_DECKS, publicDeckId, 'content', accessHash);
}

function ownerSecretRef(publicDeckId: string) {
    return doc(requireDb(), PUBLIC_DECKS, publicDeckId, 'private', 'owner');
}

export async function fetchPublicDeck(publicDeckId: string) {
    const snap = await getDoc(doc(requireDb(), PUBLIC_DECKS, publicDeckId));

    return snap.exists() ? toPublicDeck(snap.id, snap.data()) : null;
}

export async function fetchOwnedPublicDecks(uid: string, vocabDeckId?: string) {
    const constraints = [where('ownerId', '==', uid)];

    if (vocabDeckId) {
        constraints.push(where('vocabDeckId', '==', vocabDeckId));
    }

    const snap = await getDocs(query(collection(requireDb(), PUBLIC_DECKS), ...constraints));

    return snap.docs
        .map((entry) => toPublicDeck(entry.id, entry.data()))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function fetchAcceptedAccessHashes(uid: string) {
    const snap = await getDoc(doc(requireDb(), 'users', uid));

    return (snap.data()?.acceptedPublicDecks ?? {}) as Record<string, string>;
}

export async function fetchAcceptedPublicDecks(uid: string) {
    const hashes = await fetchAcceptedAccessHashes(uid);
    const decks = await Promise.all(Object.keys(hashes).map((id) => fetchPublicDeck(id)));

    return decks.filter((deck): deck is PublicDeck => deck !== null && deck.ownerId !== uid);
}

export async function fetchPublicDeckContent(publicDeckId: string, accessHash: string) {
    const snap = await getDoc(contentRef(publicDeckId, accessHash));

    if (!snap.exists()) {
        return null;
    }

    const data = snap.data();

    return {
        wordKeys: data.wordKeys ?? [],
        words: data.words ?? [],
    } as PublicDeckContent;
}

async function fetchOwnerAccessHash(publicDeckId: string) {
    const snap = await getDoc(ownerSecretRef(publicDeckId));
    const accessHash = snap.data()?.accessHash;

    if (typeof accessHash !== 'string') {
        throw new Error('Public deck access key not found');
    }

    return accessHash;
}

export async function fetchOwnedPublicDeckContent(publicDeckId: string) {
    const accessHash = await fetchOwnerAccessHash(publicDeckId);

    return (await fetchPublicDeckContent(publicDeckId, accessHash)) ?? { wordKeys: [], words: [] };
}

export async function fetchVocabDeck(deckId: string): Promise<Deck | null> {
    const snap = await getDoc(doc(requireDb(), 'decks', deckId));

    if (!snap.exists()) {
        return null;
    }

    const data = snap.data();

    return {
        id: snap.id,
        name: data.name,
        description: data.description,
        study: data.study,
        language: data.language,
        words: data.words || [],
        createdAt: toDate(data.createdAt),
    };
}

export interface CreatePublicDeckInput {
    ownerId: string;
    ownerName: string;
    name: string;
    password: string;
    vocabDeck: Pick<Deck, 'id' | 'study' | 'language' | 'words'>;
    wordKeys?: string[];
    sourcePublicDeckId?: string;
}

export async function createPublicDeck(input: CreatePublicDeckInput) {
    const firestore = requireDb();
    const metaRef = doc(collection(firestore, PUBLIC_DECKS));
    const accessHash = await hashAccess(metaRef.id, input.password);
    const content = buildContent(input.wordKeys ?? [], input.vocabDeck.words);
    const now = new Date();

    // Meta must exist before subdocs: their rules check the parent's ownerId.
    await setDoc(metaRef, {
        ownerId: input.ownerId,
        ownerName: input.ownerName,
        name: input.name.trim(),
        study: input.vocabDeck.study,
        language: input.vocabDeck.language,
        vocabDeckId: input.vocabDeck.id,
        hasPassword: input.password.length > 0,
        wordCount: content.wordKeys.length,
        ...(input.sourcePublicDeckId ? { sourcePublicDeckId: input.sourcePublicDeckId } : {}),
        createdAt: now,
        updatedAt: now,
    });

    const batch = writeBatch(firestore);
    batch.set(contentRef(metaRef.id, accessHash), content);
    batch.set(ownerSecretRef(metaRef.id), { accessHash });
    batch.set(
        doc(firestore, 'users', input.ownerId),
        { publicDeckIDs: arrayUnion(metaRef.id) },
        { merge: true },
    );
    await batch.commit();

    return metaRef.id;
}

export async function renamePublicDeck(publicDeckId: string, name: string) {
    await updateDoc(doc(requireDb(), PUBLIC_DECKS, publicDeckId), {
        name: name.trim(),
        updatedAt: new Date(),
    });
}

export async function deletePublicDeck(uid: string, publicDeckId: string) {
    const firestore = requireDb();
    const accessHash = await fetchOwnerAccessHash(publicDeckId);
    const batch = writeBatch(firestore);

    batch.delete(contentRef(publicDeckId, accessHash));
    batch.delete(ownerSecretRef(publicDeckId));
    batch.delete(doc(firestore, PUBLIC_DECKS, publicDeckId));
    batch.update(doc(firestore, 'users', uid), {
        publicDeckIDs: arrayRemove(publicDeckId),
    });
    await batch.commit();
}

export async function setPublicDeckPassword(publicDeckId: string, password: string) {
    const firestore = requireDb();
    const oldHash = await fetchOwnerAccessHash(publicDeckId);
    const newHash = await hashAccess(publicDeckId, password);

    if (oldHash === newHash) {
        return;
    }

    const content = (await fetchPublicDeckContent(publicDeckId, oldHash)) ?? {
        wordKeys: [],
        words: [],
    };
    const batch = writeBatch(firestore);

    batch.set(contentRef(publicDeckId, newHash), content);
    batch.delete(contentRef(publicDeckId, oldHash));
    batch.set(ownerSecretRef(publicDeckId), { accessHash: newHash });
    batch.update(doc(firestore, PUBLIC_DECKS, publicDeckId), {
        hasPassword: password.length > 0,
        updatedAt: new Date(),
    });
    await batch.commit();
}

async function writeOwnedContent(publicDeckId: string, content: PublicDeckContent) {
    const firestore = requireDb();
    const accessHash = await fetchOwnerAccessHash(publicDeckId);
    const batch = writeBatch(firestore);

    batch.set(contentRef(publicDeckId, accessHash), content);
    batch.update(doc(firestore, PUBLIC_DECKS, publicDeckId), {
        wordCount: content.wordKeys.length,
        updatedAt: new Date(),
    });
    await batch.commit();
}

async function setPublicDeckWordKeys(publicDeckId: string, wordKeys: string[]) {
    const meta = await fetchPublicDeck(publicDeckId);

    if (!meta) {
        throw new Error('Public deck not found');
    }

    const vocabDeck = await fetchVocabDeck(meta.vocabDeckId);

    if (!vocabDeck) {
        throw new Error('Vocabulary deck not found');
    }

    await writeOwnedContent(publicDeckId, buildContent(wordKeys, vocabDeck.words));
}

export async function addWordKeysToPublicDeck(publicDeckId: string, keys: string[]) {
    const content = await fetchOwnedPublicDeckContent(publicDeckId);

    await setPublicDeckWordKeys(publicDeckId, [...content.wordKeys, ...keys]);
}

export async function removeWordKeysFromPublicDeck(publicDeckId: string, keys: string[]) {
    const content = await fetchOwnedPublicDeckContent(publicDeckId);
    const removed = new Set(keys);

    await setPublicDeckWordKeys(
        publicDeckId,
        content.wordKeys.filter((key) => !removed.has(key)),
    );
}

// Re-copies referenced vocabulary words into every public deck built on this vocabulary.
export async function syncOwnedPublicDecks(
    uid: string,
    vocabDeckId: string,
    vocabWords: Word[],
    renamedKeys: Record<string, string> = {},
) {
    const ownedDecks = await fetchOwnedPublicDecks(uid, vocabDeckId);

    await Promise.all(
        ownedDecks.map(async (publicDeck) => {
            const content = await fetchOwnedPublicDeckContent(publicDeck.id);
            const keys = content.wordKeys.map((key) => renamedKeys[key] ?? key);
            const nextContent = buildContent(keys, vocabWords);

            if (JSON.stringify(nextContent) !== JSON.stringify(content)) {
                await writeOwnedContent(publicDeck.id, nextContent);
            }
        }),
    );
}

export async function acceptPublicDeck(uid: string, publicDeckId: string, password: string) {
    const accessHash = await hashAccess(publicDeckId, password);
    const content = await fetchPublicDeckContent(publicDeckId, accessHash);

    if (!content) {
        return false;
    }

    await setDoc(
        doc(requireDb(), 'users', uid),
        { acceptedPublicDecks: { [publicDeckId]: accessHash } },
        { merge: true },
    );

    return true;
}

export async function findOrCreateVocabDeck(uid: string, pair: LanguagePair) {
    const firestore = requireDb();
    const userSnap = await getDoc(doc(firestore, 'users', uid));
    const vocabIDs: string[] = userSnap.data()?.vocabIDs ?? [];

    for (const deckId of vocabIDs) {
        const deck = await fetchVocabDeck(deckId);

        if (deck && isSameLanguagePair(deck, pair)) {
            return deck;
        }
    }

    const createdAt = new Date();
    const newDeck = {
        name: getLanguageName(pair.study),
        description: '',
        study: pair.study,
        language: pair.language,
        words: [] as Word[],
        userId: uid,
        createdAt,
    };
    const deckRef = await addDoc(collection(firestore, 'decks'), newDeck);

    await setDoc(
        doc(firestore, 'users', uid),
        { vocabIDs: arrayUnion(deckRef.id) },
        { merge: true },
    );

    return {
        id: deckRef.id,
        name: newDeck.name,
        description: newDeck.description,
        study: newDeck.study,
        language: newDeck.language,
        words: [],
        createdAt,
    } as Deck;
}

// Reads the deck fresh so it is safe to call outside of React state (e.g. background copy).
export async function addWordsToVocabDeck(deckId: string, words: PublicWord[]) {
    const deck = await fetchVocabDeck(deckId);

    if (!deck) {
        throw new Error('Vocabulary deck not found');
    }

    const existingKeys = new Set(deck.words.map((word) => toWordKey(word.word)));
    const wordsToAdd: Word[] = [];

    for (const word of words) {
        const key = toWordKey(word.word);
        const translation = word.translation.trim().toLowerCase();

        if (!key || !translation || existingKeys.has(key)) {
            continue;
        }

        existingKeys.add(key);
        wordsToAdd.push({ ...word, word: key, translation, accuracy: 0 });
    }

    if (wordsToAdd.length > 0) {
        await updateDoc(doc(requireDb(), 'decks', deckId), {
            words: [...deck.words, ...wordsToAdd],
        });
    }

    return wordsToAdd.length;
}

export function getPublicDeckShareUrl(publicDeckId: string) {
    return `${window.location.origin}/public-deck/${publicDeckId}`;
}

export async function sharePublicDeck(publicDeck: Pick<PublicDeck, 'id' | 'name'>) {
    const url = getPublicDeckShareUrl(publicDeck.id);

    if (typeof navigator.share === 'function') {
        try {
            await navigator.share({ title: publicDeck.name, url });
            return 'shared' as const;
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                return 'cancelled' as const;
            }
        }
    }

    await navigator.clipboard.writeText(url);

    return 'copied' as const;
}
