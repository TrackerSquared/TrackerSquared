<p align="center"><img src="web/public/favicon.svg" width="96" alt=""></p>

<h1 align="center">Tracker Squared</h1>

<h3 align="center">Tracker for your Trackers</h3>

<p align="center">
  <a href="https://github.com/TrackerSquared/TrackerSquared/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/TrackerSquared/TrackerSquared"></a>
  <a href="https://github.com/TrackerSquared/TrackerSquared/pkgs/container/trackersquared"><img alt="Container image" src="https://img.shields.io/badge/image-ghcr.io-blue"></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/github/license/TrackerSquared/TrackerSquared"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/dashboard-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/dashboard-light.png">
    <img alt="Dashboard showing buffer, upload, sync status, targets and recent group changes across three trackers" src=".github/assets/dashboard-light.png" width="800">
  </picture>
</p>

> [!NOTE]
> Tracker Squared is pre-1.0. Expect breaking changes between minor versions; check the [CHANGELOG](CHANGELOG.md) before upgrading.

## Overview

Tracker Squared is a self-hosted dashboard for private BitTorrent trackers. It collects your data from each tracker, aggregates, analyses and displays your stats.

## Features

**Data collection**

- Scheduled API syncs for supported trackers
- Userscripts for trackers without an API (or with a limited one), which collect data only while you browse the site
- [Qui](#qui) integration to pull per-tracker stats as a last resort from your qBittorrent instances
- Tracker-specific metrics - e.g. Adoptions on Anthelion
- Freeleech event tracking - includes automated tracking where possible
- A built-in definition editor for adding trackers or adjusting their classes, bonus rates and scraping steps

**Goals and progression**

- Targets per tracker: user classes, milestones and unlocks such as invite forums
- Bonus points converted to their real value using each tracker's actual exchange rates
- Group change history and a progression timeline

**Pathways**

- Browse which trackers recruit from which, using community-maintained invite data
- See which trackers you can join today with the classes you already hold
- Plan routes to a tracker you want to reach

**Automation and notifications**

- Automations triggered by conditions based on your data
- Actions: send a notification, enable or disable a Prowlarr indexer
- Notifications through [Shoutrrr](https://containrrr.dev/shoutrrr/), so Discord, Telegram, ntfy, Gotify, email and more all work

**Analysis**

- A customisable dashboard
- Historical trends, seeding efficiency and a summary across all your trackers
- Raw datapoint browser

### Supported Trackers

Definitions live in [`definitions/`](definitions). If your tracker isn't listed, you can [add it](#adding-trackers).

## Getting Started

The recommended installation uses Docker Compose.

**1. Generate a `SECRET_KEY`.** It must be 64 hex characters (32 bytes):

```sh
openssl rand -hex 32
```

**2. Create `.env`**

```sh
BASE_URL=https://trackersquared.example.com
SECRET_KEY=your_secret_key_here
```

**3. Create `compose.yaml`:**

```yaml
services:
  trackersquared:
    container_name: trackersquared
    image: ghcr.io/trackersquared/trackersquared:latest
    user: "1000:1000"
    ports:
      - "8081:8080"
    environment:
      - DATA_DIR=/data
      - BASE_URL=${BASE_URL}
      - SECRET_KEY=${SECRET_KEY}
    volumes:
      - ./data:/data
    restart: unless-stopped
```

**4. Start it:**

```sh
docker compose up -d
```

**5. Setup account:**

This is a single-user application and the first time you access the site you will be required to setup a username and password. It is recommended that you setup these details immediately.

### Environment Variables

| Variable                 | Required | Default  | Notes                                                       |
| ------------------------ | -------- | -------- | ----------------------------------------------------------- |
| `SECRET_KEY`             | yes      | none     | 64 hex chars                                                |
| `BASE_URL`               | yes      | none     | The URL the server is running at (required for userscripts) |
| `DATA_DIR`               | no       | `./data` | database, custom definitions and icons                      |
| `MINIMUM_SYNC_FREQUENCY` | no       | `1h`     | lowest allowed sync interval for API calls                  |
| `ALLOW_INSECURE_COOKIES` | no       | `false`  | allows insecure cookies for HTTP over LAN                   |
| `LOG_LEVEL`              | no       | `INFO`   | accepts `DEBUG`, `INFO`, `WARN`, and `ERROR`                |

### Image Tags

| Type   | Tag      | Description                                                                           |
| ------ | -------- | ------------------------------------------------------------------------------------- |
| Latest | `latest` | Newest stable release, including future major versions                                |
| Exact  | `v0.2.0` | A specific release; never updates                                                     |
| Minor  | `0.2`    | Follows patch updates; never updates to a minor/major version                         |
| Major  | `0`      | Newest stable release within that major version; never updates to a new major version |

### Security

Tracker credentials are stored and encrypted at rest with the `SECRET_KEY`.

- Do not expose this service to the internet
- Only set `ALLOW_INSECURE_COOKIES` on a network you trust
- Each userscript has a unique API Key scoped for data ingestion

### Password Reset

If you forget your password, you can reset it manually by running:

```sh
docker exec trackersquared /trackersquared reset-password <username>
```

## Usage

Open Tracker Squared at your `BASE_URL`, create your account when prompted, and the setup guide will walk you through adding your first trackers.

### Userscripts

Not all trackers have a public API and those that have one do not include all data on it. For this reason, data must be scraped from the trackers site. Userscripts are used to scrape the data politely when you are visiting the site. Userscripts will only make 1 additional request to view your profile, and nothing else. After running, it has a cooldown for a configurable duration (default 30 minutes).

To install a Userscript, you can install one on a tracker's page or via **Settings**. Your browser must be able to consistently reach your `BASE_URL` for Userscripts to work.

The following userscript clients have been tested.

- **[Violentmonkey](https://violentmonkey.github.io/)** (recommended): Firefox, Firefox for Android
- **[Tampermonkey](https://www.tampermonkey.net/)**: Firefox
- **[Userscripts](https://apps.apple.com/us/app/userscripts/id1463298887)**: Safari

### Integrations

#### Prowlarr

<sub>tested on 2.7.0.5723+</sub>

Connect [Prowlarr](https://github.com/prowlarr/prowlarr) in **Settings** with its URL and API key. Each tracker can be linked to multiple indexers in Prowlarr.

Indexers can be managed from Tracker Squared, and via Automations which can run Prowlarr actions when certain conditions are met.

#### Qui

<sub>requires >=v1.36.0</sub>

> [!TIP]
> Qui should only be used as a last resort. Tracker Squared was designed to use trackers as the source of truth, only use Qui if no other option is available. Do not use a metric from Qui when it is also available via another source, as it is not guaranteed they match.

Connect [Qui](https://github.com/autobrr/qui) in **Settings** with its URL and API key.

Only `Seeding Count` and `Seed Size` are available via qui.

### Responsible Use

Each site has its own rules. Before setting up any tracker, ensure you have read its rules and are comfortable with setting it up with Tracker Squared.

Tracker Squared is designed to be polite.

- API syncs are rate-limited and can't run more often than `MINIMUM_SYNC_FREQUENCY` (1 hour by default).
- Userscripts only ever make a request to your profile page, and only at a set frequency.
- Your tracker data stays on your server. Nothing is sent anywhere else.

Tracker Squared takes no responsibility for banned accounts that abuse APIs, scrape data too frequently or do not follow a site's rules.

## Screenshots

<details>
<summary>Tracker Detail</summary>
The detailed view for each tracker.
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/detail-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/detail-light.png">
    <img alt="Tracker detail page with metrics, history graph, bonus exchange rates and class progression" src=".github/assets/detail-light.png" width="800">
  </picture>
</p>
</details>

<details>
<summary>Targets</summary>
Set a goal per tracker, such as a user class, a milestone or an unlock.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/target-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/target-light.png">
    <img alt="Targets page showing progress towards a user class" src=".github/assets/target-light.png" width="800">
  </picture>
</p>
</details>

<details>
<summary>Pathways</summary>
Pathways shows how trackers recruit from each other through official invite forums.

Invite data comes from [Tracker Pathways](https://github.com/handokota/trackerpathways) (MIT License).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/pathways-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/pathways-light.png">
    <img alt="Pathways page for a tracker, showing the best routes in and which trackers it recruits from and to" src=".github/assets/pathways-light.png" width="800">
  </picture>
</p>
</details>

<details>
<summary>Analytics</summary>
Compare trackers and see how they've changed: portfolio, leaderboard, seeding efficiency, ratio, trends and a progression timeline.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/analytics-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/analytics-light.png">
    <img alt="Analytics page showing fleet totals and seeding efficiency grades per tracker" src=".github/assets/analytics-light.png" width="800">
  </picture>
</p>
</details>

## Contributing

Bug reports are welcome. Please open an issue before starting anything large.

### Adding Trackers

The easiest way is the definition editor in **Settings**. Choose **Create Definition** to build one from scratch or import YAML, then test it against your own account.

Each tracker definition is a YAML file in [`definitions/`](definitions).
A definition **MUST** include the following fields:

- its name, abbreviation, URLs, and a slug
  - the slug must not match that of any other tracker
- the metrics it reports

A tracker definition can optionally include:

- its user classes, requirements and demotion rules
- bonus point exchange rates
- how to fetch data from its API (if it has one)

Optionally, add a userscript in [`userscripts/`](userscripts) and an icon in [`icons/`](icons). The easiest starting point is copying the definition and userscript of another tracker. Only create a userscript if the API response is missing data.

Once it works for you, open a pull request with the YAML so everyone can use it.

### Building from Source

Requires Go and Node.js.

```sh
cd web && npm ci && npm run build && cd ..
go build -o trackersquared ./cmd/trackersquared
```

Or build the image with `make build`.

## AI Usage Disclaimer

Almost all backend code was written manually, with AI generating unit tests.

AI was used entirely to build the frontend. All changes are reviewed.

## License

Tracker Squared is licensed under the [GNU Affero General Public License v3.0](LICENSE).

Theme palettes are used under the MIT licence; see [`web/src/themes/LICENSES.md`](web/src/themes/LICENSES.md). Invite data for Pathways comes from [trackerpathways](https://github.com/handokota/trackerpathways).
