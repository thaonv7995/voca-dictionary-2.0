import { termKey, type ReadingCard } from "../shared/model";

interface Token {
  value: string;
  start: number;
  end: number;
}

interface Branch {
  children: Map<string, Branch>;
  card?: ReadingCard;
}

export interface Match {
  start: number;
  end: number;
  card: ReadingCard;
}

const tokenPattern = /\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}])+|[^\s]/gu;

function tokens(text: string): Token[] {
  return Array.from(text.matchAll(tokenPattern), (match) => ({
    value: termKey(match[0]).replace(/[‘’]/gu, "'").replace(/[‐‑–]/gu, "-"),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

export function createMatcher(cards: ReadingCard[]): (text: string) => Match[] {
  const root: Branch = { children: new Map() };
  for (const card of cards) {
    const parts = tokens(card.word);
    if (parts.length === 0) continue;

    let branch = root;
    for (const part of parts) {
      const child = branch.children.get(part.value) ?? { children: new Map<string, Branch>() };
      branch.children.set(part.value, child);
      branch = child;
    }
    branch.card ??= card;
  }

  return (text) => {
    const parts = tokens(text);
    const matches: Match[] = [];
    for (let index = 0; index < parts.length; index++) {
      let branch: Branch | undefined = root;
      let longest: { card: ReadingCard; index: number } | undefined;
      for (let next = index; next < parts.length; next++) {
        branch = branch?.children.get(parts[next].value);
        if (!branch) break;
        if (branch.card) longest = { card: branch.card, index: next };
      }
      if (longest) {
        matches.push({ start: parts[index].start, end: parts[longest.index].end, card: longest.card });
        index = longest.index;
      }
    }
    return matches;
  };
}
