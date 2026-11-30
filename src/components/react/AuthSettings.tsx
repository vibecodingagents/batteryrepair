import { useEffect, useMemo, useState } from "react";
import { apiGet, apiWrite, authPost } from "./authApi";
import { Button, Status } from "./ui";

interface Method {
  key: string;
  label: string;
  purpose: string;
  group: string;
  desired: boolean;
  effective: boolean;
  locked: boolean;
  implemented: boolean;
  readiness: string;
  reason: string | null;
}
interface View {
  version: number;
  methods: Method[];
}
interface HistoryItem {
  version: number;
  reason: string;
  occurredAt: number;
  requestId: string | null;
  changes: { key: string; from: boolean | null; to: boolean }[];
}

const GROUPS = [
  "Customer login",
  "Account security and recovery",
  "Guest access",
  "Future OTP",
  "Required security",
];
const READINESS_TEXT: Record<string, string> = {
  ready: "Ready",
  ready_synthetic: "Ready (local synthetic adapter)",
  not_configured: "Not configured",
  needs_review: "Needs review",
  planned: "Planned",
  blocked_dependency: "Blocked by business gate",
  error: "Error",
};
const ERRORS: Record<string, string> = {
  stale_version:
    "Settings changed elsewhere. The latest values have been loaded; review and save again.",
  locked_key: "Required security controls cannot be changed.",
  not_implemented: "This method is planned and cannot be enabled yet.",
  last_customer_method: "At least one customer sign-in method must stay on.",
  would_strand_accounts:
    "Existing customers use this method as their only sign-in. Provide an alternate method first.",
  no_change: "No changes to save.",
  invalid_request: "Add a reason of at least 5 characters.",
};

export default function AuthSettings() {
  const [view, setView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [needMfa, setNeedMfa] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);

  async function load() {
    const res = await apiGet<View>("/api/v1/admin/settings/authentication");
    if (res.ok && res.data) {
      setView(res.data);
      setDraft({});
    } else setMsg({ tone: "error", text: "Could not load authentication settings." });
  }
  useEffect(() => {
    void load();
  }, []);

  const changes = useMemo(() => {
    if (!view) return {};
    return Object.fromEntries(
      Object.entries(draft).filter(
        ([k, v]) => view.methods.find((m) => m.key === k)?.desired !== v,
      ),
    );
  }, [draft, view]);
  const disabling = Object.entries(changes)
    .filter(([, v]) => !v)
    .map(([k]) => view?.methods.find((m) => m.key === k)?.label);

  async function save() {
    if (!view) return;
    setBusy(true);
    setMsg(null);
    const res = await apiWrite<View & { error?: { code?: string } }>(
      "/api/v1/admin/settings/authentication",
      "PATCH",
      { expectedVersion: view.version, changes, reason },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    setBusy(false);
    if (res.ok && res.data) {
      setView(res.data);
      setDraft({});
      setReason("");
      setMsg({
        tone: "success",
        text: `Saved. Policy version ${res.data.version}. Effective states below reflect provider readiness.`,
      });
      if (history) void loadHistory();
      return;
    }
    const codeErr = res.data?.error?.code ?? "";
    if (codeErr === "recent_mfa_required") {
      setNeedMfa(true);
      setMsg({ tone: "info", text: "Confirm your authenticator code to save security settings." });
      return;
    }
    if (codeErr === "stale_version") await load();
    setMsg({ tone: "error", text: ERRORS[codeErr] ?? "Settings were not saved." });
  }

  async function confirmMfa() {
    const res = await authPost("/two-factor/verify-totp", { code: code.replace(/\s/g, "") });
    setCode("");
    if (res.ok) {
      setNeedMfa(false);
      await save();
    } else setMsg({ tone: "error", text: "That code was not accepted." });
  }

  async function loadHistory() {
    const res = await apiGet<{ items: HistoryItem[] }>(
      "/api/v1/admin/settings/authentication/history",
    );
    setHistory(res.ok && res.data ? res.data.items : []);
  }

  if (!view) return <Status tone={msg?.tone ?? "info"}>{msg?.text ?? "Loading…"}</Status>;
  const dirty = Object.keys(changes).length > 0;

  return (
    <div className="space-y-6">
      {GROUPS.map((group) => (
        <section key={group} aria-labelledby={`g-${group}`} className="rounded bg-white p-4">
          <h2 id={`g-${group}`} className="text-lg font-semibold">
            {group}
          </h2>
          <ul className="mt-3 divide-y divide-black/10">
            {view.methods
              .filter((m) => m.group === group)
              .map((m) => {
                const value = draft[m.key] ?? m.desired;
                const canToggle = !m.locked && (m.implemented || value);
                return (
                  <li
                    key={m.key}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-medium">{m.label}</p>
                      <p className="text-sm">{m.purpose}</p>
                      <p className="text-sm">
                        Effective:{" "}
                        <strong>
                          {m.effective ? "Enabled" : m.desired ? "Blocked" : "Disabled"}
                        </strong>{" "}
                        · Readiness: {READINESS_TEXT[m.readiness] ?? m.readiness}
                        {m.reason && !m.effective ? ` · ${m.reason}` : ""}
                      </p>
                    </div>
                    {m.locked ? (
                      <span className="rounded border border-graphite px-2 py-1 text-sm font-semibold">
                        Required (locked on)
                      </span>
                    ) : (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          role="switch"
                          aria-checked={value}
                          checked={value}
                          disabled={!canToggle}
                          onChange={(e) => setDraft({ ...draft, [m.key]: e.target.checked })}
                          className="h-5 w-5 accent-brand"
                        />
                        <span className="text-sm">{value ? "On (desired)" : "Off"}</span>
                      </label>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}

      {dirty && (
        <section className="space-y-3 rounded bg-white p-4" aria-label="Save changes">
          {disabling.length > 0 && (
            <p role="alert" className="text-warning">
              Disabling {disabling.join(", ")} blocks new sign-ins with that method. Existing
              sessions stay valid until they expire or are revoked.
            </p>
          )}
          <label htmlFor="reason" className="block font-medium">
            Reason for change (recorded in history)
          </label>
          <textarea
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            className="w-full rounded border border-black/30 p-2"
            rows={2}
          />
          <div className="flex gap-3">
            <Button busy={busy} onClick={save} disabled={reason.trim().length < 5}>
              Save changes
            </Button>
            <Button className="bg-graphite" onClick={() => setDraft({})}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {needMfa && (
        <section className="space-y-2 rounded bg-white p-4" aria-label="Confirm authenticator">
          <label htmlFor="stepup" className="block font-medium">
            Authenticator code
          </label>
          <input
            id="stepup"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-40 rounded border border-black/30 px-3 py-2"
          />
          <Button onClick={confirmMfa}>Confirm and save</Button>
        </section>
      )}

      <Status tone={msg?.tone ?? "info"}>{msg?.text}</Status>

      <section aria-labelledby="hist-h">
        <h2 id="hist-h" className="text-lg font-semibold">
          Change history
        </h2>
        {history === null ? (
          <Button className="mt-2 bg-graphite" onClick={loadHistory}>
            View change history
          </Button>
        ) : history.length === 0 ? (
          <p>No changes recorded yet.</p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {history.map((h) => (
              <li key={h.version} className="rounded bg-white p-3">
                v{h.version} ·{" "}
                {new Date(h.occurredAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} ·{" "}
                {h.changes.map((c) => `${c.key}: ${c.from} → ${c.to}`).join(", ")} · “{h.reason}”
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
