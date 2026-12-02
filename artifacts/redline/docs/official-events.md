# Official MotoTrack events

## Posting

The identified publisher account sees **Publish as** in the event creation sheet.
Personal is the default; selecting **Official MotoTrack event** posts under the
MotoTrack identity. Use the normal event description for meetup, sponsor and
giveaway details. No prizes, sponsors or attendance are implied by the badge.

Official events use the existing nearby discovery, My events, RSVP, sharing,
meeting-point validation, scheduling and moderation paths. They do not bypass
regional discovery or earn leaderboard credit merely by being created.

## Authorization and identity

- `redline_users.can_publish_official_events` is a dedicated, server-owned grant.
  Pro, moderator and administrator status do not grant official publishing.
  There is no client-facing grant endpoint or signup-metadata shortcut.
- The current development owner account was explicitly identified and granted
  this capability. Existing roles, purchases and entitlements were not changed.
- Creation checks the capability before content screening and rechecks it under
  a database share lock before publication. Official content edits also require
  an active grant. Safety screening still applies.
- Public event responses use `is_official: true`, `organizer_name: "MotoTrack"`
  and the non-account publisher ID `mototrack-official`. Generic reads,
  bootstrap, regional lists, shared-event details and event suggestions use the
  same presentation. Public filtering/grouping/sorting also uses brand identity.
- The real creator and organizer IDs remain stored privately for authorization,
  moderation, attendance evidence, reminders and account deletion. They are not
  returned as the official event's public attribution. Participants and rides
  can still appear normally; the badge is not a promise of participant anonymity.
- `can_manage` lets the real publisher edit the official event without revealing
  their account ID in its DTO.
- The publisher choice is immutable after creation. Existing personal events
  never become official just because their creator receives the capability.
- Revoking publishing prevents new official posts and edits. It does not silently
  relabel existing official posts, erase them or prevent their owner deleting them.

## Production

Development and production authentication identities may differ. Publishing the
schema does not authorize a new production account automatically. Explicitly
identify the owner's production account and grant only that account through
trusted server-side administration. Never grant all admins or match an
unverified display name. Do not add a startup auto-grant that could reverse a
deliberate revocation.

Activate the production account grant **after** deploying the official-event
API. An older server may return newly added user columns while still ignoring an
unrecognized event-publisher input, which could turn an intended official post
into a personal one. Keep the grant off during that rollout gap, and verify the
new API contract before enabling the publisher's UI.

## Verification

`pnpm --filter @workspace/scripts run test:official-events`

The suite uses isolated fixture-owned records, the actual API routers and the
test-only content scanner. It covers forged privilege attempts, public branding,
private ownership, regional/account lists, RSVP, shared details, suggestions,
filter/count/aggregate behavior, unchanged schedule on meeting-point edits,
publisher immutability, revocation and deletion. Compiled UI checks cover the
creation choice, account switches, payloads, branded cards, attribution and
management. No real event or purchase is created by the suite.
