---
name: Ride engagement notification tradeoffs
description: Anti-spam and lock-screen privacy decisions for ride cheers and comments.
---
Undoing and re-adding a cheer must not repeatedly notify the same ride owner.
Editing a comment is not a new comment notification.

**Why:** Repeated toggles or edits would turn an ordinary social interaction into
notification spam. Keep the original anti-spam decision when changing reaction
or notification cleanup behavior.

**How to apply:** Preserve deduplication even when a removed reaction's alert is
hidden. Account deletion remains a separate deletion obligation, not a reason to
retain identifiable notification records indefinitely.

Engagement alert bodies should identify the action without including comment
text, ride titles or route/location details.

**Why:** Push bodies can appear on a locked screen and cannot be recalled after
provider acceptance; opening the ride can enforce current permissions instead.

**How to apply:** Keep shared ride privacy and blocking authoritative on reads
and dispatch. Do not add private-content previews to alert bodies by default.
