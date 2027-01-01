"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Moves the focus into an open dialog, keeps it there and closes it with Escape. */
export function DialogKeyboard({
  closeHref,
  dialogId,
}: {
  closeHref: string;
  dialogId: string;
}) {
  const router = useRouter();

  useEffect(() => {
    const dialog = document.getElementById(dialogId);
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        router.push(closeHref);
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items.at(-1);
      const active = document.activeElement;
      const outside = active === dialog || !dialog.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [closeHref, dialogId, router]);

  return null;
}
