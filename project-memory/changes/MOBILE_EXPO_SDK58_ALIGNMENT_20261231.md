# Mobile Expo SDK 58 alignment (2026-12-31)

- Cause: Expo Doctor in FanMind Mobile CI failed on newer expected SDK 58 versions.
- Change: 11 mobile packages and lockfile updated (PR #1684).
- Reviewed pin changed: tests/dependency-audit-policy.test.mjs now expects @expo/metro 58.1.1 and Metro 0.88.2 (0.87.4 copies for React Native tooling).
- Open: mobile npm audit reports 4 moderate findings against a budget of 3.
- No merge, deployment, store build or provider change is implied.
