import { Deck, PublicDeck } from '@/lib/types';
import {
    fetchAcceptedPublicDecks,
    fetchOwnedPublicDecks,
    isSameLanguagePair,
} from '@/lib/utils/publicDecks';
import { User as FirebaseUser } from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';

type VocabDeckRef = Pick<Deck, 'id' | 'study' | 'language'>;

/** Public decks owned or accepted by the user, scoped to one vocabulary deck's language pair. */
export function usePublicDecks(user: FirebaseUser | null, vocabDeck: VocabDeckRef | null) {
    const [owned, setOwned] = useState<PublicDeck[]>([]);
    const [accepted, setAccepted] = useState<PublicDeck[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [loadedDeckId, setLoadedDeckId] = useState<string | null>(null);
    const uid = user?.uid;
    const vocabDeckId = vocabDeck?.id;
    const study = vocabDeck?.study;
    const language = vocabDeck?.language;

    const reload = useCallback(async () => {
        if (!uid || !vocabDeckId || !study || !language) {
            setOwned([]);
            setAccepted([]);
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError(null);
            const pair = { study, language };
            const [ownedDecks, acceptedDecks] = await Promise.all([
                fetchOwnedPublicDecks(uid, vocabDeckId),
                fetchAcceptedPublicDecks(uid),
            ]);

            setOwned(ownedDecks);
            setAccepted(acceptedDecks.filter((deck) => isSameLanguagePair(deck, pair)));
            setLoadedDeckId(vocabDeckId);
        } catch (err) {
            console.error('[usePublicDecks] Failed to load public decks:', err);
            setError(err instanceof Error ? err.message : 'Failed to load public decks');
        } finally {
            setLoading(false);
        }
    }, [uid, vocabDeckId, study, language]);

    useEffect(() => {
        void reload();
    }, [reload]);

    // True once owned/accepted reflect the current vocabulary deck.
    const ready = !loading && vocabDeckId !== undefined && loadedDeckId === vocabDeckId;

    return { owned, accepted, loading, ready, error, reload };
}
