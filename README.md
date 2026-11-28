# DakaGoa.github.io

Portfolio of my GitHub projects, live at **https://dakagoa.github.io/**.

The page reads `data/repos.json`, which `scripts/fetch-repos.mjs` builds from public GitHub data
(descriptions, languages, licenses, stars, latest releases with their files and notes). The deploy workflow
rebuilds it, plus one `data/details/<repo>.json` per app with its README and release notes, on every push and once a day, so new repos and releases show up on their own.

## Editing

Everything is in `site.config.json`:

- `tabs`: the tabs, in order. A new repo whose topics or description match a tab's `match`
  pattern lands in that tab; anything else goes to `defaultTab`.
- `repos`: per-repo settings: `tab`, `image` (a path inside that repo, or a full URL),
  `facts` (extra rows for the details panel, like "Runs on" or "Price"),
  `blurb` (replaces the GitHub description) and `homepage`.
- `hide`: repos to leave off the site.

## Local preview

```
GH_TOKEN=$(gh auth token) node scripts/fetch-repos.mjs
python -m http.server 8765
```

Then open http://localhost:8765.
