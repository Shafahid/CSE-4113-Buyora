"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { currentUser, type AuthUser } from "@/lib/auth-api";
import { ApiError, unauthorizedEvent } from "@/lib/api-client";
import { clearSession, setSession } from "@/lib/store";

type Session = { status: "checking" | "guest" | "member" | "error"; user?: AuthUser };
const SessionContext = createContext<{ session: Session; retry: () => void } | null>(null);

// Public pages only need the authenticated identity, not the private catalog.
// The server cookie and /me are authoritative; no signed-in flag is persisted here.
export function LandingSession({ children }: { children: ReactNode }) {
  const [session, updateSession] = useState<Session>({ status: "checking" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    async function verify() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      updateSession((previous) => previous.status === "error" ? { status: "checking" } : previous);
      try {
        const user = await currentUser(request.signal);
        if (!active || request.signal.aborted) return;
        setSession(user);
        updateSession({ status: "member", user });
      } catch (error) {
        if (!active || request.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          clearSession();
          updateSession({ status: "guest" });
        } else updateSession({ status: "error" });
      }
    }
    const refresh = () => { if (document.visibilityState === "visible") void verify(); };
    const expired = () => {
      controller?.abort();
      clearSession();
      updateSession({ status: "guest" });
    };
    void verify();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(unauthorizedEvent, expired);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(unauthorizedEvent, expired);
    };
  }, [attempt]);
  return <SessionContext.Provider value={{ session, retry: () => setAttempt((value) => value + 1) }}>{children}</SessionContext.Provider>;
}

export function PublicAccountLink({ className = "", memberLabel, showIcon = false }: { className?: string; memberLabel?: string; showIcon?: boolean }) {
  const context = useContext(SessionContext);
  if (!context) return null;
  const { session, retry } = context;
  const content = (label: string) => <>
    {showIcon && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 22v-2a8 8 0 0 1 16 0v2" /></svg>}
    <span className={showIcon ? "landing-account-label" : undefined}>{label}</span>
  </>;
  if (session.status === "checking") return <span className={className} role="status" aria-label="Checking account">{content("Checking account…")}</span>;
  if (session.status === "error") return <button type="button" className={`${className} public-session-retry`} onClick={retry} aria-label="Retry account check" title="Your session could not be checked. Try again.">{content("Retry account check")}</button>;
  if (session.status === "member" && session.user) return <Link className={className} href="/settings" aria-label={memberLabel || `Account settings for ${session.user.display_name}`} title={session.user.display_name}>{content(memberLabel || session.user.display_name)}</Link>;
  return <Link className={className} href="/login" aria-label="Sign in">{content("Sign in")}</Link>;
}

export function PublicGuestOnly({ children }: { children: ReactNode }) {
  const context = useContext(SessionContext);
  return context?.session.status === "guest" ? <>{children}</> : null;
}
