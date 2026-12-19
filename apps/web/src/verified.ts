// Verified by GS1 (backlog 8.11): a link out, not a check (ADR 0007), with the GTIN or GLN already in the address, as
// the resolver's item page makes it (GS1 Digital Link Resolver Suite CE, web_server/src/landing.py, verified_url, and
// its Documentation/extensions/README.md: the template https://www.gs1.org/services/verified-by-gs1/results?{key}={value}).

/** The keys Verified by GS1 looks up, by AI, and the name its address gives each. */
const KEYS: Record<string, string> = { "01": "gtin", "414": "gln" };

/** The Verified by GS1 address of a GTIN (01) or GLN (414); null for any other AI or an empty value. */
export function verifiedByGs1(ai: string, value: string): string | null {
  const key = KEYS[ai];
  if (!key || !value) return null;
  return `https://www.gs1.org/services/verified-by-gs1/results?${key}=${encodeURIComponent(value)}`;
}
