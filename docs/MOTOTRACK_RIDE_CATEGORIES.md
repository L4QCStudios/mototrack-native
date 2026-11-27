# Everyday ride categories

New choices: **Leisure, Scenic, Coffee / food, Errands, Group / social,
Charity, Practice**. The original **Commute, Twisties, Touring, Track day,
Off-road, City cruise** remain valid.

## Behavior

- New recordings and new group-ride forms default to Leisure.
- Both selectors use shared MotoTrack native chips in wrapping rows.
- Recovered recording drafts keep their original selected type.
- No data migration or saved-record rewrites are needed: existing category
  columns are text, and only the runtime validation allowlist expands.
- Cards, details and category statistics already use the saved category label
  directly; they do not require a second allowlist.
- The generic OpenAPI entity contract does not declare a category enum, so this
  change does not require regenerating API clients.
- GPS samples, points, eligibility, credits, privacy and authentication rules
  are unchanged.

## Checks

- `pnpm --filter @workspace/scripts run test:ride-categories`
  - 18 focused checks cover enum parity, all 13 create/update validation values,
    unsupported-value errors, fresh defaults, historical drafts, the actual
    recording selector and the actual category-statistics reducer.
  - 16 API integration checks save, edit an unrelated field and reload both
    entities for every category; check bootstrap and per-category mileage
    aggregates; and reject unsupported categories.
  - Integration fixtures are isolated to one temporary owner, use short
    non-credit-consuming rides, are removed afterward, and assert that
    pre-existing ride/event category values remain unchanged.
- `pnpm --filter @workspace/scripts run test:event-form`: 38 checks, including
  exact category selection and submission for all choices.
- `pnpm --filter @workspace/scripts run test:recorder`: 14 recording regressions.
- Frontend and API TypeScript checks passed.
- Complete iOS and Android JavaScript bundles compiled sequentially. This is
  not a physical-phone or native SDK build test.

No additional interactive browser-testing session was needed: the changed selection,
payload and persistence behavior was covered by the component and API checks.
The separate Expo-origin web capture still showed the existing tab-bar-only
preview issue tracked by release QA; it did not visually verify the signed-in
selectors. This does not substitute for a physical-phone check.
