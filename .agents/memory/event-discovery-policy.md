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

Public event listings, shared event details and an attendee's own RSVP must
agree even when the host or attendee has not completed profile discovery.
Viewing an event must not grant access to a minor's or unknown-age attendee's
profile, rides or RSVP identity.

**Why:** Nearby/shared events were public while the general event and RSVP
collections reused profile-age restrictions, making events and Going state
disappear between screens.

**How to apply:** Apply the same bidirectional host-block policy to every public
event read. Always return the viewer's own RSVP for an accessible event; preserve
the existing profile restrictions on other attendees.
