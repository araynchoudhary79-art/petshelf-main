# Contributing to PetShelf

Thank you for contributing to **PetShelf**. Follow these guidelines to keep the monorepo clean, strict, and easy to review.

## Branching Model

- `main`: Protected single source of truth for the entire team. There is **no `develop` branch**.
- Personal branches: Each team member works on a dedicated branch named after themselves, branched directly from `main`:
  - `shahab`
  - `adarsh`
  - `aditya`
  - `pratham`
- **Daily workflow**: At the end of every day, commit and push your changes to your personal branch (e.g., `shahab`) and open a Pull Request into `main` to be reviewed and merged daily.

## Branch Protection Rules (`main`)

- Pull requests are required for all merges into `main`.
- Require PR reviews before merging.
- No direct pushes or force pushes to `main`.
- Required passing status checks before merge:
  - `lint` (`--max-warnings 0`)
  - `typecheck`
  - `build`

## Commit Convention

We enforce **Conventional Commits** via Husky and Commitlint:

`<type>(<scope>): <subject>`

Allowed types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`, `build`.

Example:

```text
chore(monorepo): configure pnpm workspace, turbo, strict ts, eslint and commitlint
```

## Pull Request Guidelines

- Keep PRs focused and ideally **under 400 lines changed**.
- Run `pnpm typecheck && pnpm lint && pnpm build` locally before opening a PR.
