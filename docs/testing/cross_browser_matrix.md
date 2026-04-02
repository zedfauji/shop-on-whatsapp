# Cross-Browser Testing Matrix

## Browser Compatibility Matrix

| Feature | Chrome (Desktop) | Firefox (Desktop) | Safari (Desktop) | Mobile Chrome (Pixel 5) | Mobile Safari (iPhone 13) |
|---|---|---|---|---|---|
| Storefront render | ✅ | ✅ | ✅ | ✅ | ✅ |
| Cart localStorage | ✅ | ✅ | ✅ | ✅ | ✅ |
| Checkout form (375px) | ✅ | ✅ | ✅ | ✅ | ✅ |
| Admin dashboard (768px) | ✅ | ✅ | ✅ | ✅ | ✅ |
| CSS Flexbox `gap` | ✅ | ✅ | ✅ (14.1+) | ✅ | ✅ (iOS 14.5+) |
| Web Audio API | ✅ | ✅ | ⚠️ gesture required | ✅ | ⚠️ gesture required |
| `Date.toLocaleDateString('es-MX')` | ✅ | ✅ | ⚠️ may differ | ✅ | ⚠️ may differ |

## Known Safari-Specific Issues

### 1. Web Audio API Requires User Gesture
Safari (desktop and iOS) blocks audio autoplay without a prior user interaction. Any feature that plays audio programmatically (e.g., notification sounds) must be triggered from within a user gesture handler (`click`, `touchend`, etc.). Do not attempt to call `AudioContext.resume()` or start audio playback outside of an event handler.

### 2. `Date.toLocaleDateString('es-MX')` Behavior on Safari iOS
The `Intl.DateTimeFormat` locale support on Safari iOS may produce different output formatting compared to Chrome or Firefox. Date strings rendered for display (e.g., order timestamps, receipt dates) should be tested explicitly on Safari iOS. If consistency is required across platforms, use a library such as `date-fns` with an explicit locale rather than relying on the native `toLocaleDateString` implementation.

### 3. CSS `gap` in Flex Containers
The `gap` property for flexbox layouts (`display: flex`) is supported from **Safari 14.1** (macOS) and **iOS 14.5** (Mobile Safari). Earlier versions silently ignore the property, causing layout shifts. Since the minimum supported version for this project is Safari 14.1+, this is not a current blocker, but should be noted when considering backward-compatibility requirements.

## Running Cross-Browser Tests

### Prerequisites
Install all browser engines before running cross-browser tests:
```bash
npx playwright install
```

For WebKit (Safari) only:
```bash
npx playwright install webkit
```

### Run All Projects
```bash
npx playwright test
```

### Run Safari Only
```bash
npx playwright test --project=safari
```

### Run Mobile Chrome Only
```bash
npx playwright test --project=mobile-chrome
```

### Run Mobile Safari Only
```bash
npx playwright test --project=mobile-safari
```

### Run Cross-Browser Spec Only
```bash
npx playwright test cross_browser.spec.ts
```

### Run a Single Project with the Cross-Browser Spec
```bash
npx playwright test cross_browser.spec.ts --project=safari
```

## Viewport Requirements

All pages in this application must function correctly at a minimum viewport width of **375px**. This corresponds to common mobile device widths (e.g., iPhone SE, Pixel 5 in portrait mode).

Test checklist for each new page/component:
- [ ] Renders without horizontal scrollbar at 375px width
- [ ] All interactive elements (buttons, inputs) are fully tappable and not clipped
- [ ] Text does not overflow its container
- [ ] Form inputs do not extend beyond the viewport edge (`box.x + box.width <= 380`)

## CI Integration

In CI, all five browser projects run in parallel. The `workers` option is set to `1` in CI mode to avoid resource contention. Ensure the CI runner has sufficient memory to run WebKit (Safari) tests, as it requires additional system libraries.

To install system dependencies for WebKit on Linux CI:
```bash
npx playwright install-deps webkit
```
