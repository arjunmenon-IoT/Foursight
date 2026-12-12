# Foursight

Read CONTRIBUTING.md before changing the site. In short: pages must load with no layout shift.
There is no sign-in: the practice account lives in the browser (`app/lib/local-account.ts`), and
pages read it only through `app/lib/api.ts`. Make every skeleton the same size as what replaces it, and keep the Load check
workflow green. New pages go in `scripts/load-check.mjs`.
