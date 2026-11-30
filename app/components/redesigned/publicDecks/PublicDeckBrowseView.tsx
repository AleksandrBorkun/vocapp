"use client";

import { useEffect, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SectionLabel from "@/app/components/redesigned/primitives/SectionLabel";
import PublicWordList from "@/app/components/redesigned/publicDecks/PublicWordList";
import { PublicDeck, PublicDeckContent, PublicWord } from "@/lib/types";
import { redesignedPalette } from "@/lib/redesigned/tokens";
import { startPublicDeckCopy, useCopyTask } from "@/lib/utils/publicDeckCopyTask";
import {
  addWordKeysToPublicDeck,
  addWordsToVocabDeck,
  createPublicDeck,
  fetchOwnedPublicDecks,
  fetchVocabDeck,
  findOrCreateVocabDeck,
  isSameLanguagePair,
  toWordKey,
} from "@/lib/utils/publicDecks";

const VOCABULARY_ONLY = "";
const NEW_DECK = "__new__";

interface PublicDeckBrowseViewProps {
  uid: string;
  userName: string;
  publicDeck: PublicDeck;
  content: PublicDeckContent;
}

export default function PublicDeckBrowseView({
  uid,
  userName,
  publicDeck,
  content,
}: PublicDeckBrowseViewProps) {
  const copyTask = useCopyTask();
  const [targets, setTargets] = useState<PublicDeck[]>([]);
  const [targetId, setTargetId] = useState(VOCABULARY_ONLY);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(new Set());
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newDeckName, setNewDeckName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchOwnedPublicDecks(uid)
      .then((decks) => setTargets(decks.filter((deck) => isSameLanguagePair(deck, publicDeck))))
      .catch((loadError) => console.error("[PublicDeckBrowseView] Failed to load targets:", loadError));
  }, [publicDeck, uid]);

  // Added words go to the vocabulary that backs the target deck, so its references resolve.
  const resolveVocabDeckId = async () => {
    const target = targets.find((deck) => deck.id === targetId);

    if (target && (await fetchVocabDeck(target.vocabDeckId))) {
      return target.vocabDeckId;
    }

    return (await findOrCreateVocabDeck(uid, publicDeck)).id;
  };

  const handleAddWord = async (word: PublicWord) => {
    const key = toWordKey(word.word);

    try {
      setPendingKey(key);
      setError(null);
      await addWordsToVocabDeck(await resolveVocabDeckId(), [word]);

      if (targetId) {
        await addWordKeysToPublicDeck(targetId, [key]);
      }

      setAddedKeys((current) => new Set(current).add(`${targetId}:${key}`));
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Failed to add word.");
    } finally {
      setPendingKey(null);
    }
  };

  const handleCreateTarget = async () => {
    if (!newDeckName.trim()) {
      return;
    }

    try {
      setCreating(true);
      setError(null);
      const vocabDeck = await findOrCreateVocabDeck(uid, publicDeck);
      const id = await createPublicDeck({
        ownerId: uid,
        ownerName: userName,
        name: newDeckName,
        password: "",
        vocabDeck,
      });
      const created = await fetchOwnedPublicDecks(uid, vocabDeck.id);

      setTargets((current) => [
        ...created.filter((deck) => deck.id === id),
        ...current,
      ]);
      setTargetId(id);
      setNewDeckName("");
      setIsCreateOpen(false);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Failed to create deck.");
    } finally {
      setCreating(false);
    }
  };

  const copying = copyTask.status === "running";

  return (
    <Box sx={{ pb: 4 }}>
      <Stack spacing={1.5} sx={{ px: 3, pb: 2 }}>
        <Button
          variant="contained"
          disabled={copying || content.words.length === 0}
          onClick={() =>
            void startPublicDeckCopy({ uid, ownerName: userName, publicDeck, content })
          }
        >
          {copying ? "Copying..." : "Copy all words"}
        </Button>
        <Typography sx={{ fontSize: 12, color: redesignedPalette.text.secondary }}>
          Adds every word to your vocabulary and creates your own copy of this deck.
        </Typography>
        <TextField
          select
          size="small"
          label="Add single words to"
          value={targetId}
          onChange={(event) => {
            if (event.target.value === NEW_DECK) {
              setIsCreateOpen(true);
              return;
            }

            setTargetId(event.target.value);
          }}
        >
          <MenuItem value={VOCABULARY_ONLY}>Vocabulary only</MenuItem>
          {targets.map((deck) => (
            <MenuItem key={deck.id} value={deck.id}>
              {deck.name}
            </MenuItem>
          ))}
          <MenuItem value={NEW_DECK}>+ New public deck…</MenuItem>
        </TextField>
      </Stack>

      {error ? (
        <Typography sx={{ px: 3, pb: 2, color: redesignedPalette.accent.danger }}>
          {error}
        </Typography>
      ) : null}

      <SectionLabel>{`Words (${content.words.length})`}</SectionLabel>
      <PublicWordList
        words={content.words}
        emptyMessage="This deck has no words yet."
        renderAction={(word) => {
          const key = toWordKey(word.word);

          if (addedKeys.has(`${targetId}:${key}`)) {
            return <CheckRoundedIcon fontSize="small" sx={{ color: redesignedPalette.accent.success }} />;
          }

          return (
            <IconButton
              size="small"
              aria-label={`Add ${word.word}`}
              disabled={pendingKey !== null}
              onClick={() => void handleAddWord(word)}
            >
              <AddRoundedIcon fontSize="small" />
            </IconButton>
          );
        }}
      />

      <Dialog open={isCreateOpen} onClose={() => !creating && setIsCreateOpen(false)} fullWidth>
        <DialogTitle>New public deck</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label="Name"
            value={newDeckName}
            onChange={(event) => setNewDeckName(event.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsCreateOpen(false)} disabled={creating}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleCreateTarget()}
            disabled={creating || !newDeckName.trim()}
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
