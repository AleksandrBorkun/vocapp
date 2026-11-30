"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import { Box, IconButton, Snackbar, Typography } from "@mui/material";
import ErrorState from "@/app/components/common/ErrorState";
import FullPageLoading from "@/app/components/common/FullPageLoading";
import RedesignedThemeProvider from "@/app/components/redesigned/RedesignedThemeProvider";
import RedesignedScreenShell from "@/app/components/redesigned/primitives/RedesignedScreenShell";
import PublicDeckAcceptView from "@/app/components/redesigned/publicDecks/PublicDeckAcceptView";
import PublicDeckBrowseView from "@/app/components/redesigned/publicDecks/PublicDeckBrowseView";
import PublicDeckOwnerView from "@/app/components/redesigned/publicDecks/PublicDeckOwnerView";
import { useAuth } from "@/app/hooks/useAuth";
import { PublicDeck, PublicDeckContent, Word } from "@/lib/types";
import { redesignedFonts, redesignedPalette } from "@/lib/redesigned/tokens";
import { getLanguageName } from "@/lib/utils/languageMapper";
import {
  fetchAcceptedAccessHashes,
  fetchOwnedPublicDeckContent,
  fetchPublicDeck,
  fetchPublicDeckContent,
  fetchVocabDeck,
} from "@/lib/utils/publicDecks";

type ViewState =
  | { mode: "owner"; publicDeck: PublicDeck; content: PublicDeckContent; vocabWords: Word[] }
  | { mode: "accept"; publicDeck: PublicDeck; passwordChanged: boolean }
  | { mode: "browse"; publicDeck: PublicDeck; content: PublicDeckContent };

export default function PublicDeckPage() {
  const router = useRouter();
  const params = useParams();
  const publicDeckId = params.id as string;
  const { user, loading: authLoading, error: authError } = useAuth({
    requireAuth: true,
    redirectTo: `/login?next=${encodeURIComponent(`/public-deck/${publicDeckId}`)}`,
  });
  const [view, setView] = useState<ViewState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      return;
    }

    try {
      setError(null);
      const publicDeck = await fetchPublicDeck(publicDeckId);

      if (!publicDeck) {
        setNotFound(true);
        return;
      }

      if (publicDeck.ownerId === user.uid) {
        const [content, vocabDeck] = await Promise.all([
          fetchOwnedPublicDeckContent(publicDeckId),
          fetchVocabDeck(publicDeck.vocabDeckId),
        ]);
        setView({ mode: "owner", publicDeck, content, vocabWords: vocabDeck?.words ?? [] });
        return;
      }

      const accessHash = (await fetchAcceptedAccessHashes(user.uid))[publicDeckId];
      const content = accessHash
        ? await fetchPublicDeckContent(publicDeckId, accessHash)
        : null;

      setView(
        content
          ? { mode: "browse", publicDeck, content }
          : { mode: "accept", publicDeck, passwordChanged: Boolean(accessHash) },
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load public deck.");
    } finally {
      setLoading(false);
    }
  }, [publicDeckId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  if (authLoading || (user && loading)) {
    return <FullPageLoading />;
  }

  if (authError || error) {
    return <ErrorState error={authError ?? error ?? ""} showBackToLogin={false} />;
  }

  if (!user) {
    return null;
  }

  return (
    <RedesignedThemeProvider>
      <RedesignedScreenShell>
        <Box sx={{ px: 2, pt: 2 }}>
          <IconButton aria-label="Back" onClick={() => router.push("/home")}>
            <ArrowBackRoundedIcon />
          </IconButton>
        </Box>

        {notFound || !view ? (
          <Typography sx={{ px: 3, pt: 2, color: redesignedPalette.text.secondary }}>
            This public deck does not exist or was deleted.
          </Typography>
        ) : (
          <>
            <Box sx={{ px: 3, pt: 1, pb: 2.5 }}>
              <Typography
                sx={{
                  fontFamily: redesignedFonts.displayFallback,
                  fontSize: 30,
                  fontWeight: 300,
                  lineHeight: 1.1,
                  color: redesignedPalette.text.primary,
                }}
              >
                {view.publicDeck.hasPassword ? "🔒 " : ""}
                {view.publicDeck.name}
              </Typography>
              <Typography sx={{ mt: 0.75, fontSize: 13, color: redesignedPalette.text.secondary }}>
                {getLanguageName(view.publicDeck.study)} · from {getLanguageName(view.publicDeck.language)} ·{" "}
                {view.publicDeck.wordCount} words
                {view.mode === "owner" ? "" : ` · by ${view.publicDeck.ownerName || "unknown"}`}
              </Typography>
            </Box>

            {view.mode === "owner" ? (
              <PublicDeckOwnerView
                uid={user.uid}
                publicDeck={view.publicDeck}
                content={view.content}
                vocabWords={view.vocabWords}
                onChanged={load}
                onMessage={setMessage}
              />
            ) : null}
            {view.mode === "accept" ? (
              <PublicDeckAcceptView
                uid={user.uid}
                publicDeck={view.publicDeck}
                passwordChanged={view.passwordChanged}
                onAccepted={load}
              />
            ) : null}
            {view.mode === "browse" ? (
              <PublicDeckBrowseView
                uid={user.uid}
                userName={user.displayName ?? ""}
                publicDeck={view.publicDeck}
                content={view.content}
              />
            ) : null}
          </>
        )}

        <Snackbar
          open={message !== null}
          autoHideDuration={3000}
          onClose={() => setMessage(null)}
          message={message}
        />
      </RedesignedScreenShell>
    </RedesignedThemeProvider>
  );
}
