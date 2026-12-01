---
name: Redline product scope
description: Source precedence and product intent provided in the rebuild attachments.
---
For the original reconstruction, the detailed EXPORT_SPEC attachment was authoritative over the older rebuild prompt. The user selected an Expo mobile output rather than the web stack in the original export.

**Why:** The older prompt explicitly defers conflicts to EXPORT_SPEC, and the detailed spec repeatedly says monetisation is not present and must not be invented during reproduction.

**How to apply:** Preserve the product's emphasis on cheers, supportive crew relationships, and "Every ride counts, whatever the pace." Do not introduce competitive follower mechanics.

The user subsequently explicitly requested feed visibility (public/crew/private), road discovery with achievements, and monthly ride limits/ads. Their newer attached requirements supersede the original no-monetization reproduction constraint: five qualifying rides per calendar month, rewarded bonus rides, expiring Pro, soft deletion refunds, placeholder ads, and a placeholder Pro button for now rather than live checkout.

**Why:** The user explicitly expanded product scope and supplied detailed rules for the added systems.

**How to apply:** Keep existing pages, design, working features, riders, and rides intact; make only requested additive changes. Do not add commute or ride-type-based allowance logic, and do not wire live payments or ads until requested. Count only qualifying non-deleted rides of at least 0.5 miles within the current month.

## Current phase override: Events instead of Roads

The user said to scrap the Roads tab entirely for now, with no road discovery or
anything in that form, and replace it with Events so events are more accessible.
Roads can return as a later-phase add-on.

**Why:** The user explicitly deferred the roads feature.

**How to apply:** Do not reintroduce road browsing, discovery maps, discovery badges
or road-matching work in the current experience. Keep ride recording and the
existing non-road features. This overrides the earlier requirement to keep a
Roads tab.

## Background recording and inactivity reminders

Riders start recording and put the phone in their pocket, so recording must
support background operation and a locked screen. The user also wants a
notification when someone has not recorded a ride for two and a half weeks.
The user chose account-wide reminders across all signed-in devices: saving a
ride on one device must reset the inactivity timer for the account.

**Why:** The user described the normal riding workflow and explicitly requested
both behaviors.

**How to apply:** Treat pocket/locked-screen recording as a core use case, not an
optional screen-on workaround. Do not promise tracking after a user force-quits
the app; respect device permissions and platform limits.

## Shared seasonal notification rules

Use the same exclusion months for everyone: December, January, and February.
Send a summer-opening encouragement on June 1. Pull notification wording
randomly from a message bank instead of repeating the same phrasing.

**Why:** The user explicitly chose a shared schedule and confirmed these months
and the June 1 kickoff date.

**How to apply:** Keep these rules account-wide across signed-in devices. Do not
replace the shared schedule with rider-selected months or inferred seasons.

## MotoTrack visual brief

The user's newer visual brief names the product MotoTrack and requests a
design-only rebrand, preserving existing functionality, routes, data, and API.
It requires an inventory of hardcoded visual values before rebranding edits.

**Why:** The user supplied a dedicated visual-system brief rather than
authorizing a replacement app or a change in product behavior.

**How to apply:** Follow the attached MotoTrack brief for the rebrand itself;
keep unrelated functional changes separate. Do not treat existing Redline
styling as authority to override that newer visual brief.

The user confirmed fixed MotoTrack branding should replace the existing
appearance controls, and that component-specific spacing takes priority over
the generic scale where the brief conflicts.

**Why:** The user explicitly selected those resolutions.

**How to apply:** Remove the old accent/header-icon choices from the visible
settings without deleting saved appearance data. Preserve explicitly specified
exceptions such as 28-pixel button padding as named component tokens.

The user explicitly approved the first MotoTrack component set: the exact
M-route logo, buttons, chips, cards and inputs.

**Why:** They selected “Approve this first set” after reviewing the rendered pilot.

**How to apply:** Keep that established appearance when completing the remaining
families and migrating the app; do not restart visual exploration.

## Recording battery use

The user wants low battery consumption whenever riders record a ride.

**Why:** Riders should not have to worry about battery consumption every time
they record.

**How to apply:** Keep battery use a priority in recording work while preserving
the already-required pocket/locked-screen recording use case.

## Music playback compatibility

The user requires music from Spotify, Apple Music and other apps to keep playing
while MotoTrack is in use, including background ride recording.

**Why:** The user said riders will not want to use an app that prevents them
from listening to music.

**How to apply:** Treat app-caused music interruptions as regressions when
changing recording, startup, camera or notifications. Distinguish inspecting
audio configuration from verifying actual playback on a physical phone.

## New-account app tour

The user wants a simple tour for newly created accounts so people can understand
how the app works and how features become available.

**Why:** The user explicitly requested an introduction for new riders.

**How to apply:** Explain the current Events-first app and its actual feature
requirements. Do not treat this as permission to restore Roads or invent
achievement-based unlocks.

## Garage limits and statistics

The user wants free accounts limited to one usable motorcycle, and selectable
month-by-month or season-by-season statistics.

**Why:** The user explicitly requested both account-based limits and alternative
stats views.

**How to apply:** Apply the usable-bike allowance across the whole account, not per
phone. Free users may add other motorcycles as locked Garage cards to preview the
expanded library; adding extras must not replace or change the usable free bike.
After Pro expires, keep one primary motorcycle usable and lock extras
without deleting their information. Locked bikes remain identifiable in Garage;
deletion stays available, but their details, editing, primary switching, ride
selection and service features are unavailable. Restoring Pro restores access.
If the primary is removed, the oldest remaining motorcycle becomes usable.
Pro has zero plan restrictions across the app, not just in Garage: all available
features, unlimited rides, all motorcycles unlocked, and no ads. Free accounts
have one usable motorcycle and five qualifying rides per month, with additional
ride credits through rewarded ads.

**Why:** The user explicitly chose to lock only extra bikes to prevent a brief
subscription from permanently bypassing the one-bike free allowance, then asked
to let free users add locked extras so they can see the benefit of upgrading.
The user clarified: "Pro account has zero restrictions. Essentially, everything
goes. The free account has one bike unlocked, then a limited amount of rides
unless using ads, etc."

**How to apply:** Enforce access on the server, not just with a visual cover.
Cancelling renewal must not revoke a still-valid paid period. Retain mileage,
service baselines and history; pause locked-bike service alerts. Do not add
automatic deletion or a new payment system as part of this policy.

Seasonal stats use calendar seasons: winter December–February, spring
March–May, summer June–August and fall September–November. Label winter with
both calendar years.

**Why:** This aligns with the existing globally shared winter months and June
summer start, without inferring a rider's hemisphere.

**How to apply:** Keep month/season grouping and labels consistent at year
boundaries; changing notification scheduling is a separate request.

## Ride-statistics accuracy

Accurate average mph and other ride statistics are important for riders
practicing on track days and using MotoTrack for data tracking.

**Why:** The user explicitly identified track-day practice and data tracking as
reasons these statistics must be correct.

**How to apply:** Treat ride-stat changes as correctness-sensitive. Verify units,
time denominators and pause handling, and distinguish arithmetic checks from
real-world GPS accuracy verification.

The user approved accuracy improvements while keeping historical ride records
untouched and retaining recording-time averages: stops count, manual pauses do
not. Do not silently switch these statistics to moving-time averages.

**Why:** The user accepted these explicit boundaries when approving the fixes.

**How to apply:** Preserve that definition in future track-day work; any different
speed metric should be clearly distinguished rather than replacing it.

## Regional event discovery

Events should be regional to the rider's current area, including when visiting
another part of the world, rather than showing unrelated worldwide events.

**Why:** The user explicitly requested regional discovery for riders at home
and while travelling.

**How to apply:** The user chose a **160 km (about 100 mile)** nearby radius.
Do not treat the existing worldwide event list or a fixed home region as the
intended discovery behavior. Keep distant Going/hosted events accessible outside
Nearby; missing coordinates must not imply worldwide eligibility. Preserve
recording battery optimizations and avoid background discovery location watches.

## Pre-approval completion approach

For MotoTrack, the user wants every existing background task worked through,
proactive app optimization, previous responses used as guidance, and only
essential questions. The goal is to finish everything possible before app-store
approvals.

**Why:** The user explicitly requested this approach for finalizing the app.

**How to apply:** Reuse confirmed decisions and existing tasks rather than
repeating intake. Keep work requiring store access, legal approval or physical
device evidence explicitly unresolved until those requirements are met.

## Account minimum versus adult-only features

The user selected a minimum account age of 16. This is an account eligibility
requirement, not a request to lower existing adult-only discovery protections.

**Why:** The account-age decision was made while finalizing public policies;
the separately established discovery controls protect younger riders.

**How to apply:** Enforce account eligibility consistently across registration,
social sign-in and authenticated access without treating age 16 as eligibility
for features that still require 18. Policy wording alone is not enforcement.
