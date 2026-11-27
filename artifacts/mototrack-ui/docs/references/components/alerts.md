# Alerts · chunk 3 · implemented (web)
Source: retained brief §4 feedback. Export `src/components/ui/alert.tsx: Alert`;
story `src/preview/demos/alert.tsx`. Variants info (teal), success, warning, danger
by Lucide icon color only; garage surface, border 1, radius 20, no left bar.
danger/warning use role=alert, others role=status. Optional actionLabel+onAction
(neutral Button, actionLoading for retry) and onDismiss (48px labelled button).
Native: `src/components/native/alert.tsx` (see AGENTS.md for API differences).
