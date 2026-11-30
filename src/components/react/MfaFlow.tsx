import { useState, type FormEvent } from "react";
import { authPost } from "./authApi";

interface Props {
  mode: "challenge" | "enroll" | "reauth" | "stepup" | "done";
  returnTo: string;
}

function CodeForm({ onDone, label }: { onDone: () => void; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    const res = await authPost("/two-factor/verify-totp", { code });
    if (res.ok) return onDone();
    setError("That code was not accepted. Check your authenticator and try again.");
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label htmlFor="code" className="block font-medium">
        {label}
      </label>
      <input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        className="w-40 rounded border border-black/30 px-3 py-2 text-lg tracking-widest"
      />
      <div aria-live="polite" className="min-h-6 text-danger">
        {error}
      </div>
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        Verify
      </button>
    </form>
  );
}

export default function MfaFlow({ mode, returnTo }: Props) {
  const [enrollment, setEnrollment] = useState<{ totpURI: string; backupCodes: string[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const go = () => window.location.assign(returnTo);

  if (mode === "done") {
    return (
      <p>
        This session is already verified.{" "}
        <a className="text-brand underline" href={returnTo}>
          Continue
        </a>
      </p>
    );
  }
  if (mode === "stepup") {
    return (
      <CodeForm onDone={go} label="Confirm the current 6-digit code from your authenticator app" />
    );
  }
  if (mode === "challenge") {
    return <CodeForm onDone={go} label="Enter the 6-digit code from your authenticator app" />;
  }
  if (mode === "reauth") {
    return (
      <div className="space-y-3">
        <p>
          This session was not verified with your authenticator. Sign out and sign in again to
          complete two-factor verification.
        </p>
        <button
          type="button"
          className="min-h-11 rounded bg-graphite px-4 py-2 text-white"
          onClick={async () => {
            await authPost("/sign-out", {});
            window.location.assign(`/login?returnTo=${encodeURIComponent(returnTo)}`);
          }}
        >
          Sign out and sign in again
        </button>
      </div>
    );
  }
  if (!enrollment) {
    return (
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const password = String(new FormData(e.currentTarget).get("password") ?? "");
          const res = await authPost<{ totpURI: string; backupCodes: string[] }>(
            "/two-factor/enable",
            { password },
          );
          if (res.ok && res.data) setEnrollment(res.data);
          else setError("Could not start enrollment. Check your password.");
        }}
      >
        <p>Your role requires an authenticator app. Confirm your password to begin.</p>
        <label htmlFor="password" className="block font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="w-full rounded border border-black/30 px-3 py-2"
        />
        <div aria-live="polite" className="min-h-6 text-danger">
          {error}
        </div>
        <button
          type="submit"
          className="min-h-11 rounded bg-brand px-4 py-2 font-semibold text-white"
        >
          Continue
        </button>
      </form>
    );
  }
  const secret = new URL(enrollment.totpURI).searchParams.get("secret") ?? "";
  return (
    <div className="space-y-4">
      <p>Add this key to your authenticator app (manual entry), then enter the current code.</p>
      <p className="break-all rounded bg-white p-3 font-mono" aria-label="Authenticator setup key">
        {secret}
      </p>
      <details>
        <summary>One-time backup codes (store securely)</summary>
        <ul className="mt-2 font-mono text-sm">
          {enrollment.backupCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
      <CodeForm onDone={go} label="6-digit code" />
    </div>
  );
}
