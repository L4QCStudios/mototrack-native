# Count-aware app copy

`tr(message, parameters)` and the existing simple-string catalogs retain their
original behavior. A number in a sentence does **not** opt that sentence into
plural selection. Rider names, titles, descriptions and historical notification
text must never be parsed to infer a count or translation key.

For new app-owned counts:

```ts
// Expo: the localization compiler adds the reactive locale snapshot.
import { trCount } from '@/lib/localization/runtime';
trCount('rides', rideCount);

// Server: pass the recipient's language and formatting locale explicitly.
import { translatePlural } from '@workspace/i18n';
translatePlural('eventsTomorrow', 1, language, {}, locale);
```

Counts must be finite, nonnegative raw numbers. Cardinal selection uses
`Intl.PluralRules`; `Intl.NumberFormat` supplies display digits and grouping.
Digit defaults follow the full regional locale and the runtime's locale data;
do not assume every Arabic locale uses the same numbering system. Arabic dual
forms can express two in the noun itself without displaying a redundant numeral.
Do not pass a formatted number or alter a stored measurement. Named substitutions
are replaced once as literal text, without evaluating markup, nested placeholders
or code. `count` is reserved and cannot be overridden by parameters.

The plural catalogs are deliberately separate from simple templates. Each message
requires `other`; all cardinal categories for the supported language are covered
and tested. A missing category uses that language's `other`; a missing message
uses the complete English template with English selection rules, while retaining
the recipient's numeric formatting. Unknown keys and invalid counts throw.

## Bounded adoption

- Stats: selected month's ride count.
- Group list: rider count.
- Group detail: member heading.
- Event detail: rider heading.
- Event list: number of events displayed on the current page, not a global total.
- Event reminder title: exactly one event per existing delivery.

The reminder title is generated from an explicit message key and count, never
from the saved body or rider's event title. Event body, per-event delivery,
account ownership, consent, calendars, deduplication, quiet recording deferrals
and notification schedules are unchanged. Ride qualification, credits, canonical
measurements and rider-written content are outside this copy-only change.

## Release review required

**All new wording is draft and requires native-speaker review before public
release.** Review all 35 languages, including zero/dual forms, Slavic fractional
forms, Arabic digits and RTL presentation. Automated category coverage is not a
claim of native-language approval.

Run `node --test scripts/i18n.test.cjs` for catalog/category coverage, raw count
selection, localized digits, substitution safety and compiled UI locale changes.
