import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
import { useMemo, useState } from "react";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { normalizeName } from "../bulkAdd/bulkAddTypes";
import { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";

interface CombinedLlmPromptModalProps {
  open: boolean;
  onClose: () => void;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
}

export function CombinedLlmPromptModal({
  open,
  onClose,
  categories,
  allTags,
  ssCategories,
}: CombinedLlmPromptModalProps) {
  const [includeTags, setIncludeTags] = useState(true);

  const promptText = useMemo(() => {
    const categoryList = categories
      .map((c) => `  ${normalizeName(c.name)}`)
      .join("\n");
    const tagList = allTags.map((t) => `  ${normalizeName(t.name)}`).join("\n");
    const ssCategoryList = ssCategories
      .map((c) => `  ${normalizeName(c.name)}`)
      .join("\n");

    let prompt = `Convert my expense data into the following CSV format. Output ONLY the CSV with a header row, no other text.

Columns: date,description,amount,currency,category,tags,ss_category

Rules:
- date: YYYY-MM-DD format
- description: short text, no commas
- amount: positive number (e.g. 42.50)
- currency: 3-letter code (e.g. SGD, USD). Default to SGD if not specified.
- category: the Toshl category — one of the values listed under "Toshl categories" below (use snake_case names exactly)
- tags: pipe-separated (|) Toshl tags from the list below. Leave empty if none apply.
- ss_category: the best matching SplitSmart category — one of the values listed under "SplitSmart categories" below (use snake_case names exactly). Always provide this for every row so it is ready if the expense is later marked as shared.

Toshl categories:
${categoryList}`;

    if (includeTags) {
      prompt += `

Toshl tags:
${tagList}`;
    }

    prompt += `

SplitSmart categories:
${ssCategoryList}`;

    prompt += `

Example output:
date,description,amount,currency,category,tags,ss_category
2024-01-15,Dinner at restaurant,42.50,SGD,food_drinks,eating_out|restaurants,dining_out
2024-01-16,Grab ride,12.00,SGD,transport,grab,transportation`;

    return prompt;
  }, [categories, allTags, ssCategories, includeTags]);

  const handleCopy = () => {
    navigator.clipboard.writeText(promptText);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>LLM Prompt for CSV Formatting</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <FormControlLabel
            control={
              <Switch
                checked={includeTags}
                onChange={(e) => setIncludeTags(e.target.checked)}
              />
            }
            label="Include Toshl tags in prompt"
          />
          <TextField
            multiline
            fullWidth
            rows={20}
            value={promptText}
            InputProps={{ readOnly: true }}
            sx={{ fontFamily: "monospace" }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleCopy} variant="contained">
          Copy to Clipboard
        </Button>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
