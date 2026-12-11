import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { ArrowDown, ArrowUpRight, BookOpen, Check, Highlighter, LogOut, Plus, Settings, Sparkles } from "lucide-react";
import {
  RECENT_KEY, captureKey, readingIntentKey,
  type Capture, type ReadingIntent, type ReadingRequest, type ReadingStatus, type SessionView,
} from "../shared/messages";
import {
  LEVEL_LABELS, MAX_MEANING_LENGTH, MAX_TERM_LENGTH, guessLanguage, termKey, tidyTerm,
  type Card, type Language, type RecentCard,
} from "../shared/model";
import { ApiError, DEFAULT_ORIGIN, cardUrl, friendlyError } from "../shared/server";
import { normalizeServerOrigin, serverPermission } from "../shared/server-origin";
import { analyzeReading, appRequest, background, enableReading, loadCards, sendReading, updateReadingTabs } from "./client";
import { useActiveTab, useConnection, useSessionValue, useWindowId } from "./hooks";
import "./panel.css";

type Draft = {
  id: string;
  word: string;
  language: Language;
  meaning: string;
  mode: "ai" | "manual";
  captureId?: string;
  languagePicked?: boolean;
};
type Notice = { tone: "success" | "info" | "error"; text: string; card?: RecentCard };
type Recent = { sessionId: string; cards: RecentCard[] };
const idleReading: ReadingStatus = { enabled: false, highlights: true, meanings: true, quickAdd: true, matches: 0, scanning: false, ai: false };
const intentLifetime = 15 * 60_000;
type ReadingChange = "scan" | "ai" | Extract<ReadingRequest,
  { kind: "reading:disable" | "reading:highlights" | "reading:meanings" | "reading:quick-add" }>;

function blankDraft(language: Language = "en"): Draft {
  return { id: crypto.randomUUID(), word: "", language, meaning: "", mode: "ai" };
}

function ServerSettings({ origin, signedIn, close }: { origin: string; signedIn: boolean; close: () => void }) {
  const [input, setInput] = useState(origin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let next: string;
    try {
      next = normalizeServerOrigin(input);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "URL máy chủ không hợp lệ.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      // Chrome requires invoking permission requests directly from a user gesture.
      const granted = await chrome.permissions.request(serverPermission(next));
      if (!granted) {
        setError("Hãy cho phép Chrome kết nối với máy chủ này để lưu địa chỉ.");
        return;
      }
      await background<void>({ kind: "server:set", origin: next });
      close();
    } catch (problem) {
      setError(friendlyError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface" aria-labelledby="server-heading">
      <div className="section-title">
        <div className="section-icon"><Settings size={17} /></div>
        <h1 id="server-heading">Máy chủ Voca</h1>
      </div>
      <form onSubmit={save}>
        <label>URL máy chủ
          <input value={input} required disabled={busy} autoCapitalize="none" spellCheck={false}
            placeholder="https://voca.example.com" onChange={(event) => { setInput(event.target.value); setError(""); }} />
        </label>
        {signedIn && <p className="muted">Đổi địa chỉ sẽ đăng xuất phiên hiện tại.</p>}
        {error && <p role="alert" className="notice error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Đang kiểm tra máy chủ…" : "Lưu và kiểm tra"}</button>
        <div className="server-actions">
          <button type="button" className="text-button" disabled={busy} onClick={close}>Hủy</button>
          <button type="button" className="text-button" disabled={busy || input === DEFAULT_ORIGIN}
            onClick={() => { setInput(DEFAULT_ORIGIN); setError(""); }}>Điền địa chỉ mặc định</button>
        </div>
      </form>
    </section>
  );
}

function LoginForm({ hasDraft, origin, openSettings }: { hasDraft: boolean; origin: string; openSettings: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await background<SessionView>({
        kind: "login", origin, email: String(fields.get("email")).trim(), password: String(fields.get("password")),
      });
      form.reset();
    } catch (problem) {
      setError(friendlyError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface login">
      <div className="section-icon"><BookOpen size={18} /></div>
      <h1>Đăng nhập Voca</h1>
      <p className="muted">{hasDraft ? "Vùng chọn đã được giữ lại. Đăng nhập để thêm vào kho từ." : "Dùng tài khoản Voca của bạn để lưu từ và đọc nghĩa trên trang."}</p>
      <div className="server-actions">
        <span className="muted server-origin">{origin}</span>
        <button type="button" className="text-button" disabled={busy} onClick={openSettings}>Đổi máy chủ</button>
      </div>
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" required autoComplete="username" /></label>
        <label>Mật khẩu<input name="password" type="password" required autoComplete="current-password" /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
      <a className="web-link" href={origin} target="_blank" rel="noreferrer">Mở Voca Web <ArrowUpRight size={14} /></a>
    </section>
  );
}

function ReadingPanel({ session, windowId }: { session: SessionView; windowId: number | undefined }) {
  const tab = useActiveTab(windowId);
  const intent = useSessionValue<ReadingIntent>(windowId === undefined ? undefined : readingIntentKey(windowId));
  const [report, setReport] = useState<{ tabId: number; status: ReadingStatus }>();
  const [busyTab, setBusyTab] = useState<number>();
  const [error, setError] = useState<{ tabId: number; message: string }>();
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const analysis = useRef<AbortController | undefined>(undefined);
  const busy = useRef(false);
  const handledIntent = useRef<string | undefined>(undefined);
  const tabId = tab?.id;
  const status = report && report.tabId === tabId ? report.status : idleReading;

  useEffect(() => () => analysis.current?.abort(), []);

  useEffect(() => {
    if (tabId === undefined || busyTab === tabId) return;
    let live = true;
    let timer: number | undefined;
    const sync = async () => {
      const next = await sendReading(tabId, { kind: "reading:status" }).catch(() => idleReading);
      if (!live) return;
      setReport({ tabId, status: next });
      if (next.scanning) timer = window.setTimeout(() => void sync(), 150);
    };
    void sync();
    return () => {
      live = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [busyTab, tabId, tab?.status, tab?.url]);

  const changeReading = useCallback(async (target: number, change: ReadingChange, expectedUrl?: string) => {
    if (busy.current) return;
    busy.current = true;
    setBusyTab(target);
    setError(undefined);
    let controller: AbortController | undefined;
    try {
      let next: ReadingStatus;
      if (change === "scan") {
        const cards = await loadCards(session.id);
        next = await enableReading(target, cards, session.id);
      } else if (change === "ai") {
        controller = new AbortController();
        analysis.current = controller;
        setProgress({ done: 0, total: 0 });
        next = await analyzeReading(target, session.id, controller.signal, (done, total) => setProgress({ done, total }), expectedUrl);
      } else {
        next = await sendReading(target, change);
      }
      setReport({ tabId: target, status: next });
    } catch (problem) {
      if (!controller?.signal.aborted) setError({ tabId: target, message: friendlyError(problem) });
    } finally {
      analysis.current = undefined;
      setProgress(undefined);
      setBusyTab(undefined);
      busy.current = false;
    }
  }, [session.id]);

  useEffect(() => {
    if (!intent || windowId === undefined || handledIntent.current === intent.id || busyTab !== undefined) return;
    if (Date.now() - intent.createdAt <= intentLifetime && tabId !== intent.tabId) return;
    handledIntent.current = intent.id;
    void background<void>({ kind: "reading:clear-intent", windowId, id: intent.id }).catch(() => {});
    if (Date.now() - intent.createdAt > intentLifetime) return;
    if (intent.mode === "ai" && !intent.pageUrl) {
      setError({ tabId: intent.tabId, message: "Hãy bấm “Phân tích trang bằng AI” trên bài đang đọc." });
      return;
    }
    void changeReading(intent.tabId, intent.mode ?? "scan", intent.pageUrl);
  }, [busyTab, changeReading, intent, tabId, windowId]);

  return (
    <section className="surface reading" aria-labelledby="reading-heading">
      <div className="section-title">
        <div className="section-icon"><Highlighter size={17} /></div>
        <div><h2 id="reading-heading">Đọc trên trang</h2><p className="muted">Nhận diện từ và cụm theo ngữ cảnh.</p></div>
      </div>
      <div className="reading-actions">
        <button className="primary" type="button" disabled={tabId === undefined || busyTab !== undefined}
          onClick={() => { if (tabId !== undefined) void changeReading(tabId, "ai", tab?.url); }}>
          <Sparkles size={16} />{status.ai ? "Phân tích lại bằng AI" : "Phân tích trang bằng AI"}
        </button>
        {progress && <button className="text-button" type="button" onClick={() => analysis.current?.abort()}>Hủy phân tích</button>}
      </div>
      <p className="muted reading-disclosure">Khi bấm phân tích, toàn bộ HTML của tab hiện tại được gửi tới máy chủ Voca. Voca trích phần chữ cần phân tích để gửi tới nhà cung cấp AI đã cấu hình.</p>
      <div className="reading-actions reading-options">
        <button className="text-button" type="button" disabled={tabId === undefined || busyTab !== undefined}
          onClick={() => { if (tabId !== undefined) void changeReading(tabId, "scan"); }}>Chỉ tô màu kho từ</button>
        {status.enabled && <button className="text-button" type="button" disabled={busyTab !== undefined}
          onClick={() => { if (tabId !== undefined) void changeReading(tabId, { kind: "reading:disable" }); }}>Tắt trên tab</button>}
      </div>
      <label className="setting">
        <span>Hiện đánh dấu</span>
        <input type="checkbox" role="switch" checked={status.enabled && status.highlights}
          disabled={tabId === undefined || !status.enabled || busyTab !== undefined}
          onChange={(event) => { if (tabId !== undefined) void changeReading(tabId, { kind: "reading:highlights", visible: event.target.checked }); }} />
      </label>
      <label className="setting">
        <span>Hiện nghĩa Việt <small>Dưới chữ gốc</small></span>
        <input type="checkbox" role="switch" aria-label="Hiện nghĩa Việt" checked={status.enabled && status.meanings}
          disabled={tabId === undefined || !status.enabled || !status.highlights || busyTab !== undefined}
          onChange={(event) => { if (tabId !== undefined) void changeReading(tabId, { kind: "reading:meanings", visible: event.target.checked }); }} />
      </label>
      <label className="setting">
        <span>Nút thêm khi bôi đen</span>
        <input type="checkbox" role="switch" checked={status.enabled && status.quickAdd}
          disabled={tabId === undefined || !status.enabled || busyTab !== undefined}
          onChange={(event) => { if (tabId !== undefined) void changeReading(tabId, { kind: "reading:quick-add", visible: event.target.checked }); }} />
      </label>
      <div className="reading-status muted" role="status">
        {progress && busyTab === tabId
          ? progress.total ? `AI đã xử lý ${progress.done}/${progress.total} phần của trang.` : "Đang gửi HTML của trang tới Voca…"
          : status.scanning || (busyTab === tabId && busyTab !== undefined)
          ? "Đang cập nhật trang…"
          : status.enabled && !status.highlights
            ? "Đã ẩn đánh dấu. Bật lại để tiếp tục đọc."
          : status.enabled
            ? status.matches ? `Đã tô màu ${status.matches} vị trí trên trang.` : "Chưa có từ trong kho khớp với trang này."
            : "Bật trên trang web bạn đang đọc."}
        {status.enabled && status.highlights && <p>Rê chuột để xem nhanh. Bấm vào chữ đã tô để mở chi tiết.</p>}
      </div>
      {error && error.tabId === tabId && <p className="notice error" role="alert">{error.message}</p>}
      <ul className="legend" aria-label="Cấp độ từ vựng">
        {Object.entries(LEVEL_LABELS).map(([level, label]) => <li key={level}><i data-level={level} />{label}</li>)}
        {status.ai && <li><i data-level="unsaved" />Chưa có trong kho</li>}
      </ul>
    </section>
  );
}

function App() {
  const connection = useConnection();
  const session = connection?.session;
  const origin = connection?.origin ?? DEFAULT_ORIGIN;
  const windowId = useWindowId();
  const capture = useSessionValue<Capture>(windowId === undefined ? undefined : captureKey(windowId));
  const recent = useSessionValue<Recent>(RECENT_KEY);
  const seenCapture = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(() => blankDraft());
  const [notice, setNotice] = useState<Notice>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wordInput = useRef<HTMLTextAreaElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const currentSessionId = useRef<string | undefined>(undefined);
  currentSessionId.current = session?.id;

  useEffect(() => setNotice(undefined), [origin]);

  useEffect(() => {
    if (!capture || seenCapture.current === capture.id || Date.now() - capture.createdAt > intentLifetime) return;
    seenCapture.current = capture.id;
    setDraft({
      ...blankDraft(guessLanguage(capture.text)), word: capture.text, captureId: capture.id,
      meaning: capture.meaningVi ?? "", mode: capture.meaningVi ? "manual" : "ai",
    });
    setNotice(undefined);
    setSettingsOpen(false);
  }, [capture]);

  useEffect(() => {
    if (draft.captureId && session?.id && !settingsOpen) wordInput.current?.focus();
  }, [draft.captureId, session?.id, settingsOpen]);

  function patchDraft(fields: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...fields }));
    setNotice(undefined);
  }

  function clearCapture(id: string | undefined) {
    if (windowId !== undefined && id) {
      void background<void>({ kind: "capture:clear", windowId, id }).catch(() => {});
    }
  }

  async function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || savingRef.current) return;
    const submitted = draft;
    const word = tidyTerm(submitted.word);
    const meaning = submitted.meaning.trim();
    if (!word || Array.from(word).length > MAX_TERM_LENGTH || !/[\p{L}\p{N}]/u.test(word)) {
      setNotice({ tone: "error", text: "Nhập một từ hoặc cụm từ có tối đa " + MAX_TERM_LENGTH + " ký tự." });
      return;
    }
    if (submitted.mode === "manual" && !meaning) {
      setNotice({ tone: "error", text: "Nhập nghĩa tiếng Việt để lưu tay." });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setNotice(undefined);
    try {
      const manual = submitted.mode === "manual";
      const card = await appRequest<Card>(session.id, manual ? "/api/cards" : "/api/cards/create", {
        method: "POST",
        signal: AbortSignal.timeout(manual ? 20_000 : 75_000),
        body: JSON.stringify(manual
          ? { word, language: submitted.language, meaningVi: meaning }
          : { word, language: submitted.language, preserveWord: true }),
      });
      if (currentSessionId.current !== session.id) return;
      const { id, slug, language, level } = card;
      const item: RecentCard = { id, slug, word: card.word, language, level };
      setNotice({ tone: "success", text: "Đã thêm “" + card.word + "”", card: item });
      setDraft((current) => current.id === submitted.id ? blankDraft(language) : current);
      clearCapture(submitted.captureId);
      void background<void>({ kind: "recent", sessionId: session.id, card: item }).catch(() => {});
      void updateReadingTabs(card, session.id).catch(() => {});
    } catch (problem) {
      if (currentSessionId.current !== session.id) return;
      let existing: Card | undefined;
      const conflict = problem instanceof ApiError && problem.code === "CARD_EXISTS";
      if (conflict || (problem instanceof ApiError && (problem.status === 0 || problem.status === 500))) {
        const cards = await loadCards(session.id).catch(() => []);
        existing = cards.find((card) => card.language === submitted.language && termKey(card.word) === termKey(word));
      }
      if (currentSessionId.current !== session.id) return;
      setNotice(conflict || existing
        ? { tone: "info", text: "Từ hoặc cụm từ này đã có trong Voca.", card: existing }
        : { tone: "error", text: friendlyError(problem) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function logout() {
    if (!session) return;
    setSigningOut(true);
    try {
      await background<void>({ kind: "logout", sessionId: session.id });
      clearCapture(draft.captureId);
      setDraft(blankDraft());
      setNotice(undefined);
    } catch (problem) {
      setNotice({ tone: "error", text: friendlyError(problem) });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main>
      <header className="masthead">
        <a className="brand" href={origin} target="_blank" rel="noreferrer">
          <img src="./icon.png" alt="" width="32" height="32" /><span>Voca <strong>Dictionary</strong></span>
        </a>
        <div className="toolbar">
          <button className="icon-button" type="button" aria-label="Máy chủ Voca" title="Máy chủ Voca"
            disabled={!connection || settingsOpen} onClick={() => setSettingsOpen(true)}><Settings size={17} /></button>
          {session && !settingsOpen && <button className="icon-button" type="button" aria-label="Đăng xuất" title="Đăng xuất" disabled={signingOut} onClick={() => void logout()}><LogOut size={17} /></button>}
        </div>
      </header>

      {!connection ? <p className="loading" role="status">Đang mở Voca…</p>
        : settingsOpen ? <ServerSettings origin={origin} signedIn={!!session} close={() => setSettingsOpen(false)} />
        : !session ? <LoginForm key={origin} origin={origin} hasDraft={!!draft.word} openSettings={() => setSettingsOpen(true)} />
        : <>
          <section className="surface capture" aria-labelledby="capture-heading">
            <div className="section-title">
              <div className="section-icon"><Plus size={19} /></div>
              <div><h1 id="capture-heading">Thêm vào Voca</h1><p className="muted">Nhập hoặc bôi đen từ, cụm từ trên web.</p></div>
            </div>
            <form onSubmit={addCard}>
              <label htmlFor="word">Từ hoặc cụm từ</label>
              <textarea ref={wordInput} id="word" rows={2} value={draft.word} disabled={saving} placeholder="Ví dụ: look forward to"
                onChange={(event) => {
                  const word = event.target.value;
                  const language = draft.languagePicked || !word.trim() ? draft.language : guessLanguage(word);
                  patchDraft({ word, language });
                }} />
              <div className="options">
                <label>Ngôn ngữ<select value={draft.language} disabled={saving}
                  onChange={(event) => patchDraft({ language: event.target.value as Language, languagePicked: true })}>
                  <option value="en">English</option><option value="zh-CN">中文</option>
                </select></label>
                <label>Cách thêm<select value={draft.mode} disabled={saving} onChange={(event) => patchDraft({ mode: event.target.value as Draft["mode"] })}>
                  <option value="ai">Tạo thẻ bằng AI</option><option value="manual">Nhập nghĩa và lưu</option>
                </select></label>
              </div>
              {draft.mode === "manual" && <label>Nghĩa tiếng Việt<textarea rows={2} value={draft.meaning} maxLength={MAX_MEANING_LENGTH}
                disabled={saving} required onChange={(event) => patchDraft({ meaning: event.target.value })} /></label>}
              <button className="primary" disabled={saving || !draft.word.trim()}><Plus size={16} />{saving ? "Đang thêm…" : "Thêm từ"}</button>
              {draft.mode === "ai" && <p className="form-note">Từ hoặc cụm có thể được gửi tới nhà cung cấp AI đã cấu hình trong Voca.</p>}
            </form>
            {notice && <div className={"notice " + notice.tone} role={notice.tone === "error" ? "alert" : "status"}>
              {notice.tone === "success" && <Check size={16} />}
              <div>{notice.text}
                {notice.card && <a className="web-link" href={cardUrl(origin, notice.card.slug, notice.card.language)} target="_blank" rel="noreferrer">Mở trong Voca <ArrowUpRight size={13} /></a>}
              </div>
            </div>}
          </section>
          <ReadingPanel key={session.id} session={session} windowId={windowId} />
          {recent?.sessionId === session.id && recent.cards.length > 0 &&
            <section className="recent" aria-labelledby="recent-heading">
              <h2 id="recent-heading"><ArrowDown size={15} /> Vừa thêm</h2>
              <ul>{recent.cards.map((card) => <li key={card.id}>
                <a href={cardUrl(origin, card.slug, card.language)} target="_blank" rel="noreferrer">
                  <span>{card.word}</span><ArrowUpRight size={14} />
                </a>
              </li>)}</ul>
            </section>}
          <footer>{session.user.email}</footer>
        </>}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
