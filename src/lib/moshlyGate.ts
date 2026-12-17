/**
 * MoshlyGate — a Moshly account is needed to use the app, free apps included.
 * Browser only, no dependencies. For apps with no server of their own: the
 * one-time `?token=` from moshly.io is redeemed in the browser
 * (POST /api/auth/sso/verify, which needs the app's origin in the hub's CORS list)
 * and the user is kept in localStorage. It is a sign-in gate, not access control
 * for secret data: anything shipped to the browser can be read without it.
 * Source of truth: emptytown/moshly-modules (modules/MoshlyGate). Copy, do not edit the copy.
 * Plain-JavaScript copy: moshlyGate.js; keep both in sync.
 */

export interface MoshlyGateUser {
  id: string;
  email?: string;
  name?: string;
  plan?: string;
}

export interface MoshlyGateOptions {
  /** The app's slug on moshly.io (APP_TIERS / moshly-apps.js). */
  app: string;
  /** Default https://moshly.io. */
  hubUrl?: string;
  /** How long a sign-in lasts on this device. Default 7 days. */
  sessionDays?: number;
  /** Let the app run without an account on these hosts. Default localhost and 127.0.0.1. */
  devHosts?: string[];
}

export type MoshlyGateResult =
  | { status: "ok"; user: MoshlyGateUser }
  | { status: "redirecting" }
  | { status: "error"; message: string };

interface Stored {
  user: MoshlyGateUser;
  expiresAt: number;
}

const REAUTH_MIN_INTERVAL_MS = 30_000;

export function createMoshlyGate(options: MoshlyGateOptions) {
  const app = options.app;
  const hubUrl = (options.hubUrl || "https://moshly.io").replace(/\/+$/, "");
  const hubOrigin = new URL(hubUrl).origin;
  const sessionMs = (options.sessionDays ?? 7) * 24 * 60 * 60 * 1000;
  const devHosts = options.devHosts ?? ["localhost", "127.0.0.1"];
  const key = `moshly-gate:${app}`;
  const reauthKey = `moshly-gate-reauth:${app}`;
  /** Where to sign in: the Moshly frame for this app (asks for a Moshly login first). */
  const signInUrl = `${hubUrl}/app?app=${encodeURIComponent(app)}`;

  let inShell = false;
  try {
    inShell = window.self !== window.top;
  } catch {
    inShell = true;
  }

  function read(): MoshlyGateUser | null {
    try {
      const s = JSON.parse(localStorage.getItem(key) || "null") as Stored | null;
      if (s?.user?.id && typeof s.expiresAt === "number" && s.expiresAt > Date.now()) return s.user;
    } catch {
      // storage blocked or bad JSON
    }
    return null;
  }

  function write(user: MoshlyGateUser) {
    try {
      localStorage.setItem(key, JSON.stringify({ user, expiresAt: Date.now() + sessionMs } satisfies Stored));
    } catch {
      // storage blocked: the gate asks again on the next visit
    }
  }

  function takeTokenFromUrl(): string | null {
    const url = new URL(window.location.href);
    const token = url.searchParams.get("token");
    if (!token) return null;
    url.searchParams.delete("token");
    window.history.replaceState(window.history.state, document.title, url.pathname + url.search + url.hash);
    return token;
  }

  async function redeem(token: string): Promise<MoshlyGateUser | string> {
    try {
      const res = await fetch(`${hubUrl}/api/auth/sso/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data.user?.id) return "This sign-in link has expired. Open the app from Moshly again.";
      // The hub says which app it issued the token for; refuse another app's token.
      if (data.app !== app) return "This sign-in was for another app. Open the app from Moshly again.";
      const u = data.user;
      return { id: String(u.id), email: u.email ?? undefined, name: u.name ?? undefined, plan: u.plan ?? undefined };
    } catch {
      return "Could not reach Moshly. Check your connection and try again.";
    }
  }

  /** Sends the user to Moshly to sign in. Never twice within 30 s, so a fault cannot loop. */
  function signIn(): boolean {
    try {
      const last = Number(sessionStorage.getItem(reauthKey) || 0);
      if (Date.now() - last < REAUTH_MIN_INTERVAL_MS) return false;
      sessionStorage.setItem(reauthKey, String(Date.now()));
    } catch {
      // storage blocked: still go once per page load
    }
    if (inShell) window.parent.postMessage({ type: "moshly:reauth" }, hubOrigin);
    else window.location.href = signInUrl;
    return true;
  }

  return {
    signInUrl,
    /** The signed-in user on this device, or null. */
    user: read,
    /**
     * Call before showing the app. "ok": go on. "redirecting": the page is
     * leaving for Moshly (or the frame is signing in again), show nothing.
     * "error": show the message with a link to signInUrl.
     */
    async ensure(): Promise<MoshlyGateResult> {
      const token = takeTokenFromUrl();
      if (token) {
        const result = await redeem(token);
        if (typeof result !== "string") {
          write(result);
          return { status: "ok", user: result };
        }
        return { status: "error", message: result };
      }
      const user = read();
      if (user) return { status: "ok", user };
      if (devHosts.includes(window.location.hostname)) return { status: "ok", user: { id: "local", name: "Local" } };
      return signIn()
        ? { status: "redirecting" }
        : { status: "error", message: "Sign in to Moshly to use this app." };
    },
    /**
     * Replaces the page with a short message and a "Sign in with Moshly" link,
     * for an "error" result. Plain DOM, so it works before the app's UI loads.
     */
    showBlocked(message: string) {
      const box = document.createElement("div");
      box.setAttribute("role", "alert");
      box.style.cssText =
        "min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;font:16px/1.4 system-ui,sans-serif;background:#111;color:#fff";
      const p = document.createElement("p");
      p.textContent = message;
      const a = document.createElement("a");
      a.href = signInUrl;
      a.textContent = "Sign in with Moshly";
      a.style.cssText = "padding:10px 18px;border:2px solid #fff;color:#fff;font-weight:700;text-decoration:none";
      if (inShell) {
        a.target = "_top";
        a.addEventListener("click", (e) => {
          e.preventDefault();
          window.parent.postMessage({ type: "moshly:reauth" }, hubOrigin);
        });
      }
      box.append(p, a);
      document.body.replaceChildren(box);
    },
    /** Forget the user on this device. */
    signOut() {
      try {
        localStorage.removeItem(key);
      } catch {
        // nothing stored
      }
    },
  };
}

export type MoshlyGate = ReturnType<typeof createMoshlyGate>;
