---
name: Ride overlay exports
description: User-selected export scope, external-copy privacy, and phone image-sharing constraints.
---

Ride sharing starts with original MotoTrack-branded transparent PNG overlays, readable by Apple Photos and Android photo libraries. Do not replace this with SVG-only downloads or claim that static PNGs are animated video exports.

**Why:** The user chose transparent PNGs first and explicitly required files that phone photo libraries can actually read, rather than a copy of Strava's artwork.

**How to apply:** Preserve a standard raster PNG with real alpha and MotoTrack branding when adding templates or formats. Keep gallery compatibility a completion criterion.

An exported image is an external copy, not an app-controlled public ride. Changing ride visibility later cannot revoke it. Optional route shapes can remain recognisable even after hidden areas are removed.

**Why:** Device files and copies in other apps cannot be controlled through MotoTrack's audience settings. The overlay feature must not imply anonymity or revocation it cannot provide.

**How to apply:** Make route inclusion explicit, apply current privacy settings before rasterization, and explain the external-copy boundary before saving or sharing.

Android's share chooser can finish before the receiving editor has consumed a shared file URI.

**Why:** A closed chooser does not guarantee the editor finished reading the original PNG; deleting its source immediately can produce a broken attachment.

**How to apply:** Retain shared source files in private temporary storage long enough for recipients, with bounded cleanup on later use. Do not interpret a closed share sheet as confirmed delivery.

Expo SDK 58 keeps some legacy media-library signatures in the root type declarations even though their runtime implementations throw.

**Why:** Type-checking alone does not establish that a media-save method still works. File-based asset creation also avoids a UIKit-image conversion that could change the exported format.

**How to apply:** Use the installed SDK's supported file-URL asset creation API when preserving the original PNG, and verify its permission scope in native source rather than assuming legacy examples still apply.

Standalone share cards promote MotoTrack app downloads, not downloads of a public ride image. Keep the existing transparent overlays available.

**Why:** The user wants shared rider posts to advertise MotoTrack and selected the app-download destination.

**How to apply:** Use only an owner-configured public app/store/landing URL. Never substitute the private preview address or invent a store listing. Leave the URL and QR absent, with an explicit unavailable state, until a real destination exists. A PNG cannot carry a clickable link, so pair its printed URL/QR with copyable sharing text.
