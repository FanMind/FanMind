# ChatAdmin Staging platform-admin denial fixture

Keep the positive media fixture unchanged. The manual Staging flow needs a separate synthetic platform admin with no workspace membership. Bind its Staging-only credential references and stable user ID to the existing protected job; do not bind this account to production. Before writing test fixtures, verify independently that the denial actor has no workspace membership. The pinned Current-Facts runner and its integrity checks stay unchanged.

This draft is not deployable until the dedicated Staging identity, its runtime admin allowlist entry and its protected CI settings are confirmed. Do not remove or repurpose the existing media identity. Acceptance requires the same scoped authenticated session to pass the admin positive and ChatAdmin negative checks on the reviewed release. No fixture or account was created by this source change.
