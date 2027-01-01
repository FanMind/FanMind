const EMPTY = Object.freeze({
  status: null,
  unavailable: false,
  busy: false,
  error: null,
});

/**
 * Keeps the reminder card in step with the server. A status check that was
 * sent before the user switched reminders on or off must never overwrite the
 * newer result, and nothing may leak from one account to the next.
 */
export function createPushReminderStore({ load, enable, disable, onChange }) {
  let userId = null;
  let state = EMPTY;
  let revision = 0;

  function update(patch) {
    state = Object.freeze({ ...state, ...patch });
    onChange(state);
  }

  function switchAccount(nextUserId) {
    if (nextUserId === userId) return;
    userId = nextUserId;
    revision += 1;
    state = EMPTY;
    onChange(state);
  }

  async function refresh(nextUserId, accessToken) {
    switchAccount(nextUserId ?? null);
    // The running action reports the newest status itself.
    if (!userId || !accessToken || state.busy) return;
    revision += 1;
    const current = revision;
    const result = await load(accessToken);
    if (current !== revision) return;
    if (result.status) update({ status: result.status, unavailable: false });
    // A failed check keeps the last confirmed status of this account.
    else update({ unavailable: true });
  }

  async function run(action, nextUserId, accessToken) {
    switchAccount(nextUserId ?? null);
    if (state.busy) return;
    if (!userId || !accessToken) {
      update({ error: "Bitte melde dich erneut an." });
      return;
    }
    revision += 1;
    const current = revision;
    update({ busy: true, error: null });
    const result = await action(accessToken).catch(() => ({
      status: null,
      error: "Das hat gerade nicht geklappt. Bitte versuche es noch einmal.",
    }));
    if (current !== revision) return;
    if (result.status) {
      update({ busy: false, status: result.status, unavailable: false });
    } else {
      update({ busy: false, error: result.error });
    }
  }

  return {
    refresh,
    enable: (nextUserId, accessToken) => run(enable, nextUserId, accessToken),
    disable: (nextUserId, accessToken) => run(disable, nextUserId, accessToken),
  };
}

export const EMPTY_PUSH_REMINDER_STATE = EMPTY;
