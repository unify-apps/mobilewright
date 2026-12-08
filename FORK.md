# UnifyApps' fork of mobilewright

Test Studio's phone runs use this copy of [mobilewright](https://github.com/mobile-next/mobilewright) instead of its npm packages, so they can carry fixes upstream has not released yet. It is upstream's tag `v0.0.70`, commit `34322d5ac150bcbb12c2a8643f19fc98a91ab63a`, every tracked file, plus the changes listed below. Upstream's license, Apache-2.0, is in `LICENSE`, and every source file we changed says so in its first line.

The packages keep their names and are versioned `0.0.70-ua.1` (by upstream's own `utils/set-versions.js`), so npm cannot mix them with upstream's `0.0.70`. Everything else here, including `docs/`, `AGENTS.md` and `.claude/`, is upstream's and describes upstream.

## Changes from upstream

| Change | Files |
| --- | --- |
| Builds inside www: TypeScript reads only this folder's `@types`, not www's, whose Bun types break the build | `tsconfig.json` |
| Version `0.0.70-ua.1`; the cloud driver's User-Agent test accepts it | `package.json`, `packages/*/package.json`, `packages/driver-mobilenext/src/fleet-api.test.ts` |
| iOS checkbox and radio button state: mobilecli sets `checked` on iOS only for a switch, and React Native writes a checkbox's or radio button's state into its value ("checkbox, checked", "radio button, unchecked"). When `checked` is missing, an element whose value has a comma-separated part that is exactly `checked` is reported checked, so `toBeChecked()`, `isChecked()`, `check()` and `uncheck()` work on iOS | `packages/driver-mobilecli/src/driver.ts`, `packages/driver-mobilecli/src/driver.test.ts` |

How the phone runs build and install it, and how to drop it: [docs/test-studio-mobile-run/README.md](../../../docs/test-studio-mobile-run/README.md).
