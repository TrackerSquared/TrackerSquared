<p align="center"><img src="web/public/favicon.svg" width="96" alt=""></p>

<h1 align="center">Tracker Squared</h1>

<h3 align="center">Tracker for your Trackers</h3>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero-light.png">
    <img alt="Dashboard Screenshot" src=".github/assets/hero-light.png" width="800">
  </picture>
</p>

## Overview

Tracker Squared is a self-hosted data aggregator and analysis tool for private BitTorrent trackers. It includes automated API calls to trackers on a configurable basis, userscripts management to scrape data politely while you are browsing the site and other features to help manage your private Trackers.

## Features

- Automatic API calls to supported trackers
- Userscript management for trackers with no API or for trackers with limited APIs
- Automations which can trigger tracker specific actions (e.g. set Prowlarr sync profile)
- Targets for each tracker, you can target:
  - Specific user classes
  - Milestones (some trackers have unlocks at specific milestones rather than usergroups)
  - Unlocks (i.e. invite forums)
- Easy creation and integration of new trackers using the definition maker
- Support for tracker specific metrics (e.g. Adoptions in ANT)
- Analytics of data collected
- Routing and planning help for moving up the Tracker ladder.
- Pathways
- Notifications

### Supported Trackers

Check `definitions` for each supported tracker.

If your tracker is not listed, contribute to the project by [creating a definition](#adding-trackers)

## Getting Started

Recommended installation uses Docker Compose.

You must generate a SECRET_KEY, it must be 32 characters long.
`openssl rand -hex 32`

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

### Environment Variables

| Variable                 | Required | Default | Notes                                                       |
| ------------------------ | -------- | ------- | ----------------------------------------------------------- |
| `SECRET_KEY`             | yes      | none    | 64 hex chars                                                |
| `BASE_URL`               | yes      | none    | The URL the server is running at (required for userscripts) |
| `DATA_DIR`               | no       | ./data  | database, custom definitions and icons                      |
| `MINIMUM_SYNC_FREQUENCY` | no       | 1h      | lowest allowed sync interval for API calls                  |
| `ALLOW_INSECURE_COOKIES` | no       | false   | allows insecure cookies for HTTP over LAN                   |

### Image Tags

| Type   | Tag      | Description                                                                           |
| ------ | -------- | ------------------------------------------------------------------------------------- |
| Latest | `latest` | Newest stable release, including future major versions                                |
| Exact  | `v0.1.4` | A specific release; never updates                                                     |
| Minor  | `0.1`    | Follows minor updates; never updates to a major version                               |
| Major  | `0`      | Newest stable release within that major version; never updates to a new major version |

### Security Disclaimer

## Usage

After setting up the container, access it at the relevant URL. Setup the user account as prompted. You will then be guided through setting up your trackers.

### Userscripts

Not all trackers have a public API and those that have one do not include all data on it. For this reason, data must be scraped from the trackers site. Userscripts are used to scrape the data politely when you are visiting the site.

Userscripts have been tested and verified to work on the following clients, however [ViolentMonkey](https://violentmonkey.github.io/) is our preferred client.

| Client               | Firefox | Firefox Android | Safari |
| -------------------- | ------- | --------------- | ------ |
| Violentmonkey        | Works   | Works           |        |
| Tampermonkey         | Works   |                 |        |
| Userscripts (Safari) |         |                 | Works  |

### Integrations

#### Prowlarr

#### Qui

### Responsible Use

## Screenshots

## Contributing

### Adding Trackers

## AI Usage Disclaimer

## License
