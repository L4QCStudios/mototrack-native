# Music playback compatibility

MotoTrack must not request audio focus, activate an exclusive audio session,
start an audio engine or use silent audio to keep ride recording alive. Recording
remains location-only. No audio library or new native module was added.

## Implemented policy

- Foreground reminders, group alerts and follow alerts retain their visual
  presentation and owner filtering, but always return `shouldPlaySound: false`.
- Reminder and social push payloads retain title/body, routing, expiry and
  deduplication fields, but send `sound: null`. iOS permission requests ask for
  visual alerts, not sound or badges.
- Android uses a new, explicitly silent channel with vibration disabled.
  Android cannot change an existing channel's sound settings. The client creates
  the new channel successfully **before** obtaining its push token and
  registering that channel with the server.
- Channel capability is stored per installation. An update retains its existing
  installation ID, proof, token and account; no devices or campaigns are reset.
  Legacy clients can still register without the optional capability. Only Android
  may claim the supported channel; unknown values are rejected.
- At delivery time, both workers select the latest registered channel. Legacy
  devices retain their old channel to avoid dropping their notifications.
  **Their old Android channel can remain audible until the updated app opens,
  successfully reconnects notifications and acknowledges the new channel.**
  An already accepted/in-flight legacy push cannot be recalled.
- The native notifications default also points to the silent channel. Legacy
  channels are not deleted or recreated; user-selected OS settings are respected.
- QR capture explicitly uses picture mode and mute. Photo capture already uses
  images-only media selection. Neither path requests microphone access.
  Native camera/image-picker configuration disables microphone permission;
  Android additionally blocks `RECORD_AUDIO`.

Account-wide notification consent, sign-out revocation, recording/paused
suppression, randomized persisted wording, 420-hour recurring inactivity, December–February
exclusions and the UTC June 1 kickoff are unchanged.

## Recording service audit

The installed Expo Location service creates its ongoing Android recording
notification with `IMPORTANCE_LOW`. Its service has no sound-setting or audio
focus call. The app supplies notification title/body only. iOS recording enables
the location background mode, not the audio background mode.

The recording engine, pause/resume controls, durable outbox, GPS power settings
and owner isolation were not changed. Background location is not a guarantee of
tracking after force-quit or Android force-stop.

## Automated checks

```sh
pnpm --filter @workspace/scripts run test:music
pnpm --filter @workspace/scripts run test:reminders
pnpm --filter @workspace/redline run typecheck
pnpm --filter @workspace/api-server run typecheck
```

The music suite checks actual notification-handler results with isolated native
ports, channel-creation ordering/failure, iOS permissions, Expo Go limitations,
client/server/default-channel agreement, both push callers, microphone/capture
configuration, the installed location-service notification and absence of app
audio integrations. The reminder integration suite additionally exercises the
real authenticated registration routes with test-owned database fixtures,
legacy/updated/iOS mixed-device delivery, invalid claims and proof rejection.

The broader ride regression runner also includes the music suite.
Native JavaScript compilation is an import/syntax check, **not** an installed
binary or real-device audio test.

Local verification passed: nine music checks, 21 reminder/revocation checks,
app/server TypeScript checks, and full (non-lazy) iOS then Android JavaScript
compilation with HTTP 200. Both managed services restarted successfully.
The browser snapshot still showed the previously tracked blank content above
the tab bar, without a new browser exception. No successful browser interaction
or physical music playback is claimed from that snapshot.

## Physical-device acceptance — not verified here

No physical iPhone or Android phone is available in this workspace. Expo Go and a
web preview cannot establish native background/audio behavior. The microphone
permission removals and native default-channel setting require a fresh native
build through the supported launch/build flow; reloading JavaScript alone does
not update a previously installed binary's permissions or manifest.

Use a test account, a signed native build with working background location and
push credentials, and consenting test devices. Do not send test alerts to real
riders. Verify on both a fresh install and an update from the previous version:

| Scenario | Expected result | Physical result |
|---|---|---|
| Start Spotify/Apple Music, open MotoTrack and navigate | Track/time advances; no app-caused pause or ducking | Not run |
| Start a ride, switch apps and lock for at least 15 minutes | Music continues; route still records; Android recording alert stays visible | Not run |
| Pause/resume, finish/save or discard | Music continues; recording state remains correct | Not run |
| Receive a reminder and a group/follow alert, foreground and locked | Visible eligible alert, no sound or ducking; recording suppression still applies | Not run |
| Upgrade with the old audible reminder channel present, reconnect notifications | Existing installation migrates without duplicates; subsequent alerts use silent channel | Not run |
| Scan a rider QR code; open/cancel/take a ride/bike photo | No microphone prompt or audio capture; music continues | Not run |
| Deny notifications, decline camera, sign out/switch accounts | No unauthorized alerts or camera use; music continues | Not run |

Record phone model, OS/build versions, music app, output (speaker, Bluetooth
helmet/headset), permissions, timestamps and exact observed playback behavior.
System-controlled interruptions (calls, Siri/Assistant, audio-route disconnects,
mandatory camera shutter sounds, battery restrictions and user-overridden
notification settings) must be distinguished from MotoTrack requesting sound.
Do not report Spotify/Apple Music compatibility as physically verified until
this matrix has actual results.

## Database rollout

The installation capability column is nullable and additive. It was applied to
the development database through the existing schema command. The existing
post-merge setup already reconciles that schema. No startup DDL, production
migration script or deployment hook was added.
