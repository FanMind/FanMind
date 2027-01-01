// Tells listeners that follow-ups were changed in this app. Without a listener
// nothing happens.
const listeners = new Set();

export function onFollowupsChanged(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyFollowupsChanged() {
  for (const listener of listeners) listener();
}
