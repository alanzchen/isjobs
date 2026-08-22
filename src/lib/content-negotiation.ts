export type NegotiatedPageType = "text/html" | "text/markdown";

type AcceptEntry = {
  type: string;
  quality: number;
  specificity: number;
  position: number;
};

const pageTypes: readonly NegotiatedPageType[] = ["text/html", "text/markdown"];

export function preferredPageType(acceptHeader: string | null): NegotiatedPageType | null {
  if (!acceptHeader) return pageTypes[0];

  const entries = parseAccept(acceptHeader);
  if (entries.length === 0) return pageTypes[0];

  let bestType: NegotiatedPageType | null = null;
  let bestQuality = -1;
  let bestPosition = Number.POSITIVE_INFINITY;

  for (const candidate of pageTypes) {
    const match = mostSpecificMatch(entries, candidate);
    if (!match || match.quality <= 0) continue;

    if (
      match.quality > bestQuality
      || (match.quality === bestQuality && match.position < bestPosition)
    ) {
      bestType = candidate;
      bestQuality = match.quality;
      bestPosition = match.position;
    }
  }

  return bestType;
}

export function appendVary(headers: Headers, value: string): void {
  const existing = headers.get("vary");
  if (!existing) {
    headers.set("vary", value);
    return;
  }

  const tokens = existing.split(",").map((token) => token.trim().toLowerCase());
  if (!tokens.includes(value.toLowerCase())) {
    headers.set("vary", `${existing}, ${value}`);
  }
}

function parseAccept(header: string): AcceptEntry[] {
  return header
    .split(",")
    .map((raw, position) => {
      const [rawType = "", ...parameters] = raw.split(";").map((part) => part.trim());
      const type = rawType.toLowerCase();
      if (!type) return undefined;

      let quality = 1;
      for (const parameter of parameters) {
        const [rawName, rawValue] = parameter.split("=", 2).map((part) => part.trim());
        if (rawName?.toLowerCase() !== "q") continue;
        const parsed = Number(rawValue);
        if (Number.isFinite(parsed)) {
          quality = Math.max(0, Math.min(1, parsed));
        }
      }

      return {
        type,
        quality,
        specificity: type === "*/*" ? 0 : type.endsWith("/*") ? 1 : 2,
        position,
      };
    })
    .filter((entry): entry is AcceptEntry => entry !== undefined);
}

function mostSpecificMatch(
  entries: AcceptEntry[],
  candidate: NegotiatedPageType,
): AcceptEntry | undefined {
  let best: AcceptEntry | undefined;
  for (const entry of entries) {
    if (!matches(entry.type, candidate)) continue;
    if (
      !best
      || entry.specificity > best.specificity
      || (entry.specificity === best.specificity && entry.position < best.position)
    ) {
      best = entry;
    }
  }
  return best;
}

function matches(range: string, candidate: NegotiatedPageType): boolean {
  if (range === "*/*") return true;
  if (range.endsWith("/*")) return candidate.startsWith(range.slice(0, -1));
  return range === candidate;
}
