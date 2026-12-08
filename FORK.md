# UnifyApps' fork of mobilewright

Test Studio's phone runs use this copy of [mobilewright](https://github.com/mobile-next/mobilewright) instead of its npm packages, so they can carry fixes upstream has not released yet. It is upstream's tag `v0.0.70`, commit `34322d5ac150bcbb12c2a8643f19fc98a91ab63a`, every tracked file, plus the changes listed below. Upstream's license, Apache-2.0, is in `LICENSE`, and every source file we changed or added says so in its first line.

The packages keep their names and are versioned `0.0.70-ua.1` (by upstream's own `utils/set-versions.js`), so npm cannot mix them with upstream's `0.0.70`. Everything else here, including `docs/`, `AGENTS.md` and `.claude/`, is upstream's and describes upstream.

## Changes from upstream

- **Scrolling an element into view.** Upstream's `scrollIntoViewIfNeeded()` flicks half a screen from the centre, which carries an iOS page 1.3 to 1.5 screens: an element just below the screen lands above it, mobilecli lists no node above the screen, and the swipes go on away from it. Ours drags slowly, less than a screen at a time, until the element's centre is between the page title and the tab bar (15% to 82% of the screen), and turns back when it passes the element; it flings only while the element is more than 2.5 screens away. It waits while the page is still loading, retries a drag that moved nothing near the right edge, and fails with "it is not on this page" or "the page stops scrolling about N pt before it". It gives up after 100 s and 60 drags, or 5 minutes and 200 drags on Android, whose CI emulator scrolls about four times slower; `connectDevice` tells the screen's locators the device's platform for that. Upstream's own fix is mobile-next/mobilewright#488, not released yet.
  Files: `packages/mobilewright-core/src/locator.ts`, `scroll-plan.ts`, `steady-scroll.ts` and their tests; `packages/mobilewright/src/launchers.ts` and `launchers.test.ts`.
- **Checked checkboxes and radio buttons on iOS.** mobilecli sets `checked` on iOS only for a switch, and React Native writes a checkbox's or radio button's state into its value: "checkbox, checked", "radio button, unchecked". When mobilecli sends no `checked`, an element whose value has a comma-separated part that is exactly `checked` is reported checked, so `toBeChecked()`, `isChecked()`, `check()` and `uncheck()` work on iOS.
  Files: `packages/driver-mobilecli/src/driver.ts` and `driver.test.ts`.
- **An iOS element counted once.** iOS's accessibility tree lists many React Native elements twice: the element, and a child with the same type, label, text, value and bounds, which repeats its identifier or has none. So upstream's `count()`, `toHaveCount()`, `all()` and `nth()` counted one title as 2, and a chain whose parent fell back to bounds reached a node more than once (42 chips counted 126). A match's child that copies it is skipped, and each node counts once per query; the tree itself is unchanged, so a chain from the outer node still finds the inner one. Upstream fix: branch `anshulsingh1210:fix/ios-nested-duplicate-count`, commit `d9f9eacb4c697fb04ad1814fa0988b24b7c25efc`; issue mobile-next/mobilewright#495, PR mobile-next/mobilewright#496 (related: mobile-next/mobilewright#486).
  Files: `packages/mobilewright-core/src/query-engine.ts` and `query-engine.test.ts`, `locator.test.ts`.
- **React Native alert titles on Android.** React Native 0.77+'s `Alert.alert` sets a custom title view with the id `alert_title`, where upstream reads only AlertDialog's `alertTitle`, so a React Native alert's `title()` was empty. Both ids are read now. Upstream fix: branch `anshulsingh1210:fix/android-rn-alert-title`, commit `7a5af963615524abbb5467ad63af1dd2ad2e92b8`; issue mobile-next/mobilewright#497, PR mobile-next/mobilewright#498.
  Files: `packages/mobilewright-core/src/dialog.ts` and `dialog.test.ts`.
- **Builds inside www.** TypeScript reads only this folder's `@types`, not www's, whose Bun types break the build.
  Files: `tsconfig.json`.
- **Version `0.0.70-ua.1`.** The cloud driver's User-Agent test accepts it.
  Files: `package.json`, `packages/*/package.json`, `packages/driver-mobilenext/src/fleet-api.test.ts`.

How the phone runs build and install it, and how to drop it: [docs/test-studio-mobile-run/README.md](../../../docs/test-studio-mobile-run/README.md).
