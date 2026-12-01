import type { Actor } from "../identity/actor";
import { guestMay } from "../identity/guest";
import { maskPhone, REFERENCE_RE } from "./rules";

export interface LeadConfirmation {
  reference: string;
  kind: string;
  status: "received" | "in_progress" | "closed";
  urgent: boolean;
  eligible: boolean;
  receivedAt: number;
  maskedPhone: string;
}

const STATUS_LABEL: Record<string, LeadConfirmation["status"]> = {
  new: "received",
  needs_info: "in_progress",
  qualified: "in_progress",
  in_house: "in_progress",
  referral_pending: "in_progress",
  referred: "in_progress",
  won: "closed",
  lost: "closed",
  closed: "closed",
  duplicate: "closed",
  spam: "closed",
};

/**
 * Customer-facing confirmation. Visible only to the signed-in customer who
 * owns the lead or a guest session holding an exact view_confirmation grant.
 * Everyone else gets null (identical to "not found": no enumeration).
 * Internal status, score, notes, owner and consents are never projected.
 */
export async function loadConfirmation(
  db: D1Database,
  reference: string,
  who: { actor: Actor | null; guestToken: string | null | undefined },
  now = Date.now(),
): Promise<LeadConfirmation | null> {
  if (!REFERENCE_RE.test(reference)) return null;
  const row = await db
    .prepare(
      `SELECT l.id, l.reference, l.kind, l.status, l.urgent_safety, l.eligible_at_intake, l.lead_received_at, l.customer_user_id, c.phone_e164
         FROM leads l JOIN lead_contacts c ON c.lead_id = l.id WHERE l.reference = ?`,
    )
    .bind(reference)
    .first<{
      id: string;
      reference: string;
      kind: string;
      status: string;
      urgent_safety: number;
      eligible_at_intake: number;
      lead_received_at: number;
      customer_user_id: string | null;
      phone_e164: string;
    }>();
  if (!row) return null;
  const ownsAsCustomer =
    !!who.actor && row.customer_user_id !== null && row.customer_user_id === who.actor.userId;
  const ownsAsGuest =
    !ownsAsCustomer &&
    (await guestMay(
      db,
      who.guestToken,
      { resourceType: "lead", resourceId: row.id, action: "view_confirmation" },
      now,
    ));
  if (!ownsAsCustomer && !ownsAsGuest) return null;
  return {
    reference: row.reference,
    kind: row.kind,
    status: STATUS_LABEL[row.status] ?? "in_progress",
    urgent: row.urgent_safety === 1,
    eligible: row.eligible_at_intake === 1,
    receivedAt: row.lead_received_at,
    maskedPhone: maskPhone(row.phone_e164),
  };
}
