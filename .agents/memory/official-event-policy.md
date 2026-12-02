---
name: Official event identity
description: Owner-only official MotoTrack publishing and separation of brand attribution from personal ownership.
---

Only the owner's specifically authorized account may choose to publish official
MotoTrack events. Pro membership, moderator access and a MotoTrack display name
are not permission. Official posts publicly come from MotoTrack, not the owner's
personal profile; normal rider posting remains available.

**Why:** The user requested official meetups specifically for their account, with
MotoTrack public attribution instead of their personal identity.

**How to apply:** Keep publishing permission server-controlled and preserve
private ownership for management and safety. Apply official presentation across
every event surface without automatically making official meetups global,
bypassing screening or awarding credit for event creation.

Choose the publisher at creation and keep it immutable after posting.

**Why:** Relabeling old personal posts could falsely imply brand endorsement;
relabeling official posts could expose an individual behind existing brand links.

**How to apply:** Do not automatically convert historical events when granting
publishing access. Any future request for publisher changes needs an explicit
provenance and public-attribution policy.

Enable the publishing grant only after the official-event-aware API is deployed.

**Why:** An older API can expose a newly added user capability column through a
generic user read while still stripping an unfamiliar event-publisher input.
That rollout mismatch could publish an intended brand post personally.

**How to apply:** Keep new grants disabled until the API handles official intent
and public attribution; activate the verified production account afterward.
