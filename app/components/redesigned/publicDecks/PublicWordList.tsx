"use client";

import { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";
import { PublicWord } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";

interface PublicWordListProps {
  words: PublicWord[];
  emptyMessage: string;
  renderAction?: (word: PublicWord) => ReactNode;
}

export default function PublicWordList({
  words,
  emptyMessage,
  renderAction,
}: PublicWordListProps) {
  if (words.length === 0) {
    return (
      <Box
        sx={{
          mx: 3,
          borderRadius: 3.5,
          border: `1px solid ${redesignedPalette.border}`,
          backgroundColor: redesignedPalette.surface.primary,
          px: 2,
          py: 2.25,
        }}
      >
        <Typography sx={{ color: redesignedPalette.text.secondary }}>
          {emptyMessage}
        </Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={0.125} sx={{ px: 3 }}>
      {words.map((word) => (
        <Box
          key={word.word}
          sx={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr) auto",
            alignItems: "center",
            gap: 1,
            border: `1px solid ${redesignedPalette.border}`,
            backgroundColor: redesignedPalette.surface.primary,
            px: 2,
            py: 1.25,
            "&:first-of-type": { borderRadius: "14px 14px 2px 2px" },
            "&:last-of-type": { borderRadius: "2px 2px 14px 14px" },
            "&:only-of-type": { borderRadius: 3.5 },
          }}
        >
          <Typography
            noWrap
            sx={{ fontSize: 15, fontWeight: 500, color: redesignedPalette.text.primary }}
          >
            {word.word}
          </Typography>
          <Typography sx={{ fontSize: 11, color: redesignedPalette.text.muted }}>
            →
          </Typography>
          <Typography
            noWrap
            sx={{
              fontSize: 15,
              textAlign: "right",
              color: redesignedPalette.text.secondary,
            }}
          >
            {word.translation}
          </Typography>
          <Box sx={{ minWidth: 36, display: "flex", justifyContent: "flex-end" }}>
            {renderAction?.(word)}
          </Box>
        </Box>
      ))}
    </Stack>
  );
}
