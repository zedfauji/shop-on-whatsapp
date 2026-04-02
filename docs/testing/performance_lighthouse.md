# Storefront Performance Audit — Lighthouse CI

## Purpose

This document covers the Lighthouse CI setup for the WhatsApp POS storefront (`/demo` route). Automated performance auditing is run on every pull request targeting `main` to catch regressions before they reach production.

### Budget Rationale

Performance budgets are set based on Google's Core Web Vitals thresholds and general UX research:

- A **Performance score of 0.80** (error threshold) ensures the app remains in "Good" territory for Lighthouse's composite scoring. Scores below this correlate with higher bounce rates.
- **FCP ≤ 2000ms** (error) aligns with the "Good" threshold from Chrome UX Report data — users perceive pages as fast when first content appears within 2 seconds.
- **CLS ≤ 0.10** (error) matches the Google Core Web Vitals "Good" cutoff. Layout shifts above this cause users to mis-tap interactive elements.
- **LCP ≤ 3000ms** (warning) targets the "Good" Core Web Vital boundary. Set as a warning rather than error to allow incremental improvement.
- **Accessibility ≥ 0.90** (warning) encourages WCAG compliance without hard-blocking merges during the current development phase.
- Image and render-blocking assertions are set as warnings to surface opportunities without blocking development velocity.

---

## Running Locally

### Prerequisites

```bash
npm install   # installs @lhci/cli from devDependencies
```

### Run the full audit

```bash
npx lhci autorun
```

This command uses `lighthouserc.js` in the project root. It will:
1. Start the dev server (`npm run dev`) and wait for `Local:` in stdout.
2. Collect 3 Lighthouse runs against `http://localhost:5173/demo`.
3. Assert each run against the configured budgets.
4. Upload the report to Lighthouse CI's temporary public storage and print a shareable URL.

### Run a one-off Lighthouse report (no assertions)

```bash
npx lhci collect --url=http://localhost:5173/demo
```

---

## What Each Assertion Means

| Assertion Key | Type | Threshold | Meaning |
|---|---|---|---|
| `categories:performance` | error | minScore: 0.80 | Lighthouse composite performance score must be at least 80/100. Failure blocks merge. |
| `categories:accessibility` | warn | minScore: 0.90 | Lighthouse accessibility score should be at least 90/100. Failure is advisory only. |
| `first-contentful-paint` | error | maxNumericValue: 2000ms | Time until first text or image is painted. Failure blocks merge. |
| `cumulative-layout-shift` | error | maxNumericValue: 0.10 | Total unexpected layout shift score. Failure blocks merge. |
| `largest-contentful-paint` | warn | maxNumericValue: 3000ms | Time until the largest visible content element is rendered. Failure is advisory only. |
| `uses-optimized-images` | warn | — | Flags uncompressed or oversized images. Advisory only. |
| `uses-webp-images` | warn | — | Flags images not served in WebP or AVIF format. Advisory only. |
| `render-blocking-resources` | warn | — | Flags scripts/stylesheets that delay the first paint. Advisory only. |

**Error** assertions fail the CI check and block PR merges. **Warn** assertions appear in the report but do not block merges.

---

## How to Interpret the Report

After `npx lhci autorun` completes, the CLI prints:

```
Done running Lighthouse CI
  Comparing against saved assertions.
  ✖  categories:performance failure for minScore assertion
     expected >= 0.8 but got 0.74
  ✓  first-contentful-paint
  ...
  Saving URL: https://storage.googleapis.com/lighthouse-infrastructure.appspot.com/...
```

- Green checkmarks (`✓`) indicate the budget was met for that run.
- Red crosses (`✖`) indicate a budget violation. The output shows the actual value vs. the threshold.
- The uploaded report URL provides a full visual breakdown, filmstrip, and per-audit detail in the browser.

**Median run:** LHCI evaluates assertions against the *median* of the `numberOfRuns` (3) runs to reduce noise from single-run outliers.

---

## Baseline Metrics

To be filled in after the first successful CI run on the `main` branch.

| Metric | Budget | Baseline | Status |
|--------|--------|----------|--------|
| Performance Score | ≥ 0.80 | TBD | — |
| FCP | ≤ 2000ms | TBD | — |
| CLS | ≤ 0.10 | TBD | — |
| LCP | ≤ 3000ms | TBD | — |

---

## Common Fixes for Failing Budgets

### Performance Score below 0.80

The composite score aggregates many audits. Start by addressing the highest-weight failures shown in the report's "Opportunities" and "Diagnostics" sections.

### FCP above 2000ms

- **Preload critical fonts**: Add `<link rel="preload" as="font">` for fonts used above the fold.
- **Eliminate render-blocking resources**: Move non-critical CSS to async loads or inline critical CSS.
- **Reduce server response time**: Ensure the Vite dev server or production CDN responds quickly.
- **Minimize main-thread work**: Code-split large bundles with `React.lazy` and `Suspense`.

### CLS above 0.10

- **Reserve space for images and media**: Always set explicit `width` and `height` attributes on `<img>` elements, or use CSS aspect-ratio.
- **Avoid inserting content above existing content**: Do not inject banners, ads, or dynamic content above the fold after initial render without reserved space.
- **Use `transform` for animations**: Avoid animating `top`, `left`, `margin`, or `padding` — use `transform: translate()` instead.
- **Stable font loading**: Use `font-display: optional` or preload fonts to prevent layout shifts caused by fallback-to-web-font swaps.

### LCP above 3000ms

- **Preload the LCP image**: Add `<link rel="preload" as="image" href="...">` for the hero/banner image.
- **Serve images in next-gen formats**: Convert product images to WebP or AVIF (see `uses-webp-images` audit).
- **Use a CDN**: Serve static assets from a CDN edge node close to the user.
- **Lazy-load below-the-fold images**: Add `loading="lazy"` to images not in the initial viewport so the browser prioritises the LCP resource.

### Image Optimization (uses-optimized-images / uses-webp-images)

- Convert images using `sharp`, `imagemin`, or a build-time Vite plugin such as `vite-plugin-imagemin`.
- Serve responsive images with `<picture>` and `srcset` to deliver appropriately sized images per device.
- Consider storing processed images in a CDN bucket rather than committing binaries to the repository.

### Render-Blocking Resources

- Audit `<link rel="stylesheet">` tags in `index.html` — defer non-critical CSS.
- Use Vite's code-splitting to avoid loading unused JavaScript on initial page load.
- Add `defer` or `async` attributes to third-party scripts that are not required for first render.
