import { useEffect, useState } from "react";
import { SERVER_KEY, SESSION_KEY, type Connection } from "../shared/messages";
import { DEFAULT_ORIGIN } from "../shared/server";
import { background } from "./client";

export function useSessionValue<T>(key: string | undefined): T | undefined {
  const [value, setValue] = useState<{ key: string; data: T | undefined }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    let changed = false;
    const listen = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "session" || !changes[key]) return;
      changed = true;
      setValue({ key, data: changes[key].newValue as T | undefined });
    };
    chrome.storage.onChanged.addListener(listen);
    void chrome.storage.session.get(key).then((items) => {
      if (live && !changed) setValue({ key, data: items[key] as T | undefined });
    }).catch(() => {});
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(listen);
    };
  }, [key]);
  return value && value.key === key ? value.data : undefined;
}

export function useConnection() {
  const [connection, setConnection] = useState<Connection>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    let sequence = 0;
    const sync = () => {
      const request = ++sequence;
      void background<Connection>({ kind: "connection" }).then(
        (value) => { if (live && request === sequence) setConnection(value); },
        () => { if (live && request === sequence) setConnection({ origin: DEFAULT_ORIGIN, session: null }); },
      );
    };
    const listen = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if ((area === "session" && changes[SESSION_KEY]) || (area === "local" && changes[SERVER_KEY])) sync();
    };
    chrome.storage.onChanged.addListener(listen);
    sync();
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(listen);
    };
  }, [attempt]);
  return { connection, retry: () => {
    setConnection(undefined);
    setAttempt(value => value + 1);
  } };
}

export function useWindowId(): number | undefined {
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    void chrome.windows.getCurrent().then((window) => setWindowId(window.id)).catch(() => {});
  }, []);
  return windowId;
}

export function useActiveTab(windowId: number | undefined): chrome.tabs.Tab | undefined {
  const [tab, setTab] = useState<chrome.tabs.Tab>();
  useEffect(() => {
    if (windowId === undefined) return;
    let live = true;
    let sequence = 0;
    const sync = () => {
      const request = ++sequence;
      void chrome.tabs.query({ active: true, windowId }).then(([current]) => {
        if (live && request === sequence) setTab(current);
      }).catch(() => {});
    };
    const onActivate = (event: chrome.tabs.TabActiveInfo) => {
      if (event.windowId === windowId) sync();
    };
    const onUpdate = (_tabId: number, changes: chrome.tabs.TabChangeInfo, updated: chrome.tabs.Tab) => {
      if (updated.active && updated.windowId === windowId && (changes.status || changes.url)) sync();
    };
    chrome.tabs.onActivated.addListener(onActivate);
    chrome.tabs.onUpdated.addListener(onUpdate);
    sync();
    return () => {
      live = false;
      chrome.tabs.onActivated.removeListener(onActivate);
      chrome.tabs.onUpdated.removeListener(onUpdate);
    };
  }, [windowId]);
  return tab;
}
