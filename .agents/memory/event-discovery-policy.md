---
name: Event discovery while travelling
description: Device-based nearby discovery must not hide account-owned event commitments.
---

Nearby events follow the phone's current location, not the rider's account or home region. Hosted and Going events remain accessible across regions, including when location permission is unavailable.

**Why:** The user wants to find local riders while on vacation without changing an account location or repeatedly reloading, while still checking events they committed to back home.

**How to apply:** Keep nearby discovery separate from account-owned commitments. Refresh the current area when returning to the app or Events screen, without a background GPS watcher. Treat explicit manual area browsing as temporary and clearly distinguished from following the phone; never carry that selection into another account. Do not cancel or hide commitments just because the phone travels outside the discovery radius.

New events need an exact, explicitly confirmed meeting point. A city label or
free-text meeting notes alone must not determine discovery coordinates.

**Why:** The user wants hosts to choose an actual map point so other riders can
find the event. If addresses are offered instead, the user requires address
verification before saving.

**How to apply:** Center the picker near the phone when foreground permission
allows it; otherwise offer explicit location permission or manual centering.
Treat centering as distinct from choosing a meeting pin, and invalidate a
confirmation when the pin changes. Keep notes separate from location data.
