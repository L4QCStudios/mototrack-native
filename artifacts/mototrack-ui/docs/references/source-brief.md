# Retained MotoTrack source specification

Provenance: user-supplied
`Pasted-You-are-updating-my-app-MotoTrack-a-motorcycle-ride-tra_1795757550630.txt`.
This extract preserves the component contracts and visual authority needed to
maintain this self-contained package. The user owns the supplied M-route mark.

## 1. Scope and approved resolutions
Visual rebrand of the existing motorcycle ride app, preserving functions,
navigation, endpoints and stored data. Fixed MotoTrack branding replaces the
old accent/icon controls. Component-specific spacing overrides the generic
scale where inconsistent. Dark-first app; no new light-mode feature. No Roads
or Discovery feature. Do not rename native identifiers or deep-link scheme.

## 2. Foundations
Asphalt #14161A; garage #1E2228; border #343A44; chalk #F4F2EE; muted #A3AAB5;
orange #FF5A1F; orange-dark #D63F0A; teal #2BD9C4; warning #FFB020;
danger #FF5C5C; success #6FE08A. Orange is action, not errors. Teal is live,
recorded and GPS. Asphalt text on orange/teal. WCAG AA body 4.5:1, large 3:1.
Orange-dark is for text/graphics on light backgrounds, subject to contrast:
measured orange-dark/chalk 4.11:1 fails small body text, so use asphalt there.

Space Grotesk 500/700: display/headings/ride names/wordmark.
Inter 400/600: body/labels/buttons/inputs. JetBrains Mono 500: every ride number.
Display 56/60 weight700 tracking-1; H1 32/38 weight700; H2 22/28 weight700;
H3 20/26 weight500; body16/24; label14/20 weight600; caption13/18 muted.
Statistics large52/medium28; units12–20. Stable-width live values.
Spacing4,8,12,16,24,32. Controls12-radius, cards/sheets20, chips999,
app-icon22.5%. Borders1; no shadows. Minimum targets48x48. One icon family,
prefer Lucide, 2px round strokes. Focus teal2 with offset2 in dark mode.

## 3. Brand
Exact SVG viewbox0 0 60 60. Polyline points
`10,52 10,12 30,36 50,12 50,40`, no fill, stroke8, round caps/joins;
circle50,53 radius6. Dark mark orange, dot chalk; light mark asphalt,
dot orange-dark. Wordmark MOTOTRACK Space Grotesk700 tracking-1, MOTO chalk,
TRACK orange; light asphalt/orange-dark. Gap about .3 mark height. Minimum
mark24/full lockup96. One stem-width clear space. Never stretch/shadow/outline.
Use shared Logo throughout product. Center on asphalt app-icon tile. Supply
favicon,192/512 PWA and Apple touch derivatives during full rollout.

## 4. Components
Buttons: primary orange/asphalt; secondary transparent, border2orange,
textorange in dark mode; neutral borderfill/chalk; destructive danger/asphalt.
Inter60016, minheight48, horizontal28, radius12. Disabled borderfill/muted,
no activation. Light reference secondary uses asphalt body text for contrast.
Chips: pill999, padding8x16, label14; live teal/asphalt, neutral border/chalk,
warning warning/asphalt.
Cards: garage surface, border1, radius20, padding16–24.
Ride card: display title20, caption date, teal route/chalk end dot, three
statistics mono26; primary teal, others chalk, muted tiny uppercase units below.
Inputs: garage/border1, radius12, min48, chalk text, muted placeholder;
teal focus, danger error border plus explicit message.
Tabs: asphalt/top border1, min48targets, active orange icon/label plus indicator,
inactive muted.
Maps: dark asphalt/garage; recorded/live route teal4 round; current chalk with
teal pulse; startsuccess, finishchalk; plannedorange dashed.
Charts: teal primary speed/elevation, low-opacity muted grid, mono axes.
Empty: muted Logo mark, H2, one primary action.
Loading: garage/border skeletons, orange-stroke spinner.
Alerts: garage/border1, semantic icon; no colored left-border bar.

## 5. Content and rollout
Short rider-to-rider copy. Verbs first. Ride not trip/activity; route not path.
Sentence case except wordmark; units with every number. No emojis.
First token/font foundation, then shared components, then all screens, assets,
metadata/PWA, visible styleguide and exceptions report. Audit before any edit.
Extend tokens first for necessary metrics; do not introduce unapproved colors,
fonts or radii. Preserve all data and operational behavior.
