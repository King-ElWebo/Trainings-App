import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "fit_session";
export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30; // 30 Tage

function getAuthSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET ist nicht konfiguriert oder zu kurz (mind. 32 Zeichen empfohlen).",
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Timing-sicherer Passwortvergleich über SHA-256-Digests + Constant-Time-XOR.
 * Funktioniert sowohl in Edge Runtime als auch in Node.js ohne Längen-Leak.
 */
export async function verifyAppPassword(candidate: string): Promise<boolean> {
  const expected = process.env.APP_PASSWORD;
  if (!expected || !candidate) {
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

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

export async function signSessionToken(): Promise<string> {
  const key = getAuthSecretKey();
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const key = getAuthSecretKey();
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieConfig(token: string) {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}
