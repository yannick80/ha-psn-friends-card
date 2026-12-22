# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

## 0.2.0 - 2026-12-22

### Changed

- Friends who are offline are sorted by when they were last online, the most
  recent first. Before, they kept the order of the integration or of `friends`.

## 0.1.0 - 2026-12-22

### Added

- PSN friends card (`custom:psn-friends-card`): the friends added to the
  PlayStation Network integration as tiles side by side, four in one line.
  Each tile shows the avatar with a status dot, the name and the game being
  played, the status or when the friend was last online. The cover of the
  game sits as a badge on the avatar.
- The card finds the friends itself and leaves out your own account; with
  `friends` you choose them, optionally with an own `name` or `avatar`.
- Who plays comes first, then online, PS App, away and offline.
- Options: `count` (default 4), `columns` (default 4), `layout: list` for one
  row per friend, `hide_offline`, `title`, `hide_title`.
- Visual editor, German and English interface.
