import { useState, type FormEvent } from "react";
import { authPost, type TurnstileMode } from "./authApi";
import { Button, Field, Status } from "./ui";

const NEUTRAL_REGISTER =
  "If this email can be registered, we have sent a verification link. Open it to activate your account, then sign in.";
const NEUTRAL_RESET =
  "If an account exists for this email, we have sent a password reset link. It expires in one hour.";
const NEUTRAL_RESEND = "If this email needs verification, a new link is on its way.";

function Unavailable() {
  return <Status tone="info">This form is temporarily unavailable. Please try again later.</Status>;
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  return { busy, setBusy, msg, setMsg };
}

function limitedOrError(status: number): string {
  if (status === 429) return "Too many attempts. Please wait and try again.";
  if (status === 403 || status === 503) return "This option is not available right now.";
  return "Something went wrong. Please check your details and try again.";
}

export function RegisterForm({ turnstile, next }: { turnstile: TurnstileMode; next: string }) {
  const s = useSubmit();
  if (turnstile.mode === "unavailable") return <Unavailable />;
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (s.busy) return;
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password") ?? "");
    if (password !== String(f.get("confirm") ?? "")) {
      s.setMsg({ tone: "error", text: "Passwords do not match." });
      return;
    }
    s.setBusy(true);
    s.setMsg(null);
    const res = await authPost(
      "/sign-up/email",
      {
        name: String(f.get("name") ?? "").trim(),
        email: String(f.get("email") ?? ""),
        password,
        callbackURL: `/verify?next=${encodeURIComponent(next)}`,
      },
      { turnstileToken: turnstile.mode === "synthetic" ? turnstile.token : null },
    );
    s.setBusy(false);
    // Neutral outcome for success and "already exists" (no account enumeration).
    if (res.ok || res.status === 422) s.setMsg({ tone: "success", text: NEUTRAL_REGISTER });
    else
      s.setMsg({
        tone: "error",
        text:
          res.status === 400
            ? "Check your details: passwords need at least 12 characters."
            : limitedOrError(res.status),
      });
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field id="name" label="Full name" autoComplete="name" maxLength={100} />
      <Field id="email" label="Email" type="email" autoComplete="email" />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        hint="At least 12 characters."
      />
      <Field
        id="confirm"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        minLength={12}
      />
      <Status tone={s.msg?.tone ?? "info"}>{s.msg?.text}</Status>
      <Button busy={s.busy} type="submit" className="w-full bg-brand">
        {s.busy ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

export function ResendVerificationForm({ turnstile }: { turnstile: TurnstileMode }) {
  const s = useSubmit();
  if (turnstile.mode === "unavailable") return <Unavailable />;
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (s.busy) return;
    s.setBusy(true);
    const email = String(new FormData(e.currentTarget).get("email") ?? "");
    const res = await authPost(
      "/send-verification-email",
      { email, callbackURL: "/verify" },
      { turnstileToken: turnstile.mode === "synthetic" ? turnstile.token : null },
    );
    s.setBusy(false);
    s.setMsg(
      res.ok || res.status === 400
        ? { tone: "success", text: NEUTRAL_RESEND }
        : { tone: "error", text: limitedOrError(res.status) },
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field id="email" label="Email" type="email" autoComplete="email" />
      <Status tone={s.msg?.tone ?? "info"}>{s.msg?.text}</Status>
      <Button busy={s.busy} type="submit">
        Send a new link
      </Button>
    </form>
  );
}

export function ForgotPasswordForm({ turnstile }: { turnstile: TurnstileMode }) {
  const s = useSubmit();
  if (turnstile.mode === "unavailable") return <Unavailable />;
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (s.busy) return;
    s.setBusy(true);
    const email = String(new FormData(e.currentTarget).get("email") ?? "");
    const res = await authPost(
      "/request-password-reset",
      { email, redirectTo: "/reset-password" },
      { turnstileToken: turnstile.mode === "synthetic" ? turnstile.token : null },
    );
    s.setBusy(false);
    s.setMsg(
      res.ok
        ? { tone: "success", text: NEUTRAL_RESET }
        : { tone: "error", text: limitedOrError(res.status) },
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field id="email" label="Email" type="email" autoComplete="email" />
      <Status tone={s.msg?.tone ?? "info"}>{s.msg?.text}</Status>
      <Button busy={s.busy} type="submit">
        Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const s = useSubmit();
  const [done, setDone] = useState(false);
  if (!token)
    return (
      <Status tone="error">This reset link is invalid or has expired. Request a new one.</Status>
    );
  if (done) {
    return (
      <Status tone="success">
        Your password has been changed and other sessions were signed out.{" "}
        <a className="text-brand underline" href="/login">
          Sign in
        </a>
      </Status>
    );
  }
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (s.busy) return;
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password") ?? "");
    if (newPassword !== String(f.get("confirm") ?? "")) {
      s.setMsg({ tone: "error", text: "Passwords do not match." });
      return;
    }
    s.setBusy(true);
    const res = await authPost("/reset-password", { newPassword, token });
    s.setBusy(false);
    if (res.ok) setDone(true);
    else
      s.setMsg({
        tone: "error",
        text:
          res.status === 400
            ? "This reset link is invalid or has expired, or the password is too short."
            : limitedOrError(res.status),
      });
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field
        id="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        hint="At least 12 characters."
      />
      <Field
        id="confirm"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        minLength={12}
      />
      <Status tone={s.msg?.tone ?? "info"}>{s.msg?.text}</Status>
      <Button busy={s.busy} type="submit">
        Change password
      </Button>
    </form>
  );
}

export function GoogleButton({ returnTo }: { returnTo: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button
        busy={busy}
        type="button"
        className="w-full bg-graphite"
        onClick={async () => {
          setBusy(true);
          const res = await authPost<{ url?: string }>("/sign-in/social", {
            provider: "google",
            callbackURL: returnTo,
            errorCallbackURL: "/login?error=google",
          });
          if (res.ok && res.data?.url && res.data.url.startsWith("https://accounts.google.com/")) {
            window.location.assign(res.data.url);
            return;
          }
          setBusy(false);
          setError("Google sign-in is not available right now.");
        }}
      >
        Continue with Google
      </Button>
      <Status tone="error">{error}</Status>
    </div>
  );
}
