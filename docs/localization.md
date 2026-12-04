# Worldwide language support

MotoTrack supports 35 app languages, selected in **Profile → Language and region**.
Automatic mode uses the phone's preferred supported language. An explicit choice
and the separate distance-unit preference are saved to the signed-in account.
Guests have a local choice. Last-loaded account preferences are cached for
offline use; changing an account preference requires a connection.

## Translation quality and boundaries

The catalogs contain machine-assisted drafts, not certified or human-reviewed
translations. Before public release, native speakers should review permission,
safety, privacy, service-interval and purchase wording, plus plurals and long text.
Unsupported messages fall back to readable source English.

Names, ride/event titles, descriptions, comments, handles and other rider-written
content are not translated. Existing stored activity messages retain their
original wording. New follow/group activity messages use the recipient's account
language, or the most recently reported phone locale in automatic mode.
Push reminders use each receiving installation's language when set to automatic;
changing language never changes opt-in, delivery times, winter exclusions or
regional event discovery.

Catalogs are bundled for offline native use. Metro loads the selected catalog
synchronously rather than constructing all 35 dictionaries at startup. There
are no runtime translation-service calls, added GPS samples or polling timers.

## Maintaining app-owned copy

The Babel pass runs before React Compiler and subscribes display components to
the locale. It translates literal display text and proven app-owned metadata,
keeps plain-text sentences together for word order, and leaves identifiers,
API payloads and rider-written values alone. New copy needs entries in every
catalog; source coverage and placeholder checks deliberately fail otherwise.
Use `tr(message, parameters)` explicitly for dynamic app-owned copy the compiler
cannot prove, but never pass arbitrary rider content as a message key.

Run `node scripts/extract-i18n.cjs`, update all catalogs, then run
`node scripts/generate-native-locales.cjs`. Keep interpolation tokens identical.
The native permission resources and supported-language declarations apply to
the next development/store build, not Expo Go's own system permission dialogs.
System dialogs follow the operating system's app-language selection.

## Measurements, dates and layout

Stored distance and speed stay in miles/mph. Convert raw values before display
rounding and convert localized numeric input back to canonical values before
saving. Canonical enum values remain unchanged when translated options are shown.
Language is not a timezone, location, account entitlement or ride-credit rule.
Calendar-only dates use the Gregorian calendar without shifting the day.

Arabic, Hebrew, Persian and Urdu use RTL layout. System fonts provide non-Latin
shaping and glyphs without replacing MotoTrack's design tokens. Charts keep
physical time axes LTR so their labels match the plotted data. Language changes
must never force a restart or remount an active recording.

Before release, check actual iOS and Android devices with RTL, Hindi, Japanese
and a longer European translation, larger system text, language changes during
recording, cold starts, account switches and offline restarts. JavaScript bundles
and automated tests cannot certify native fonts, gestures or push delivery.
