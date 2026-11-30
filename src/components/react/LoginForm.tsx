import { useState, type FormEvent } from "react";
import { authPost } from "./authApi";

interface Props {
  returnTo: string;
}

export default function LoginForm({ returnTo }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const res = await authPost<{ twoFactorRedirect?: boolean }>("/sign-in/email", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (res.ok && res.data?.twoFactorRedirect) {
      window.location.assign(`/mfa?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    if (res.ok) {
      window.location.assign(returnTo);
      return;
    }
    if (
      res.status === 403 &&
      (res.data as { code?: string } | null)?.code === "EMAIL_NOT_VERIFIED"
    ) {
      setError(
        "Please verify your email first. Check your inbox, or request a new link on the verification page.",
      );
      setBusy(false);
      return;
    }
    // Generic message: never reveal whether the account exists (anti-enumeration).
    setError(
      res.status === 429
        ? "Too many attempts. Please wait and try again."
        : "Sign-in failed. Check your details and try again.",
    );
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor="email" className="block font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="mt-1 w-full rounded border border-black/30 px-3 py-2"
        />
      </div>
      <div>
        <label htmlFor="password" className="block font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={12}
          className="mt-1 w-full rounded border border-black/30 px-3 py-2"
        />
      </div>
      <div aria-live="polite" className="min-h-6 text-danger">
        {error}
      </div>
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 w-full rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
