# Kathmandu World

Start with `CONTINUE.md`: current state, open work (GitHub issues #208-#213), set-up, rules, runbooks and pitfalls.

Short form of the rules:
- One task, one branch, one PR to `main`. Never push to `main`, rebase or force-push a pushed branch.
- Commit as `Anubhav Sigdel <64096825+asigdel29@users.noreply.github.com>`, Conventional Commits.
- No tool names, model names, "AI", "assistant", "generated" or `Co-Authored-By` in commits, code, docs or PRs.
- PR body: `## Why`, `## What`, `## How to Review`, `## Test Evidence`, last line
  `Human author: Anubhav Sigdel (anu@getlora.com)`.
- Tile PRs touch only `world/tiles/<id>/**`; landmark PRs only `world/heroes/<slug>/**`.
- Tests first for code. `bun run typecheck && bun run test` before every push.
- Merge only after a review against `docs/runbooks/dot-review.md` and green CI.
