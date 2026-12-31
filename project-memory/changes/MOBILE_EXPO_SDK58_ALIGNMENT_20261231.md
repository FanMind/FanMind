# Mobile Expo SDK 58 alignment (2026-12-31)

- Cause: Expo Doctor in FanMind Mobile CI failed on newer expected SDK 58 versions.
- Change: 11 mobile packages and lockfile updated (PR #1684).
- Reviewed pin changed: tests/dependency-audit-policy.test.mjs now expects @expo/metro 58.1.1 and Metro 0.88.2 (0.87.4 copies for React Native tooling).
- sax stays on 1.6.x through a targeted override in apps/mobile/package.json (`~1.6.1`, the version already on main); the lockfile refresh had moved it to 2.0.1.
- Open, pre-existing and not caused by this PR: mobile npm audit reports 4 moderate findings against a maximum of 3 (@expo/fingerprint, expo, minimatch, ua-parser-js; three of them outside the reviewed package list), and the mobile review exception expired on 2026-11-08. Before this PR there were the same 4 moderate plus 1 high (js-yaml).
- The CI dependency audit job passes anyway because it runs with `--mobile-enforcement deferred-owner`: the report says `mobilePolicyOk: false`. A passing job is not proof that the mobile budget is met. No audit limit was changed.
- No merge, deployment, store build or provider change is implied.
