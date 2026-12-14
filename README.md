# Mend

[![ci](https://github.com/PersiaF04/mend/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/mend/actions/workflows/ci.yml)
[![version](https://img.shields.io/github/v/release/PersiaF04/mend?label=version)](https://github.com/PersiaF04/mend/releases)

Mend tells automation agencies which client workflows a vendor API change will break, before it breaks, and proves the fix on yesterday's real runs before anyone clicks approve.

## What it does

An agency runs many client automations on n8n, Make and Zapier, and a single vendor change (Stripe dropping `invoice.subscription`, say) can quietly break dozens of them. Mend reads the change, flags every workflow it touches, and writes a fix for each one. It replays recorded runs to show the old version failing and the fixed one passing, then waits for a person to approve before anything changes.

![The Mend break screen: a Stripe change has broken a client's invoice workflow, with the proposed fix and its replay results](design/break-1440.png)

## Quick start

You need Node 22.18 or later and Docker.

```sh
cp .env.example .env    # fill in MONGODB_URI, or keep the local default
docker compose up -d    # MongoDB Atlas Local, with Search and Vector Search
npm i
npm run seed            # the Stripe break, 3 clients x 3 platforms, 50 recorded runs
npm run demo            # runs the whole path with fakes, no live services needed
```

`npm test` runs the unit tests.

## How it works

1. **Flag.** A vendor change or a failed run comes in. Mend stores the run and its error, and lists every client workflow that reads the changed field.
2. **Match.** Mend searches its memory of past breaks and finds the ones that look like this one, along with the fixes that worked.
3. **Fix.** Claude writes the patched workflow. For Stripe's change that means a structural fix, not a field rename.
4. **Prove.** Mend replays the last recorded runs in its own sandbox, with no real credentials: the old version goes red, the patched one goes green, and business checks catch runs that "succeed" with bad data.
5. **Approve.** A person sees the before and after in Slack or the web app and presses Approve. Only then is the fix applied, and it is saved to memory for next time.

## Architecture

![Mend architecture in four bands. Sources: n8n failed runs and workflow JSON, Make and Zapier recorded runs, and the Stripe changelog where API version Basil drops invoice.subscription. Mend core, left to right: ingest stores each run and its error, impact flags every workflow the change breaks, memory matches past breaks and their fixes, fix and proof replays recorded runs red then green, and approve waits for a person, so nothing auto-applies. MongoDB Atlas: runs as a time series, hybrid search with $rankFusion over Atlas Search words and Voyage vectors, fixes and proofs (each approved fix is written back as memory), and change streams that carry every stage live. People: the client report built from runs (runs watched, breaks caught, zero bad records), the web UI with the blast radius map fed live by change streams, and Slack approve with before, after and one Approve button. Replay uses recorded data in Mend's own sandbox, never client credentials.](docs/architecture/overview.svg)

Open [`overview.excalidraw`](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com) to edit it; `node docs/architecture/render.mjs docs/architecture/overview.excalidraw` re-exports the SVG (needs `@playwright/test`, or `PLAYWRIGHT_FROM` pointing at a folder that has it).

## Built on MongoDB Atlas

- **Hybrid search with `$rankFusion`**: error text has exact tokens like `invoice.subscription` and a meaning; fusing Atlas Search and Vector Search catches both.
- **Voyage embeddings through Atlas**: failures are embedded with `voyage-3.5` from the Atlas model endpoint, so there is no separate embedding service to run.
- **Change streams**: every stage (flagged, matched, proved, approved) reaches the UI the moment it is written, with no polling.
- **Time-series runs**: recorded runs are append-only and read by time window, which is what time-series collections are for.
- **Agent state in Atlas**: the agent parks its state in Atlas while it waits for a person, so an approval hours later picks up where it left off.

## Project status

A hackathon build, in progress. The main path (flag, match, fix, prove, approve) is being built first with fakes for every outside service, then wired to live Atlas, n8n and Slack. Make and Zapier are recorded fixtures, not live connections. If `npm run seed` or `npm run demo` is missing, it lands later in this build. See [docs/BRIEF.md](docs/BRIEF.md) for the plan.

## Versioning and releases

[`VERSION`](VERSION) is the single source of truth, and CI fails if `package.json` doesn't match it. [`src/version.ts`](src/version.ts) reports `mend <version> (<git sha>)`, which the server will also return at `GET /api/version`. Mend follows [Semantic Versioning](https://semver.org/).

To cut a release:

1. Bump `VERSION` and `package.json` "version" in a PR, and merge it.
2. Tag main and push the tag: `git tag v0.1.0 && git push origin v0.1.0`.

The [release workflow](.github/workflows/release.yml) then writes notes from the Conventional Commits since the last tag, adds them to [CHANGELOG.md](CHANGELOG.md) and publishes the GitHub Release.

## Contributing

- Keep pull requests small: 50 to 150 changed lines, never over 200. Each one passes CI on its own.
- Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/) (`feat(memory): ...`, `fix(proof): ...`). The release notes are built from them.
- Add tests with each change. Secrets go in environment variables, never in git; `.env.example` lists the names.

## License

[MIT](LICENSE).

---

Built for Buildathon London by MongoDB & HYPE, 15 Dec 2026.
