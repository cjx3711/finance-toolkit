import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { CombinedDraft, DraftCollection } from "./combinedDrafts";
import { formatNumber } from "../../formatNumber";

interface CombinedDraftToolbarProps {
  collection: DraftCollection;
  active: CombinedDraft;
  saveError: string;
  busy: boolean;
  switchDraft: (id: string) => void;
  createDraft: () => void;
  renameDraft: (name: string) => void;
  deleteDraft: () => void;
  downloadBackup: () => void;
  onImport: () => void;
}

export function CombinedDraftToolbar({
  collection,
  active,
  saveError,
  busy,
  switchDraft,
  createDraft,
  renameDraft,
  deleteDraft,
  downloadBackup,
  onImport,
}: CombinedDraftToolbarProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Stack
          direction="row"
          spacing={2}
          flexWrap="wrap"
          useFlexGap
          alignItems="center"
        >
          <TextField
            select
            size="small"
            label="Drafts"
            value={active.id}
            onChange={(event) => switchDraft(event.target.value)}
            disabled={busy}
            sx={{ minWidth: 220 }}
          >
            {collection.drafts.map((draft) => (
              <MenuItem key={draft.id} value={draft.id}>
                {draft.name || "Untitled draft"} · {formatNumber(draft.state.rows.length)}{" "}
                rows{draft.state.submission ? " · submitted" : ""}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Draft name"
            value={active.name}
            onChange={(event) => renameDraft(event.target.value)}
            disabled={busy}
          />
          <Button
            onClick={onImport}
            disabled={busy || !!active.state.submission}
          >
            Import CSV
          </Button>
          <Button onClick={createDraft} disabled={busy}>
            New draft
          </Button>
          <Button onClick={downloadBackup}>Download backup</Button>
          <Button
            color="error"
            onClick={() => setConfirmDelete(true)}
            disabled={busy}
          >
            Delete draft
          </Button>
        </Stack>
        {saveError ? (
          <Alert severity="error">{saveError}</Alert>
        ) : (
          <Typography variant="caption" color="text.secondary" role="status">
            Autosaved on this browser ·{" "}
            {new Date(active.updatedAt).toLocaleString()}. Drafts stay here when
            you close the page.
          </Typography>
        )}
      </Stack>
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Delete this draft?</DialogTitle>
        <DialogContent>
          “{active.name || "Untitled draft"}” and its {formatNumber(active.state.rows.length)}{" "}
          rows will be removed from this browser. This cannot be undone.
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button
            color="error"
            onClick={() => {
              deleteDraft();
              setConfirmDelete(false);
            }}
          >
            Delete draft
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
