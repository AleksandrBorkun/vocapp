"use client";

import Link from "next/link";
import { Alert, LinearProgress, Snackbar } from "@mui/material";
import { dismissCopyTask, useCopyTask } from "@/lib/utils/publicDeckCopyTask";

export default function CopyTaskSnackbar() {
  const task = useCopyTask();

  if (task.status === "idle") {
    return null;
  }

  const severity =
    task.status === "error" ? "error" : task.status === "done" ? "success" : "info";

  return (
    <Snackbar
      open
      anchorOrigin={{ vertical: "top", horizontal: "center" }}
      onClose={(_, reason) => {
        if (reason !== "clickaway") {
          dismissCopyTask();
        }
      }}
      autoHideDuration={task.status === "done" ? 6000 : null}
    >
      <Alert
        severity={severity}
        onClose={task.status === "running" ? undefined : dismissCopyTask}
        sx={{ width: "100%", minWidth: 280 }}
      >
        {task.status === "running" ? (
          <>
            Copying &quot;{task.deckName}&quot; ({task.progress}/{task.total})
            <LinearProgress
              variant="determinate"
              value={task.total ? (task.progress / task.total) * 100 : 100}
              sx={{ mt: 1 }}
            />
          </>
        ) : null}
        {task.status === "done" ? (
          <>
            &quot;{task.deckName}&quot; copied to your vocabulary.{" "}
            {task.newPublicDeckId ? (
              <Link href={`/public-deck/${task.newPublicDeckId}`}>Open</Link>
            ) : null}
          </>
        ) : null}
        {task.status === "error" ? task.error : null}
      </Alert>
    </Snackbar>
  );
}
