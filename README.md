<p align="center">
  <a href="https://my.home-assistant.io/redirect/marketplace_repository/?owner=yannick80&repository=ha-psn-friends-card&category=plugin">
    <img alt="Open in the Home Assistant Marketplace" src="https://my.home-assistant.io/badges/marketplace_repository.svg"/>
  </a>
</p>
<p align="center">
  <a href="https://github.com/yannick80/ha-psn-friends-card/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/yannick80/ha-psn-friends-card?label=release"/></a>
  <a href="https://www.home-assistant.io"><img alt="HA 2025.9+" src="https://img.shields.io/badge/HA-2025.9%2B-blue.svg"/></a>
  <a href="https://github.com/yannick80/ha-psn-friends-card/actions/workflows/validate.yml"><img alt="Validate" src="https://img.shields.io/github/actions/workflow/status/yannick80/ha-psn-friends-card/validate.yml?branch=main&label=validate"/></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/yannick80/ha-psn-friends-card.svg"/></a>
</p>

# PSN Friends Card

A Home Assistant dashboard card that shows which of your PlayStation Network friends are online and what they are playing: four friends side by side in one line, each with avatar, status dot and game. Made for a small wall panel.

The data comes from the friends you add to Home Assistant's own [PlayStation Network](https://www.home-assistant.io/integrations/playstation_network) integration. The card finds them itself: no entity list, no templates.

![The card in light and dark theme: four friends in one line, one of them playing; a narrower card without title; the list layout](docs/preview.png)

This card is not affiliated with or endorsed by Sony Interactive Entertainment. The people in the pictures are made up.

<!-- ha-marketplace:exclude-start -->
**Contents:**
[What the card shows](#what-the-card-shows) ·
[Before you start](#before-you-start) ·
[Installation](#installation) ·
[Add the card](#add-the-card) ·
[Choosing friends](#choosing-friends) ·
[Options](#options) ·
[Troubleshooting & FAQ](#troubleshooting--faq) ·
[For developers](#for-developers)
<!-- ha-marketplace:exclude-end -->

## What the card shows

| Part | Shows |
|---|---|
| **Tiles** | One per friend, four in a line (`columns`), four friends at most by default (`count`) |
| **Avatar** | The friend's PSN avatar, or the first letter of the name without one. Greyed out while offline. |
| **Status dot** | Green: online or playing · blue: online on the PS App · amber: away · grey: offline |
| **Cover** | The cover of the game being played, as a small badge on the avatar |
| **Name** | The name of the friend's device in Home Assistant (the online ID, unless you renamed it) |
| **Line below** | The game being played, or *Online*, *PS App*, *Away*, or when the friend was last online (*3 h ago*) |
| **Header** | Title and how many friends are online |

Who plays comes first, then online, PS App, away and offline. Friends who are offline are sorted by when they were last online, the most recent first. If you have more friends than the card shows, the ones who were away longest drop out first. A tap on a friend opens the status sensor.

With `layout: list` the card shows one row per friend instead, with more room for the game title.

<details>
<summary>German interface (Deutsch)</summary>

![Die Karte auf Deutsch, helles und dunkles Theme](docs/preview-de.png)

</details>

## Before you start

- [ ] **Home Assistant 2025.9 or newer** with the **PlayStation Network** integration set up.
- [ ] **Your friends added to the integration:** **Settings** > **Devices & services** > **PlayStation Network** > **Add friend**. Each friend becomes a device with its own sensors. Without this step the card has nothing to show.

You only see what a friend shares with friends in their PSN privacy settings. A friend who hides their online status shows as offline. The integration asks PSN every few minutes, so the card follows with a short delay.

<!-- ha-marketplace:exclude-start -->
## Installation

### Home Assistant 2026.11 and newer (Marketplace)

[![Open Marketplace repository on My Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=yannick80&repository=ha-psn-friends-card&category=plugin)

Or go to **Settings** > **Marketplace** > **Add from link**, enter `https://github.com/yannick80/ha-psn-friends-card` (type **Dashboard**), install, and reload the browser.

### Home Assistant 2026.10 and older (HACS)

[![Open in HACS on My Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=yannick80&repository=ha-psn-friends-card&category=plugin)

In HACS, add `https://github.com/yannick80/ha-psn-friends-card` as a custom repository of type **Dashboard**, download it, and reload the browser.

### Manual installation

1. Copy `psn-friends-card.js` to `config/www/`.
2. Under **Settings** > **Dashboards** > three dots > **Resources**, add `/local/psn-friends-card.js?v=0.2.0` as **JavaScript module**.
3. Reload the browser. Raise the `?v=` number after each update.
<!-- ha-marketplace:exclude-end -->

## Add the card

Search for **PSN Friends** in the card picker, or add it in YAML:

```yaml
type: custom:psn-friends-card
```

That is all: the card shows the friends of the integration. In a sections dashboard it takes the whole width of a section, which four tiles need.

## Choosing friends

With more friends in Home Assistant than you want on the card, list them. Any sensor of a friend will do; the card finds the rest of that friend.

```yaml
type: custom:psn-friends-card
friends:
  - sensor.kicker_tom_online_status
  - sensor.lenaplays_online_status
  - entity: sensor.busyben_online_status
    name: Ben
```

The second form gives a friend an own `name`, and optionally an own picture with `avatar` (a URL such as `/local/ben.png`). It is YAML only.

## Options

| Option | Default | Description |
|---|---|---|
| `friends` | all friends | The friends to show, see [choosing friends](#choosing-friends) |
| `count` | `4` | How many friends are shown at most (1–12) |
| `columns` | `4` | Tiles per line (1–6). More friends than this wrap to a second line. |
| `layout` | `tiles` | `tiles` side by side, or `list` with one row per friend |
| `hide_offline` | `false` | Leave out friends who are offline |
| `title` | *PlayStation friends* / *PlayStation-Freunde* | Card title |
| `hide_title` | `false` | No title row |

### Example

```yaml
type: custom:psn-friends-card
title: Wer zockt?
count: 6
columns: 3
hide_offline: true
```

## Troubleshooting & FAQ

**"No PlayStation friends found".** The integration has no friends yet: add them under **Settings** > **Devices & services** > **PlayStation Network** > **Add friend**. Your own account is not shown on purpose.

**A friend is always offline.** The friend hides their online status from friends in the PSN privacy settings, or the integration could not read it. Check the friend's *Online status* sensor in Home Assistant.

**A friend shows a letter instead of the avatar.** The friend's *Avatar* image entity is disabled or has no picture. Enable it on the friend's device page, or set `avatar` for that friend.

**No game cover.** The same for the friend's *Now playing* image entity.

**Four tiles are too narrow, names are cut off.** Give the card the whole width of the section, set `columns: 3`, or give long online IDs a shorter `name`.

**The status is late.** The integration reads the friends every few minutes; the card shows what Home Assistant has.

**The card shows the old version.** Reload with the cache cleared. The browser console shows `psn-friends-card x.y.z`.

## For developers

One plain JavaScript file, `dist/psn-friends-card.js`, no build step or dependencies. Tests need only Node.js 22: `node --test tests/*.mjs`. Preview images: `sh docs/render-previews.sh` (Google Chrome and Python 3). See [AGENTS.md](AGENTS.md) and [CHANGELOG.md](CHANGELOG.md).

Icons from [Material Design Icons](https://pictogrammers.com/library/mdi/).

## License

[MIT](LICENSE)
