import { getWordsToLearnCookie } from '@/lib/utils/activeDeckCookie';
import { fetchOwnedPublicDeckContent, fetchPublicDeck } from '@/lib/utils/publicDecks';
import { useEffect, useState } from 'react';

/** Word keys the games are limited to, or null when "All vocabulary" is selected. */
export function useWordsToLearnFilter(deckId: string, uid: string | undefined) {
    const [allowedKeys, setAllowedKeys] = useState<Set<string> | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            const publicDeckId = getWordsToLearnCookie();
            let keys: Set<string> | null = null;

            try {
                if (publicDeckId) {
                    const meta = await fetchPublicDeck(publicDeckId);

                    if (
                        meta &&
                        meta.vocabDeckId === deckId &&
                        meta.ownerId === uid
                    ) {
                        const content = await fetchOwnedPublicDeckContent(publicDeckId);
                        keys = new Set(content.wordKeys);
                    }
                }
            } catch (error) {
                console.error('[useWordsToLearnFilter] Falling back to all vocabulary:', error);
            }

            if (!cancelled) {
                setAllowedKeys(keys);
                setReady(true);
            }
        }

        setReady(false);

        if (!uid) {
            return;
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [deckId, uid]);

    return { allowedKeys, ready };
}
