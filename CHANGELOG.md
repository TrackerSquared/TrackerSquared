# Changelog

## [Unreleased]

## [0.3.9] - 2026-12-23

### Added

- Userscript settings mark a script in this browser as retired when it's no longer needed and can be uninstalled
- Freeleech tracking works on sites where the API doesn't say when it ends. Notification is sent asking when it ends if it is detected like this
- Notifications can have a button that opens a page

### Changed

- Updated Retroflix definition to match site overhaul
- Retroflix site freeleech is read from its API.
- Combined shop for trackers which have both tokens and upload

### Removed

- Retroflix userscript has been retired (data can be fetched via API instead)

### Fixed

- Saving a definition from the editor form no longer drops user group and milestone ids, or rules the form has no field for

## [0.3.8] - 2026-12-17

### Added

- Add endpoint to preview definition, a fetch endpoint to run the definitions steps and return the response, and a process which shows how the server would process it
- Add system info endpoint to get spacing between requests and min sync frequency
- Add endpoint to convert a definition between yaml and json without saving it
- Show how long a credentials test or save should take for trackers that need several requests
- Show the server's minimum sync frequency on API and qui sources, and stop a shorter one being saved
- Added testing of a definition steps in the definition editor, can see each steps response and how the fields are read, allows picking of json fields for usage in definition

### Changed

- Definition editor yaml view shows the whole definition instead of a fixed size box, now has syntax highlighting, can be downloaded as a file
- A source's sync frequency is saved by the edit drawer Save button or by moving on from the sources step when adding a tracker

### Fixed

- Only send the join date on tracker edit when its changed
- Scrolling was a little janky, scroll is now reset on page navigation and restored on back
- Testing or saving credentials no longer fails for trackers whose definition takes three or more requests
- Definition editor form and yaml stay in sync when editing
- Null values from an API response would make the entire field fail, now it just adds the other values

## [0.3.7] - 2026-12-16

### Added

- Userscripts report key prefix to help figure out stale keys
- Userscript page check key exists
- Check for updates endpoint and button
- Run now button to jobs page
- Docker images for linux/arm64
- Add tracking of where you got invite to a tracker from, display it on the front end on the trackers page and on Analytics/Timeline
- Targets page now shows any of and custom metrics where it was previously missing for each target
- Custom metrics in definitions can have a display name and an icon. The `metric: type` shorthand still works

### Changed

- Requirements for userscripts API keys to be classed as stale or replaced are a easier to hit under the right circumstances
- More clear display of trackers with the freeleech perk, shown on the tracker badge, widget, freeleech header section on tracker detail page.
- Nicer looked any of section in group requirements drawer
- Automations are evaluated on add against the latest data rather than the next data that comes in
- Userscripts include namespace using the instance URL to help prevent collisions

### Fixed

- A countdown timer with all 0s no longer creates a short freeleech event
- Targets are now checked on addition / being updated

### Removed

- targets no longer show on timeline

## [0.3.6] - 2026-12-10

Added freeleech tracking, includes userscript tracking, API tracking and manual adding.

### Added

- Freeleech events per tracker, allow the adding, editing of them on the tracker page
- Freeleech detection support for userscripts and API
  - Trackers with userscript detection: LST, Seedpool & Blutopia
  - Trackers with API detection: AnimeBytes & Aither
- Events are checked on eacher scheduler tick
- Event disputes send notifications similar to that of join date disputes
- Automation triggers based on freeleech status, including if the user has the freeleech perk or not
- Dashboard widget for freeleech events
- Freeleech periods can be shaded on tracker history graph
- Analytics tab which displays a calendar of freeleech events and freeleech stats e.g. % share the site is in freeleech

### Changed

- Default dashboard look has changed to include new freeleech widget
- Group changes widget has a cusotm 5-6 wide widget

### Fixed

- Timed automations now evaluate against latest datapoint

## [0.3.5] - 2026-12-07

A big focus on the Prowlarr integration: adding new features, improving existing and fixing bugs.

### Added

- Import from prowlarr, when adding a tracker allows for data to be imported from prowlarr such as API Keys and preconfigures the prowlarr link.
- Priority setting of indexers, can be done through the widget or automations
- Test endpoint for prowlarr connection

### Changed

- Integrations (qui and prowlarr) only show throughout the UI if they have been setup.
- Prowlarr automations will need setting up again, dropped use of tracker_prowlarr_id.
- Removed password and cookie fields from tracker credentials since they weren't used by anything on the backend. They are set to be removed completely in v0.5

### Fixed

- Actions wouldn't execute on all picked prowlarr indexers/trackers
- Prowlarr handler would overwrite API key if no URL
- Prowlarr errors passed on so exact reason can be seen
- Invalid sync profile rejected

## [0.3.4] - 2026-12-03

### Added

- About settings shows the changelog, can be fetched from GitHub
- Update check every midnight for new github releases.
- Option to disable update checks
- Added check for updates setting to setup wizard, defaults to off.

### Changed

- Automatically fill join date only appears on the add wizard when its in the API response
- Updated look of server settings (settings -> general -> data freshness & updates), now have save buttons, reset buttons, less jumping of elements
- Notification step in setup wizard is now a general "settings" wizard
- Snatched is the term used everywhere

### Fixed

- Typos in MAM and BLU definitions
- Strict definition matching applies to bundled definitions too

## [0.3.3] - 2026-12-02

### Fixed

- Custom metric would fail datapoint ingestion because the type was no longer dereferenced
- Definitions could have non-matching custom metric types, e.g. adoptions: int as the custom metric, but in steps its adoptions: float

## [0.3.2] - 2026-12-01

### Added

- **Trackers:** Added AnimeBytes
- Custom date picker to tracker detail

### Changed

- Fetching data is more resilient to bad data from trackers, fewer situations where failure occurs. If some data can be gathered it is. Currently issues just logged during job syncs, testing endpoints returns this errors/warnings
- Bonus exchange rates card is now bonus store, combines the previous exchange rate and gate into one. Includes open/locked status, upload/download left before switches locked/unlocked, and each store limit as a progress bar
- Buffer is calculated without considering store limits, buffer values will increase. Made this change with the assumption that spending buffer will reopen the store.
- Add jitter to tracker API calls, prevents all API calls from stacking up at once.

## [0.3.1] - 2026-11-27

### Added

- Buffer ratio always shown on ratio tab, shown alongside required ratio if it exists or by itself if not
- Buffer ratio added to ratio graph as a reference point
- Ability to chart redeemable/potential upload/tokens on tracker history

### Changed

- Move buffer ratio and supported metrics into a metrics tab in the definition editor
- Improved logging and error handling across the entire server, way more consistent, no secrets leaked

### Fixed

- Remove old extractor types from definition in UI
- Use consistent icon for opening tracker site.
- Target rank on tracker detail shows lowest uncompleted rank
- Definition's path could include malicious url
- Sandbox SVG responses to protect from malicious SVGs

## [0.3.0] - 2026-11-26

### Added

- Add buffer ratio field to definition, use in all buffer calculations so buffer calculations are tracker specific and more correct. Previously, assumption of ratio in buffer calculation was 1.0.
- Add event stream to allow frontend to auto update on data change
- Add target job every hour, checks target completion

### Changed

- **Breaking:** With the release of qui v1.36.0, the way qui reports tracker stats changed. It's now based on group names setup in qui rather than tracker announce URLs. Simplifies UX in Tracker Squared. Works identically.
- **Breaking:** Remove support for Download and Upload data from qui since the data was inconsistent and messy.
- **Breaking:** Remove individual stream for notifications (merged with event stream)
- Update colouring on seeding efficiency table so only negative is red for buffer gained
- Performance drastically improved on backfilled datapoint queries, 50x-150x improvement depending on query range

### Fixed

- Closest target would return from the API in a random order, and the frontend would always display the first one. Now the backend sorts before sending, and the frontend calculates which is closer.
- `GET /api/targets` was not idempotent, it would set target completion in the DB and send notifications (if they were complete), this has been removed, it is now idempotent.

## [0.2.2] - 2026-11-21

### Changed

- update pathways dashboard, reorganised placement of section, updated content of each section so invite forum access includes 'can get you into'
- Add tracker website button to sync status widget
- Timeline highlights trackers when filtering rather than hiding others

### Fixed

- timeline perks show only new perks unlocked rather than all

## [0.2.1] - 2026-11-20

### Fixed

- Cross Origin Protection unnecessarily blocked API key requests
- Shutdown closes notification streams rather than timing out

## [0.2.0] - 2026-11-20

### Added

- Authentication system
  - User & login, routes are now protected
  - API Keys added & scopes for them, userscript specific keys used too.
- Universal styling and theme selector
- Added new logo
- Group Event History on dashboard opens the drawer rather than taking the user to the tracker
- Refresh button back on tracker detail page
- Demo system which generates fake data

### Changed

- **Breaking:** userscripts now require an API key and all must be reinstalled
- **Breaking:** Retired use of IDs for trackers, only slugs are used now.
- Updated README, added screenshots

### Fixed

- Sync status widget updated to sort by longest source and display text correctly
- Some styling issues where colours did not look right, mainly on tracker detail page.
- Widgets on dashboard had weird formatting when the number of items was low
- Out of date indexers for prowlarr would break the entire widget
- Prowlarr disable all would fail incorrectly
- Fix clicking on the tracker detail graph wouldn't link to datapoint

## [0.1.3] - 2026-11-07

### Added

- Improved frontend speed drastically
  - preloading pages on hover
  - use tanquery and better general caching
  - smarter loading of assets and data

## [0.1.2] - 2026-11-06

### Added

- Redesigned tracker analytics page
- Updated notifications panel
- Redesigned settings section

## [0.1.1] - 2026-11-05

### Added

- More dynamic dashboard, includes more data, adjustable widgets
- Redesigned tracker detail page, graphs designed so you click on metrics, header redesigned.
- Redesigned trackers table
- Redesigned automations page and tweaks to the automation editor

## [0.1.0] - 2026-11-04

Moved repository to new clean repository.

[Unreleased]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.9...HEAD
[0.3.9]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.8...v0.3.9
[0.3.8]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.7...v0.3.8
[0.3.7]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.6...v0.3.7
[0.3.6]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.5...v0.3.6
[0.3.5]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.4...v0.3.5
[0.3.4]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.2.2...v0.3.0
[0.2.2]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.1.3...v0.2.0
[0.1.3]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/TrackerSquared/TrackerSquared/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/TrackerSquared/TrackerSquared/releases/tag/v0.1.0
