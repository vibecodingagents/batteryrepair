import { useEffect, useState } from "react";
import { apiGet, apiWrite, authPost } from "./authApi";
import { Button, Status } from "./ui";

interface Channel {
  channel: string;
  desired: boolean;
  effective: boolean;
  reason: string | null;
  implemented: boolean;
  readiness: string;
}
interface View {
  revision: number;
  status: "Off" | "Active" | "Paused";
  desired: Record<string, boolean>;
  channels: Channel[];
  placements: {
    key: string;
    enabled: boolean;
    desktop: boolean;
    mobile: boolean;
    providerSlotId: string | null;
  }[];
}
interface HistoryItem {
  revision: number;
  action: string;
  reason: string;
  occurredAt: number;
  changes: { key: string; from: boolean; to: boolean }[];
}

const PREFS: { key: string; label: string }[] = [
  { key: "blog_ads", label: "Blog articles" },
  { key: "vehicle_info_ads", label: "Reviewed vehicle information articles" },
  { key: "battery_guide_ads", label: "Battery guides" },
  { key: "top_banner", label: "Intro banner slot" },
  { key: "in_article_ads", label: "In-article slot" },
  { key: "sidebar_banner", label: "Desktop sidebar slot" },
];
const DEFERRED = [
  { key: "auto_ads", label: "Auto ads" },
  { key: "mobile_anchor_ads", label: "Mobile anchor ads" },
  { key: "vignette_ads", label: "Vignette ads" },
];
const CHANNEL_LABEL: Record<string, string> = {
  adsense: "Google AdSense",
  sponsors: "Direct sponsor banners",
  affiliates: "Affiliate links",
  adsense_reporting: "AdSense reporting (read-only)",
};
const ERRORS: Record<string, string> = {
  stale_revision: "Settings changed elsewhere. Latest values loaded; review and save again.",
  protected_key: "Channels are switched on only through activation after readiness.",
  deferred_format: "This format is deferred and cannot be enabled.",
  no_change: "No changes to save.",
  channel_not_implemented: "This channel is planned and not implemented yet.",
};

export default function MonetizationSettings() {
  const [view, setView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [needMfa, setNeedMfa] = useState<null | (() => Promise<void>)>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);

  async function load() {
    const res = await apiGet<View>("/api/v1/admin/monetization/settings");
    if (res.ok && res.data) {
      setView(res.data);
      setDraft({});
    } else setMsg({ tone: "error", text: "Could not load monetization settings." });
  }
  useEffect(() => {
    void load();
  }, []);

  async function handle(
    res: { ok: boolean; data: (View & { error?: { code?: string } }) | null },
    retry: () => Promise<void>,
    success: string,
  ) {
    if (res.ok && res.data) {
      setView(res.data);
      setDraft({});
      setReason("");
      setMsg({ tone: "success", text: success });
      if (history) void loadHistory();
      return;
    }
    const c = res.data?.error?.code ?? "";
    if (c === "recent_mfa_required") {
      setNeedMfa(() => retry);
      setMsg({ tone: "info", text: "Confirm your authenticator code to continue." });
      return;
    }
    if (c === "stale_revision") await load();
    setMsg({ tone: "error", text: ERRORS[c] ?? "Not saved." });
  }

  async function save() {
    if (!view) return;
    setBusy(true);
    const changes = Object.fromEntries(
      Object.entries(draft).filter(([k, v]) => view.desired[k] !== v),
    );
    const res = await apiWrite<View & { error?: { code?: string } }>(
      "/api/v1/admin/monetization/settings",
      "PATCH",
      { expectedRevision: view.revision, changes, reason },
      { "Idempotency-Key": crypto.randomUUID() },
    );
    setBusy(false);
    await handle(res, save, "Preferences saved. Serving remains off until a channel is activated.");
  }

  async function pauseAll() {
    const why = window.prompt("Reason for pausing all public monetization:");
    if (!why || why.trim().length < 3) return;
    setBusy(true);
    const res = await apiWrite<View>("/api/v1/admin/monetization/pause", "POST", {
      scope: "all",
      reason: why.trim(),
    });
    setBusy(false);
    await handle(res, pauseAll, "All public monetization paused.");
  }

  async function resume() {
    if (!view) return;
    const why = window.prompt("Reason for resuming:");
    if (!why || why.trim().length < 5) return;
    const run = async () => {
      const res = await apiWrite<View & { error?: { code?: string } }>(
        "/api/v1/admin/monetization/resume",
        "POST",
        { expectedRevision: view.revision, reason: why.trim() },
      );
      await handle(
        res,
        run,
        "Global pause lifted. Channels remain off unless separately activated.",
      );
    };
    await run();
  }

  async function confirmMfa() {
    const res = await authPost("/two-factor/verify-totp", { code: code.replace(/\s/g, "") });
    setCode("");
    const retry = needMfa;
    if (res.ok && retry) {
      setNeedMfa(null);
      await retry();
    } else setMsg({ tone: "error", text: "That code was not accepted." });
  }

  async function loadHistory() {
    const res = await apiGet<{ items: HistoryItem[] }>("/api/v1/admin/monetization/history");
    setHistory(res.ok && res.data ? res.data.items : []);
  }

  if (!view) return <Status tone={msg?.tone ?? "info"}>{msg?.text ?? "Loading…"}</Status>;
  const dirty = Object.entries(draft).some(([k, v]) => view.desired[k] !== v);

  return (
    <div className="space-y-6">
      <section
        className="flex flex-wrap items-center justify-between gap-3 rounded bg-white p-4"
        aria-label="Global status"
      >
        <p>
          Public monetization: <strong data-testid="monetization-status">{view.status}</strong> ·
          revision {view.revision}
        </p>
        {view.desired.monetization_paused ? (
          <Button className="bg-graphite" busy={busy} onClick={resume}>
            Resume (requires authenticator)
          </Button>
        ) : (
          <Button className="bg-danger" busy={busy} onClick={pauseAll}>
            Pause all public monetization
          </Button>
        )}
      </section>

      <section className="rounded bg-white p-4" aria-labelledby="ch-h">
        <h2 id="ch-h" className="text-lg font-semibold">
          Channels
        </h2>
        <ul className="mt-2 divide-y divide-black/10">
          {view.channels.map((c) => (
            <li key={c.channel} className="py-3" data-channel={c.channel}>
              <p className="font-medium">{CHANNEL_LABEL[c.channel] ?? c.channel}</p>
              <p className="text-sm">
                Desired: {c.desired ? "On" : "Off"} · Effective:{" "}
                <strong>{c.effective ? "Active" : "Off"}</strong> · Readiness: {c.readiness}
                {c.reason ? ` · ${c.reason}` : ""}
              </p>
              {!c.implemented && (
                <p className="text-sm">
                  Planned — activation unavailable until the channel is implemented, reviewed and
                  approved.
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded bg-white p-4" aria-labelledby="pref-h">
        <h2 id="pref-h" className="text-lg font-semibold">
          Placement preferences
        </h2>
        <p className="text-sm">Preferences never authorize serving on their own.</p>
        <ul className="mt-2 space-y-2">
          {PREFS.map((p) => (
            <li key={p.key}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  role="switch"
                  checked={draft[p.key] ?? view.desired[p.key] ?? false}
                  aria-checked={draft[p.key] ?? view.desired[p.key] ?? false}
                  onChange={(e) => setDraft({ ...draft, [p.key]: e.target.checked })}
                  className="h-5 w-5 accent-brand"
                />
                {p.label}
              </label>
            </li>
          ))}
          {DEFERRED.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <input
                type="checkbox"
                role="switch"
                checked={false}
                aria-checked={false}
                disabled
                aria-label={`${p.label} (deferred)`}
                className="h-5 w-5"
              />
              {p.label} — deferred, separate review
            </li>
          ))}
        </ul>
        {dirty && (
          <div className="mt-4 space-y-2">
            <label htmlFor="reason" className="block font-medium">
              Reason for change
            </label>
            <textarea
              id="reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded border border-black/30 p-2"
            />
            <Button busy={busy} disabled={reason.trim().length < 5} onClick={save}>
              Save changes
            </Button>
          </div>
        )}
      </section>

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
          <Button onClick={confirmMfa}>Confirm</Button>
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
              <li key={h.revision} className="rounded bg-white p-3">
                r{h.revision} · {h.action} ·{" "}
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
