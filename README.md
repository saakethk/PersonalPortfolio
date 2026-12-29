# Saaketh Kesireddy — Portfolio

Static portfolio built with [Astro](https://astro.build), generated from the [`experiences/`](./experiences) submodule ([`saakethk/JobJournalExperiences`](https://github.com/saakethk/JobJournalExperiences)).

**[saakethk.me](https://saakethk.me)**

## Architecture

* **Content** (`src/data/experiences.ts`): Parses `profile.json`, `links.json`, `skills.json`, and all `main.md` entries under `experiences/` into static pages with reading time and resolved internal links.
* **Media** (`scripts/sync-experiences.mjs`): Runs automatically before dev/build via `heic-convert` and `sharp` to convert `.heic` and raster assets into optimized `.jpg`/`.webp` outputs and generate `public/og-image.png`.
* **Deployment** (`.github/workflows/deploy.yml`): Checks out the repository and submodule, builds, validates internal links and media paths, and publishes `./dist` to GitHub Pages.

## Commands

```bash
# Setup
git clone --recurse-submodules https://github.com/saakethk/PersonalPortfolio.git
cd PersonalPortfolio
npm install

# Development
npm run dev       # Sync assets and start dev server
npm run sync      # Sync/convert images only

# Production
npm run build     # Sync assets and build static site into dist/
npm run preview   # Preview dist/ locally

# Update content submodule
git submodule update --remote experiences
git add experiences && git commit -m "Update experiences" && git push
```

## Configuration

* **Hero line**: Set `SEEKING_LINE` in `src/data/experiences.ts`.
* **Domain**: Update `astro.config.mjs`, `public/CNAME`, and `public/robots.txt`.
* **GitHub Pages**: Set **Settings → Pages → Source** to **GitHub Actions**.
