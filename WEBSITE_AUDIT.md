# Website Audit

Audit date: October 29-30, 2026. Target: local HTTP preview of the current workspace.
Status: audit, scoped repairs, and verification complete. Remaining items are
explicitly marked below; this is not a certification of all browsers or production.

## Scope and Plan

1. Map files, sections, integrations, and execution requirements.
2. Visit every section; exercise navigation, responsive layouts, themes, keyboard
   controls, and registration states in the actual integrated Chromium browser.
3. Record reproducible issues with severity, reproduction, and likely causes.
4. Fix confidently understood defects without redesigning or writing production data.
5. Repeat affected interactions, run repository tests, and record remaining limits.

## Project Map

- Static single-page site: `index.html`, `styles.css`, `script.js`. No SPA router,
  package manifest, bundler, dependency installation, or production build command.
- Sections: Home, About/Mission, Impact, How It Works, Volunteer/Events, Gallery,
  Donate, Contact, Footer. `#events` and `#volunteer` target the same session area.
- Interactions: responsive navigation, theme persistence, scroll highlights,
  counters, AOS animations, back-to-top, registration dialog, toast notifications.
- Dependencies: Inter/Poppins via Google Fonts, AOS 2.3.4, Lucide 0.468.0 via unpkg;
  third-party image hosts and a CSS hero background.
- Backend: Google Apps Script in `google-apps-script.js`; GET returns public
  session counts; POST validates registration, checks duplicates/capacity under
  a script lock, appends private Sheets data, and returns confirmed counts.
- Donations: external LaunchGood campaign; inquiries: Instagram, email, phone.
- No user authentication, account creation, logout, password reset, search,
  filters, or administrative web UI exists; these tests are not applicable.
- Preview command: `python3 -m http.server 8765 --bind 127.0.0.1` from this folder.
  URL: `http://127.0.0.1:8765/`. Opening `index.html` directly also works.
- Existing test command: `node --test registration.test.js`.

## Safety and Evidence

- Visited all nine content areas in the real browser and clicked all 20 internal
  desktop navigation/CTA/footer link instances listed by the audit script.
- Live Google endpoint tested with GET only; returned valid JSON and 0/5 filled
  during this audit. No live registration, account, donation, email, or phone call
  was submitted. Spreadsheet contents were not changed by the audit.
- Signup success, duplicate, full, network failure, HTTP 503, HTML/non-JSON,
  required inputs, invalid email, retry, and retained input were exercised using
  intercepted Google requests. All four initial test POSTs were intercepted.
- Browser viewport API sizes are scaled by the integrated browser. Measured CSS
  widths, not requested sizes: 1440 desktop, 819 tablet, 390 and 320 mobile.
- All five inline images loaded in the baseline run. Remote resource transfer
  sizes were reported as zero (cache/cross-origin visibility); no cold-load
  bandwidth, Lighthouse score, or universal performance score is claimed.
- Console captured repeated Lucide missing-icon warnings. Storage blocking
  reproduced loss of theme initialization. No live backend POST was verified.

## Findings

### A01 - High - Blocked storage breaks core UI initialization

- Component: `script.js` theme initialization, menu, registration click bindings.
- Reproduce: make `Storage.prototype.getItem` throw `SecurityError`, reload, then
  activate theme toggle. No theme is initialized and the toggle does nothing.
- Cause: unguarded localStorage access aborts the initialization IIFE before
  remaining UI listeners are attached.
- Status: fixed and verified. Both storage reads and writes were forced to throw;
  theme, menu, and Register handlers still worked with no uncaught errors. The
  final background-tab fault-injection check used DOM event activation after
  Playwright's pointer stability wait timed out; ordinary pointer/keyboard flows
  were independently exercised in the foreground page.

### A02 - Medium - Horizontal overflow at mobile and tablet widths

- Component: About image badge, `styles.css`.
- Reproduce: render at 819, 390, or 320 CSS pixels and scroll to About. Document
  width exceeds the viewport by 4 pixels; badge extends outside the right edge.
- Cause: badge `right: -28px` exceeds the container's 24px gutter.
- Status: fixed and verified at 1440, 819, 390, and 320 CSS pixels. Document width
  equals viewport width and the badge stays within the gutter on narrow layouts.

### A03 - Medium - Footer text has insufficient light-theme contrast

- Component: footer mission, quick links, and bottom text.
- Reproduce: select light mode and inspect footer. Text is RGB 51/65/85 or
  71/85/105 against background 15/23/42.
- Cause: globally theme-sensitive body text tokens are used on an always-dark
  footer. A contrast-ratio check will be used to verify the repair.
- Status: fixed and verified. Fixed light text on the dark footer measures 12.02:1.

### A04 - Medium - Social icons missing and console warnings repeated

- Component: Contact; Lucide initialization on load and theme switches.
- Reproduce: inspect Instagram/social buttons and console after toggling theme.
  Instagram, Facebook, LinkedIn, Twitter icon names are not in the loaded bundle.
- Cause: unpinned `lucide@latest` does not provide the icons expected by the HTML.
- Status: fixed and verified. Pinned a browser-tested Lucide 0.468.0 bundle;
  all icon placeholders resolve to SVG, including social icons. Scripts now use
  ordered defer loading, removing the head script's parser-blocking behavior.

### A05 - Medium - Mobile menu Escape, labels, and overflow handling

- Component: mobile navigation.
- Reproduce: open menu, press Escape; `aria-expanded` stays true. The toggle
  remains named Open menu even when open. Menu has no viewport-height constraint.
- Cause: no Escape handler or dynamic accessible label; no scrollable height limit.
- Status: fixed and verified. Escape closes and restores toggle focus, labels
  follow state, links close the menu, outside clicks/desktop resize close it,
  and max-height with vertical scrolling constrains the menu. At 390x592 CSS
  pixels, menu bottom was 586.68px, inside the viewport. All seven section links
  and Donate Today were activated successfully on mobile after the toast repair.

### A06 - Low - Theme toggle accessible name does not follow state

- Reproduce: activate dark mode or reload with dark preference. Accessible name
  is still Toggle dark mode, instead of offering light mode.
- Cause: setTheme replaces icon but not aria-label.
- Status: fixed and verified. Dark mode offers Switch to light mode; light mode
  offers Switch to dark mode. Invalid persisted themes fall back to preference.

### A07 - Medium - Hidden back-to-top remains keyboard focusable

- Reproduce: scroll to top, focus `#toTop`. It receives focus although invisible.
- Cause: opacity/transform hide the control without hiding focusability.
- Status: fixed and verified. Hidden control uses visibility:hidden, cannot be
  focused at the top, and visible back-to-top returns scrollY to zero.

### A08 - Medium - Registration dialog does not isolate background content

- Component: volunteer dialog.
- Reproduce/check: open Register; header/main/footer are not inert. A modal role
  and edge Tab loop exist, but background content can still be focused by other
  means and exposed to assistive navigation.
- Cause: only body overflow is changed; no background inert handling.
- Status: fixed and verified. Background body children become inert while open,
  previous inert state is restored on close, and name receives initial focus.
  Forward/reverse edge Tab trapping and Escape were exercised in the browser.

### A09 - High - Placeholder social and policy links are nonfunctional

- Component: Contact Facebook/LinkedIn/Twitter; footer Privacy/Terms/Accessibility.
- Reproduce: activate Facebook (tested); it clears the hash and jumps to the top.
  All six controls share `href="#"` and have no corresponding content or action.
- Cause: placeholder destinations left in published markup.
- Status: owner action required. Supply actual URLs/policies. These features will
  not be deleted or assigned invented destinations to conceal the issue.

### A10 - High - Event timing and organizational details need verification

- Component: session card and contact/footer content.
- Reproduce: visit Events; Aug 22 is described as upcoming, but no year is shown
  and August 22, 2026 precedes this audit. Contact uses (703) 555-0199; footer
  asserts 501(c)(3) status and EIN 82-1234567 without supporting project evidence.
- Cause: hardcoded sample/undated operational information.
- Status: owner confirmation required. No guessed date, address, phone, EIN, or
  legal status will replace existing content. Session IDs must remain aligned
  with existing sheet records and the deployed Apps Script.

### A11 - Medium - CDN failure can leave content hidden

- Component: elements marked `data-aos`.
- Reproduce/check: allow AOS CSS but block AOS JS. CSS starts elements at opacity
  zero; fallback CSS currently only restores them for reduced-motion users.
- Cause: visibility depends on successful remote JS initialization.
- Status: fixed and verified. With AOS JS deliberately blocked but CSS loaded,
  About text had opacity 1 and transform none. The fallback covers other marked
  elements too. Reduced-motion counters render their final values immediately.

### A12 - Low - Oversized logo and third-party asset dependence

- Component: logo and media loading.
- Reproduce: inspect image natural size: logo is 1080x1080 displayed at 32x32.
  Main images have no width/height reservations; gallery figures retain browser
  default margins inside the grid. Lucide is render-blocking in the head.
- Cause: no responsive asset pipeline, intrinsic-size hints, or dependency pin.
- Status: partially fixed. Main images now reserve known intrinsic dimensions
  and decode asynchronously; gallery margins are normalized and scripts deferred.
  Existing remote assets are preserved. Logo downsampling/self-hosting and
  responsive image variants remain open. No uncached byte savings claimed.

### A13 - Low - Events scroll highlight never selects Events

- Reproduce: use Events navigation and observe active styling. `#events` is not a
  section, so scroll selection chooses Volunteer, never Events.
- Cause: current-section list only includes `main section[id]`; alias is omitted.
- Status: fixed and verified. Events selects aria-current=location when its alias
  is used; initial state/hash changes and scroll changes update navigation state.

### A14 - Medium - Dark-theme links and notifications need contrast fixes

- Component: dark body links, stat values, theme icon, and toast.
- Reproduce/check: blue links use #0B3D91 against near-black body; theme icon
  uses a dark token; toast uses #fff text on a theme-inverted light background.
- Cause: brand pigment and theme-inverted surface tokens reused for foreground
  accessibility on different fixed surfaces.
- Status: fixed and verified for checked text. Dark links use #94bfff on #0b1220;
  toast uses a fixed dark surface. Axe additionally found six dark eyebrow-label
  failures at 1.56:1; those labels now use the accessible foreground token.
  Light-theme green text changed to #28734d and measures 5.75:1 on white.
  Subsequent axe runs found no WCAG A/AA violations in either theme, with
  image/gradient contrast still listed as needing manual review.

### A15 - Medium - Old spreadsheet schema can silently misalign new writes

- Component: backend deployment/cleanup workflow.
- Reproduce in mock: use legacy header containing source, then POST using the
  latest five-column backend without running cleanup. Time lands under source.
- Cause: header initialized only for empty sheets; no compatibility check before
  five-column append. Cleanup function exists but is a manual deployment step.
- Status: fixed locally and covered by a new regression test. Legacy source
  headers return SETUP_REQUIRED instead of accepting a misaligned row; new time
  cells explicitly use text format. Cleanup then permits a correct five-column
  write. Backend changes require owner redeployment; no live migration was run.

### A16 - Medium - Invisible toast blocks mobile navigation after signup

- Component: toast notification and mobile menu.
- Reproduce: complete a mocked signup, allow notification to hide, open mobile
  menu and click Home. Playwright reproduced a timeout because the invisible
  toast span intercepted the click even with hidden set on its parent.
- Cause: `.toast { display: flex }` overrides the browser's hidden styling;
  opacity zero does not prevent pointer hit testing.
- Status: fixed and verified. Explicit `.toast[hidden] { display: none }` and
  pointer-events:none prevent obstruction in both visible/hidden states. Repeated
  all eight mobile navigation actions with a populated, hidden notification.

### A17 - Low - About photo contains a misleading embedded next arrow

- Component: About image, visible in the tablet screenshot.
- Reproduce: visit About; the right edge of the photo shows a white circle with
  a next chevron. It is embedded in the image, not a clickable website element.
- Cause: source photo is a screenshot containing another site's UI.
- Status: open. Replace with the original clean photo when supplied by the owner;
  no carousel feature was invented and no image was destructively cropped.

## Verification Log

### Browser Checks Actually Executed

| Area | Result |
| --- | --- |
| All content sections | Visited Home, About, Impact, How, Events, Gallery, Donate, Contact, Footer |
| Desktop internal navigation | 20 link/CTA/footer instances clicked; correct hashes |
| Mobile navigation | Seven section links + Donate Today clicked; correct hashes and menu closes |
| Placeholder links | All six clicked; confirmed nonfunctional top-of-page behavior, still open |
| LaunchGood | Opened external page; matching Feeding Forward VA campaign rendered; no checkout |
| Instagram | Opened external profile; matching @feedingforwardva rendered; no login/message |
| Email and telephone | Href targets inspected; no email sent or call initiated |
| Themes | Toggled both, persistence/reload exercised, dynamic labels checked |
| Registration validation | Required inputs, invalid email, all three role selections checked |
| Registration failure | Mocked duplicate/full/network/503/non-JSON; data preserved, no false success |
| Registration success | Mocked response confirms 5/5, disables Register, closes modal |
| Double submit | Two immediate button activations generated one pending POST |
| Pending state | Submit disabled; Escape did not dismiss an in-flight write |
| Availability retry | Mocked failed endpoint recovered using Retry availability |
| Dialog keyboard | Initial focus, forward/reverse Tab loop, Escape and background inert checked |
| Back to top | Hidden focus prevented; visible control returns to scrollY zero |
| Storage failure | getItem/setItem throwing did not abort UI initialization |
| CDN failure | Blocked AOS JavaScript; content remained visible |
| Reduced motion | Tested via browser media emulation; counters show final values |
| Responsive layout | No document overflow at measured 1440, 819, 390, 320 CSS pixels |
| Small dialog | At 320px, text fits submit button and dialog has no horizontal overflow |
| Screenshots | Inspected desktop hero, tablet About, mobile events, mobile dialog |
| Automated accessibility | axe-core 4.10.3: zero detected WCAG 2 A/AA + 2.1 AA violations in both themes; 25 passing checks; color-contrast incomplete for some backgrounds |
| Console/network | No uncaught page errors in final mocked signup and navigation runs; icon warnings resolved; deliberate mocked network/CDN failures expected |

### Executable Checks

- `node --test registration.test.js`: 9 passing tests, covering maximum five,
  duplicate/invalid input, flush failure, lock contention, private-data exclusion,
  readable timestamps, repeatable cleanup, legacy schema rejection, malformed JSON.
- `node --check script.js` and `node --check google-apps-script.js`: passed.
- Editor diagnostics checked for changed implementation files.
- Production build: not applicable. This project serves its HTML/CSS/JS directly
  and has no build command or package manifest. Local HTTP rendering was tested.

### Open Items and Limits

- A09 and A10 are high-priority owner decisions before a public launch. Provide
  real social/policy URLs, the current event year/date and address, actual phone,
  and verified nonprofit/EIN information.
- A12 remains partly open for asset optimization; A17 needs a clean source photo.
- Re-deploy the updated Apps Script through the existing Google deployment to
  apply A15. If the sheet still has source, back up and run cleanUpRegistrationSheet
  as documented in GOOGLE_SHEETS_SETUP.md. No live sheet cleanup/write performed.
- GET worked against the real integration. Actual POST write and existing live
  script version were not verified; all audit POSTs were intercepted, as required.
- No Safari/Firefox/device hardware, screen reader session, cold-cache Lighthouse,
  exhaustive contrast-on-photos check, load/stress test, or formal security review
  was performed. Axe is a partial accessibility check, not conformance certification.
- Public registration has no bot challenge or application-level abuse throttling;
  Apps Script quotas and malicious fake registrations remain operational risks.
- Third-party hosting/caching/CORS availability and external legal/content claims
  are outside this workspace's control. External checkout was intentionally not tested.

## Handoff

Preview: `http://127.0.0.1:8765/`. No branches or commits were created. Changes
are limited to this site's implementation, existing registration tests, setup notes,
and this audit report. Browser mocks were removed from both local preview pages.
The final live GET showed 0 of 5 spots filled, Register enabled, zero missing icons,
no document overflow, and no captured uncaught errors. Outside-click and desktop
resize menu closing were also verified before handoff.