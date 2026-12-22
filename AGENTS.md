# AGENTS.md – ha-psn-friends-card

Dashboard card that shows which PlayStation Network friends are online and
what they are playing: one tile per friend, four in one line, made for a small
wall panel. The data comes from the friends added to Home Assistant's core
`playstation_network` integration.
Distributed through HACS as a **Dashboard** (plugin) repository. Sister
project of ha-house-waste-card, ha-house-lights-card and
ha-house-openings-card; same rules.

## Working agreement

- Work on a feature branch. Commit locally, never push. Push, tags on remotes
  and GitHub releases only on explicit request.
- Commit as the agent with the attribution trailers the session provides.
- Release = two commits: the change, then `vX.Y.Z -- <summary>` that bumps
  `VERSION` in `dist/psn-friends-card.js` and moves the CHANGELOG entry from
  *Unreleased* to the new version. Annotated tag `vX.Y.Z` locally.
  The release workflow refuses a tag that does not match `VERSION`.
- Semver: feature = minor, fix = patch.
- TDD: every bug gets a regression test that fails on the old code (check it).
- Never claim "tested in Home Assistant" when only the node tests and a
  mocked browser ran.
- Never put real online IDs, names or avatars of friends into the repo
  (tests, preview, README, issues): the preview uses made-up people.

## Project structure

```
dist/psn-friends-card.js   the card (single file, no build step, no deps)
tests/card.test.mjs        node tests (vm + minimal DOM stub)
hacs.json                  HACS metadata (filename, min. HA version)
.github/workflows/         validate.yml (HACS, syntax, tests), release.yml
docs/                      preview.html + render-previews.sh -> README images
README.md, CHANGELOG.md, LICENSE
```

## Card rules

- Whole file in `(function () { … })();`, syntax ≤ ES2019 (no `?.`, `??`,
  logical assignment, `.at()`, `replaceAll`, `replaceChildren`, `#private`,
  regex lookbehind).
- Every `color-mix()` has a plain fallback declaration directly before it;
  no flex/grid `gap`, no `inset`.
- Registration guarded (`customElements.get`, `window.customCards` by type).
- Render errors are caught and shown in the card (`_safeUpdate`).
- DOM built with `createElement`; names and game titles only via
  `textContent`.
- Entities are found through the registry in `hass.entities`: platform
  `playstation_network`, grouped by `device_id`, told apart by
  `translation_key` (`online_status`, `now_playing`, `last_online`,
  `online_id`, `avatar`, `now_playing_image`). Never by entity id or by the
  translated name: both depend on the language of the installation.
- A friend's device hangs on a subentry (`config_entries_subentries` of the
  device); the own account does not and is never shown as a friend.
- States of `online_status`: `offline`, `availabletoplay`,
  `availabletocommunicate`, `busy`. A game in `now_playing` makes a friend
  *playing* only when the friend is not offline.
- Order: status rank, then among offline friends `last_online` (most recent
  first, without a time last), then the order given. Online friends are not
  sorted by time: theirs keeps moving and the tiles would jump.
- `set hass` runs on every state change: the card renders again only when the
  signature of what it shows changed, so pictures do not flicker.
- A picture that does not load is replaced by the first letter (avatar) or
  removed (cover).
- All logic (`resolveFriends`, `friendInfo`, `visibleFriends`, `agoText`,
  `subText`, `deviceMap`, `isFriendDevice`) is DOM-free and exported through
  the test hook.
- No silent empty card: without friends, with a missing entity and with all
  friends hidden the card shows a line.
- Editor: load `ha-form` via `loadCardHelpers()` before use; it drops empty
  values and defaults, and keeps YAML-only settings (friends with an own
  `name` or `avatar`).

## Tests

```sh
ELECTRON_RUN_AS_NODE=1 "/Applications/Visual Studio Code.app/Contents/MacOS/Code" --test tests/*.mjs
```

Visual check: `docs/preview.html` with mocked `ha-card`/`ha-icon`, light and
dark, at the width of a section column on a small wall panel (launch entry
`psn-friends-preview`, port 8799).
