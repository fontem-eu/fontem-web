# fontem-web conventions

See also: [/config/repos/CLAUDE.md](/config/repos/CLAUDE.md) for workspace-wide rules.

## Full gate (this repo)
```
npm run test    # unit tests (vitest)
npm run lint    # ESLint — must be clean
```
Both must pass. Fix failures before committing.

## e2e — never against production
The e2e suite is a **promotion gate**, not a health check. It writes data
and registers accounts. CI runs it against **testing** before anything
reaches prod (there is no staging since 2026-12-09). Pointing it at
fontem.eu is not something we do.

```
BASE_URL=https://fontem.testing.void42.internal npm run test:e2e
```

## Clean repo
`git status` must show `nothing to commit, working tree clean` when done.

## Deploy
Do NOT build/push images or `kubectl set image` by hand — deploys are
GitOps, and `set image` fights Helm's field manager so the next ArgoCD
sync silently reverts it.

Merging to `main` builds an image tagged `v<short-sha>` and CI bumps
`testing/fontem-web.yaml` in `gitops`; ArgoCD syncs testing. `promote.yml`
in `gitops` then runs the e2e + Nuclei gate against testing, checks that the
latest DAST report (a daily scan of dast) passed and is under 3 days old,
and, if both hold, **commits the new version and digest to `fontem-prod-release`**
(`prod/fontem-web.yaml`): that commit is the prod release, and ArgoCD
rolls it out. dast gets every testing deploy straight away, gate or no gate
(`dast-follows-testing.yml` in `gitops`).

The owner's rule since 2026-12-09: **whatever passes the testing gate goes
to prod, with no staging and no release PR.** So a merge to `main` ships to
production once the gate passes: treat merging accordingly. Only the
`fontem-ci` bot may push to `fontem-prod-release` main; a person's change
there (config, data tier) still goes through a PR gated on the latest DAST
scan. `gitops/prod/` no longer exists; editing it is not a thing.

- Production: https://fontem.eu  (namespace `fontem-prod`)
- Testing: namespace `fontem-testing`

Runtime-tunable article-quality heuristics live in `deployment/values.yaml`
under `qualityHeuristics` — edit + redeploy, no image rebuild.
