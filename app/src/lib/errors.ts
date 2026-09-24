// Error classification for boundaries. A failed lazy chunk usually means the app was redeployed while open.
const CHUNK_PATTERNS = [/Failed to fetch dynamically imported module/i, /error loading dynamically imported module/i, /Importing a module script failed/i, /Loading chunk [\w-]+ failed/i];

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || CHUNK_PATTERNS.some((re) => re.test(error.message));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
