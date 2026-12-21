"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Brand, Icon, ThemeToggle } from "./ui";
import { clearSession, loadWorkspace, resetSimulationStep, useWorkspace } from "@/lib/store";
import { errorMessage, unauthorizedEvent } from "@/lib/api-client";
import { logout } from "@/lib/auth-api";
import { Footer } from "./footer";

const navigation = [
  { href: "/dashboard", label: "Overview", icon: "grid" },
  { href: "/products", label: "Products", icon: "box" },
  { href: "/posts", label: "Promotional posts", icon: "file" },
  { href: "/market", label: "Competitor insights", icon: "compare" },
  { href: "/platforms", label: "Platform variants", icon: "copy" },
  { href: "/simulate", label: "Run simulation", icon: "spark" },
  { href: "/history", label: "Simulation history", icon: "history" },
  { href: "/compare", label: "Compare reports", icon: "compare" },
];
export function Workspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data: state, error, status, catalogReady } = useWorkspace();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const signOutPending = useRef(false);
  async function signOut() {
    if (signOutPending.current) return;
    signOutPending.current = true;
    setSigningOut(true);
    setSignOutError("");
    try {
      await logout();
      clearSession();
      router.replace("/login");
    } catch (error) {
      setSignOutError(errorMessage(error));
    } finally {
      signOutPending.current = false;
      setSigningOut(false);
    }
  }
  useEffect(() => {
    const expired = () => clearSession();
    const refresh = () => { if (document.visibilityState === "visible") void loadWorkspace(); };
    window.addEventListener(unauthorizedEvent, expired);
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 240000);
    void loadWorkspace();
    return () => {
      window.removeEventListener(unauthorizedEvent, expired);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (status === "unauthenticated") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);
  if (status === "loading" || status === "unauthenticated") return (
    <main className="workspace-content" id="main-content" role="status">
      {status === "loading" ? "Loading your workspace…" : "Opening sign in…"}
    </main>
  );
  if (status === "error") return (
    <main className="workspace-content" id="main-content">
      <h1>Your workspace could not be loaded</h1>
      <p role="alert">{error}</p>
      <button className="button primary" onClick={() => void loadWorkspace()}>Try again</button>
      <Link className="button secondary" href="/login">Back to sign in</Link>
    </main>
  );
  const active = navigation.find((n) => pathname.startsWith(n.href));
  return (
    <div className="workspace">
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button mobile-only"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="workspace-switch">
          <span className="workspace-avatar">
            {state.profile.name.trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <strong>{state.profile.name}</strong>
            {/* <small>Personal workspace</small> */}
          </div>
          <Icon name="chevron" size={14} />
        </div>
        <div className="nav-caption">Your workspace</div>
        <nav aria-label="Workspace navigation">
          {navigation.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setMenuOpen(false)}
              onNavigate={() => { if (n.href === "/simulate") resetSimulationStep(); }}
              className={`nav-item ${pathname.startsWith(n.href) ? "active" : ""}`}
              aria-current={pathname.startsWith(n.href) ? "page" : undefined}
            >
              <Icon name={n.icon} size={19} />
              {n.label}
              {n.href === "/history" && (
                <span className="nav-count">{state.reports.length}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link
            className={`nav-item ${pathname === "/settings" ? "active" : ""}`}
            href="/settings"
          >
            <Icon name="settings" size={19} />
            Settings
          </Link>
          <Link className="profile-link" href="/settings">
            <span className="profile-avatar">
              {state.profile.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span>
              <strong>{state.profile.name}</strong>
              <small>
                {state.signedIn ? "Signed in" : "Demo workspace"}
              </small>
            </span>
            <Icon name="chevron" size={14} />
          </Link>
        </div>
      </aside>
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <div className="workspace-main">
        <header className="topbar">
          <div className="row">
            <button
              className="icon-button mobile-only"
              aria-label="Open navigation"
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <span>
              {active?.label ||
                (pathname.startsWith("/reports")
                  ? "Simulation report"
                  : "Settings")}
            </span>
          </div>
          <div className="row">
            <ThemeToggle />
            <button type="button" className="button secondary small-button workspace-signout" disabled={signingOut} aria-busy={signingOut} onClick={() => void signOut()}>
              <Icon name="logout" size={17} />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </header>
        {signOutError && <div className="storage-warning" role="alert">
          <span>Could not sign out: {signOutError}</span>
          <button type="button" className="text-link" disabled={signingOut} onClick={() => void signOut()}>Try again</button>
        </div>}
        {error && (
          <div className="storage-warning" role="alert">
            {error}
            <button className="text-link" onClick={() => void loadWorkspace()}>Reload workspace</button>
          </div>
        )}
        <main className="workspace-content" id="main-content">
          {!catalogReady && pathname !== "/dashboard" ? <section aria-live="polite">
            <h1>{error ? "Your workspace details could not be loaded" : "Loading your products and posts…"}</h1>
            {error ? <button className="button primary" onClick={() => void loadWorkspace()}>Try again</button> : <p role="status">Your saved details will appear here shortly.</p>}
          </section> : children}
        </main>
        <Footer compact />
      </div>
    </div>
  );
}
