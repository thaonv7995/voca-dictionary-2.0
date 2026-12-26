import { parseManifest, type Manifest } from "@voca/core/data/schema";
import { api, ApiError } from "../lib/api";

const cacheBust = () => `v=${Date.now()}`;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * Loads the vocabulary manifest from the v2 backend (JWT). Shape: { version, cards: [...] }.
 * With `knownVersion`, the server answers `{ version, changed: false }` without the list when
 * nothing changed — that case resolves to null.
 */
async function fetchManifestOnce(knownVersion?: string | null): Promise<Manifest | null> {
  const since = knownVersion ? `ifChangedSince=${encodeURIComponent(knownVersion)}&` : "";
  const payload = await api<{
    version?: string;
    changed?: boolean;
    cards?: Array<Record<string, unknown>>;
  }>(`/api/cards?${since}${cacheBust()}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (knownVersion && payload.changed === false) return null;
  // v1's card schema uses .optional() (string | undefined) — nulls from the backend must be stripped.
  // It also requires a non-empty `file`; v2 dropped PNGs, so synthesize one from the slug.
  const rawCards = (Array.isArray(payload.cards) ? payload.cards : []).map((c) => {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(c)) {
      if (value !== null) clean[key] = value;
    }
    clean.file = (clean.file as string) || (clean.slug as string) || String(clean.word ?? "card");
    return clean;
  });
  const input = payload.version !== undefined ? { version: payload.version, cards: rawCards } : rawCards;
  return parseManifest(input);
}

export async function fetchManifest(): Promise<Manifest> {
  const manifest = await fetchManifestIfChanged(null);
  if (!manifest) throw new Error("Cannot load manifest");
  return manifest;
}

/** Like fetchManifest, but resolves to null when the server still holds `knownVersion`. */
export async function fetchManifestIfChanged(knownVersion: string | null): Promise<Manifest | null> {
  let lastError: unknown;
  for (const delay of [0, 120, 360]) {
    if (delay) await wait(delay);
    try {
      return await fetchManifestOnce(knownVersion);
    } catch (error) {
      lastError = error;
      // api() already refreshed once and cleared the session — the token will not get better
      // by trying again, and the auth gate is about to swap us out for the login screen.
      if (error instanceof ApiError && error.status === 401) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Cannot load manifest");
}

/** No printable PNG in v2 — cards render as structured faces. */
export function imagePath(_file: string): string {
  return "";
}
