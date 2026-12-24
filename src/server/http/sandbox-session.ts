import { randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { LedgerGuardEngine } from "@/server/ledger/engine";

export const SANDBOX_COOKIE_NAME = "lg_sandbox_session";
const MAX_SANDBOX_SESSIONS = 100;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SandboxSessionHandle {
  sessionId: string;
  engine: LedgerGuardEngine;
  isNewCookie: boolean;
}

/**
 * LRU-bounded per-session sandbox engine registry.
 * Every browser visitor receives an isolated LedgerGuardEngine instance keyed by
 * an HttpOnly `lg_sandbox_session` cookie so resets, scenarios, and trace URLs
 * never leak across visitors.
 */
export class SandboxSessionStore {
  private readonly sessions = new Map<string, LedgerGuardEngine>();

  constructor(private readonly maxSessions = MAX_SANDBOX_SESSIONS) {}

  getOrCreate(incomingSessionId?: string | null): SandboxSessionHandle {
    const validIncoming =
      incomingSessionId && UUID_PATTERN.test(incomingSessionId)
        ? incomingSessionId
        : null;

    if (validIncoming) {
      const existing = this.sessions.get(validIncoming);
      if (existing) {
        // Refresh LRU order
        this.sessions.delete(validIncoming);
        this.sessions.set(validIncoming, existing);
        return {
          sessionId: validIncoming,
          engine: existing,
          isNewCookie: false,
        };
      }

      const fresh = new LedgerGuardEngine(true);
      this.insertWithEviction(validIncoming, fresh);
      return {
        sessionId: validIncoming,
        engine: fresh,
        isNewCookie: false,
      };
    }

    const sessionId = randomUUID();
    const fresh = new LedgerGuardEngine(true);
    this.insertWithEviction(sessionId, fresh);
    return {
      sessionId,
      engine: fresh,
      isNewCookie: true,
    };
  }

  private insertWithEviction(sessionId: string, engine: LedgerGuardEngine) {
    if (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey) {
        this.sessions.delete(oldestKey);
      }
    }
    this.sessions.set(sessionId, engine);
  }

  size(): number {
    return this.sessions.size;
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }
}

const SESSION_STORE_SYMBOL = Symbol.for("ledgerguard.sandbox.sessions.v2");

export function getSandboxSessionStore(): SandboxSessionStore {
  const g = globalThis as Record<symbol, SandboxSessionStore | undefined>;
  if (!g[SESSION_STORE_SYMBOL]) {
    g[SESSION_STORE_SYMBOL] = new SandboxSessionStore(MAX_SANDBOX_SESSIONS);
  }
  return g[SESSION_STORE_SYMBOL];
}

export function resolveSandboxSession(
  request: NextRequest
): SandboxSessionHandle {
  const cookieValue = request.cookies.get(SANDBOX_COOKIE_NAME)?.value;
  return getSandboxSessionStore().getOrCreate(cookieValue);
}

export function attachSandboxSessionCookie(
  response: NextResponse,
  session: SandboxSessionHandle
): NextResponse {
  if (session.isNewCookie) {
    response.cookies.set(SANDBOX_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return response;
}
