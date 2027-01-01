// Labels the server sends in English. Unknown labels stay as they are.
const GERMAN_LABELS = new Map([
  ["recommended", "Empfohlen"],
  ["softer", "Sanfter"],
  ["stronger", "Direkter"],
  ["friendly", "freundlich"],
  ["warm", "herzlich"],
  ["helpful", "hilfreich"],
  ["professional", "professionell"],
  ["casual", "locker"],
  ["direct", "direkt"],
  ["neutral", "neutral"],
]);

/**
 * Returns the headline and the small badge of a reply suggestion in German.
 * The badge is left out when it only repeats the headline.
 */
export function replyLabels(option) {
  const german = (value) => {
    const text = typeof value === "string" ? value.trim() : "";
    return GERMAN_LABELS.get(text.toLowerCase()) ?? text;
  };
  const label = german(option.label) || "Vorschlag";
  const tone = german(option.tone);
  return {
    label,
    tone: tone && tone.toLowerCase() !== label.toLowerCase() ? tone : null,
  };
}
