# CLAUDE.md

## Code style

- Don't add comments. Only comment something truly extraordinary: a hack, a workaround, or complex logic that can't be understood without an explanation.
- Don't add aria attributes.

## Files

- Never read or write files outside the project folder. Keep temporary files, scripts and generated data inside the project (e.g. `test/data`).

## Dependencies

- Don't install npm packages automatically. If a task needs a new package, ask the user and let them install it.

## Colors

- Avoid the primary color (`btn-primary`, `text-primary`, `bg-primary`, …). In the sunset theme it's a bright orange that is too loud. Prefer low-key, neutral styles such as `btn-ghost`, base colors and opacity.

## Font sizes

- Use 13px (`text-[13px]`) as the default size for content such as nav items, task titles and the task view, including daisyUI `-sm` inputs and selects, which default to 12px.
- Use `text-sm` sparingly. Keep `text-xs` for secondary text such as section headings, counts and text-link buttons.

## Buttons

- For small secondary actions that read like a label and sit on their own under other content (e.g. "+ Start date", "Add time manually", "Completed · 3"), use a `<button>` styled as a text link instead of a ghost button, so it has no padding and lines up with the content above: `inline-flex items-center gap-1 self-start text-xs opacity-70 hover:opacity-100 cursor-pointer`. Don't add `hover:underline` because it underlines the icon too.
- Keep `btn btn-ghost` for real buttons: dialog actions, side-by-side pairs like Delete/Cancel, toolbars and icon buttons.
- Don't use `btn-link`: it still has button padding and uses the primary color.

## Icons

- Use [Phosphor icons](https://phosphoricons.com) via the icon font in `src/renderer/assets/phosphor`, e.g. `<i class="ph ph-file-csv"></i>`. Only the regular weight (`ph`) is loaded, imported in `src/renderer/index.svelte`. Size icons with font-size utilities (`text-base`) and color them with text color utilities. Don't hand-write SVG icons or use text glyphs like `✕`/`+`.

## Tests

- Run `npm run package` before end-to-end tests so they use the current app.
- While working, run only the relevant tests: a spec file with `npx wdio run ./wdio.conf.ts --spec test/specs/<file>.e2e.ts`, or a single test by adding `--jasmineOpts.grep "<test name>"`.
- Don't run the full suite (`npx wdio run ./wdio.conf.ts`) before publishing a PR. CI runs it on Mac.
- If a test fails in the full suite but not because of the change, run it individually. If it passes on its own, treat it as flaky and move on.

## Git

- Don't use the local `main` branch. Always use `origin/main` instead (e.g. branch from `origin/main`, diff against `origin/main`, rebase onto `origin/main`). Run `git fetch origin` first so it's up to date.
- After a branch is merged, delete the local branch. PRs are squash-merged, so `git branch -d` refuses; confirm the branch matches `origin/main` (e.g. `git diff <branch> origin/main` is empty) and use `git branch -D`.
- After publishing a PR, enable auto-merge (`gh pr merge --auto --squash`) unless told not to.
- When merging a PR without checks (`gh pr merge --admin`), cancel the PR's GitHub Actions runs afterwards: list them with `gh run list --branch <branch>` and stop each queued or in-progress one with `gh run cancel <id>`.
- If there's an open PR or uncommitted change, add new changes to the same PR or change instead of starting a new one.
- Include the user's own uncommitted changes in the working tree in the next PR, and mention them in the summary. Ask first about files that look local-only or secret (e.g. `.env`, `.claude/settings.local.json`, or a demo script pointed at a personal setup).
