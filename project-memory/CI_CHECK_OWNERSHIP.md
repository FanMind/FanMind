# FanMind check ownership and reuse

Extends the work in #1561, #1562 and #1571 from the 114-workflow baseline already recorded in [the CI inventory](CI_TIMING_1561_FOLLOWUP.md). The previous PostgreSQL and browser improvements are in the baseline. This change addresses duplicate invocations and selection.

| Check subject | Canonical PR evidence | Other contexts |
| --- | --- | --- |
| Immutable Actions, explicit permissions, dependency audit and SBOM | Required Supply Chain Security job, including the sole full workflow pin scan | Standalone truth commands, manual CI and protected release callers still retain their complete checks. Scanner regression tests run on small negative fixtures. |
| Product, referral and legal evidence | Required FanMind CI truth report | Source checks on a protected target retain the existing target contract. |
| Component selector | Required FanMind CI verifies the selector. Both Video and Mobile CI consume it on the exact PR test merge. | Explicit Video and Mobile diagnostics still self-test. |
| Mobile isolated Expo configuration and generated native secret boundary | Mobile CI produces the exact PR test-merge report for applicable Mobile changes, including Expo Doctor and the isolated prebuild. | Native CI still compiles the Android debug APK and the unsigned iOS Simulator app. A manual native diagnostic retains its isolated prebuild because there is no companion PR run. |
| ChatAdmin real video | Hosted video test selected by an exact PR merge diff | Explicit manual selection, shared tooling, locks, classifier changes, media code and unknown inputs keep real media coverage. Known execution-policy and independent browser/Mobile CI files alone do not select video. |
| Native DB authorization, security, access, backup and recovery | Existing required checks, artifact bindings and review | Protected environment, deployment, postflight, fresh production evidence and independent acceptance remain separate gates. |

The protected-main release checks keep their separate provenance. No prior test is marked successful by a selector. The existing Execution Policy binds evidence to inputs, tools, exact target and freshness. Executor handoffs reuse the canonical run, and infrastructure failures on unchanged input use failed-job reruns where safe.

## Test entry ownership

The Operations report runs the Workspace authorization, commercial model and
Workspace server policy tests once through their explicit entry files. Referral
and Workspace processing no longer register those same cases a second time.
The existing required PostgreSQL check runs the two native Workspace fixtures
serially against its isolated cluster. Its proof still includes Billing ACL,
provisioning recovery and rollback checks. The deterministic SQL and Workspace
source checks remain in Operations. The required contexts and report artefacts
retain their existing names.

The previous candidate emitted each of the seven commercial and three
authorization results twice in Operations. It also repeated 19 Workspace source
cases in the PostgreSQL job. The change removes those 29 redundant test
executions per required CI run. [Operations baseline](https://github.com/FanMind/FanMind/actions/runs/47144654117/job/144389235893) · [PostgreSQL baseline](https://github.com/FanMind/FanMind/actions/runs/47144654117/job/144389235815)

The required PostgreSQL Creator and provider job owns the five native-only
Creator, social and ChatAdmin test entries. Running them in Operations
registered seven skipped cases. The pure media schema profile test was
registered twice in Operations and once again in PostgreSQL because both
entry files imported a test-registering helper. The API policy test now owns
that assertion. The PostgreSQL job still executes the real database cases,
and the required CI coverage check enforces their native ownership.

## Mobile consolidation and historical duplicate workload

Mobile CI and Mobile Native CI run automatically on their existing relevant PR paths. Topic-branch pushes no longer start a second run. Each workflow keeps a manual diagnostic. Mobile CI owns the shared isolated Expo prebuild and secret-boundary check on PRs. Native CI still generates each platform project for its independent compile.

The original [Expo Doctor report](https://github.com/FanMind/FanMind/actions/runs/46717920279/job/142895124730) recorded five mismatches. [Dependabot #1569](https://github.com/FanMind/FanMind/pull/1569) supplied matching versions for four Expo packages. The consolidation uses those four versions and Expo `58.1.0`, while keeping both React packages at `19.3.0`, as required by the SDK matrix. Expo Doctor owns SDK version compatibility. The prebuild and policy tests check that the required modules are declared and that their native configuration still works. The protected Production preflight still enforces the reviewed release source checks. The Owner's personal Mobile live acceptance stays deferred.

On 2 December the [Expo Doctor run selected by Social #1580](https://github.com/FanMind/FanMind/actions/runs/46955988689/job/143730476793) identified three later patch requirements. This correction aligns Expo `58.1.1`, Expo Notifications `58.1.11` and Expo Router `58.0.34`. React and React DOM stay at `19.3.0`. The existing Mobile CI verifies the updated SDK matrix and native boundaries.

GitHub recorded both a topic push and a PR job for the same source head in each example. The PR workflow checks its test-merge context. These samples measure historical runner workload, and the push and PR test trees may differ.

| Matching source head | Topic-push runner time observed | Canonical PR retained |
| --- | ---: | --- |
| `da74edf7` | [87 s on Mobile topic push](https://github.com/FanMind/FanMind/actions/runs/33490475721) | [Mobile PR](https://github.com/FanMind/FanMind/actions/runs/33490480212) |
| `2feba6f6` | [2,405 s across the two native topic-push jobs](https://github.com/FanMind/FanMind/actions/runs/33275723615) | [Native PR](https://github.com/FanMind/FanMind/actions/runs/33275737374) |

The continuation PR holds the current Mobile and required CI evidence. The historical samples quantify the removed trigger workload. Billing and production release evidence are separate.
