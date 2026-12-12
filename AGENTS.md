# Agent notes

## Master UI
This project's UI is built on Master UI 2.4.0 (`@master/ui`) over Master CSS 2 (`@master/css`), imported in `src/styles.css`.
The skill is installed at `.agents/skills/master-ui`. Read it before you change UI.

- Use library components by their contract (`npx master-ui contract <name>`). Don't restyle what a component draws; set its tokens or public properties.
- Icons come from `@master/icons-react` at an exact version. Import only names that exist under `node_modules/@master/icons-react/native/`; never invent one.
- Utilities use Master CSS 2 syntax: tokens (`gap-md`, `p-lg`, `fg-text-muted`), functions (`p(16)`, `max-w(560)`), and `@sm` / `@md` suffixes. When a utility isn't emitted, write a project rule in `@layer components`.
- One `btn-brand` per view.

Validation (run all before you hand work back):

```sh
export PATH=/opt/node24/node_modules/node-linux-x64/bin:$PATH   # Node 24 is required by Master CSS
npm run check:ui     # master-ui check --strict
npm run build        # vite build
```

There are no unit tests or linter in this project yet.

Note: the official Master UI agent block couldn't be fetched (its site was unreachable from the build machine), so this block was written from the installed skill and package.

## Data
Supabase project "Learn 3D" is shared with another site. Only touch tables and functions prefixed `gym_`, the `gym_private` schema and the `gym-photos` bucket. Never touch `public.topics` or `public.journal`.
