# Contributing to git-strata

For a new feature, open an issue describing the question you want to answer about a repository. For a bug, include a minimal reproduction using public or synthetic history.

Use Git, Node.js 22.12+ and the pnpm version in `package.json`. Build before running tests because integration tests invoke the bundled CLI.

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm exec vitest run
pnpm exec playwright install chromium
pnpm exec playwright test
```

Keep pull requests focused. Explain the behavior change, add a regression test for fixes and update both READMEs for user-facing changes. Keep repository analysis read-only and exported reports usable offline.

Report vulnerabilities privately using the [security policy](SECURITY.md).
