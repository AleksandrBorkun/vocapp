import { PublicDeck, PublicDeckContent } from '@/lib/types';
import {
    addWordsToVocabDeck,
    createPublicDeck,
    fetchVocabDeck,
    findOrCreateVocabDeck,
    toWordKey,
} from '@/lib/utils/publicDecks';
import { useSyncExternalStore } from 'react';

const CHUNK_SIZE = 50;

export interface CopyTaskState {
    status: 'idle' | 'running' | 'done' | 'error';
    deckName: string;
    progress: number;
    total: number;
    error: string | null;
    newPublicDeckId: string | null;
}

const IDLE_STATE: CopyTaskState = {
    status: 'idle',
    deckName: '',
    progress: 0,
    total: 0,
    error: null,
    newPublicDeckId: null,
};

// Module-level so the task survives client-side navigation between pages.
let state = IDLE_STATE;
const listeners = new Set<() => void>();

function setState(next: Partial<CopyTaskState>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useCopyTask() {
    return useSyncExternalStore(subscribe, () => state, () => IDLE_STATE);
}

export function dismissCopyTask() {
    if (state.status !== 'running') {
        setState(IDLE_STATE);
    }
}

interface StartCopyInput {
    uid: string;
    ownerName: string;
    publicDeck: PublicDeck;
    content: PublicDeckContent;
}

export async function startPublicDeckCopy({ uid, ownerName, publicDeck, content }: StartCopyInput) {
    if (state.status === 'running') {
        return;
    }

    setState({
        ...IDLE_STATE,
        status: 'running',
        deckName: publicDeck.name,
        total: content.words.length,
    });

    try {
        const vocabDeck = await findOrCreateVocabDeck(uid, publicDeck);

        for (let start = 0; start < content.words.length; start += CHUNK_SIZE) {
            await addWordsToVocabDeck(vocabDeck.id, content.words.slice(start, start + CHUNK_SIZE));
            setState({ progress: Math.min(start + CHUNK_SIZE, content.words.length) });
        }

        const freshVocabDeck = await fetchVocabDeck(vocabDeck.id);

        if (!freshVocabDeck) {
            throw new Error('Vocabulary deck not found');
        }

        const newPublicDeckId = await createPublicDeck({
            ownerId: uid,
            ownerName,
            name: publicDeck.name,
            password: '',
            vocabDeck: freshVocabDeck,
            wordKeys: content.words.map((word) => toWordKey(word.word)),
            sourcePublicDeckId: publicDeck.id,
        });

        setState({ status: 'done', newPublicDeckId });
    } catch (error) {
        console.error('[publicDeckCopyTask] Copy failed:', error);
        setState({
            status: 'error',
            error: error instanceof Error ? error.message : 'Failed to copy deck',
        });
    }
}
