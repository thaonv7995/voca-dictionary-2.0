import { useCallback, useEffect, useRef, useState } from "react";
import { fetchManifest, fetchManifestIfChanged } from "../data/manifest";
import type { Manifest } from "@voca/core/data/schema";

export type ManifestState = {
  manifest: Manifest | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastLoadedAt: number | null;
};

export function useManifest() {
  const [state, setState] = useState<ManifestState>({
    manifest: null,
    loading: true,
    refreshing: false,
    error: null,
    lastLoadedAt: null,
  });
  const lastSignature = useRef<string | null>(null);

  const refresh = useCallback(async (mode: "initial" | "manual" | "background" = "manual") => {
    setState((current) => ({
      ...current,
      loading: mode === "initial" && !current.manifest,
      refreshing: mode !== "initial",
      error: null,
    }));

    try {
      const next = await fetchManifest();
      lastSignature.current = next.signature;
      setState({
        manifest: next,
        loading: false,
        refreshing: false,
        error: null,
        lastLoadedAt: Date.now(),
      });
      return next;
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        refreshing: false,
        error: error instanceof Error ? error.message : "Cannot load manifest",
      }));
      return null;
    }
  }, []);

  const refreshIfChanged = useCallback(async () => {
    // The signature of a server manifest is its version, so the server can answer "unchanged"
    // without sending the list again.
    const next = await fetchManifestIfChanged(lastSignature.current);
    if (next && next.signature !== lastSignature.current) {
      lastSignature.current = next.signature;
      setState({
        manifest: next,
        loading: false,
        refreshing: false,
        error: null,
        lastLoadedAt: Date.now(),
      });
    }
  }, []);

  useEffect(() => {
    refresh("initial");
  }, [refresh]);

  useEffect(() => {
    const onFocus = () => {
      refreshIfChanged().catch((error) => {
        setState((current) => ({
          ...current,
          error: error instanceof Error ? error.message : "Không thể làm mới danh sách từ vựng.",
        }));
      });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshIfChanged]);

  // A card whose content is still being generated turns "ready" within seconds — check sooner.
  const hasPendingCards = state.manifest?.cards.some((card) => card.generationStatus === "pending") ?? false;
  const pollMs = hasPendingCards ? 3000 : 15000;

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshIfChanged().catch(() => undefined);
      }
    }, pollMs);
    return () => window.clearInterval(id);
  }, [refreshIfChanged, pollMs]);

  return {
    ...state,
    cards: state.manifest?.cards || [],
    refresh,
  };
}
