# FanMind check ownership and reuse

Extends the work in #1561, #1562 and #1571 from the 114-workflow baseline already recorded in [the CI inventory](CI_TIMING_1561_FOLLOWUP.md). The previous PostgreSQL and browser improvements are in the baseline. This change addresses duplicate invocations and selection.

| Check subject | Canonical PR evidence | Other contexts |
| --- | --- | --- |
| Immutable Actions, explicit permissions, dependency audit and SBOM | Required Supply Chain Security job, including the sole full workflow pin scan | Standalone truth commands, manual CI and protected release callers still retain their complete checks. Scanner regression tests run on small negative fixtures. |
| Product, referral and legal evidence | Required FanMind CI truth report | Source checks on a protected target retain the existing target contract. |
| Component selector | Required FanMind CI verifies the selector. The video workflow consumes it on the exact PR test merge. | The video manual diagnostic still self-tests. Mobile retains its own validation until the separate trigger consolidation can pass Expo Doctor. |
| Mobile isolated Expo configuration and generated native secret boundary | Mobile CI produces the exact PR test-merge report for the applicable Mobile changes | A separate candidate removes the duplicate native-job invocation on PRs while retaining Android and iOS builds. Expo Doctor reports existing dependency drift, which blocks that candidate. |
| ChatAdmin real video | Hosted video test selected by an exact PR merge diff | Explicit manual selection, shared tooling, locks, classifier changes, media code and unknown inputs keep real media coverage. Known execution-policy and independent browser/Mobile CI files alone do not select video. |
| Native DB authorization, security, access, backup and recovery | Existing required checks, artifact bindings and review | Protected environment, deployment, postflight, fresh production evidence and independent acceptance remain separate gates. |

The protected-main release checks keep their separate provenance. No prior test is marked successful by a selector. The existing Execution Policy binds evidence to inputs, tools, exact target and freshness. Executor handoffs reuse the canonical run, and infrastructure failures on unchanged input use failed-job reruns where safe.

## Mobile candidate and historical duplicate workload

The separate Mobile candidate replaces topic pushes with explicit manual diagnostics and assigns PR-native configuration to Mobile CI. It is not in this merge because [Expo Doctor failed](https://github.com/FanMind/FanMind/actions/runs/46717920279/job/142895124730) on unchanged Mobile inputs and the same five version differences were recorded in [the earlier run](https://github.com/FanMind/FanMind/actions/runs/46715337235/job/142885942723). The protected Production preflight still rejects unresolved failed checks on the reviewed release source. This work preserves that check.

GitHub recorded both a topic push and a PR job for the same source head in each example. The higher-authority PR workflow checks its test-merge context. The duplicate push resource measurements quantify the separate Mobile candidate. They are historical and do not imply that either PR's test tree was identical to its push tree.

| Matching source head | Topic-push runner time observed | Canonical PR retained |
| --- | ---: | --- |
| `da74edf7` | [87 s on Mobile topic push](https://github.com/FanMind/FanMind/actions/runs/33490475721) | [Mobile PR](https://github.com/FanMind/FanMind/actions/runs/33490480212) |
| `2feba6f6` | [2,405 s across the two native topic-push jobs](https://github.com/FanMind/FanMind/actions/runs/33275723615) | [Native PR](https://github.com/FanMind/FanMind/actions/runs/33275737374) |

Record current-run evidence and removed step timings on the continuation PR. The observations measure workload and do not forecast billing effects or a new protected deployment.
