import type { Role } from "../../db/schema";

export interface Membership {
  role: Role;
  branchId: string | null;
}

/** Server-resolved identity. Built from D1 on every request; never from client claims. */
export interface Actor {
  userId: string;
  sessionId: string;
  emailVerified: boolean;
  profileStatus: "active" | "suspended" | "closed" | "missing";
  memberships: Membership[];
  /** True only when this exact session completed TOTP verification. */
  mfaAssured: boolean;
  twoFactorEnabled: boolean;
}

export const ADMIN_ROLES: readonly Role[] = ["super_admin", "admin"];
export const STAFF_ROLES: readonly Role[] = ["staff", "technician"];
export const VENDOR_ROLES: readonly Role[] = ["vendor_owner", "vendor_agent"];

export function hasRole(actor: Actor, roles: readonly Role[]): boolean {
  return actor.memberships.some((m) => roles.includes(m.role));
}
