/**
 * Auth message delivery adapter. Live providers (Resend/MSG91) are disabled
 * until configured and approved (docs 30, 31). The local adapter never logs
 * message bodies, links, codes or recipients; tests may capture messages in
 * memory within the same isolate.
 */
export interface AuthMessage {
  kind: "verify_email" | "reset_password" | "privileged_invite";
  to: string;
  url: string;
}

export interface AuthDeliveryAdapter {
  readonly name: string;
  send(message: AuthMessage): Promise<{ accepted: boolean }>;
}

const captured: AuthMessage[] = [];

export const localCaptureAdapter: AuthDeliveryAdapter = {
  name: "local-capture",
  async send(message) {
    captured.push(message);
    if (captured.length > 50) captured.shift();
    return { accepted: true };
  },
};

/** Test helper: drains messages captured by the local adapter in this isolate. */
export function drainCapturedAuthMessages(): AuthMessage[] {
  return captured.splice(0, captured.length);
}
