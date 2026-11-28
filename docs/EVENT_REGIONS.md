# Regional events

Nearby returns upcoming events within **160 km**, calculated server-side before
pagination using great-circle distance (including the date line and poles).
Coordinates are required for Nearby. It never falls back to a worldwide list
when the phone location is unknown, permission is denied or the request fails.
Blocked organizers are filtered before pagination.

The separate **Going / My events** list requires sign-in and follows the account.
It includes distant RSVPs and hosted events, including older unlocated records.
Both lists have next/previous pages rather than silently showing only the first
global events. Hosts can add/change an existing event's area from its detail
page without altering the event's scheduled instants.

## Public event area

New event creation requires selecting an approximate public area, either by
city search or an explicit use-current-area action at the meeting area.
The search uses the existing public-domain Natural Earth city dataset, not a
precise street geocoder. Try a nearby larger city if a small town is not listed.
Current coordinates are rounded to two decimal places. Distances are to these
approximate representative points, not a guarantee about an exact street address
at the 160 km boundary. The free-text meet location is still shown separately.

The timezone lookup suggests an IANA meeting-area zone. Geographic timezone
boundaries are approximate; organizers confirm/edit that visible zone before
saving actual start/end times. Existing DST ambiguity validation is retained.
Adding an area to an older event does not silently reinterpret its times.

## Battery and travel

Discovery refreshes a current area when the Events tab is focused or the app
returns to the foreground. A manually chosen city stays clearly labelled as a
chosen area; use **Use current area** to return to local discovery after travel.
No background watcher or repeating discovery timer is added.

An active/paused recording supplies its existing recent GPS fix, never a second
GPS request. Otherwise a recent cached fix is reused, with one foreground
Balanced-accuracy request only if necessary. Concurrent requests share the same
fix. Permission prompts happen only on the user's button press, and city search
works without granting GPS permission. The API resolves the approximate area
locally and does not retain a device travel history.

Recording retains Highest GPS accuracy, Android's 2-second interval and 5-meter
movement threshold, durable background storage, and foreground-only UI refresh.
These are code-level safeguards, not measured battery-life or track-grade GPS
accuracy guarantees. Physical-device power and native delivery tests are still
required before release.
