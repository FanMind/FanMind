"use client";

import { useEffect, useRef } from "react";

/**
 * The history opens at its end without a script. If the newest message is
 * higher than the box, its beginning would be hidden above. Then, and only as
 * long as nobody has scrolled, the box moves to that beginning.
 */
export function NewestMessageStart() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const box = marker.current?.previousElementSibling;
    const newest = box?.querySelector("article:last-of-type");
    if (!box || !newest || Math.abs(box.scrollTop) > 1) return;
    const hidden = box.getBoundingClientRect().top - newest.getBoundingClientRect().top;
    if (hidden > 0) box.scrollTop -= hidden + 8;
  }, []);

  return <span hidden ref={marker} />;
}
