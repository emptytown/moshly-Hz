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
  /** The language of its few messages. Default English. */
  lang?: "en" | "pt" | "es";
}

export type MoshlyGateResult =
  | { status: "ok"; user: MoshlyGateUser }
  | { status: "redirecting" }
  | { status: "error"; message: string };

interface Stored {
  user: MoshlyGateUser;
  /** For the app's own endpoints on the hub, when it has them (`appToken` from sso/verify). */
  appToken?: string;
  expiresAt: number;
}

type SignedIn = Pick<Stored, "user" | "appToken"> & { peekEndsAt?: number };

const TEXTS = {
  en: {
    expired: "This sign-in link has expired. Open the app from Moshly again.",
    otherApp: "This sign-in was for another app. Open the app from Moshly again.",
    offline: "Could not reach Moshly. Check your connection and try again.",
    signedOut: "Sign in to Moshly to use this app.",
    signIn: "Sign in with Moshly",
  },
  pt: {
    expired: "Este link de entrada já expirou. Abre a tool outra vez a partir do Moshly.",
    otherApp: "Esta entrada era para outra tool. Abre a tool outra vez a partir do Moshly.",
    offline: "Não foi possível chegar ao Moshly. Verifica a ligação e tenta outra vez.",
    signedOut: "Inicia sessão no Moshly para usares esta tool.",
    signIn: "Iniciar sessão com o Moshly",
  },
  es: {
    expired: "Este enlace de acceso ha caducado. Abre la herramienta otra vez desde Moshly.",
    otherApp: "Este acceso era para otra herramienta. Abre la herramienta otra vez desde Moshly.",
    offline: "No se ha podido conectar con Moshly. Comprueba la conexión e inténtalo otra vez.",
    signedOut: "Inicia sesión en Moshly para usar esta herramienta.",
    signIn: "Iniciar sesión con Moshly",
  },
};

const REAUTH_MIN_INTERVAL_MS = 30_000;

export function createMoshlyGate(options: MoshlyGateOptions) {
  const t = TEXTS[options.lang ?? "en"];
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

  function readStored(): Stored | null {
    try {
      const s = JSON.parse(localStorage.getItem(key) || "null") as Stored | null;
      if (s?.user?.id && typeof s.expiresAt === "number" && s.expiresAt > Date.now()) return s;
    } catch {
      // storage blocked or bad JSON
    }
    return null;
  }

  const read = (): MoshlyGateUser | null => readStored()?.user ?? null;

  function write({ user, appToken, peekEndsAt }: SignedIn) {
    // Opened from the 24-hour Peek: the session ends with it.
    const expiresAt = Math.min(Date.now() + sessionMs, peekEndsAt ?? Infinity);
    try {
      localStorage.setItem(key, JSON.stringify({ user, appToken, expiresAt } satisfies Stored));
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

  async function redeem(token: string): Promise<SignedIn | string> {
    try {
      const res = await fetch(`${hubUrl}/api/auth/sso/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data.user?.id) return t.expired;
      // The hub says which app it issued the token for; refuse another app's token.
      if (data.app !== app) return t.otherApp;
      const u = data.user;
      return {
        user: { id: String(u.id), email: u.email ?? undefined, name: u.name ?? undefined, plan: u.plan ?? undefined },
        appToken: data.appToken ?? undefined,
        peekEndsAt: data.peekEndsAt ?? undefined,
      };
    } catch {
      return t.offline;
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
    /** Bearer token for this app's own endpoints on the hub, or null if it has none. Refused (401): signOut(), then ensure(). */
    appToken: (): string | null => readStored()?.appToken ?? null,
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
          return { status: "ok", user: result.user };
        }
        return { status: "error", message: result };
      }
      const user = read();
      if (user) return { status: "ok", user };
      if (devHosts.includes(window.location.hostname)) return { status: "ok", user: { id: "local", name: "Local" } };
      return signIn()
        ? { status: "redirecting" }
        : { status: "error", message: t.signedOut };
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
      a.textContent = t.signIn;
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
