# Contributing

## Setup

The portal needs Node 22 and pnpm 9.

```
pnpm install --frozen-lockfile
pnpm dev
```

By default the portal runs in offline mode on the fixtures in `fixtures/`.
See `.env.example` for the settings that switch it to online mode.

## Branches

Branch from `main` and name the branch for the work, with a type prefix:
`fix/`, `feature/`, `refactor/`, `docs/`, `test/` or `chore/`, then a short
description in lowercase with hyphens, for example `fix/drilldown-404-status`.

## Commits

Use a conventional prefix (`feat`, `fix`, `docs`, `test`, `refactor`, `build`,
`ci`, `chore`), an optional scope, and a subject in the imperative mood:

```
fix(scripts): advance the fixture capture offset by rows received
```

Keep each commit to one logical change. When the reason is not obvious from
the diff, put it in the body.

## Checks

Run these before opening a pull request. CI runs the same steps.

```
pnpm lint
pnpm tsc --noEmit
pnpm vitest run
pnpm build
```

If you touch anything that reads `API_MODE`, also run
`API_MODE=online pnpm build` with no API reachable. It must succeed, with the
data pages prerendered from the fixtures and a 5 minute lifetime
(`.next/prerender-manifest.json` shows `initialRevalidateSeconds: 300`).

## Tests

A change to behaviour comes with a test that states the rule in business
terms. Shapers get hand-computed expectations. See `__TESTING_NOTES.md` for
the conventions.

## Fixtures

Fixtures are regenerated from the API, not edited by hand. See
`scripts/README.md` for the workflow.

## Pull requests

Fill in the pull request template. CI must pass before merge. Changes that
only touch documentation do not trigger the test workflow.
