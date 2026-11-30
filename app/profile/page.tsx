"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import ErrorState from "@/app/components/common/ErrorState";
import FullPageLoading from "@/app/components/common/FullPageLoading";
import RedesignedThemeProvider from "@/app/components/redesigned/RedesignedThemeProvider";
import ProfileScreen from "@/app/components/redesigned/profile/ProfileScreen";
import {
  RedesignedTabId,
  getRedesignedTabs,
  toProgressViewModel,
} from "@/app/hooks/useRedesignedHomeDashboard";
import { useAuth } from "@/app/hooks/useAuth";
import { useDecks } from "@/app/hooks/useDecks";
import { getUserDocument } from "@/lib/firebase";
import { getTranslation } from "@/lib/translations";
import { LanguageQuestProgress, User } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";
import {
  clearActiveDeckIdCookie,
  getActiveDeckIdCookie,
  setActiveDeckIdCookie,
} from "@/lib/utils/activeDeckCookie";
import {
  getLanguageName,
  normalizeLanguageCode,
} from "@/lib/utils/languageMapper";

const DEFAULT_PROGRESS: LanguageQuestProgress = {
  totalXp: 0,
  streak: 0,
  lastCompletedOn: null,
  updatedAt: null,
};

const LANGUAGE_FLAGS: Record<string, string> = {
  ar: "🇸🇦",
  cs: "🇨🇿",
  da: "🇩🇰",
  de: "🇩🇪",
  el: "🇬🇷",
  en: "🇬🇧",
  es: "🇪🇸",
  fi: "🇫🇮",
  fr: "🇫🇷",
  he: "🇮🇱",
  hi: "🇮🇳",
  hu: "🇭🇺",
  id: "🇮🇩",
  it: "🇮🇹",
  ja: "🇯🇵",
  ko: "🇰🇷",
  ms: "🇲🇾",
  nl: "🇳🇱",
  no: "🇳🇴",
  pl: "🇵🇱",
  pt: "🇵🇹",
  ro: "🇷🇴",
  ru: "🇷🇺",
  sv: "🇸🇪",
  th: "🇹🇭",
  tr: "🇹🇷",
  uk: "🇺🇦",
  vi: "🇻🇳",
  zh: "🇨🇳",
};

function resolveDeckId(
  decks: { id: string }[],
  preferredDeckId: string | null,
) {
  if (decks.length === 0) {
    return null;
  }

  return decks.find((deck) => deck.id === preferredDeckId)?.id ?? decks[0].id;
}

function formatSinceLabel(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
  }).format(date);
}

function getLanguageFlag(code: string) {
  return LANGUAGE_FLAGS[normalizeLanguageCode(code)] ?? "🌐";
}

function formatCompactNumber(value: number) {
  if (value >= 1000) {
    return new Intl.NumberFormat("en", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }

  return `${value}`;
}

export default function ProfilePage() {
  const router = useRouter();
  const [userDoc, setUserDoc] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const {
    user,
    loading: authLoading,
    error: authError,
  } = useAuth({
    requireAuth: true,
    requireOnboarding: true,
    redirectTo: "/login",
  });
  const { decks, loading: decksLoading, error: decksError } = useDecks(user);

  useEffect(() => {
    setActiveDeckId(getActiveDeckIdCookie());
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadUserProfile() {
      if (!user) {
        setUserDoc(null);
        setProfileError(null);
        setProfileLoading(false);
        return;
      }

      try {
        setProfileLoading(true);
        setProfileError(null);
        const nextUserDoc = await getUserDocument(user.uid);

        if (!cancelled) {
          setUserDoc(nextUserDoc);
        }
      } catch (error) {
        if (!cancelled) {
          setProfileError(
            error instanceof Error ? error.message : "Failed to load profile",
          );
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    loadUserProfile();

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    // Decks can be briefly empty before auth/fetch settles; don't wipe the cookie then.
    if (decksLoading || decks.length === 0) {
      return;
    }

    const resolvedDeckId = resolveDeckId(decks, getActiveDeckIdCookie());

    if (!resolvedDeckId) {
      if (activeDeckId !== null) {
        clearActiveDeckIdCookie();
        setActiveDeckId(null);
      }

      return;
    }

    if (resolvedDeckId !== activeDeckId) {
      setActiveDeckIdCookie(resolvedDeckId);
      setActiveDeckId(resolvedDeckId);
    }
  }, [activeDeckId, decks, decksLoading]);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setToastMessage(null);
    }, 2200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [toastMessage]);

  const activeDeck = useMemo(
    () => decks.find((deck) => deck.id === activeDeckId) ?? decks[0] ?? null,
    [activeDeckId, decks],
  );

  const deckCards = useMemo(() => {
    const activeLanguageCode = activeDeck
      ? normalizeLanguageCode(activeDeck.study)
      : null;

    return decks
      .map((deck) => {
        const languageCode = normalizeLanguageCode(deck.study);
        const wordCount = deck.words.length;
        const mastery =
          wordCount > 0
            ? Math.round(
                (deck.words.reduce((sum, word) => sum + word.accuracy, 0) /
                  wordCount) *
                  100,
              )
            : 0;

        return {
          deckId: deck.id,
          deckName: deck.name,
          languageCode,
          languageName: getLanguageName(languageCode),
          flag: getLanguageFlag(languageCode),
          meta: getTranslation("profile.decks.meta", {
            language: getLanguageName(languageCode),
            count: wordCount,
            since: formatSinceLabel(deck.createdAt),
          }),
          progressLabel:
            wordCount > 0
              ? getTranslation("profile.decks.mastered", { mastery })
              : getTranslation("profile.decks.addWordsToStart"),
          mastery,
          isActiveDeck: deck.id === activeDeck?.id,
          isActiveLanguage: languageCode === activeLanguageCode,
          createdAt: deck.createdAt,
        };
      })
      .sort((left, right) => {
        if (left.isActiveDeck !== right.isActiveDeck) {
          return left.isActiveDeck ? -1 : 1;
        }

        if (left.isActiveLanguage !== right.isActiveLanguage) {
          return left.isActiveLanguage ? -1 : 1;
        }

        return right.createdAt.getTime() - left.createdAt.getTime();
      });
  }, [activeDeck, decks]);

  const activeLanguageProgress = useMemo(() => {
    if (!activeDeck) {
      return DEFAULT_PROGRESS;
    }

    return (
      userDoc?.questProgress?.[normalizeLanguageCode(activeDeck.study)] ??
      DEFAULT_PROGRESS
    );
  }, [activeDeck, userDoc?.questProgress]);

  const progress = useMemo(
    () => toProgressViewModel(activeLanguageProgress),
    [activeLanguageProgress],
  );

  const totalXp = useMemo(
    () =>
      Object.values(userDoc?.questProgress ?? {}).reduce(
        (sum, item) => sum + Math.max(item.totalXp, 0),
        0,
      ),
    [userDoc?.questProgress],
  );

  const bestStreak = useMemo(
    () =>
      Object.values(userDoc?.questProgress ?? {}).reduce(
        (best, item) => Math.max(best, item.streak),
        0,
      ),
    [userDoc?.questProgress],
  );

  const totalWords = useMemo(
    () => decks.reduce((sum, deck) => sum + deck.words.length, 0),
    [decks],
  );

  const profileName =
    userDoc?.name?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split("@")[0] ||
    "Learner";
  const avatarLabel = profileName.charAt(0).toUpperCase() || "L";
  const nativeLanguageCode = normalizeLanguageCode(
    userDoc?.nativeLanguage ?? "en",
  );
  const nativeLanguageLabel = `${getLanguageFlag(nativeLanguageCode)} ${getLanguageName(
    nativeLanguageCode,
  )}`;
  const activeLanguageName = activeDeck
    ? `${getLanguageFlag(activeDeck.study)} ${getLanguageName(activeDeck.study)}`
    : "No active language";

  const handleTabSelect = useCallback(
    (tabId: string) => {
      switch (tabId as RedesignedTabId) {
        case "quests":
          router.push("/home");
          break;
        case "decks":
          if (activeDeck) {
            router.push(`/deck/${activeDeck.id}`);
          } else {
            router.push("/home");
          }
          break;
        case "add":
          router.push("/add-word");
          break;
        case "profile":
        default:
          break;
      }
    },
    [activeDeck, router],
  );

  const handlePreviewDeck = useCallback(
    (deckId: string) => {
      setActiveDeckIdCookie(deckId);
      setActiveDeckId(deckId);
      router.push(`/deck/${deckId}`);
    },
    [router],
  );

  const handleStudyDeck = useCallback(() => {
    router.push("/home");
  }, [router]);

  const handleSwitchDeck = useCallback(
    (deckId: string) => {
      const match = deckCards.find((card) => card.deckId === deckId);

      if (!match) {
        return;
      }

      setActiveDeckIdCookie(deckId);
      setActiveDeckId(deckId);
      setToastMessage(
        getTranslation("profile.toast.switched", {
          flag: match.flag,
          name: match.deckName,
        }),
      );
    },
    [deckCards],
  );

  const handleAddLanguage = useCallback(() => {
    router.push("/home");
  }, [router]);

  const loading = authLoading || decksLoading || profileLoading;
  const error = authError || decksError || profileError;

  if (loading) {
    return <FullPageLoading />;
  }

  if (error) {
    return <ErrorState error={error} showBackToLogin={false} />;
  }

  return (
    <RedesignedThemeProvider>
      <ProfileScreen
        profile={{
          avatarLabel,
          name: profileName,
          nativeLabel: nativeLanguageLabel,
          levelLabel: `Level ${progress.level} · ${progress.title} · 🔥 ${activeLanguageProgress.streak}-day streak`,
          xpLabel: `${progress.currentXp} / ${progress.targetXp} XP this level`,
          xpProgress: (progress.currentXp / progress.targetXp) * 100,
        }}
        decks={deckCards}
        stats={[
          {
            label: "Total XP",
            value: formatCompactNumber(totalXp),
            color: redesignedPalette.accent.success,
          },
          {
            label: "Saved words",
            value: formatCompactNumber(totalWords),
            color: redesignedPalette.text.primary,
          },
          {
            label: "Best streak",
            value: formatCompactNumber(bestStreak),
            color: redesignedPalette.accent.gold,
          },
        ]}
        settings={[
          {
            icon: "🌍",
            label: "Native language",
            value: getLanguageName(nativeLanguageCode),
          },
          {
            icon: "🎯",
            label: "Active language",
            value: activeLanguageName,
          },
          {
            icon: "💳",
            label: "Plan",
            value: userDoc?.tier === "paid" ? "Paid" : "Free",
          },
          {
            icon: "🗂️",
            label: "Deck library",
            value: `${decks.length} deck${decks.length === 1 ? "" : "s"}`,
          },
        ]}
        tabs={getRedesignedTabs("profile")}
        emptyLanguagesMessage={getTranslation("profile.decks.emptyFirst")}
        toastMessage={toastMessage}
        onTabSelect={handleTabSelect}
        onPreviewDeck={handlePreviewDeck}
        onStudyDeck={handleStudyDeck}
        onSwitchDeck={handleSwitchDeck}
        onAddLanguage={handleAddLanguage}
      />
    </RedesignedThemeProvider>
  );
}
