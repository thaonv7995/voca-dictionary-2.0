import type { ReadingRequest, ReadingStatus } from "../shared/messages";
import type { AnalyzedSegment, PageSnapshot, PageTerm } from "../shared/page-analysis";
import { LEVEL_LABELS, termKey, type ReadingCard } from "../shared/model";
import { createMatcher, type Match } from "./matcher";
import { createQuickAdd } from "./quick-add";
import { capturePage, type CapturedPage } from "./page-snapshot";
import { createReadingTooltip, type TooltipEntry } from "./reading-tooltip";

const excluded = [
  "head", "script", "style", "noscript", "iframe", "svg", "math", "canvas", "video", "audio",
  "a", "button", "input", "select", "textarea", "label", "option", "pre", "code", "kbd", "ruby",
  "nav", "footer", "aside", "dialog", "[role=button]", "[role=link]", "[role=textbox]", "[role=menu]",
  "[contenteditable]:not([contenteditable=false])", "[hidden]", "[aria-hidden=true]",
].join(",");

interface AnnotatedRun {
  source: string;
  prefix: string;
  inserted: ChildNode[];
}

type ReadingMatch = Match & { term?: PageTerm; continuation?: boolean };
type AnalyzedText = { text: string; matches: ReadingMatch[] };

function cardKey(language: string, word: string): string {
  return language + ":" + termKey(word);
}

function install(): void {
  let sessionId: string | undefined;
  let vocabulary: ReadingCard[] = [];
  let highlights = true;
  let meanings = true;
  let quickAdd = true;
  const setQuickAddSession = createQuickAdd();
  const tooltip = createReadingTooltip();
  let matcher = createMatcher([]);
  let snapshot: CapturedPage | undefined;
  let analyzedText = new Map<Text, AnalyzedText>();
  let ai = false;
  let savedByWord = new Map<string, ReadingCard>();
  let frame: number | undefined;
  const pending = new Set<Text>();
  const edits = new Set<Text>();
  const runs = new Map<Text, AnnotatedRun>();
  const generatedText = new WeakSet<Text>();
  const annotations = new Map<HTMLElement, () => void>();
  const observer = new MutationObserver(queueMutations);

  function eligible(node: Text): boolean {
    return node.isConnected && !generatedText.has(node) && !runs.has(node)
      && !!node.data.trim() && !!node.parentElement && !node.parentElement.closest(excluded);
  }

  function enqueue(root: Node): void {
    if (root instanceof Text) {
      if (eligible(root)) pending.add(root);
      return;
    }
    if (!(root instanceof HTMLElement) || root.closest(excluded)) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
      if (node instanceof Element) return node.matches(excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      return eligible(node as Text) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    });
    while (walker.nextNode()) pending.add(walker.currentNode as Text);
  }

  function queueMutations(records: MutationRecord[]): void {
    for (const record of records) {
      if (record.type === "characterData" && record.target instanceof Text) {
        if (runs.has(record.target)) edits.add(record.target);
        else enqueue(record.target);
      }
      for (const node of record.addedNodes) enqueue(node);
    }
    schedule();
  }

  function note(text: string, match: ReadingMatch): HTMLElement {
    const { card, term, continuation } = match;
    const ruby = document.createElement("ruby");
    ruby.dataset.vocaNote = "";
    if (continuation) ruby.dataset.vocaContinuation = "";
    const word = document.createElement("mark");
    word.textContent = text;
    ruby.append(word);
    const gloss = continuation ? undefined : document.createElement("rt");
    if (gloss) {
      gloss.lang = "vi";
      ruby.append(gloss);
    }

    let entry: TooltipEntry;
    const update = () => {
      const saved = (term && savedByWord.get(cardKey(term.language, term.surface)))
        ?? savedByWord.get(cardKey(card.language, card.word));
      const level = saved?.level ?? (term ? term.level : card.level);
      const meaningVi = (term?.meaningVi || (saved ?? card).meaningVi || "").trim();
      entry = {
        word: term?.surface ?? text, lemma: term?.lemma ?? card.word, language: card.language,
        level, meaningVi, context: term?.context, slug: saved?.slug,
        pronunciation: saved?.pronunciation, example: saved?.example,
      };
      word.dataset.vocaLevel = level ?? "unsaved";
      if (highlights) {
        word.tabIndex = 0;
        word.setAttribute("role", "button");
        word.setAttribute("aria-label", entry.word + " · " + (level ? LEVEL_LABELS[level] : "Chưa có trong kho"));
      } else {
        word.removeAttribute("tabindex");
        word.removeAttribute("role");
        word.removeAttribute("aria-label");
      }
      if (gloss) {
        const characters = Array.from(meaningVi);
        const visibleText = characters.length <= 80 ? meaningVi : characters.slice(0, 79).join("").trimEnd() + "…";
        if (gloss.textContent !== visibleText) gloss.textContent = visibleText;
      }
      ruby.toggleAttribute("data-voca-hide-highlight", !highlights);
      ruby.toggleAttribute("data-voca-hide-meaning", !highlights || !meanings || !meaningVi || !gloss);
    };
    update();
    if (sessionId) tooltip.attach(word, () => highlights && word.isConnected ? entry : undefined, sessionId);
    annotations.set(ruby, update);
    return ruby;
  }

  function annotate(node: Text): void {
    const text = node.data;
    const analyzed = analyzedText.get(node);
    const suggested = analyzed?.text === text ? analyzed.matches : [];
    const local = matcher(text).filter((match) => !suggested.some(({ start, end }) => start < match.end && end > match.start));
    const matches = [...suggested, ...local].sort((a, b) => a.start - b.start);
    if (matches.length === 0) return;

    const fragment = document.createDocumentFragment();
    const prefix = text.slice(0, matches[0].start);
    let cursor = matches[0].start;
    for (const match of matches) {
      if (match.start > cursor) fragment.append(text.slice(cursor, match.start));
      fragment.append(note(text.slice(match.start, match.end), match));
      cursor = match.end;
    }
    if (cursor < text.length) fragment.append(text.slice(cursor));
    const inserted = [...fragment.childNodes];
    for (const entry of inserted) if (entry instanceof Text) generatedText.add(entry);
    // Keep the page's original Text node so framework updates still target it.
    runs.set(node, { source: text, prefix, inserted });
    node.data = prefix;
    node.after(fragment);
  }

  function release(anchor: Text, run: AnnotatedRun): void {
    if (anchor.isConnected && anchor.data === run.prefix) anchor.data = run.source;
    for (const node of run.inserted) {
      if (node instanceof HTMLElement) {
        tooltip.detach(node);
        annotations.delete(node);
      }
      node.remove();
    }
    runs.delete(anchor);
  }

  function watch(): void {
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  }

  function schedule(): void {
    if (!sessionId || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      queueMutations(observer.takeRecords());
      frame = undefined;
      observer.disconnect();
      try {
        for (const anchor of edits) {
          const run = runs.get(anchor);
          if (run && anchor.data !== run.prefix) release(anchor, run);
          enqueue(anchor);
        }
        edits.clear();
        for (const [anchor, run] of runs) {
          if (!anchor.isConnected) release(anchor, run);
        }
        const limit = performance.now() + 8;
        for (const node of pending) {
          pending.delete(node);
          if (eligible(node)) annotate(node);
          if (performance.now() >= limit) break;
        }
      } finally {
        watch();
      }
      if (pending.size > 0) schedule();
    });
  }

  function restore(): void {
    tooltip.hide();
    observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    pending.clear();
    edits.clear();
    for (const [anchor, run] of runs) release(anchor, run);
  }

  function indexCards(cards: ReadingCard[]): void {
    matcher = createMatcher(cards);
    savedByWord = new Map(cards.map((card) => [cardKey(card.language, card.word), card]));
  }

  function scan(cards: ReadingCard[]): void {
    restore();
    indexCards(cards);
    if (document.body) enqueue(document.body);
    watch();
    schedule();
  }

  function originalText(node: Text): string | undefined {
    if (generatedText.has(node)) return;
    const run = runs.get(node);
    return run?.prefix === node.data ? run.source : node.data;
  }

  function alignPage(captured: CapturedPage, blocks: AnalyzedSegment[]): Map<Text, AnalyzedText> {
    const byNode = new Map<Text, AnalyzedText>();
    for (const block of blocks) {
      const position = captured.positions.get(block.id);
      const text = block.text;
      if (!position || !text || !Number.isInteger(block.start) || block.start < 0
        || position.text.slice(block.start, block.start + text.length) !== text) continue;
      for (const term of block.terms) {
        if (!Number.isInteger(term.start) || !Number.isInteger(term.end) || term.start < 0 || term.end <= term.start
          || term.end > text.length || text.slice(term.start, term.end) !== term.surface) continue;
        const from = block.start + term.start;
        const to = block.start + term.end;
        const pieces = position.pieces.filter((piece) => from < piece.start + piece.text.length && to > piece.start);
        if (pieces.some((piece) => !piece.node.isConnected || piece.node.parentElement?.closest(excluded)
          || originalText(piece.node) !== piece.text)) continue;

        const card: ReadingCard = {
          word: term.lemma, language: term.language, level: term.level ?? "new", meaningVi: term.meaningVi,
        };
        for (const [index, piece] of pieces.entries()) {
          const matches = byNode.get(piece.node) ?? { text: piece.text, matches: [] };
          matches.matches.push({
            start: Math.max(0, from - piece.start), end: Math.min(piece.text.length, to - piece.start),
            card, term, continuation: index > 0,
          });
          byNode.set(piece.node, matches);
        }
      }
    }
    return byNode;
  }

  function refreshAnnotations(): void {
    for (const update of annotations.values()) update();
    tooltip.refresh();
  }

  chrome.runtime.onMessage.addListener((message: ReadingRequest, sender, respond: (status: ReadingStatus | PageSnapshot | null) => void) => {
    if (sender.id !== chrome.runtime.id || !message.kind?.startsWith("reading:")) return;
    switch (message.kind) {
      case "reading:snapshot":
        if (message.expectedUrl && location.href !== message.expectedUrl) {
          respond({ error: "page-changed" });
          return;
        }
        snapshot = capturePage(excluded, originalText, (node) => node instanceof HTMLElement && annotations.has(node));
        respond(snapshot.response);
        return;
      case "reading:ai-apply":
        if (!snapshot || !("id" in snapshot.response) || snapshot.response.id !== message.snapshotId || snapshot.url !== location.href) {
          respond(null);
          return;
        }
        analyzedText = alignPage(snapshot, message.blocks);
        snapshot = undefined;
        ai = true;
        sessionId = message.sessionId;
        vocabulary = message.cards;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        scan(vocabulary);
        break;
      case "reading:enable":
        ai = false;
        snapshot = undefined;
        analyzedText.clear();
        sessionId = message.sessionId;
        vocabulary = message.cards;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        scan(vocabulary);
        break;
      case "reading:upsert":
        if (sessionId === message.sessionId) {
          const card = message.card;
          const key = cardKey(card.language, card.word);
          if (savedByWord.has(key)) {
            vocabulary = vocabulary.map((entry) => cardKey(entry.language, entry.word) === key ? card : entry);
            indexCards(vocabulary);
            refreshAnnotations();
          } else {
            vocabulary = [card, ...vocabulary];
            scan(vocabulary);
          }
        }
        break;
      case "reading:highlights":
        highlights = message.visible;
        refreshAnnotations();
        break;
      case "reading:meanings":
        meanings = message.visible;
        refreshAnnotations();
        break;
      case "reading:quick-add":
        quickAdd = message.visible;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        break;
      case "reading:disable":
        if (!message.sessionId || sessionId === message.sessionId) {
          sessionId = undefined;
          vocabulary = [];
          highlights = true;
          meanings = true;
          quickAdd = true;
          setQuickAddSession(undefined);
          matcher = createMatcher([]);
          snapshot = undefined;
          ai = false;
          analyzedText.clear();
          savedByWord.clear();
          restore();
        }
        break;
    }
    respond({
      enabled: !!sessionId,
      highlights,
      meanings,
      quickAdd,
      matches: [...annotations.keys()].filter((ruby) => !ruby.hasAttribute("data-voca-continuation")).length,
      scanning: pending.size > 0,
      ai,
    });
  });
}

const world = globalThis as typeof globalThis & { vocaReadingInstalled?: boolean };
if (!world.vocaReadingInstalled) {
  world.vocaReadingInstalled = true;
  install();
}
