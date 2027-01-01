/**
 * For redirects of Server Actions to an address with a hash. In production the
 * browser loads the page anew instead of applying the answer, and an address
 * that only differs behind the "#" loads nothing: the old content stays. The
 * random value carries no meaning and is read by nobody.
 */
export function freshAddress(href: string): string {
  const [address, ...anchor] = href.split("#");
  if (!anchor.length) return href;
  const separator = address.includes("?") ? "&" : "?";
  return `${address}${separator}r=${crypto.randomUUID().slice(0, 8)}#${anchor.join("#")}`;
}
