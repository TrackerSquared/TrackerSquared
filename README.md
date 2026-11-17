<p align="center"><img src="web/public/favicon.svg" width="96" alt=""></p>

<h1 align="center">Tracker Squared</h1>

<!--toc:start-->
- [Overview](#overview)
  - [Features](#features)
- [Getting Started](#getting-started)
- [Screenshots](#screenshots)
- [Documentation](#documentation)
<!--toc:end-->

## Overview

Tracker Squared is a self-hosted data aggregator and analysis tool for private BitTorrent trackers. It includes automated API calls to trackers on a configurable basis, userscripts management to scrape data politely while you are browsing the site, and integrations with commonly used BitTorrent systems such as Prowlarr and Qui. It also includes a frontend which allows for monitoring and analysis of different trackers.

### Features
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

## Getting Started

Recommended installation uses Docker Compose.
```yaml
services:
  trackersquared:
    container_name: trackersquared
    image: trackersquared:latest
    user: "1000:1000"
    ports:
      - "8081:8080"
    environment:
      - DATA_DIR=/data
      - BASE_URL=${BASE_URL}
      - SECRET_KEY=${SECRET_KEY}
    volumes:
      - /my/docker/dir:/data
    restart: no
```

## Screenshots

## Documentation

