import type { ReadingRequest, ReadingStatus } from "../shared/messages";
import type { AnalyzedBlock, PageSnapshot, PageTerm } from "../shared/page-analysis";
import { LEVEL_LABELS, termKey, type ReadingCard } from "../shared/model";
import { createMatcher, type Match } from "./matcher";
import { createQuickAdd } from "./quick-add";
import { capturePage, type CapturedPage } from "./page-snapshot";
import { createReadingTooltip } from "./reading-tooltip";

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
  const annotations = new Set<HTMLElement>();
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
    const saved = term && (savedByWord.get(cardKey(term.language, term.surface)) ?? savedByWord.get(cardKey(term.language, term.lemma)));
    const level = term ? saved?.level ?? term.level : card.level;
    word.dataset.vocaLevel = level ?? "unsaved";
    word.textContent = text;
    const meaning = (term?.meaningVi || saved?.meaningVi || card.meaningVi || "").trim();
    word.setAttribute("aria-label", (term?.surface ?? text) + " · " + (level ? LEVEL_LABELS[level] : "Chưa có trong kho"));
    if (sessionId) tooltip.attach(word, {
      word: term?.surface ?? text, lemma: term?.lemma ?? card.word, level,
      meaningVi: meaning, context: term?.context,
    }, sessionId);
    ruby.append(word);
    if (meaning && !continuation) {
      const gloss = document.createElement("rt");
      gloss.lang = "vi";
      const characters = Array.from(meaning);
      gloss.textContent = characters.length <= 80 ? meaning : characters.slice(0, 79).join("").trimEnd() + "…";
      ruby.append(gloss);
    }
    ruby.toggleAttribute("data-voca-hide-meaning", !meanings || !meaning || !!continuation);
    annotations.add(ruby);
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
      if (node instanceof HTMLElement) annotations.delete(node);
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

  function scan(cards: ReadingCard[]): void {
    restore();
    matcher = createMatcher(cards);
    savedByWord = new Map(cards.map((card) => [cardKey(card.language, card.word), card]));
    if (document.body) enqueue(document.body);
    watch();
    schedule();
  }

  function originalText(node: Text): string | undefined {
    if (generatedText.has(node)) return;
    const run = runs.get(node);
    return run?.prefix === node.data ? run.source : node.data;
  }

  function alignPage(captured: CapturedPage, blocks: AnalyzedBlock[]): Map<Text, AnalyzedText> {
    const byNode = new Map<Text, AnalyzedText>();
    if (!("blocks" in captured.response)) return byNode;
    const original = new Map(captured.response.blocks.map((block) => [block.id, block.text]));
    for (const block of blocks) {
      const position = captured.positions.get(block.id);
      const text = original.get(block.id);
      if (!position || !text) continue;
      for (const term of block.terms) {
        if (!Number.isInteger(term.start) || !Number.isInteger(term.end) || term.start < 0 || term.end <= term.start
          || term.end > text.length || text.slice(term.start, term.end) !== term.surface) continue;
        const from = position.start + term.start;
        const to = position.start + term.end;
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

  function setMeanings(visible: boolean): void {
    meanings = visible;
    for (const ruby of annotations) {
      ruby.toggleAttribute("data-voca-hide-meaning", !visible || !ruby.querySelector("rt"));
    }
  }

  chrome.runtime.onMessage.addListener((message: ReadingRequest, sender, respond: (status: ReadingStatus | PageSnapshot | null) => void) => {
    if (sender.id !== chrome.runtime.id || !message.kind?.startsWith("reading:")) return;
    switch (message.kind) {
      case "reading:snapshot":
        snapshot = capturePage(excluded, originalText);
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
          const key = termKey(card.word);
          vocabulary = [card, ...vocabulary.filter((entry) => entry.language !== card.language || termKey(entry.word) !== key)];
          scan(vocabulary);
        }
        break;
      case "reading:meanings":
        setMeanings(message.visible);
        break;
      case "reading:quick-add":
        quickAdd = message.visible;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        break;
      case "reading:disable":
        if (!message.sessionId || sessionId === message.sessionId) {
          sessionId = undefined;
          vocabulary = [];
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
      meanings,
      quickAdd,
      matches: [...annotations].filter((ruby) => !ruby.hasAttribute("data-voca-continuation")).length,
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
