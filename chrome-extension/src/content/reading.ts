import type { ReadingRequest, ReadingStatus } from "../shared/messages";
import type { AnalyzedSegment, PageSnapshot, PageTerm } from "../shared/page-analysis";
import { LEVEL_LABELS, guessLanguage, termKey, type Level, type ReadingCard } from "../shared/model";
import { combineMatches, createMatcher, type Match } from "./matcher";
import { createPageProgress } from "./page-progress";
import { createQuickAdd } from "./quick-add";
import { capturePage, type BlockPosition, type CapturedPage } from "./page-snapshot";
import { createReadingTooltip, type TooltipEntry, type TooltipTarget } from "./reading-tooltip";
import { readingPronunciation, recordAnalysis, repeatedPhrases, usefulTerm } from "./reading-terms";
import { createReadingGlosses } from "./reading-glosses";

const isVnExpress = /^(?:[^.]+\.)*vnexpress\.net$/u.test(location.hostname);
const excluded = [
  "head", "script", "style", "noscript", "iframe", "svg", "math", "canvas", "video", "audio",
  "button", "input", "select", "textarea", "label", "option", "pre", "code", "kbd", "ruby",
  "nav", "footer", "aside", "dialog",
  "[role=button]", "[role=link]", "[role=textbox]", "[role=menu]", "[role=navigation]", "[role=banner]", "[role=contentinfo]",
  "[contenteditable]:not([contenteditable=false])", "[hidden]", "[aria-hidden=true]",
  "[data-voca-tooltip]", "[data-voca-quick-add]", "[data-voca-glosses]", "[data-voca-progress]",
  ...(isVnExpress ? [".author", ".block_tag_detail", ".header-content", ".social", ".box-tinlienquan", ".box-comment", ".box-category", ".box-related", ".item-news", ".date", ".breadcrumb"] : []),
].join(",");

type ReadingMatch = Match & { term?: PageTerm; continuation?: boolean };
type AnalyzedText = { text: string; matches: ReadingMatch[] };
type ActiveSnapshot = Omit<CapturedPage, "response"> & { id: string; appliedSession?: string; received: AnalyzedSegment[] };
type Part = { match: ReadingMatch; range: Range; target: TooltipTarget; layer: Highlight; entry: TooltipEntry };

function readingRoot(): HTMLElement | undefined {
  const article = document.querySelector<HTMLElement>('[itemprop~="articleBody"]');
  if (isVnExpress) {
    const story = article ?? document.querySelector<HTMLElement>(".main_fck_detail, .fck_detail");
    if (story) return story.closest<HTMLElement>(".sidebar-1") ?? story.closest<HTMLElement>("article") ?? story;
  }
  if (article) return article;
  const main = document.querySelector<HTMLElement>("main, [role=main]") ?? document.body;
  const stories = main?.querySelectorAll<HTMLElement>("article");
  return stories?.length === 1 ? stories[0] : main ?? undefined;
}

function cardKey(language: string, word: string): string {
  return language + ":" + termKey(word);
}

function install(): void {
  let sessionId: string | undefined;
  let vocabulary: ReadingCard[] = [];
  let highlights = true;
  let meanings = true;
  let quickAdd = true;
  let ai = false;
  let root: HTMLElement | undefined;
  let snapshot: ActiveSnapshot | undefined;
  let matcher = createMatcher([]);
  let analyzedText = new Map<Text, AnalyzedText>();
  let inlineGroups = new Map<number, BlockPosition>();
  let savedAcrossNodes = new Map<Text, AnalyzedText>();
  let savedByWord = new Map<string, ReadingCard>();
  let frame: number | undefined;
  const pending = new Set<Text>();
  const annotations = new Map<Text, Part[]>();
  const layers = new Map<Level | "unsaved", Highlight>(
    [...Object.keys(LEVEL_LABELS) as Level[], "unsaved" as const].map((level) => [level, new Highlight()]),
  );
  const setQuickAddSession = createQuickAdd((text) => savedByWord.get(cardKey(guessLanguage(text), text)));
  const progress = createPageProgress();
  const tooltip = createReadingTooltip();
  const glosses = createReadingGlosses(function* () {
    for (const parts of annotations.values()) {
      for (const part of parts) {
        const { entry } = part;
        yield { range: part.range, group: part.match.term ?? part, meaning: entry.meaningVi, level: entry.level ?? "unsaved" };
      }
    }
  });
  const resizeObserver = new ResizeObserver(glosses.schedule);
  const observer = new MutationObserver(onMutations);

  function entryFor(match: ReadingMatch, text: string): TooltipEntry {
    const { card, term } = match;
    const saved = (term && savedByWord.get(cardKey(term.language, term.surface)))
      ?? savedByWord.get(cardKey(card.language, card.word));
    const word = term?.surface ?? text;
    const lemma = term?.lemma ?? card.word;
    return {
      word, lemma, language: card.language, ...readingPronunciation(word, lemma, saved, term),
      level: saved?.level ?? (term ? term.level : card.level),
      meaningVi: (term?.meaningVi || (saved ?? card).meaningVi || "").trim(),
      context: term?.context, slug: saved?.slug, example: saved?.example,
    };
  }

  function eligible(node: Text): boolean {
    return !!root?.contains(node) && !annotations.has(node) && !!node.data.trim()
      && !!node.parentElement && !node.parentElement.closest(excluded);
  }

  function enqueue(node: Node) {
    if (node instanceof Text) {
      if (eligible(node)) pending.add(node);
      return;
    }
    if (!(node instanceof HTMLElement) || !root?.contains(node) || node.closest(excluded)) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (child) => {
      if (child instanceof Element) return child.matches(excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      return eligible(child as Text) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    });
    while (walker.nextNode()) pending.add(walker.currentNode as Text);
  }

  function addParts(node: Text) {
    const analyzed = analyzedText.get(node);
    const joined = savedAcrossNodes.get(node);
    const matches: ReadingMatch[] = combineMatches(
      ai && analyzed?.text === node.data ? analyzed.matches : [],
      [...(joined?.text === node.data ? joined.matches : []), ...matcher(node.data)],
    );
    const activeSessionId = sessionId;
    if (!activeSessionId || !matches.length) return;

    const parts: Part[] = [];
    for (const match of matches) {
      const text = node.data.slice(match.start, match.end);
      const range = document.createRange();
      range.setStart(node, match.start);
      range.setEnd(node, match.end);
      const entry = entryFor(match, text);
      const layer = layers.get(entry.level ?? "unsaved")!;
      const part: Part = { match, range, layer, entry, target: {
        sessionId: activeSessionId,
        read: () => highlights && annotations.get(node)?.includes(part) && root?.contains(node)
          ? part.entry : undefined,
        bounds: () => {
          if (annotations.get(node)?.includes(part)) {
            return [...range.getClientRects()].find((rect) => rect.bottom > 0 && rect.top < innerHeight);
          }
        },
      } };
      layer.add(range);
      parts.push(part);
    }
    annotations.set(node, parts);
  }

  function removeParts(node: Text) {
    for (const part of annotations.get(node) ?? []) part.layer.delete(part.range);
    annotations.delete(node);
  }

  function onMutations(records: MutationRecord[]) {
    if (root && !root.isConnected) {
      snapshot = undefined;
      inlineGroups.clear();
      analyzedText.clear();
      scan();
      return;
    }
    const invalidTerms = new Set<PageTerm>();
    function invalidate(node: Text) {
      for (const { term } of analyzedText.get(node)?.matches ?? []) if (term) invalidTerms.add(term);
      removeParts(node);
      analyzedText.delete(node);
    }
    for (const record of records) {
      if (!root?.contains(record.target)) continue;
      if (record.target instanceof Text) {
        invalidate(record.target);
        enqueue(record.target);
      }
      for (const node of record.addedNodes) enqueue(node);
    }
    if (records.some((record) => record.removedNodes.length)) {
      for (const node of annotations.keys()) if (!root?.contains(node)) invalidate(node);
      for (const node of analyzedText.keys()) if (!root?.contains(node)) invalidate(node);
    }
    if (invalidTerms.size) {
      for (const [node, entry] of analyzedText) {
        const remaining = entry.matches.filter(({ term }) => !term || !invalidTerms.has(term));
        if (remaining.length === entry.matches.length) continue;
        removeParts(node);
        if (remaining.length) analyzedText.set(node, { ...entry, matches: remaining });
        else analyzedText.delete(node);
        enqueue(node);
      }
    }
    tooltip.refresh();
    glosses.refresh();
    schedule();
  }

  function schedule() {
    if (frame !== undefined || pending.size === 0) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      const limit = performance.now() + 8;
      for (const node of pending) {
        pending.delete(node);
        if (eligible(node)) addParts(node);
        if (performance.now() >= limit) break;
      }
      glosses.refresh();
      schedule();
    });
  }

  function restore() {
    observer.disconnect();
    resizeObserver.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    root = undefined;
    pending.clear();
    annotations.clear();
    for (const layer of layers.values()) layer.clear();
    tooltip.hide();
    updateVisibility();
  }

  function indexCards() {
    matcher = createMatcher(vocabulary);
    savedByWord = new Map(vocabulary.map((card) => [cardKey(card.language, card.word), card]));
    // Keep dictionary expressions intact when the page wraps part of one in a link or bold tag.
    const segments: AnalyzedSegment[] = [];
    for (const [id, { text, pieces }] of inlineGroups) {
      const terms = matcher(text).filter(hit => pieces.some(piece => piece.start > hit.start && piece.start < hit.end))
        .map(({ start, end, card }) => ({
          start, end, surface: text.slice(start, end), lemma: card.word, language: card.language,
          meaningVi: card.meaningVi ?? "", level: card.level, context: "",
        }));
      if (terms.length) segments.push({ id, start: 0, text, terms });
    }
    savedAcrossNodes = alignPage({ root, positions: inlineGroups }, segments);
  }

  function updateVisibility() {
    const visible = !!sessionId && !!root && highlights;
    for (const [level, layer] of layers) {
      const name = "voca-" + level;
      if (visible) CSS.highlights.set(name, layer);
      else if (CSS.highlights.get(name) === layer) CSS.highlights.delete(name);
    }
    glosses.show(visible, meanings);
    tooltip.refresh();
  }

  function scan() {
    restore();
    root = readingRoot();
    indexCards();
    if (!root) return;
    enqueue(root);
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    resizeObserver.observe(root);
    if (document.body && document.body !== root) resizeObserver.observe(document.body);
    updateVisibility();
    schedule();
  }

  function alignPage(captured: Pick<CapturedPage, "root" | "positions">, blocks: AnalyzedSegment[]): Map<Text, AnalyzedText> {
    const byNode = new Map<Text, AnalyzedText>();
    for (const block of blocks) {
      const position = captured.positions.get(block.id);
      const text = block.text;
      if (!position || !text || !Number.isInteger(block.start) || block.start < 0
        || position.text.slice(block.start, block.start + text.length) !== text) continue;
      for (const term of block.terms) {
        if (!Number.isInteger(term.start) || !Number.isInteger(term.end) || term.start < 0 || term.end <= term.start
          || term.end > text.length || text.slice(term.start, term.end) !== term.surface || (!term.level && !usefulTerm(term))) continue;
        const from = block.start + term.start;
        const to = block.start + term.end;
        const pieces = position.pieces.filter((piece) => from < piece.start + piece.text.length && to > piece.start);
        if (pieces.some(({ node, text }) => !captured.root?.contains(node) || !node.isConnected
          || node.parentElement?.closest(excluded) || node.data !== text)) continue;

        const card: ReadingCard = {
          word: term.lemma, language: term.language, level: term.level ?? "new", meaningVi: term.meaningVi,
        };
        for (const [index, piece] of pieces.entries()) {
          const analyzed = byNode.get(piece.node) ?? { text: piece.text, matches: [] };
          analyzed.matches.push({
            start: Math.max(0, from - piece.start), end: Math.min(piece.text.length, to - piece.start),
            card, term, continuation: index > 0,
          });
          byNode.set(piece.node, analyzed);
        }
      }
    }
    return byNode;
  }

  function appendBatch(batch: Map<Text, AnalyzedText>) {
    // Two batches may cover different offsets of a single long DOM text node.
    for (const [node, incoming] of batch) {
      const previous = analyzedText.get(node);
      if (previous?.text === incoming.text) {
        incoming.matches = [...previous.matches, ...incoming.matches].sort((a, b) => a.start - b.start);
      }
      removeParts(node);
      analyzedText.set(node, incoming);
      enqueue(node);
    }
    schedule();
  }

  function partAt(node: Node | null, offset: number, point?: PointerEvent | MouseEvent) {
    if (!highlights || !(node instanceof Text)) return;
    return annotations.get(node)?.find(({ range }) => {
      if (offset < range.startOffset || offset > range.endOffset || !point && offset === range.endOffset) return false;
      return !point || [...range.getClientRects()].some((rect) => point.clientX >= rect.left && point.clientX <= rect.right
        && point.clientY >= rect.top && point.clientY <= rect.bottom);
    });
  }

  function pointerPart(event: MouseEvent) {
    if (!sessionId || !highlights || !root || !(event.target instanceof Node) || !root.contains(event.target)) return;
    const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (caret) return partAt(caret.startContainer, caret.startOffset, event);
  }

  document.addEventListener("selectionchange", () => {
    if (sessionId && !window.getSelection()?.isCollapsed) tooltip.hide();
  });
  document.addEventListener("pointermove", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-voca-tooltip]")) return;
    if (event.buttons || !window.getSelection()?.isCollapsed) return;
    const part = pointerPart(event);
    glosses.hover(part?.match.term ?? part);
    if (part) tooltip.show(part.target, false);
    else tooltip.deferHide();
  }, { passive: true });
  document.addEventListener("pointerout", (event) => { if (!event.relatedTarget) { glosses.hover(); tooltip.deferHide(); } }, { passive: true });
  document.addEventListener("click", (event) => {
    if (!event.isTrusted || !window.getSelection()?.isCollapsed) return;
    const part = pointerPart(event);
    if (part && !(event.target instanceof Element && event.target.closest("a"))) tooltip.show(part.target, true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.defaultPrevented || !event.isTrusted
      || event.target instanceof Element && event.target.closest(excluded)) return;
    const selection = window.getSelection();
    if (!selection?.isCollapsed) return;
    const part = partAt(selection.focusNode, selection.focusOffset);
    if (!part) return;
    event.preventDefault();
    tooltip.show(part.target, true, true);
  });

  chrome.runtime.onMessage.addListener((message: ReadingRequest, sender, respond: (status: ReadingStatus | PageSnapshot | null) => void) => {
    if (sender.id !== chrome.runtime.id || !message.kind?.startsWith("reading:")) return;
    switch (message.kind) {
      case "reading:begin":
        if (message.url === location.href) progress.start(message.job);
        break;
      case "reading:progress":
        if (progress.id() === message.job) progress.update(message.done, message.total, message.failed);
        break;
      case "reading:finish":
        if (progress.id() === message.job) progress.finish(message.error, message.stopped);
        break;
      case "reading:snapshot": {
        if (message.expectedUrl && location.href !== message.expectedUrl) {
          respond({ error: "page-changed" });
          return;
        }
        const { response, ...captured } = capturePage(readingRoot(), excluded);
        snapshot = "id" in response ? { ...captured, id: response.id, received: [] } : undefined;
        respond(response);
        return;
      }
      case "reading:ai-end":
        if (snapshot?.id === message.snapshotId) {
          if (ai && sessionId && snapshot.appliedSession === sessionId && snapshot.root === root && snapshot.url === location.href) {
            const extra = repeatedPhrases(snapshot.received);
            if (extra.length) appendBatch(alignPage(snapshot, extra));
          }
          snapshot = undefined;
        }
        respond(null);
        return;
      case "reading:ai-apply":
        if (progress.id() !== message.job || !snapshot || snapshot.id !== message.snapshotId || snapshot.url !== location.href
          || !snapshot.root?.isConnected || snapshot.root !== readingRoot()) {
          respond(null);
          return;
        }
        if (snapshot.appliedSession) {
          if (snapshot.appliedSession !== message.sessionId || sessionId !== message.sessionId || !ai) {
            respond(null);
            return;
          }
          recordAnalysis(snapshot.received, message.blocks);
          appendBatch(alignPage(snapshot, message.blocks));
          break;
        }
        if (!message.cards) {
          respond(null);
          return;
        }
        snapshot.appliedSession = message.sessionId;
        recordAnalysis(snapshot.received, message.blocks);
        inlineGroups = new Map([...snapshot.positions].filter(([, group]) => group.pieces.length > 1));
        analyzedText = alignPage(snapshot, message.blocks);
        ai = true;
        highlights = true;
        sessionId = message.sessionId;
        vocabulary = message.cards;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        scan();
        break;
      case "reading:enable":
        progress.cancel();
        inlineGroups.clear();
        ai = false;
        highlights = true;
        snapshot = undefined;
        analyzedText.clear();
        sessionId = message.sessionId;
        vocabulary = message.cards;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        scan();
        break;
      case "reading:upsert":
        if (sessionId === message.sessionId) {
          const card = message.card;
          const key = cardKey(card.language, card.word);
          const existed = savedByWord.has(key);
          vocabulary = [card, ...vocabulary.filter((entry) => cardKey(entry.language, entry.word) !== key)];
          if (!ai && !existed) scan();
          else {
            indexCards();
            const added = !existed ? createMatcher([card]) : undefined;
            for (const [node, parts] of annotations) {
              if (added && (savedAcrossNodes.get(node)?.matches.some(match => match.card.word === card.word)
                || added(node.data).some(hit => !parts.some(part =>
                  part.range.startOffset === hit.start && part.range.endOffset === hit.end)))) {
                removeParts(node);
                enqueue(node);
                continue;
              }
              for (const part of parts) {
                part.entry = entryFor(part.match, part.range.toString());
                const layer = layers.get(part.entry.level ?? "unsaved")!;
                if (layer !== part.layer) {
                  part.layer.delete(part.range);
                  layer.add(part.range);
                  part.layer = layer;
                }
              }
            }
            // A selected phrase may be absent from the AI response altogether.
            if (added && root) {
              enqueue(root);
              schedule();
            }
            glosses.refresh();
            tooltip.refresh();
          }
        }
        break;
      case "reading:highlights":
        highlights = message.visible;
        updateVisibility();
        break;
      case "reading:meanings":
        meanings = message.visible;
        updateVisibility();
        break;
      case "reading:quick-add":
        quickAdd = message.visible;
        setQuickAddSession(quickAdd ? sessionId : undefined);
        break;
      case "reading:disable":
        if (!message.sessionId || sessionId === message.sessionId) {
          progress.cancel();
          sessionId = undefined;
          vocabulary = [];
          highlights = true;
          meanings = true;
          quickAdd = true;
          setQuickAddSession(undefined);
          snapshot = undefined;
          ai = false;
          inlineGroups.clear();
          analyzedText.clear();
          indexCards();
          restore();
        }
        break;
    }
    let matches = 0;
    for (const parts of annotations.values()) {
      for (const { match } of parts) if (!match.continuation) matches++;
    }
    respond({ enabled: !!sessionId, highlights, meanings, quickAdd, matches, scanning: pending.size > 0, ai, analysisId: progress.id() });
    // The toolbar, side panel and inline actions can all change the same tab.
    if (message.kind !== "reading:status" && message.kind !== "reading:progress" && (message.kind !== "reading:upsert" || sessionId === message.sessionId)) {
      void chrome.runtime.sendMessage({ kind: "reading:changed" }).catch(() => {});
    }
  });
}

const world = globalThis as typeof globalThis & { vocaReadingInstalled?: boolean };
if (!world.vocaReadingInstalled) {
  world.vocaReadingInstalled = true;
  install();
}
