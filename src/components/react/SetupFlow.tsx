import { useEffect, useState } from "react";
import { apiGet, apiWrite } from "./authApi";
import { Button, Status } from "./ui";

interface Pending {
  ownerGrant: boolean;
  invites: { id: string; role: string; expiresAt: number }[];
}

const REASONS: Record<string, string> = {
  mfa_enrollment_required: "Set up your authenticator app first.",
  recent_mfa_required: "Confirm a fresh authenticator code first (sign out and sign in again).",
  email_unverified: "Verify your email first.",
  no_matching_grant: "This invitation is no longer available.",
  already_initialized: "This environment already has an owner.",
};

export default function SetupFlow({ ready }: { ready: boolean }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await apiGet<Pending>("/api/v1/setup/pending");
    setPending(res.ok && res.data ? res.data : { ownerGrant: false, invites: [] });
  }
  useEffect(() => {
    void load();
  }, []);

  async function act(path: string) {
    setBusy(true);
    const res = await apiWrite<{ error?: { code?: string } }>(path, "POST", {});
    setBusy(false);
    if (res.ok) {
      setMsg({ tone: "success", text: "Access activated. Continue to your portal." });
      void load();
    } else {
      const code = res.data?.error?.code ?? "";
      setMsg({ tone: "error", text: REASONS[code] ?? "Could not complete this step." });
    }
  }

  if (!pending) return <p>Loading…</p>;
  const nothing = !pending.ownerGrant && pending.invites.length === 0;
  return (
    <div className="space-y-4">
      {nothing && <p>There are no pending invitations for your verified email address.</p>}
      {pending.ownerGrant && (
        <div className="rounded bg-white p-4">
          <p className="font-semibold">Business owner setup</p>
          <p className="text-sm">
            Activates the first security administrator for this environment. This can happen only
            once.
          </p>
          <Button
            className="mt-3 bg-brand"
            busy={busy}
            disabled={!ready}
            onClick={() => act("/api/v1/setup/owner")}
          >
            Activate owner access
          </Button>
        </div>
      )}
      {pending.invites.map((i) => (
        <div key={i.id} className="rounded bg-white p-4">
          <p className="font-semibold">Invitation: {i.role}</p>
          <p className="text-sm">
            Expires {new Date(i.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
          </p>
          <Button
            className="mt-3 bg-brand"
            busy={busy}
            disabled={!ready}
            onClick={() => act(`/api/v1/setup/invites/${i.id}/accept`)}
          >
            Accept invitation
          </Button>
        </div>
      ))}
      <Status tone={msg?.tone ?? "info"}>{msg?.text}</Status>
    </div>
  );
}
