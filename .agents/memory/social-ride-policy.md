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
