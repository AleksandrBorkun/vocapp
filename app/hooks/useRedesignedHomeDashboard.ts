"use client";

import {
    BottomTabItemViewModel,
    CompletedQuestViewModel,
    QuestCardViewModel,
    QuestsHeaderViewModel,
    XpProgressViewModel,
} from "@/app/components/redesigned/quests/types";
import { getUserDocument } from "@/lib/firebase";
import {
    getRedesignedQuestById,
    redesignedQuestDefinitions,
} from "@/lib/redesigned/quests";
import { Deck, LanguageQuestProgress, User } from "@/lib/types";
import {
    clearActiveDeckIdCookie,
    getActiveDeckIdCookie,
    setActiveDeckIdCookie,
} from "@/lib/utils/activeDeckCookie";
import {
    getLanguageName,
    normalizeLanguageCode,
} from "@/lib/utils/languageMapper";
import { User as FirebaseUser } from "firebase/auth";
import { useEffect, useMemo, useState } from "react";

const XP_PER_LEVEL = 150;
const DEFAULT_PROGRESS: LanguageQuestProgress = {
    totalXp: 0,
    streak: 0,
    lastCompletedOn: null,
    updatedAt: null,
    completedToday: [],
};

const QUESTS: QuestCardViewModel[] = redesignedQuestDefinitions.map(
    ({ routeSegment, ...quest }) => quest,
);

const TABS: Omit<BottomTabItemViewModel, "active">[] = [
    { id: "quests", label: "Quests", icon: "⚡" },
    { id: "decks", label: "Decks", icon: "🃏" },
    { id: "add", label: "Add", icon: "➕" },
    { id: "profile", label: "Profile", icon: "👤" },
];

export type RedesignedTabId = "quests" | "decks" | "add" | "profile";

export function getRedesignedTabs(
    activeTab: RedesignedTabId,
): BottomTabItemViewModel[] {
    return TABS.map((tab) => ({
        ...tab,
        active: tab.id === activeTab,
    }));
}

export interface RedesignedHomeDashboardState {
    loading: boolean;
    error: string | null;
    activeDeck: Deck | null;
    header: QuestsHeaderViewModel;
    progress: XpProgressViewModel;
    quests: QuestCardViewModel[];
    completed: CompletedQuestViewModel[];
    tabs: BottomTabItemViewModel[];
    emptyQuestMessage: string | null;
    emptyCompletedMessage: string | null;
}

function formatDateLabel(date: Date) {
    return new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
    }).format(date);
}

function formatGreeting(name: string, now: Date) {
    const hour = now.getHours();
    const salutation =
        hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const safeName = name.trim() || "there";

    return `${salutation}, ${safeName} 👋`;
}

function isSameCalendarDay(left: Date, right: Date) {
    return (
        left.getFullYear() === right.getFullYear() &&
        left.getMonth() === right.getMonth() &&
        left.getDate() === right.getDate()
    );
}

function formatCompletedTime(timestamp: string) {
    const completedAt = new Date(timestamp);

    if (Number.isNaN(completedAt.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    })
        .format(completedAt)
        .toLowerCase();
}

function getCompletedQuests(
    progress: LanguageQuestProgress,
    now: Date,
): CompletedQuestViewModel[] {
    return (progress.completedToday ?? [])
        .map((entry) => {
            const quest = getRedesignedQuestById(entry.questId);
            const completedAt = new Date(entry.completedAt);

            if (!quest || Number.isNaN(completedAt.getTime())) {
                return null;
            }

            if (!isSameCalendarDay(completedAt, now)) {
                return null;
            }

            return {
                timestamp: completedAt.getTime(),
                item: {
                    id: quest.id,
                    name: quest.name,
                    rewardXp: quest.rewardXp,
                    completedAt: formatCompletedTime(entry.completedAt),
                },
            };
        })
        .filter(
            (
                entry,
            ): entry is { timestamp: number; item: CompletedQuestViewModel } =>
                entry !== null,
        )
        .sort((left, right) => right.timestamp - left.timestamp)
        .map(({ item }) => item);
}

export function getLevelTitle(level: number) {
    if (level <= 2) {
        return "Beginner";
    }

    if (level <= 5) {
        return "Explorer";
    }

    if (level <= 8) {
        return "Intermediate";
    }

    if (level <= 12) {
        return "Advanced";
    }

    return "Expert";
}

export function toProgressViewModel(
    progress: LanguageQuestProgress,
): XpProgressViewModel {
    const totalXp = Math.max(progress.totalXp, 0);
    const level = Math.floor(totalXp / XP_PER_LEVEL) + 1;
    const currentXp = totalXp % XP_PER_LEVEL;
    const remainingXp = XP_PER_LEVEL - currentXp;

    return {
        level,
        title: getLevelTitle(level),
        currentXp,
        targetXp: XP_PER_LEVEL,
        remainingLabel: `${remainingXp} XP to Level ${level + 1} - keep going!`,
    };
}

function resolveActiveDeck(decks: Deck[], preferredDeckId: string | null) {
    if (decks.length === 0) {
        return null;
    }

    return decks.find((deck) => deck.id === preferredDeckId) ?? decks[0];
}

function getLanguageProgress(userDoc: User | null, activeDeck: Deck | null) {
    if (!userDoc?.questProgress || !activeDeck?.study) {
        return DEFAULT_PROGRESS;
    }

    const languageCode = normalizeLanguageCode(activeDeck.study);

    return userDoc.questProgress[languageCode] ?? DEFAULT_PROGRESS;
}

export function useRedesignedHomeDashboard(
    user: FirebaseUser | null,
    decks: Deck[],
    decksReady: boolean,
): RedesignedHomeDashboardState {
    const [userDoc, setUserDoc] = useState<User | null>(null);
    const [preferredDeckId, setPreferredDeckId] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setPreferredDeckId(getActiveDeckIdCookie());
    }, []);

    useEffect(() => {
        let cancelled = false;

        async function loadUserDocument() {
            if (!user) {
                setUserDoc(null);
                setError(null);
                setLoading(false);
                return;
            }

            try {
                setLoading(true);
                setError(null);

                const nextUserDoc = await getUserDocument(user.uid);

                if (cancelled) {
                    return;
                }

                setUserDoc(nextUserDoc);
            } catch (loadError) {
                if (cancelled) {
                    return;
                }

                setError(
                    loadError instanceof Error
                        ? loadError.message
                        : "Failed to load home dashboard",
                );
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        loadUserDocument();

        return () => {
            cancelled = true;
        };
    }, [user]);

    const activeDeck = useMemo(
        () => resolveActiveDeck(decks, preferredDeckId),
        [decks, preferredDeckId],
    );

    useEffect(() => {
        // Decks can be briefly empty before auth/fetch settles; don't wipe the cookie then.
        if (!decksReady || decks.length === 0) {
            return;
        }

        if (!activeDeck) {
            clearActiveDeckIdCookie();

            if (preferredDeckId !== null) {
                setPreferredDeckId(null);
            }

            return;
        }

        if (preferredDeckId !== activeDeck.id) {
            setActiveDeckIdCookie(activeDeck.id);
            setPreferredDeckId(activeDeck.id);
        }
    }, [activeDeck, decks.length, decksReady, preferredDeckId]);

    const now = new Date();
    const profileName = userDoc?.name ?? user?.displayName ?? user?.email ?? "";
    const languageLabel = activeDeck
        ? getLanguageName(activeDeck.study)
        : "No active deck";
    const languageProgress = getLanguageProgress(userDoc, activeDeck);
    const quests = activeDeck ? QUESTS : [];
    const completed = getCompletedQuests(languageProgress, now);

    return {
        loading,
        error,
        activeDeck,
        header: {
            dateLabel: formatDateLabel(now),
            languageLabel,
            greeting: formatGreeting(profileName, now),
            streak: languageProgress.streak,
        },
        progress: toProgressViewModel(languageProgress),
        quests,
        completed,
        tabs: getRedesignedTabs("quests"),
        emptyQuestMessage: activeDeck
            ? null
            : "Create or open a deck to start today's quests.",
        emptyCompletedMessage: "No quests completed yet today.",
    };
}