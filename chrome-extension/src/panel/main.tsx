import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft, ArrowUpRight, Check, ChevronDown, ChevronRight, Highlighter, History, Languages,
  LoaderCircle, LogOut, MousePointer2, PanelRightOpen, Plus, RefreshCw, Settings, Sparkles, X,
} from "lucide-react";
import {
  POPUP_PATH, RECENT_KEY, captureKey,
  type Capture, type ReadingRequest, type ReadingStatus, type SessionView,
} from "../shared/messages";
import {
  LEVEL_LABELS, MAX_MEANING_LENGTH, MAX_TERM_LENGTH, guessLanguage, termKey, tidyTerm,
  type Card, type Language, type Level, type RecentCard,
} from "../shared/model";
import { HIGHLIGHT_COLORS } from "../shared/highlight-colors";
import { ApiError, DEFAULT_ORIGIN, cardUrl, friendlyError } from "../shared/server";
import { normalizeServerOrigin, serverPermission } from "../shared/server-origin";
import { background, loadCards } from "./client";
import { sendReading } from "../shared/reading-tab";
import { useActiveTab, useConnection, useSessionValue, useWindowId } from "./hooks";
import "./panel.css";

const isPopup = location.pathname === "/" + POPUP_PATH;
if (isPopup) document.documentElement.classList.add("popup");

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
type ReadingChange = "scan" | "ai" | "restore" | "reset" | Extract<ReadingRequest,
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
      <form onSubmit={save}>
        <label id="server-heading">Máy chủ Voca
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

function LoginForm({ hasDraft, origin, openSettings, restoreError, retry }: {
  hasDraft: boolean;
  origin: string;
  openSettings: () => void;
  restoreError?: string;
  retry: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function forget() {
    setBusy(true);
    try {
      await background<void>({ kind: "forget", origin });
      retry();
    } catch (problem) {
      setError(friendlyError(problem));
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await background<SessionView>({
        kind: "login", origin, email: String(fields.get("email")).trim(), password: String(fields.get("password")),
        remember: fields.has("remember"),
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
      <h1>Đăng nhập</h1>
      {hasDraft && <p className="hint">Đăng nhập để lưu từ đã chọn.</p>}
      <div className="server-actions">
        <span className="hint server-origin">{origin}</span>
        <button type="button" className="text-button" disabled={busy} onClick={openSettings}>Đổi máy chủ</button>
      </div>
      {restoreError && <div className="restore-notice">
        <p role="status">{restoreError}</p>
        <div className="server-actions">
          <button className="text-button" type="button" disabled={busy} onClick={retry}>Thử lại</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => void forget()}>Quên đăng nhập</button>
        </div>
      </div>}
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" required autoComplete="username" /></label>
        <label>Mật khẩu<input name="password" type="password" required autoComplete="current-password" /></label>
        <label className="remember">
          <input type="checkbox" name="remember" defaultChecked disabled={busy} />
          Ghi nhớ đăng nhập trên thiết bị này
        </label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </section>
  );
}

function ReadingPanel({ session, windowId }: { session: SessionView; windowId: number | undefined }) {
  const tab = useActiveTab(windowId);
  const [report, setReport] = useState<{ tabId: number; status: ReadingStatus }>();
  const [cached, setCached] = useState<{ tabId: number; url: string }>();
  const [busyTab, setBusyTab] = useState<number>();
  const [error, setError] = useState<{ tabId: number; message: string }>();
  const busy = useRef(false);
  const tabId = tab?.id;
  const status = report && report.tabId === tabId ? report.status : idleReading;
  const hasCache = !!cached && cached.tabId === tabId && cached.url === tab?.url;

  useEffect(() => {
    const pageUrl = tab?.url;
    if (tabId === undefined || tab?.status !== "complete" || !pageUrl || !/^https?:\/\//u.test(pageUrl) || status.analysisId) {
      setCached(undefined);
      return;
    }
    // Opening Voca grants activeTab again when returning from another site.
    let live = true;
    void background<boolean>({ kind: "reading:cache", sessionId: session.id, tabId, pageUrl, action: "auto" })
      .then(hit => { if (live) setCached(hit ? { tabId, url: pageUrl } : undefined); })
      .catch(() => { if (live) setCached(undefined); });
    return () => { live = false; };
  }, [session.id, tabId, tab?.status, tab?.url, status.analysisId]);

  useEffect(() => {
    if (tabId === undefined) return;
    let live = true;
    let timer: number | undefined;
    let sequence = 0;
    const sync = async () => {
      window.clearTimeout(timer);
      const request = ++sequence;
      const next = await sendReading(tabId, { kind: "reading:status" }).catch(() => idleReading);
      if (!live || request !== sequence) return;
      setReport({ tabId, status: next });
      if (next.scanning) timer = window.setTimeout(() => void sync(), 150);
    };
    const onChange = (message: { kind?: string }, sender: chrome.runtime.MessageSender) => {
      if (sender.id === chrome.runtime.id && sender.tab?.id === tabId && message.kind === "reading:changed") void sync();
    };
    void sync();
    chrome.runtime.onMessage.addListener(onChange);
    window.addEventListener("focus", sync);
    return () => {
      chrome.runtime.onMessage.removeListener(onChange);
      window.removeEventListener("focus", sync);
      live = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [busyTab, tabId, tab?.status, tab?.url]);

  const changeReading = useCallback(async (target: number, change: ReadingChange, expectedUrl?: string) => {
    if (busy.current) return;
    busy.current = true;
    setBusyTab(target);
    setError(undefined);
    try {
      let next: ReadingStatus;
      if (change === "scan") {
        next = await background<ReadingStatus>({ kind: "reading:scan", tabId: target, sessionId: session.id });
      } else if (change === "ai") {
        if (!expectedUrl) throw new ApiError(0, "NO_TAB_ACCESS", "Hãy mở lại Voca trên trang cần đọc.");
        await background<void>({ kind: "reading:analyze", tabId: target, sessionId: session.id, pageUrl: expectedUrl });
        window.close();
        return;
      } else if (change === "restore" || change === "reset") {
        if (!expectedUrl) return;
        const hit = await background<boolean>({
          kind: "reading:cache", tabId: target, sessionId: session.id, pageUrl: expectedUrl, action: change,
        });
        if (!hit) setCached(undefined);
        if (change === "reset" && isPopup) window.close();
        return;
      } else {
        next = await sendReading(target, change);
      }
      setReport({ tabId: target, status: next });
    } catch (problem) {
      setError({ tabId: target, message: friendlyError(problem) });
    } finally {
      setBusyTab(undefined);
      busy.current = false;
    }
  }, [session.id]);

  const disabled = tabId === undefined || busyTab !== undefined;
  const blocked = tab?.url && !/^https?:/u.test(tab.url);
  const reading = status.enabled;
  const summary = status.scanning || (busyTab !== undefined && busyTab === tabId)
    ? "Đang cập nhật…"
    : !status.highlights ? "Đang ẩn" : status.matches ? `${status.matches} vị trí` : "Chưa có từ khớp";
  const handle = (change: ReadingChange) => {
    if (tabId !== undefined) void changeReading(tabId, change, tab?.url);
  };

  return (
    <section className="reading" aria-label="Đọc trên trang">
      {blocked ? <p className="hint restricted">Chrome giới hạn quyền đọc trên trang này.</p> : <>
        {reading && <>
          <div className="reading-header">
            <span className="read-state" role="status"><span className="dot" />
              {status.fromCache ? "Bản AI đã lưu" : status.ai ? "Đọc với AI" : "Kho từ"} · {summary}
            </span>
            <button className="text-button" type="button" disabled={disabled}
              onClick={() => handle({ kind: "reading:disable" })}>Tắt trên tab</button>
          </div>
          <label className="setting">
            <Highlighter size={16} /><span>Đánh dấu từ</span>
            <input type="checkbox" role="switch" checked={status.highlights} disabled={disabled}
              onChange={(event) => handle({ kind: "reading:highlights", visible: event.target.checked })} />
          </label>
          <label className="setting" title="Hiện nghĩa dưới từ khi dòng có đủ chỗ">
            <Languages size={16} /><span>Hiện nghĩa Việt</span>
            <input type="checkbox" role="switch" checked={status.meanings} disabled={disabled || !status.highlights}
              onChange={(event) => handle({ kind: "reading:meanings", visible: event.target.checked })} />
          </label>
          <label className="setting">
            <MousePointer2 size={16} /><span>Nút lưu khi bôi đen</span>
            <input type="checkbox" role="switch" checked={status.quickAdd} disabled={disabled}
              onChange={(event) => handle({ kind: "reading:quick-add", visible: event.target.checked })} />
          </label>
          {status.highlights && <ul className="legend" aria-label="Cấp độ từ vựng">
            {Object.entries(LEVEL_LABELS).map(([level, label]) => <li key={level}><i style={{ background: HIGHLIGHT_COLORS[level as Level].light }} />{label}</li>)}
            {status.ai && <li><i style={{ background: HIGHLIGHT_COLORS.unsaved.light }} />Chưa lưu</li>}
          </ul>}
        </>}
        <div className="commands">
          <button type="button" className="command" disabled={disabled} onClick={() => handle("scan")}>
            {reading && !status.ai ? <RefreshCw size={16} /> : <Highlighter size={16} />}
            <span>{!reading ? (busyTab !== undefined ? "Đang tô màu…" : "Tô màu kho từ")
              : status.ai ? "Chỉ tô màu kho từ" : "Quét lại kho từ"}</span>
            <ChevronRight size={15} />
          </button>
          {status.analysisId ?
            <button type="button" className="command ai" disabled={disabled} onClick={() => {
              if (tabId !== undefined && status.analysisId) {
                void background({ kind: "reading:stop", tabId, job: status.analysisId })
                  .catch(problem => setError({ tabId, message: friendlyError(problem) }));
              }
            }}><LoaderCircle size={16} className="spin" /><span>Dừng phân tích</span></button> :
            <button type="button" className="command ai" disabled={disabled} onClick={() => handle("ai")}>
              <Sparkles size={16} /><span>{status.ai || hasCache ? "Phân tích lại bằng AI" : "Phân tích trang bằng AI"}
                <small>{hasCache ? "Gửi lại nội dung để cập nhật bản đã lưu." : "Gửi phần chữ tới Voca và AI."}</small>
              </span>
              <ChevronRight size={15} />
            </button>}
          {hasCache && !status.analysisId && <div className="cache-actions">
            {status.ai ? <span className="hint">Đã lưu trên máy</span> :
              <button className="text-button" type="button" disabled={disabled} onClick={() => handle("restore")}>
                Dùng bản AI đã lưu
              </button>}
            <button className="text-button" type="button" disabled={disabled} onClick={() => handle("reset")}
              title="Xóa bản phân tích AI của riêng trang này và tải lại trang">
              Xóa cache và tải lại
            </button>
          </div>}
          {hasCache && status.cacheMismatch && <p className="hint">
            Một số đoạn không còn khớp với bản đã lưu. Phân tích lại để cập nhật nội dung mới.
          </p>}
        </div>
      </>}
      {error && error.tabId === tabId && <p className="notice error" role="alert">{error.message}</p>}
    </section>
  );
}

function App() {
  const { connection, retry } = useConnection();
  const session = connection?.session;
  const origin = connection?.origin ?? DEFAULT_ORIGIN;
  const windowId = useWindowId();
  const capture = useSessionValue<Capture>(isPopup || windowId === undefined ? undefined : captureKey(windowId));
  const recent = useSessionValue<Recent>(RECENT_KEY);
  const seenCapture = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(() => blankDraft());
  const [notice, setNotice] = useState<Notice>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const wordInput = useRef<HTMLInputElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const currentSessionId = useRef<string | undefined>(undefined);
  currentSessionId.current = session?.id;

  useEffect(() => setNotice(undefined), [origin]);

  useEffect(() => {
    if (!isPopup || windowId === undefined) return;
    let live = true;
    async function prefill() {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab?.id === undefined || !/^https?:/u.test(tab.url ?? "")) return;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const selection = window.getSelection();
          if (!selection || selection.isCollapsed || !selection.rangeCount) return "";
          const range = selection.getRangeAt(0);
          for (const node of [range.startContainer, range.endContainer]) {
            const element = node instanceof Element ? node : node.parentElement;
            if (element?.closest('input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]')) return "";
          }
          const text = selection.toString();
          return text.length <= 1000 ? text : "";
        },
      });
      const word = tidyTerm(result ?? "");
      if (!live || !/[\p{L}\p{N}]/u.test(word) || [...word].length > MAX_TERM_LENGTH) return;
      setDraft((current) => current.word ? current : { ...current, word, language: guessLanguage(word) });
    }
    void prefill().catch(() => {});
    return () => { live = false; };
  }, [windowId]);

  useEffect(() => {
    if (!capture || seenCapture.current === capture.id || Date.now() - capture.createdAt > intentLifetime) return;
    seenCapture.current = capture.id;
    setDraft({
      ...blankDraft(capture.language ?? guessLanguage(capture.text)), word: capture.text, captureId: capture.id,
      languagePicked: !!capture.language,
      meaning: capture.meaningVi ?? "", mode: (capture.manual ?? !!capture.meaningVi) ? "manual" : "ai",
    });
    setNotice(undefined);
    setSettingsOpen(false);
  }, [capture]);

  useEffect(() => {
    if ((isPopup || draft.captureId) && session?.id && !settingsOpen) wordInput.current?.focus();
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
      const term = { word, language: submitted.language, sessionId: session.id };
      const item = await background<RecentCard>(submitted.mode === "manual"
        ? { ...term, kind: "card:save", meaningVi: meaning }
        : { ...term, kind: "card:create-ai" });
      if (currentSessionId.current !== session.id) return;
      setNotice({ tone: "success", text: "Đã lưu “" + item.word + "”", card: item });
      setDraft((current) => current.id === submitted.id ? blankDraft(item.language) : current);
      clearCapture(submitted.captureId);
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
      setSettingsOpen(false);
      setDraft(blankDraft());
      setNotice(undefined);
    } catch (problem) {
      setNotice({ tone: "error", text: friendlyError(problem) });
    } finally {
      setSigningOut(false);
    }
  }

  async function openPanel() {
    if (windowId === undefined) return;
    try {
      await background<void>({ kind: "panel:open", windowId, draft: draft.word.trim() ? {
        text: draft.word, language: draft.language, meaningVi: draft.meaning, manual: draft.mode === "manual",
      } : undefined });
      window.close();
    } catch (error) {
      setNotice({ tone: "error", text: friendlyError(error) });
    }
  }

  const hasWord = !!draft.word.trim();
  const manual = draft.mode === "manual";
  const editingInPopup = isPopup && (hasWord || manual);
  return (
    <main>
      <header className="masthead">
        {settingsOpen ? <>
          <button className="icon-button" aria-label="Quay lại" title="Quay lại" onClick={() => setSettingsOpen(false)}>
            <ArrowLeft size={17} />
          </button>
          <h1>Cài đặt</h1>
        </> : <>
          <a className="brand" href={origin} target="_blank" rel="noreferrer" title="Mở kho từ Voca">
            <img src="./icon.png" alt="" width="22" height="22" />Voca<ArrowUpRight size={13} />
          </a>
          <div className="toolbar">
            {isPopup && session && <button className="icon-button" type="button" aria-label="Mở bảng bên" title="Mở bảng bên"
              disabled={windowId === undefined || saving} onClick={() => void openPanel()}><PanelRightOpen size={16} /></button>}
            <button className="icon-button" type="button" aria-label="Cài đặt" title="Cài đặt"
              disabled={!connection} onClick={() => { setNotice(undefined); setSettingsOpen(true); }}><Settings size={16} /></button>
          </div>
        </>}
      </header>

      {!connection ? <p className="loading" role="status">Đang mở Voca…</p>
        : settingsOpen ? <>
          {session && <div className="account">
            <span title={session.user.email}>{session.user.email}</span>
            <button className="text-button" type="button" disabled={signingOut} onClick={() => void logout()}>
              <LogOut size={14} />Đăng xuất
            </button>
          </div>}
          <ServerSettings origin={origin} signedIn={!!session} close={() => setSettingsOpen(false)} />
        </>
        : !session ? <LoginForm key={origin} origin={origin} hasDraft={hasWord} openSettings={() => setSettingsOpen(true)}
            restoreError={connection.restoreError} retry={retry} />
        : <section className="capture" aria-label="Thêm vào Voca">
          <form onSubmit={addCard}>
            <div className="term">
              <Plus size={16} />
              <input ref={wordInput} id="word" aria-label="Từ hoặc cụm từ" value={draft.word} disabled={saving}
                placeholder="Thêm từ hoặc cụm từ…" autoComplete="off" spellCheck={false} required
                onChange={(event) => {
                  const word = event.target.value;
                  const language = draft.languagePicked || !word.trim() ? draft.language : guessLanguage(word);
                  patchDraft({ word, language });
                }} />
              {draft.word && <button type="button" className="icon-button" aria-label="Xóa nội dung" title="Xóa nội dung"
                disabled={saving} onClick={() => {
                  clearCapture(draft.captureId);
                  setDraft(blankDraft());
                  setNotice(undefined);
                  wordInput.current?.focus();
                }}><X size={15} /></button>}
            </div>
            {(hasWord || manual) && <>
              {manual && <textarea rows={2} aria-label="Nghĩa tiếng Việt" placeholder="Nghĩa tiếng Việt"
                value={draft.meaning} maxLength={MAX_MEANING_LENGTH} disabled={saving} required
                onChange={(event) => patchDraft({ meaning: event.target.value })} />}
              <div className="editor-actions">
                <select value={draft.language} disabled={saving} aria-label="Ngôn ngữ"
                  onChange={(event) => patchDraft({ language: event.target.value as Language, languagePicked: true })}>
                  <option value="en">EN</option><option value="zh-CN">中文</option>
                </select>
                <button type="button" className="text-button" disabled={saving}
                  onClick={() => patchDraft({ mode: manual ? "ai" : "manual" })}>
                  {manual ? "Dùng AI" : "Nhập nghĩa"}
                </button>
                <button className="primary" disabled={saving || !hasWord}>
                  {saving ? <LoaderCircle size={14} className="spin" /> : manual ? <Check size={14} /> : <Sparkles size={14} />}
                  {saving ? "Đang lưu…" : manual ? "Lưu từ" : "Lưu bằng AI"}
                </button>
              </div>
              {!manual && <p className="hint">Voca có thể gửi từ này tới nhà cung cấp AI.</p>}
            </>}
          </form>
        </section>}
      {notice && session && (!settingsOpen || notice.tone === "error") &&
        <div className={"notice " + notice.tone} role={notice.tone === "error" ? "alert" : "status"}>
        {notice.tone === "success" && <Check size={15} />}
        <span>{notice.text}</span>
        {notice.card && <a className="web-link" href={cardUrl(origin, notice.card.slug, notice.card.language)} target="_blank" rel="noreferrer">
          Mở thẻ <ArrowUpRight size={13} />
        </a>}
      </div>}
      {session && <details className="reader" hidden={settingsOpen} open={!editingInPopup}>
        <summary hidden={!editingInPopup}><Highlighter size={15} />Đọc trên trang<ChevronDown size={14} /></summary>
        <ReadingPanel key={session.id} session={session} windowId={windowId} />
      </details>}
      {session && !settingsOpen && !editingInPopup && recent?.sessionId === session.id && recent.cards.length > 0 &&
        <details className="recent">
          <summary><History size={15} />Vừa lưu<span>{recent.cards[0].word}</span><ChevronDown size={14} /></summary>
          <ul>{recent.cards.map((card) => <li key={card.id}>
            <a href={cardUrl(origin, card.slug, card.language)} target="_blank" rel="noreferrer">
              <span>{card.word}</span><ArrowUpRight size={14} />
            </a>
          </li>)}</ul>
        </details>}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
