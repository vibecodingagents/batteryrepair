import { useEffect, useState, type FormEvent } from "react";
import { authGet, authPost } from "./authApi";
import { Button, Field, Status } from "./ui";

interface SessionRow {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent?: string | null;
}

export default function AccountSecurity({
  methods,
  mfaEnabled,
  currentSessionId,
}: {
  methods: string[];
  mfaEnabled: boolean;
  currentSessionId: string;
}) {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await authGet<SessionRow[]>("/list-sessions");
    setSessions(res.ok && res.data ? res.data : []);
  }
  useEffect(() => {
    void load();
  }, []);

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("newPassword") ?? "");
    if (newPassword !== String(f.get("confirm") ?? ""))
      return setMsg({ tone: "error", text: "New passwords do not match." });
    setBusy(true);
    const res = await authPost("/change-password", {
      currentPassword: String(f.get("currentPassword") ?? ""),
      newPassword,
      revokeOtherSessions: true,
    });
    setBusy(false);
    if (res.ok) {
      setMsg({ tone: "success", text: "Password changed. Your other sessions were signed out." });
      (e.target as HTMLFormElement).reset();
      void load();
    } else
      setMsg({
        tone: "error",
        text: "Password not changed. Check your current password; new passwords need 12+ characters.",
      });
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="methods-h">
        <h2 id="methods-h" className="text-xl font-semibold">
          Sign-in methods
        </h2>
        <ul className="mt-2 list-disc pl-6">
          {methods.map((m) => (
            <li key={m}>
              {m === "credential" ? "Email and password" : m === "google" ? "Google" : m}
            </li>
          ))}
          <li>Authenticator app: {mfaEnabled ? "enabled" : "not enabled"}</li>
        </ul>
      </section>

      <section aria-labelledby="sessions-h">
        <h2 id="sessions-h" className="text-xl font-semibold">
          Active sessions
        </h2>
        {sessions === null ? (
          <p>Loading…</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {sessions.map((s) => (
              <li key={s.id} className="rounded bg-white p-3 text-sm">
                {s.id === currentSessionId ? <strong>This device</strong> : "Other device"} — signed
                in {new Date(s.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            type="button"
            busy={busy}
            className="bg-graphite"
            onClick={async () => {
              setBusy(true);
              const res = await authPost("/revoke-other-sessions", {});
              setBusy(false);
              setMsg(
                res.ok
                  ? { tone: "success", text: "Signed out of all other devices." }
                  : { tone: "error", text: "Could not sign out other devices." },
              );
              void load();
            }}
          >
            Sign out other devices
          </Button>
          <Button
            type="button"
            className="bg-graphite"
            onClick={async () => {
              await authPost("/sign-out", {});
              window.location.assign("/login");
            }}
          >
            Sign out
          </Button>
        </div>
      </section>

      {methods.includes("credential") && (
        <section aria-labelledby="pw-h">
          <h2 id="pw-h" className="text-xl font-semibold">
            Change password
          </h2>
          <form onSubmit={changePassword} noValidate className="mt-2 max-w-sm space-y-4">
            <Field
              id="currentPassword"
              label="Current password"
              type="password"
              autoComplete="current-password"
            />
            <Field
              id="newPassword"
              label="New password"
              type="password"
              autoComplete="new-password"
              minLength={12}
            />
            <Field
              id="confirm"
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              minLength={12}
            />
            <Button busy={busy} type="submit">
              Change password
            </Button>
          </form>
        </section>
      )}
      <Status tone={msg?.tone ?? "info"}>{msg?.text}</Status>
    </div>
  );
}
