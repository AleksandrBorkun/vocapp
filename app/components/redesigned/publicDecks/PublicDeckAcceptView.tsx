"use client";

import { FormEvent, useState } from "react";
import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import { PublicDeck } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";
import { acceptPublicDeck } from "@/lib/utils/publicDecks";

interface PublicDeckAcceptViewProps {
  uid: string;
  publicDeck: PublicDeck;
  passwordChanged: boolean;
  onAccepted: () => Promise<void>;
}

export default function PublicDeckAcceptView({
  uid,
  publicDeck,
  passwordChanged,
  onAccepted,
}: PublicDeckAcceptViewProps) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    try {
      setBusy(true);
      setError(null);
      const accepted = await acceptPublicDeck(uid, publicDeck.id, password);

      if (!accepted) {
        setError(publicDeck.hasPassword ? "Incorrect password." : "This deck is no longer available.");
        return;
      }

      await onAccepted();
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "Failed to accept deck.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ px: 3, pb: 4 }}>
      <Stack
        spacing={2}
        sx={{
          borderRadius: 4,
          border: `1px solid ${redesignedPalette.border}`,
          backgroundColor: redesignedPalette.surface.primary,
          p: 2.5,
        }}
      >
        <Typography sx={{ color: redesignedPalette.text.secondary }}>
          {passwordChanged
            ? "The owner changed the password. Enter the new one to keep access."
            : `${publicDeck.ownerName || "Someone"} shared this deck with you.`}
        </Typography>
        {publicDeck.hasPassword ? (
          <TextField
            autoFocus
            label="Password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        ) : null}
        {error ? (
          <Typography sx={{ color: redesignedPalette.accent.danger }}>{error}</Typography>
        ) : null}
        <Button type="submit" variant="contained" disabled={busy}>
          {busy ? "Checking..." : "Accept deck"}
        </Button>
      </Stack>
    </Box>
  );
}
