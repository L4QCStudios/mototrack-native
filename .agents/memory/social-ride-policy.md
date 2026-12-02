---
name: Saved-ride social privacy
description: Separate social eligibility from billing; privacy boundaries for maps, groups and passed-rider features.
---

## Social eligibility does not redefine ride credits
Keep existing ride-credit and free/Pro rules unchanged. The newer social brief's minimum 0.5 miles, two minutes and 5mph average applies to social matching, not a replacement billing qualification rule.

**Why:** The brief said not to change credits while naming additional minimums. The user explicitly chose “Keep credits unchanged” and accepted applying the stricter thresholds only to social matching.

**How to apply:** Treat social eligibility and allowance qualification as different concepts. Never reuse a new social-countable field to change monthly credits, refunds or Pro behavior.

## Saved routes are not Roads discovery
Real maps for recording and saved rides, group detection, passed-rider history and event rides are now requested. This does not restore the deferred Roads tab, road unlocking or road-discovery achievements.

**Why:** The new map brief concerns recorded rides and post-ride connections, not exploring a database of undiscovered roads.

**How to apply:** Build on the current Events-first navigation; do not interpret real-map support as permission to restore Roads.

## Privacy precedes social discovery
Match only ended, saved rides on the server. Do not expose other riders' live location or raw GPS; shared routes must respect privacy zones and existing audiences. Passed-profile discovery starts OFF and minors must not be discoverable.

**Why:** The user explicitly made these safety boundaries prerequisites for the new social features.

**How to apply:** Apply current privacy and block policies at matching and read time, including old crossing endpoints and aggregate/feed responses. A follow, group invitation or event RSVP must not implicitly become crew friendship or private-route access.

## Coarse encounter time is a privacy boundary
Round returned encounter times server-side to 15-minute buckets; do not expose
exact pass instants or other riders' GPS-derived start/end times.

**Why:** Even without returned coordinates, an exact pass timestamp lets the
viewer reconstruct the other rider's position using their own raw recorded route.

**How to apply:** Keep precise timing internal to matching. UI-only time rounding
does not protect API responses or exports.

## Public sharing must explain age eligibility
Public rides and profiles are not discoverable by unrelated riders until the
owner confirms an adult birth date. That confirmation must be possible without
opting into passed-rider discovery; do not infer age or fill a date for the owner.

**Why:** Explicitly public rides were silently hidden when accounts skipped the
optional passed-rider onboarding, which was the only prominent age-entry prompt.
The rider interpreted this as a broken cross-account feed.

**How to apply:** Explain unmet eligibility at public-visibility selection and
for existing public rides. Preserve private/crew audiences and fail-closed age
rules while allowing owners to complete the existing private age check.

## Sharing previews are read-only audience projections
An owner preview must not impersonate a chosen rider, temporarily publish the
ride, grant media access or create a publicly shareable preview link.

**Why:** An owner's route and media permissions are broader than a shared
audience's. Reusing those permissions would make the preview misleading even
when the owner is legitimately signed in.

**How to apply:** Use explicit Public/Crew audience classes and the real shared
route policy. Crew assumes an eligible, accepted, unblocked friend without
special relationships to other owners; individual permissions may hide more.
Apply restrictive cross-ride photo rules independently of the owner's media
bypass. Do not send private content for screening merely to open a preview.
Clear private preview state on close and account changes. Map-zone protection
does not imply that photo content or embedded metadata has been redacted.
