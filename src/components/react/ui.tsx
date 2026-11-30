import type { ReactNode } from "react";

export function Field(props: {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  hint?: string;
}) {
  return (
    <div>
      <label htmlFor={props.id} className="block font-medium">
        {props.label}
      </label>
      <input
        id={props.id}
        name={props.id}
        type={props.type ?? "text"}
        autoComplete={props.autoComplete}
        required={props.required ?? true}
        minLength={props.minLength}
        maxLength={props.maxLength}
        aria-describedby={props.hint ? `${props.id}-hint` : undefined}
        className="mt-1 w-full rounded border border-black/30 px-3 py-2"
      />
      {props.hint && (
        <p id={`${props.id}-hint`} className="mt-1 text-sm">
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function Status({
  tone,
  children,
}: {
  tone: "error" | "success" | "info";
  children: ReactNode;
}) {
  if (!children) return <div aria-live="polite" className="min-h-6" />;
  const cls =
    tone === "error"
      ? "border-danger text-danger"
      : tone === "success"
        ? "border-brand"
        : "border-graphite";
  return (
    <div
      aria-live="polite"
      role={tone === "error" ? "alert" : "status"}
      className={`rounded border-l-4 bg-white p-3 ${cls}`}
    >
      {children}
    </div>
  );
}

export function Button({
  busy,
  children,
  ...rest
}: { busy?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      className={`min-h-11 rounded px-4 py-2 font-semibold text-white disabled:opacity-60 ${rest.className ?? "bg-brand"}`}
    >
      {children}
    </button>
  );
}
