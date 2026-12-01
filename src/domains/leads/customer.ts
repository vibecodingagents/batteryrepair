import type { Actor } from "../identity/actor";

export interface CustomerEnquiry {
  reference: string;
  kind: string;
  status: "received" | "in_progress" | "closed";
  urgent: boolean;
  receivedAt: number;
}

const CUSTOMER_STATUS: Record<string, CustomerEnquiry["status"]> = {
  new: "received",
  won: "closed",
  lost: "closed",
  closed: "closed",
  duplicate: "closed",
  spam: "closed",
};

/**
 * The signed-in customer's own enquiries (doc 50 ownership). Internal status,
 * score, notes and staff details are never projected. Guest enquiries are not
 * linked here until the verified claim flow is released.
 */
export async function listCustomerEnquiries(
  db: D1Database,
  actor: Actor | null,
): Promise<CustomerEnquiry[]> {
  if (!actor || actor.profileStatus !== "active") return [];
  const { results } = await db
    .prepare(
      "SELECT reference, kind, status, urgent_safety, lead_received_at FROM leads WHERE customer_user_id = ? AND status <> 'spam' ORDER BY lead_received_at DESC LIMIT 100",
    )
    .bind(actor.userId)
    .all<{
      reference: string;
      kind: string;
      status: string;
      urgent_safety: number;
      lead_received_at: number;
    }>();
  return results.map((r) => ({
    reference: r.reference,
    kind: r.kind,
    status: CUSTOMER_STATUS[r.status] ?? "in_progress",
    urgent: r.urgent_safety === 1,
    receivedAt: r.lead_received_at,
  }));
}
