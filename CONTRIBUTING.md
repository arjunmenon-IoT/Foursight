# Contributing to Foursight

## Loading without layout shift

Nothing on a page may move while it loads. The **Load check** workflow
(`scripts/load-check.mjs`) loads every page on a first visit and on a return visit with holdings, on a phone, a laptop and
a big screen, in light and dark, with slow prices, fonts and logos. It fails a pull request on
any layout shift. Keep it green when you add, change or remove things.

On a pull request it loads only the pages your change can reach (`scripts/load-check-pages.mjs`
follows imports from each page). A change to anything every page loads, such as the root
layout, navbar, tab bar, shared code, styles, `public/` or config, loads every page, and so
does every push to main. A change no page loads (docs, other workflows and scripts) skips it.
Every page runs as six jobs side by side, one per screen size and theme. A new page must be added to `scripts/load-check.mjs`; until it is, a
change to it loads every page.

### The practice account

- There is no sign-in. Cash, holdings, orders, the watchlist and the name are in the browser's
  localStorage (`app/lib/local-account.ts`). The backend only answers with market data.
- Pages go through `app/lib/api.ts`, never localStorage directly. The server can't know the
  account, so read it in an effect and show a skeleton (or `<Hold>`) until then.
- After-hours orders fill the next time the account is read after the open, since nothing runs
  while the site is closed.

### Skeletons

- A skeleton is the real component's loading state: the same boxes, padding and line heights,
  so it is exactly as tall as what replaces it.
- Text: `<SkeletonText className="…the real text's classes…" bar="w-24" />`. The bar sits in a
  line box of that font size and line height.
- Stock lists: `<RowSkeleton rows={n} />` with the exact number of rows the list shows. Keep
  that number in one constant used by both the fetch or `slice` and the skeleton.
- Something that only appears after data arrives (a section, a range bar, a note) gets a
  placeholder of its own size while loading. Don't render nothing and then pop in.
- A block whose height depends on the account (holdings, orders, watchlist, your position):
  wrap it in `<Hold id="…">` (`app/components/ds/Hold.tsx`). It saves the loaded height in
  the browser, and a script in `<head>` gives the loading block that height on the next visit.
  Inside a `Hold`, use `<RowSkeleton hold="…same id…" />` so the rows fill it.
- Fonts use `display: "optional"`, so text never re-wraps when a font arrives late.
- Logos and pictures always have a fixed size (see `Avatar`).

### Adding a page

Add it to `FIRST` and/or `RETURN` in `scripts/load-check.mjs`, with fake data for any new
API call in its `API` table, so the check covers it.
