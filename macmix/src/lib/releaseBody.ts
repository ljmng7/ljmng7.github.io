const DETAILS_TAG = /<(\/)?details(?=[\s/>]|$)[^>]*>/gi;

export function stripDetailsBlocks(body: string): string {
  let result = "";
  let depth = 0;
  let lastIndex = 0;

  for (const match of body.matchAll(DETAILS_TAG)) {
    const index = match.index ?? 0;
    const isClosing = Boolean(match[1]);

    if (!isClosing) {
      if (depth === 0) {
        result += body.slice(lastIndex, index);
      }
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) {
        lastIndex = index + match[0].length;
      }
    } else {
      result += body.slice(lastIndex, index);
      lastIndex = index + match[0].length;
    }
  }

  if (depth === 0) {
    result += body.slice(lastIndex);
  }

  return result;
}

export function normalizeReleaseBody(body: string | null): string {
  if (!body) {
    return "Release details are available on GitHub.";
  }

  // GitHub release translations are grouped in HTML disclosure blocks (including
  // nested "Other languages" containers). Keep only the English Markdown outside them.
  const lines = stripDetailsBlocks(body)
    .replace(/\r\n/g, "\n")
    .trim()
    .split("\n");
  if (/^#{0,3}\s*MacMix\b.*\brelease\s*$/i.test(lines[0]?.trim() ?? "")) {
    lines.shift();
  }

  return lines.join("\n").trim() || "Release details are available on GitHub.";
}
