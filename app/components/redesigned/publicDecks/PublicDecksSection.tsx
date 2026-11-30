"use client";

import { useState } from "react";
import Link from "next/link";
import IosShareRoundedIcon from "@mui/icons-material/IosShareRounded";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SectionLabel from "@/app/components/redesigned/primitives/SectionLabel";
import { Deck, PublicDeck } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";
import { createPublicDeck, sharePublicDeck } from "@/lib/utils/publicDecks";

interface PublicDecksSectionProps {
  uid: string;
  userName: string;
  vocabDeck: Deck;
  owned: PublicDeck[];
  accepted: PublicDeck[];
  onChanged: () => Promise<void>;
}

export default function PublicDecksSection({
  uid,
  userName,
  vocabDeck,
  owned,
  accepted,
  onChanged,
}: PublicDecksSectionProps) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleCreate = async () => {
    try {
      setBusy(true);
      setError(null);
      await createPublicDeck({ ownerId: uid, ownerName: userName, name, password, vocabDeck });
      setIsCreateOpen(false);
      setName("");
      setPassword("");
      await onChanged();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Failed to create deck.");
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async (publicDeck: PublicDeck) => {
    try {
      if ((await sharePublicDeck(publicDeck)) === "copied") {
        setMessage("Link copied to clipboard.");
      }
    } catch {
      setMessage("Could not share the link.");
    }
  };

  const decks = [...owned, ...accepted];

  return (
    <>
      <Box
        sx={{
          px: 3,
          pt: 3,
          pb: 1.25,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <SectionLabel sx={{ px: 0, pb: 0 }}>Public Decks</SectionLabel>
        <Button size="small" onClick={() => setIsCreateOpen(true)}>
          + Create
        </Button>
      </Box>
      <Stack spacing={1.25} sx={{ px: 3 }}>
        {decks.length === 0 ? (
          <Typography sx={{ fontSize: 13, color: redesignedPalette.text.secondary }}>
            Group words into a deck you can share with friends.
          </Typography>
        ) : null}
        {decks.map((publicDeck) => {
          const isOwner = publicDeck.ownerId === uid;

          return (
            <Box
              key={publicDeck.id}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                borderRadius: 3.5,
                border: `1px solid ${redesignedPalette.border}`,
                backgroundColor: redesignedPalette.surface.primary,
                px: 2,
                py: 1.25,
              }}
            >
              <Box
                component={Link}
                href={`/public-deck/${publicDeck.id}`}
                sx={{ flex: 1, minWidth: 0, textDecoration: "none" }}
              >
                <Typography
                  noWrap
                  sx={{ fontSize: 15, fontWeight: 600, color: redesignedPalette.text.primary }}
                >
                  {publicDeck.hasPassword ? "🔒 " : ""}
                  {publicDeck.name}
                </Typography>
                <Typography sx={{ mt: 0.25, fontSize: 12, color: redesignedPalette.text.secondary }}>
                  {publicDeck.wordCount} words ·{" "}
                  {isOwner ? "Owner" : `Shared by ${publicDeck.ownerName || "unknown"}`}
                </Typography>
              </Box>
              {isOwner ? (
                <IconButton
                  size="small"
                  aria-label={`Share ${publicDeck.name}`}
                  onClick={() => void handleShare(publicDeck)}
                >
                  <IosShareRoundedIcon fontSize="small" />
                </IconButton>
              ) : null}
            </Box>
          );
        })}
      </Stack>

      <Dialog open={isCreateOpen} onClose={() => !busy && setIsCreateOpen(false)} fullWidth>
        <DialogTitle>Create public deck</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: 1 }}>
          <TextField
            autoFocus
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            sx={{ mt: 1 }}
          />
          <TextField
            label="Password (optional)"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            helperText="People you share the link with must enter it to join."
          />
          {error ? (
            <Typography sx={{ color: redesignedPalette.accent.danger }}>{error}</Typography>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsCreateOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void handleCreate()} disabled={busy || !name.trim()}>
            {busy ? "Creating..." : "Create"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={message !== null}
        autoHideDuration={3000}
        onClose={() => setMessage(null)}
        message={message}
      />
    </>
  );
}
