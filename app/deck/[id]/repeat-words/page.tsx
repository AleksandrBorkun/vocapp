"use client";

import { PointerEvent, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Box,
  Button,
  Card,
  CircularProgress,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import HomeRoundedIcon from "@mui/icons-material/HomeRounded";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import ErrorState from "@/app/components/common/ErrorState";
import FullPageLoading from "@/app/components/common/FullPageLoading";
import RedesignedThemeProvider from "@/app/components/redesigned/RedesignedThemeProvider";
import ProgressTrack from "@/app/components/redesigned/primitives/ProgressTrack";
import RedesignedScreenShell from "@/app/components/redesigned/primitives/RedesignedScreenShell";
import RewardBadge from "@/app/components/redesigned/primitives/RewardBadge";
import { useAuth } from "@/app/hooks/useAuth";
import { WordAccuracyUpdate, useWords } from "@/app/hooks/useWords";
import { useWordsToLearnFilter } from "@/app/hooks/useWordsToLearnFilter";
import { getRedesignedQuestByRoute } from "@/lib/redesigned/quests";
import { getTranslation } from "@/lib/translations";
import { Word } from "@/lib/types";
import { normalizeLanguageCode } from "@/lib/utils/languageMapper";
import { selectStudyWords } from "@/lib/utils/studyGame";

const ROUND_SIZE = 20;
const WORD_MIX = { new: 0.6, learning: 0.3 };
const KNOWN_DELTA = 0.05;
const PRACTICE_DELTA = 0.02;
const SWIPE_THRESHOLD = 100;
const EXIT_DURATION_MS = 260;
const REPEAT_QUEST = getRedesignedQuestByRoute("repeat-words");
const REPEAT_REWARD_XP = REPEAT_QUEST?.rewardXp ?? 15;

type SwipeDirection = "left" | "right";

type GameCard = {
  deckIndex: number;
  word: string;
  translation: string;
  accuracy: number;
};

type PictureState = Record<number, string | null>;

function buildGameRound(
  words: Word[],
  allowedKeys: Set<string> | null,
): GameCard[] {
  return selectStudyWords(words, ROUND_SIZE, WORD_MIX, allowedKeys).map((word) => ({
    deckIndex: word.deckIndex,
    word: word.word,
    translation: word.translation,
    accuracy: word.accuracy ?? 0,
  }));
}

async function fetchPicture(word: string, lang: string) {
  try {
    const response = await fetch("/api/pixabay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word, lang }),
    });

    if (!response.ok) {
      return null;
    }

    const data: { imageUrl?: string | null } = await response.json();

    return data.imageUrl ?? null;
  } catch {
    return null;
  }
}

function getRoundAccuracy(cards: GameCard[], updates: WordAccuracyUpdate[]) {
  if (cards.length === 0) {
    return 0;
  }

  const deltas = new Map<number, number>();
  updates.forEach(({ wordIndex, delta }) => {
    deltas.set(wordIndex, (deltas.get(wordIndex) ?? 0) + delta);
  });

  const total = cards.reduce((sum, card) => {
    const next = card.accuracy + (deltas.get(card.deckIndex) ?? 0);
    return sum + Math.min(1, Math.max(0, next));
  }, 0);

  return Math.round((total / cards.length) * 100);
}

function RepeatWordsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useParams();
  const deckId = params.id as string;
  const redesign = theme.vocappRedesign.palette;
  const displayFont = theme.vocappRedesign.fonts.display;
  const radii = theme.vocappRedesign.radii;

  const { user, loading: authLoading } = useAuth({ requireAuth: true });
  const {
    deck,
    loading: deckLoading,
    error,
    loadDeck,
    submitStudyResults,
    updateWordPictures,
  } = useWords();
  const wordsFilter = useWordsToLearnFilter(deckId, user?.uid);

  const [round, setRound] = useState<GameCard[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [pendingUpdates, setPendingUpdates] = useState<WordAccuracyUpdate[]>(
    [],
  );
  const [pictures, setPictures] = useState<PictureState>({});
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<SwipeDirection | null>(
    null,
  );
  const [roundComplete, setRoundComplete] = useState(false);
  const [roundAccuracy, setRoundAccuracy] = useState(0);
  const [saving, setSaving] = useState(false);
  const [gameError, setGameError] = useState<string | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);

  const dragStartX = useRef<number | null>(null);
  const roundIdRef = useRef(0);
  const exitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeRef = useRef<(direction: SwipeDirection) => void>(() => {});

  const loading = authLoading || deckLoading || (Boolean(user) && !wordsFilter.ready);
  const currentCard = round[currentCardIndex] ?? null;
  const studyLang = deck ? normalizeLanguageCode(deck.study) : "en";

  function startRound(words: Word[]) {
    const nextRound = buildGameRound(words, wordsFilter.allowedKeys);
    const roundId = roundIdRef.current + 1;
    roundIdRef.current = roundId;

    const initialPictures: PictureState = {};
    nextRound.forEach((card) => {
      const picture = words[card.deckIndex]?.picture;
      if (picture) {
        initialPictures[card.deckIndex] = picture;
      }
    });

    setRound(nextRound);
    setPictures(initialPictures);
    setCurrentCardIndex(0);
    setPendingUpdates([]);
    setRoundComplete(false);
    setRoundAccuracy(0);
    setGameError(null);
    setSaving(false);
    setDragX(0);
    setIsDragging(false);
    setExitDirection(null);

    void loadMissingPictures(
      nextRound.filter((card) => !initialPictures[card.deckIndex]),
      roundId,
    );
  }

  async function loadMissingPictures(cards: GameCard[], roundId: number) {
    if (cards.length === 0) {
      return;
    }

    const results = await Promise.all(
      cards.map(async (card) => {
        const picture = await fetchPicture(card.word, studyLang);

        if (roundIdRef.current === roundId) {
          setPictures((previous) => ({
            ...previous,
            [card.deckIndex]: picture,
          }));
        }

        return { wordIndex: card.deckIndex, picture };
      }),
    );

    const found = results.filter(
      (result): result is { wordIndex: number; picture: string } =>
        result.picture !== null,
    );

    try {
      await updateWordPictures(deckId, found);
    } catch (saveError) {
      console.error("Failed to save word pictures:", saveError);
    }
  }

  useEffect(() => {
    if (user && deckId) {
      loadDeck(deckId);
    }
  }, [deckId, user, loadDeck]);

  useEffect(() => {
    if (deck && wordsFilter.ready) {
      startRound(deck.words);
    }
  }, [deck?.id, wordsFilter.ready]);

  useEffect(() => {
    setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window);

    return () => {
      if (exitTimeoutRef.current) {
        clearTimeout(exitTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        swipeRef.current("left");
      } else if (event.key === "ArrowRight") {
        swipeRef.current("right");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  async function finishRound(updates: WordAccuracyUpdate[]) {
    if (!user || !deck) {
      setGameError(getTranslation("repeatWords.errors.saveProgress"));
      return;
    }

    setSaving(true);

    try {
      await submitStudyResults({
        deckId,
        userId: user.uid,
        languageCode: deck.study,
        questId: "repeat-words",
        xpReward: REPEAT_REWARD_XP,
        updates,
      });
      setRoundAccuracy(getRoundAccuracy(round, updates));
      setRoundComplete(true);
    } catch (updateError) {
      setGameError(
        updateError instanceof Error
          ? updateError.message
          : getTranslation("repeatWords.errors.saveProgress"),
      );
    } finally {
      setSaving(false);
    }
  }

  function handleSwipe(direction: SwipeDirection) {
    if (!currentCard || exitDirection || saving || roundComplete) {
      return;
    }

    const nextUpdates = [
      ...pendingUpdates,
      {
        wordIndex: currentCard.deckIndex,
        delta: direction === "right" ? KNOWN_DELTA : -PRACTICE_DELTA,
      },
    ];
    const isLastCard = currentCardIndex >= round.length - 1;

    setPendingUpdates(nextUpdates);
    setExitDirection(direction);
    setIsDragging(false);

    exitTimeoutRef.current = setTimeout(() => {
      if (isLastCard) {
        void finishRound(nextUpdates);
        return;
      }

      setCurrentCardIndex((previous) => previous + 1);
      setDragX(0);
      setExitDirection(null);
    }, EXIT_DURATION_MS);
  }

  swipeRef.current = handleSwipe;

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (exitDirection) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartX.current = event.clientX;
    setIsDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (dragStartX.current === null) {
      return;
    }

    setDragX(event.clientX - dragStartX.current);
  }

  function handlePointerUp() {
    if (dragStartX.current === null) {
      return;
    }

    dragStartX.current = null;
    setIsDragging(false);

    if (Math.abs(dragX) >= SWIPE_THRESHOLD) {
      handleSwipe(dragX > 0 ? "right" : "left");
      return;
    }

    setDragX(0);
  }

  function handleSpeak() {
    if (!currentCard || !canSpeak) {
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(currentCard.word);
    utterance.lang = studyLang;
    window.speechSynthesis.speak(utterance);
  }

  function handleRetryLoad() {
    setGameError(null);
    loadDeck(deckId);
  }

  if (loading) {
    return <FullPageLoading />;
  }

  if (error || gameError) {
    return (
      <ErrorState
        error={
          error ||
          gameError ||
          getTranslation("repeatWords.errors.unableToLoad")
        }
        onRetry={handleRetryLoad}
        showBackToLogin={false}
      />
    );
  }

  if (!deck) {
    return (
      <ErrorState
        error={getTranslation("repeatWords.errors.deckNotFound")}
        onRetry={handleRetryLoad}
        showBackToLogin={false}
      />
    );
  }

  if (roundComplete) {
    return (
      <RedesignedScreenShell>
        <Box
          sx={{
            px: 3,
            pt: 3,
            pb: 4,
            display: "flex",
            flexDirection: "column",
            minHeight: "100dvh",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 4 }}>
            <Button
              onClick={() => router.push(`/deck/${deckId}`)}
              variant="outlined"
              sx={{
                minWidth: 0,
                width: 44,
                height: 44,
                borderRadius: radii.small,
                borderColor: redesign.border,
                color: redesign.text.primary,
              }}
            >
              <ArrowBackRoundedIcon />
            </Button>
            <Typography
              variant="h4"
              sx={{ fontFamily: displayFont, fontWeight: 300, flex: 1 }}
            >
              {getTranslation("repeatWords.title")}
            </Typography>
            <RewardBadge xp={REPEAT_REWARD_XP} />
          </Box>

          <Box
            sx={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Card
              sx={{
                width: "100%",
                borderRadius: radii.large,
                px: 3,
                py: 4,
                backgroundColor: redesign.surface.secondary,
                textAlign: "center",
              }}
            >
              <Typography
                variant="h3"
                sx={{ fontFamily: displayFont, fontWeight: 300, mb: 1.5 }}
              >
                {getTranslation("repeatWords.completeTitle")}
              </Typography>
              <Typography sx={{ color: redesign.text.secondary, mb: 2.5 }}>
                {getTranslation("repeatWords.scoreSummary", {
                  accuracy: roundAccuracy,
                })}
              </Typography>
              <Box sx={{ mb: 3 }}>
                <ProgressTrack
                  value={roundAccuracy}
                  fill={redesign.accent.success}
                />
              </Box>
              <Stack spacing={1.5}>
                <Button
                  onClick={() => startRound(deck.words)}
                  variant="contained"
                  startIcon={<ReplayRoundedIcon />}
                  sx={{
                    py: 1.5,
                    bgcolor: redesign.accent.warm,
                    color: redesign.text.primary,
                    "&:hover": { bgcolor: redesign.accent.warm },
                  }}
                >
                  {getTranslation("repeatWords.nextRound")}
                </Button>
                <Button
                  onClick={() => router.push("/home")}
                  variant="outlined"
                  startIcon={<HomeRoundedIcon />}
                  sx={{
                    py: 1.5,
                    borderColor: redesign.border,
                    color: redesign.text.primary,
                  }}
                >
                  {getTranslation("repeatWords.goHome")}
                </Button>
              </Stack>
            </Card>
          </Box>
        </Box>
      </RedesignedScreenShell>
    );
  }

  if (!currentCard) {
    return (
      <RedesignedScreenShell>
        <Box
          sx={{
            minHeight: "100dvh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: 3,
          }}
        >
          <Card
            sx={{
              width: "100%",
              borderRadius: radii.large,
              px: 3,
              py: 4,
              backgroundColor: redesign.surface.secondary,
              textAlign: "center",
            }}
          >
            <Typography
              variant="h5"
              sx={{ color: redesign.text.primary, mb: 1.5 }}
            >
              {getTranslation("repeatWords.title")}
            </Typography>
            <Typography sx={{ color: redesign.text.secondary, mb: 3 }}>
              {getTranslation("repeatWords.emptyDeck")}
            </Typography>
            <Button
              variant="contained"
              onClick={() => router.push(`/deck/${deckId}`)}
              sx={{
                bgcolor: redesign.accent.warm,
                color: redesign.text.primary,
              }}
            >
              {getTranslation("repeatWords.backToDeck")}
            </Button>
          </Card>
        </Box>
      </RedesignedScreenShell>
    );
  }

  const picture = pictures[currentCard.deckIndex];
  const pictureLoading = picture === undefined;
  const offsetX = exitDirection
    ? exitDirection === "right"
      ? 600
      : -600
    : dragX;
  const knowOpacity =
    exitDirection === "right" ? 1 : Math.min(Math.max(dragX, 0) / SWIPE_THRESHOLD, 1);
  const practiceOpacity =
    exitDirection === "left" ? 1 : Math.min(Math.max(-dragX, 0) / SWIPE_THRESHOLD, 1);
  const actionsDisabled = Boolean(exitDirection) || saving;

  return (
    <RedesignedScreenShell>
      <Box
        sx={{ display: "flex", minHeight: "100dvh", flexDirection: "column" }}
      >
        <Box sx={{ px: 3, pt: 3, pb: 2.5 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <Button
              onClick={() => router.push(`/deck/${deckId}`)}
              variant="outlined"
              sx={{
                minWidth: 0,
                width: 36,
                height: 36,
                borderRadius: 1.25,
                borderColor: redesign.border,
                backgroundColor: redesign.surface.secondary,
                color: redesign.text.primary,
              }}
            >
              <ArrowBackRoundedIcon fontSize="small" />
            </Button>

            <Typography
              variant="h4"
              sx={{
                flex: 1,
                fontFamily: displayFont,
                fontWeight: 300,
                letterSpacing: "-0.02em",
                color: redesign.text.primary,
              }}
            >
              {getTranslation("repeatWords.title")}
            </Typography>

            <RewardBadge xp={REPEAT_REWARD_XP} />
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mt: 3 }}>
            <Box sx={{ flex: 1 }}>
              <ProgressTrack
                value={(currentCardIndex / round.length) * 100}
                fill={redesign.accent.warm}
              />
            </Box>
            <Typography sx={{ color: redesign.text.secondary, fontSize: 13 }}>
              {getTranslation("repeatWords.cardProgress", {
                current: currentCardIndex + 1,
                total: round.length,
              })}
            </Typography>
          </Box>
        </Box>

        <Box
          sx={{
            flex: 1,
            px: 3,
            pb: 4,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Card
            key={`${currentCardIndex}-${currentCard.deckIndex}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            sx={{
              position: "relative",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              px: 3,
              pt: 3,
              pb: 3.5,
              mb: 3,
              borderRadius: 3,
              backgroundColor: redesign.surface.secondary,
              borderColor: redesign.border,
              boxShadow: "0 8px 40px rgba(0, 0, 0, 0.4)",
              textAlign: "center",
              cursor: isDragging ? "grabbing" : "grab",
              touchAction: "pan-y",
              userSelect: "none",
              transform: `translateX(${offsetX}px) rotate(${offsetX / 20}deg)`,
              transition: isDragging
                ? "none"
                : `transform ${EXIT_DURATION_MS}ms ease`,
            }}
          >
            <Typography
              sx={{
                position: "absolute",
                top: 20,
                left: 20,
                px: 1.25,
                py: 0.5,
                borderRadius: 1,
                border: `2px solid ${redesign.accent.success}`,
                color: redesign.accent.success,
                fontWeight: 700,
                letterSpacing: "0.08em",
                fontSize: 13,
                transform: "rotate(-12deg)",
                opacity: knowOpacity,
                pointerEvents: "none",
                zIndex: 1,
              }}
            >
              {getTranslation("repeatWords.alreadyKnow").toUpperCase()}
            </Typography>
            <Typography
              sx={{
                position: "absolute",
                top: 20,
                right: 20,
                px: 1.25,
                py: 0.5,
                borderRadius: 1,
                border: `2px solid ${redesign.accent.warm}`,
                color: redesign.accent.warm,
                fontWeight: 700,
                letterSpacing: "0.08em",
                fontSize: 13,
                transform: "rotate(12deg)",
                opacity: practiceOpacity,
                pointerEvents: "none",
                zIndex: 1,
              }}
            >
              {getTranslation("repeatWords.keepPracticing").toUpperCase()}
            </Typography>

            <Typography
              sx={{
                color: redesign.text.muted,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                fontSize: 11,
                mb: 1.5,
              }}
            >
              {`${deck.study} → ${deck.language}`}
            </Typography>

            <Stack
              direction="row"
              alignItems="center"
              justifyContent="center"
              spacing={1}
            >
              <Typography
                variant="h2"
                sx={{
                  fontFamily: displayFont,
                  fontWeight: 300,
                  letterSpacing: "-0.04em",
                  fontSize: { xs: "2.5rem", sm: "3rem" },
                  lineHeight: 1.1,
                  color: redesign.text.primary,
                  wordBreak: "break-word",
                }}
              >
                {currentCard.word}
              </Typography>
              {canSpeak ? (
                <IconButton
                  aria-label={getTranslation("repeatWords.listen")}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={handleSpeak}
                  sx={{
                    color: redesign.text.secondary,
                    border: `1px solid ${redesign.border}`,
                    backgroundColor: redesign.surface.tertiary,
                  }}
                >
                  <VolumeUpRoundedIcon fontSize="small" />
                </IconButton>
              ) : null}
            </Stack>

            <Box
              sx={{
                mt: 2.5,
                flex: 1,
                minHeight: 160,
                borderRadius: `${radii.medium}px`,
                overflow: "hidden",
                backgroundColor: redesign.surface.tertiary,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {picture ? (
                <Box
                  component="img"
                  src={picture}
                  alt={currentCard.word}
                  draggable={false}
                  sx={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    pointerEvents: "none",
                  }}
                />
              ) : pictureLoading ? (
                <CircularProgress size={24} sx={{ color: redesign.text.muted }} />
              ) : (
                <ImageRoundedIcon sx={{ fontSize: 40, color: redesign.text.muted }} />
              )}
            </Box>

            <Typography
              sx={{
                mt: 2.5,
                fontSize: 22,
                color: redesign.text.secondary,
                wordBreak: "break-word",
              }}
            >
              {currentCard.translation}
            </Typography>
          </Card>

          <Box
            sx={{
              mt: "auto",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 2,
            }}
          >
            {(
              [
                {
                  direction: "left",
                  label: getTranslation("repeatWords.keepPracticing"),
                  color: redesign.accent.warm,
                  background: redesign.accentBackground.warm,
                  icon: <ArrowBackRoundedIcon />,
                },
                {
                  direction: "right",
                  label: getTranslation("repeatWords.alreadyKnow"),
                  color: redesign.accent.success,
                  background: redesign.accentBackground.success,
                  icon: <ArrowForwardRoundedIcon />,
                },
              ] as const
            ).map((action) => (
              <Stack key={action.direction} alignItems="center" spacing={1}>
                <IconButton
                  aria-label={action.label}
                  onClick={() => handleSwipe(action.direction)}
                  disabled={actionsDisabled}
                  sx={{
                    width: 64,
                    height: 64,
                    color: action.color,
                    backgroundColor: action.background,
                    border: `1.5px solid ${alpha(action.color, 0.5)}`,
                    "&:hover": { backgroundColor: alpha(action.color, 0.2) },
                  }}
                >
                  {saving && action.direction === "right" ? (
                    <CircularProgress size={22} sx={{ color: "inherit" }} />
                  ) : (
                    action.icon
                  )}
                </IconButton>
                <Typography
                  sx={{ fontSize: 13, color: redesign.text.secondary }}
                >
                  {action.label}
                </Typography>
              </Stack>
            ))}
          </Box>
        </Box>
      </Box>
    </RedesignedScreenShell>
  );
}

export default function RepeatWordsPage() {
  return (
    <RedesignedThemeProvider>
      <RepeatWordsScreen />
    </RedesignedThemeProvider>
  );
}
