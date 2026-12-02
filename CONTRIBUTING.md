# Contributing to Tracker Squared

Bugs, tracker definitions, fixes and features are accepted.

## Before you start

- **Bugs and small fixes:** open a pull request directly, or an issue first if you're not sure it's a bug.
- **New trackers and definition fixes:** a pull request with the YAML is the quickest route. See [Adding trackers](#adding-trackers).
- **Features and larger changes:** open an issue first and wait for a reply before you start.
- **Security issues:** don't open an issue. Report them privately as described in [SECURITY.md](SECURITY.md).

## Development setup

You'll need Go (see `go.mod` for the version) and Node.js 22.

1. Create a `.env` in the repo root:

   ```sh
   SECRET_KEY=   # output of: openssl rand -hex 32
   BASE_URL=http://localhost:8080
   ALLOW_INSECURE_COOKIES=true
   LOG_LEVEL=DEBUG
   ```

2. Install the frontend dependencies, then build the frontend and run the server:

   ```sh
   (cd web && npm ci)
   make run
   ```

   The app is then at <http://localhost:8080>, with its data in `./data`.

3. For frontend work, run the Vite dev server alongside it for hot reload. It proxies `/api` to the Go server:

   ```sh
   cd web && npm ci && npm run dev
   ```

## Before you open a pull request

Run the same checks as CI:

```sh
make ci
```

This runs `gofmt`, `go vet`, `go build` and `go test`, then the frontend lint, tests, theme contrast check and build.

## Adding trackers

The easiest way is the definition editor in **Settings → Definitions**: build or import a definition, test it against your own account, then use the YAML saved. Check the logs before submitting.

A tracker contribution is usually:

- `definitions/<slug>.yaml`: the definition. The slug must be unique.
- `icons/<slug>.svg` (or `.png` / `.ico`): optional.
- `userscripts/<slug>.user.js`: only if the tracker's API is missing data you need. Copy an existing one as a starting point. Userscripts must stay light: one request to the user's own profile page.

**Don't include anything private** in definitions, test data or screenshots: no API keys, passkeys, invite links, usernames or profile details.

Check the tracker's rules before adding API or userscript support.

## Pull requests

- Keep each pull request to one change. Unrelated fixes go in separate PRs.
- Use a [Conventional Commits](https://www.conventionalcommits.org/) style title.
- Link the issue it closes.

If you used AI tools, mention it in the PR. You're responsible for understanding and testing everything you submit.
