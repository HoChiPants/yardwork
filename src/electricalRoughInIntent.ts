export type ElectricalRoughInIntent = { kind: "place-outlet" } | { kind: "review-cable-route"; name: string };

/** Bounded Workshop commands. The rest of the electrical intent policy still applies. */
export function electricalRoughInIntent(prompt: string): ElectricalRoughInIntent | null {
  const text = prompt.trim().replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "")
    .replace(/[.!?]+$/, "");
  if (/^(?:place|add|position)\s+(?:(?:an?|the)\s+)?(?:electrical\s+)?(?:outlet|receptacle)(?:\s+marker)?(?:\s+on\s+the\s+(?:canvas|model|wall))?$/i.test(text))
    return { kind: "place-outlet" };
  const command = /^(?:review|check|show)\s+(?:the\s+)?(?:named\s+)?cable route\s+(?:named\s+)?(.+)$/i.exec(text)
    ?? /^(?:review|check|show)\s+(?:the\s+)?(.+?)\s+cable route$/i.exec(text);
  const name = command?.[1].trim();
  if (!name) return null;
  const quoted = /^(?:"([^"\r\n]{1,80})"|“([^”\r\n]{1,80})”)$/.exec(name);
  if (quoted) return { kind: "review-cable-route", name: (quoted[1] ?? quoted[2]).trim() };
  if (/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,79}$/u.test(name) &&
      !/\b(?:and|then|also|because|with|size|install|rewire|calculate|specify|energized)\b/i.test(name))
    return { kind: "review-cable-route", name };
  return null;
}
