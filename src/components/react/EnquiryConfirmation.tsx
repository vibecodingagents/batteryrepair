import { useEffect, useState } from "react";

interface Confirmation {
  reference: string;
  kind: string;
  status: "received" | "in_progress" | "closed";
  urgent: boolean;
  eligible: boolean;
  receivedAt: number;
  maskedPhone: string;
}
export const PENDING_KEY = "br_last_enquiry";

declare global {
  interface Window {
    __brServerConfirmed?:
      ((name: "generate_lead", payload: { lead_kind: string }) => void) | undefined;
  }
}

const LEAD_KINDS = new Set(["repair", "quote", "fleet", "unserved"]);

/**
 * Reads the reference this tab just submitted (never from the URL, so it does
 * not reach analytics page URLs) and asks the server for an owner-only view.
 */
export default function EnquiryConfirmation() {
  const [state, setState] = useState<"loading" | "none" | Confirmation>("loading");
  useEffect(() => {
    let pending: { reference?: string; fresh?: boolean } = {};
    try {
      pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "{}") as typeof pending;
    } catch {
      pending = {};
    }
    if (!pending.reference) return setState("none");
    fetch(`/api/v1/leads/${encodeURIComponent(pending.reference)}`, { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) return setState("none");
        const data = (await r.json()) as Confirmation;
        setState(data);
        if (pending.fresh) {
          // Server-confirmed conversion, sent once per submission (doc 18).
          try {
            sessionStorage.setItem(
              PENDING_KEY,
              JSON.stringify({ reference: data.reference, fresh: false }),
            );
          } catch {
            /* storage unavailable */
          }
          if (LEAD_KINDS.has(data.kind))
            window.__brServerConfirmed?.("generate_lead", { lead_kind: data.kind });
        }
      })
      .catch(() => setState("none"));
  }, []);

  if (state === "loading") return <p role="status">Loading your request…</p>;
  if (state === "none")
    return (
      <p>
        If you've just sent a request, our team has it. Details are only shown in the browser that
        sent the request.
      </p>
    );
  return (
    <div className="space-y-4" data-testid="enquiry-confirmation">
      <p className="text-lg">
        Your reference: <strong data-testid="enquiry-reference">{state.reference}</strong>
      </p>
      {state.urgent && (
        <div role="alert" className="rounded border-l-4 border-danger bg-white p-4">
          <p className="font-semibold">You reported a possible battery hazard.</p>
          <p>
            Keep people away from the vehicle and do not charge, open or ride it. If there is fire
            or smoke, call 112. We'll treat your request as urgent.
          </p>
        </div>
      )}
      <dl className="grid gap-2 rounded bg-white p-4 sm:grid-cols-2">
        <dt className="font-medium">Status</dt>
        <dd>
          {state.status === "received"
            ? "Received — awaiting our call"
            : state.status === "in_progress"
              ? "In progress"
              : "Closed"}
        </dd>
        <dt className="font-medium">We'll contact</dt>
        <dd>{state.maskedPhone}</dd>
        <dt className="font-medium">Received</dt>
        <dd>{new Date(state.receivedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</dd>
      </dl>
      {state.kind === "unserved" && (
        <p>
          We may not yet offer this service at your location. We've recorded your request and will
          tell you honestly what we can do.
        </p>
      )}
      <p>
        We'll call during business hours (Mon–Sat, 9:30–18:30 IST). This request is not a booked
        appointment until we confirm it with you.
      </p>
    </div>
  );
}
