import { env } from "cloudflare:test";
import { getAuth } from "../../src/lib/auth";
import { handleAuthRequest } from "../../src/lib/auth/gate";
import { FAKE_TURNSTILE_TOKEN } from "../../src/lib/security/turnstile";
import { parseServerConfig } from "../../src/lib/env";

export const ORIGIN = "http://localhost:4321";

export function testConfig() {
  return parseServerConfig(env as unknown as Record<string, unknown>);
}

export function testAuth() {
  return getAuth({ db: env.DB, config: testConfig() });
}

/** Minimal cookie jar + JSON client against the Better Auth handler in workerd. */
export class AuthClient {
  private cookies = new Map<string, string>();
  /** Each client looks like a distinct network origin for rate limiting. */
  readonly ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
  turnstileToken: string | null = FAKE_TURNSTILE_TOKEN;

  cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private store(res: Response) {
    for (const raw of res.headers.getSetCookie()) {
      const [pair, ...attrs] = raw.split(";");
      const eq = pair!.indexOf("=");
      const name = pair!.slice(0, eq).trim();
      const value = pair!.slice(eq + 1).trim();
      const expired = attrs.some((a) => /max-age=0/i.test(a)) || value === "";
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async post<T = Record<string, unknown>>(
    path: string,
    body: unknown,
  ): Promise<{ status: number; data: T; res: Response }> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      origin: ORIGIN,
      cookie: this.cookieHeader(),
      "cf-connecting-ip": this.ip,
    };
    if (this.turnstileToken) headers["x-turnstile-token"] = this.turnstileToken;
    const res = await handleAuthRequest(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
      { db: env.DB, config: testConfig() },
    );
    this.store(res);
    const text = await res.clone().text();
    return { status: res.status, data: (text ? JSON.parse(text) : {}) as T, res };
  }

  async get<T = Record<string, unknown>>(path: string): Promise<{ status: number; data: T }> {
    const res = await handleAuthRequest(
      new Request(`${ORIGIN}/api/auth${path}`, {
        headers: { origin: ORIGIN, cookie: this.cookieHeader(), "cf-connecting-ip": this.ip },
      }),
      { db: env.DB, config: testConfig() },
    );
    this.store(res);
    const text = await res.text();
    return { status: res.status, data: (text ? JSON.parse(text) : null) as T };
  }

  async session() {
    return testAuth().api.getSession({ headers: new Headers({ cookie: this.cookieHeader() }) });
  }
}
