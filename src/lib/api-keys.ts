/**
 * Timing-sicherer Vergleich zweier Strings über SHA-256-Digests + Constant-Time-XOR.
 */
export async function constantTimeEquals(
  candidate: string,
  expected: string,
): Promise<boolean> {
  if (!candidate || !expected) {
    return false;
  }

  const encoder = new TextEncoder();
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);

  const a = new Uint8Array(candidateHash);
  const b = new Uint8Array(expectedHash);

  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Extrahiert einen Bearer-Token aus `Authorization: Bearer <token>`
 * oder optional aus dem Query-Parameter `?key=<token>`.
 */
export function extractBearerOrQueryToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  try {
    const url = new URL(request.url);
    const queryKey = url.searchParams.get("key")?.trim();
    if (queryKey) {
      return queryKey;
    }
  } catch {
    // Ungültige URL ignorieren
  }

  return null;
}

/**
 * Prüft einen API-Key aus dem Request gegen die angegebene Environment Variable.
 */
export async function verifyBearerApiKey(
  request: Request,
  envKeyName: string,
): Promise<boolean> {
  const expected = process.env[envKeyName]?.trim();
  if (!expected) {
    return false;
  }

  const candidate = extractBearerOrQueryToken(request);
  if (!candidate) {
    return false;
  }

  return constantTimeEquals(candidate, expected);
}
