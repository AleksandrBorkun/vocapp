"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import RemoveCircleOutlineRoundedIcon from "@mui/icons-material/RemoveCircleOutlineRounded";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import SectionLabel from "@/app/components/redesigned/primitives/SectionLabel";
import PublicWordList from "@/app/components/redesigned/publicDecks/PublicWordList";
import { PublicDeck, PublicDeckContent, Word } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";
import {
  getWordsToLearnCookie,
  setWordsToLearnCookie,
} from "@/lib/utils/activeDeckCookie";
import {
  addWordKeysToPublicDeck,
  deletePublicDeck,
  removeWordKeysFromPublicDeck,
  renamePublicDeck,
  setPublicDeckPassword,
  sharePublicDeck,
  toWordKey,
} from "@/lib/utils/publicDecks";

interface PublicDeckOwnerViewProps {
  uid: string;
  publicDeck: PublicDeck;
  content: PublicDeckContent;
  vocabWords: Word[];
  onChanged: () => Promise<void>;
  onMessage: (message: string) => void;
}

export default function PublicDeckOwnerView({
  uid,
  publicDeck,
  content,
  vocabWords,
  onChanged,
  onMessage,
}: PublicDeckOwnerViewProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [name, setName] = useState(publicDeck.name);
  const [requirePassword, setRequirePassword] = useState(publicDeck.hasPassword);
  const [password, setPassword] = useState("");

  const candidates = useMemo(() => {
    const included = new Set(content.wordKeys);
    const normalizedSearch = search.trim().toLowerCase();
    const seen = new Set<string>();

    // Vocabulary may hold the same word twice (e.g. different casing); show it once.
    return vocabWords.filter((word) => {
      const key = toWordKey(word.word);

      if (included.has(key) || seen.has(key)) {
        return false;
      }

      seen.add(key);

      return (
        !normalizedSearch ||
        word.word.toLowerCase().includes(normalizedSearch) ||
        word.translation.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [content.wordKeys, search, vocabWords]);

  async function run(action: () => Promise<void>) {
    try {
      setBusy(true);
      setError(null);
      await action();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }

  const handleShare = () =>
    run(async () => {
      const result = await sharePublicDeck(publicDeck);

      if (result === "copied") {
        onMessage("Link copied to clipboard.");
      }
    });

  const handleAddWords = () =>
    run(async () => {
      await addWordKeysToPublicDeck(publicDeck.id, Array.from(selectedKeys));
      setIsAddOpen(false);
      setSelectedKeys(new Set());
      setSearch("");
      await onChanged();
    });

  const handleRemoveWord = (key: string) =>
    run(async () => {
      await removeWordKeysFromPublicDeck(publicDeck.id, [key]);
      await onChanged();
    });

  const handleSaveSettings = () =>
    run(async () => {
      if (!name.trim()) {
        throw new Error("Name is required.");
      }

      if (requirePassword && !publicDeck.hasPassword && !password) {
        throw new Error("Enter a password or turn the password off.");
      }

      if (name.trim() !== publicDeck.name) {
        await renamePublicDeck(publicDeck.id, name);
      }

      if (!requirePassword && publicDeck.hasPassword) {
        await setPublicDeckPassword(publicDeck.id, "");
      } else if (requirePassword && password) {
        await setPublicDeckPassword(publicDeck.id, password);
      }

      setPassword("");
      setIsSettingsOpen(false);
      await onChanged();
    });

  const handleDelete = () =>
    run(async () => {
      await deletePublicDeck(uid, publicDeck.id);

      if (getWordsToLearnCookie() === publicDeck.id) {
        setWordsToLearnCookie(null);
      }

      router.replace(`/deck/${publicDeck.vocabDeckId}`);
    });

  const toggleKey = (key: string) =>
    setSelectedKeys((current) => {
      const next = new Set(current);

      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }

      return next;
    });

  return (
    <Box sx={{ pb: 4 }}>
      <Stack direction="row" spacing={1} sx={{ px: 3, pb: 2, flexWrap: "wrap", rowGap: 1 }}>
        <Button variant="contained" onClick={() => void handleShare()} disabled={busy}>
          Share
        </Button>
        <Button variant="outlined" onClick={() => setIsAddOpen(true)} disabled={busy}>
          Add words
        </Button>
        <Button variant="outlined" onClick={() => setIsSettingsOpen(true)} disabled={busy}>
          Settings
        </Button>
        <Button color="error" onClick={() => setIsDeleteOpen(true)} disabled={busy}>
          Delete
        </Button>
      </Stack>

      {error ? (
        <Typography sx={{ px: 3, pb: 2, color: redesignedPalette.accent.danger }}>
          {error}
        </Typography>
      ) : null}

      <SectionLabel>{`Words (${content.words.length})`}</SectionLabel>
      <PublicWordList
        words={content.words}
        emptyMessage="No words yet. Add some from your vocabulary."
        renderAction={(word) => (
          <IconButton
            size="small"
            aria-label={`Remove ${word.word}`}
            disabled={busy}
            onClick={() => void handleRemoveWord(toWordKey(word.word))}
          >
            <RemoveCircleOutlineRoundedIcon fontSize="small" />
          </IconButton>
        )}
      />

      <Dialog open={isAddOpen} onClose={() => !busy && setIsAddOpen(false)} fullWidth>
        <DialogTitle>Add words from vocabulary</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            placeholder="Search words..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            sx={{ mt: 1 }}
          />
          <List dense sx={{ maxHeight: 360, overflowY: "auto" }}>
            {candidates.map((word) => {
              const key = toWordKey(word.word);

              return (
                <ListItemButton key={key} onClick={() => toggleKey(key)}>
                  <ListItemIcon sx={{ minWidth: 36 }}>
                    <Checkbox edge="start" checked={selectedKeys.has(key)} disableRipple />
                  </ListItemIcon>
                  <ListItemText primary={word.word} secondary={word.translation} />
                </ListItemButton>
              );
            })}
            {candidates.length === 0 ? (
              <Typography sx={{ py: 2, color: redesignedPalette.text.secondary }}>
                No more words to add.
              </Typography>
            ) : null}
          </List>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsAddOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleAddWords()}
            disabled={busy || selectedKeys.size === 0}
          >
            {`Add ${selectedKeys.size || ""}`.trim()}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={isSettingsOpen}
        onClose={() => !busy && setIsSettingsOpen(false)}
        fullWidth
      >
        <DialogTitle>Public deck settings</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: 1 }}>
          <TextField
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            sx={{ mt: 1 }}
          />
          <FormControlLabel
            control={
              <Switch
                checked={requirePassword}
                onChange={(event) => setRequirePassword(event.target.checked)}
              />
            }
            label="Require password"
          />
          {requirePassword ? (
            <TextField
              label={publicDeck.hasPassword ? "New password (leave empty to keep)" : "Password"}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              helperText="Changing the password asks everyone who joined to enter it again."
            />
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsSettingsOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void handleSaveSettings()} disabled={busy}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={isDeleteOpen} onClose={() => !busy && setIsDeleteOpen(false)}>
        <DialogTitle>Delete public deck?</DialogTitle>
        <DialogContent>
          <Typography>
            &quot;{publicDeck.name}&quot; will no longer be available to anyone you shared it
            with. Your vocabulary is not affected.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsDeleteOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button color="error" onClick={() => void handleDelete()} disabled={busy}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
