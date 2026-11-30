import { useEffect, useRef, useState } from "react";
import { trackPublicEvent } from "./track";

interface Option {
  slug: string;
  label: string;
  hint?: string;
  yearFrom?: number | null;
  yearTo?: number | null;
}
type Step =
  | { step: "category" | "brand" | "model"; options: Option[] }
  | { step: "variant"; options: Option[]; years: number[] }
  | {
      step: "result";
      vehicle: string;
      variantPath: string;
      products: { name: string; path: string; fitment: string; restrictions: string | null }[];
    }
  | { step: "not_found" };

const NEEDS = [
  { value: "repair", label: "Repair my battery" },
  { value: "replace", label: "Replace my battery" },
  { value: "parts", label: "Find spare parts" },
  { value: "diagnostics", label: "Battery health check" },
] as const;
const FITMENT_TEXT: Record<string, string> = {
  verified: "Fitment verified",
  pending: "Fitment verification required",
  unknown: "Fitment verification required",
};
const STEP_LABEL = {
  category: "Vehicle type",
  brand: "Brand",
  model: "Model",
  variant: "Variant",
} as const;

export default function BatteryFinder() {
  const [sel, setSel] = useState<{
    category?: string;
    brand?: string;
    model?: string;
    year?: string;
    variant?: string;
    need?: string;
  }>({});
  const [data, setData] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notSure, setNotSure] = useState(false);
  const started = useRef(false);
  const live = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    for (const k of ["category", "brand", "model", "variant"] as const)
      if (sel[k]) params.set(k, sel[k]!);
    setError(null);
    fetch(`/api/v1/catalogue/finder?${params}`, { signal: controller.signal })
      .then(async (r) => {
        const body = (await r.json()) as Step;
        setData(body);
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError")
          setError("We could not load the finder. Please try again.");
      });
    return () => controller.abort();
  }, [sel.category, sel.brand, sel.model, sel.variant]);

  useEffect(() => {
    live.current?.focus();
  }, [data?.step]);

  function choose(key: "category" | "brand" | "model" | "variant", value: string) {
    if (!started.current) {
      started.current = true;
      trackPublicEvent("finder_started", { page_group: "finder" });
    }
    trackPublicEvent("finder_step_completed", { step: key });
    const order = ["category", "brand", "model", "year", "variant", "need"] as const;
    const next = { ...sel, [key]: value };
    for (const k of order.slice(order.indexOf(key) + 1)) delete next[k];
    setSel(next);
    setNotSure(false);
  }

  function reset() {
    setSel({});
    setNotSure(false);
  }

  const crumbs = (["category", "brand", "model", "variant"] as const).filter((k) => sel[k]);

  return (
    <div className="space-y-4">
      {crumbs.length > 0 && (
        <p className="text-sm">
          Selected: {crumbs.map((k) => sel[k]).join(" › ")} ·{" "}
          <button type="button" className="underline" onClick={reset}>
            Start again
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div ref={live} tabIndex={-1} aria-live="polite" className="outline-none">
        {notSure ? (
          <div className="rounded bg-white p-4">
            <p className="font-semibold">That's fine — we'll verify it for you.</p>
            <p className="mt-1">
              Fitment depends on the exact variant and battery revision, so we never guess. Request
              an assessment and our team will confirm what fits. Please don't open the battery pack
              to look for labels.
            </p>
            <a
              className="mt-3 inline-block min-h-11 rounded bg-brand px-5 py-3 font-semibold text-white"
              href="/request-quote"
            >
              Request a fitment check
            </a>
          </div>
        ) : !data ? (
          <p>Loading…</p>
        ) : data.step === "not_found" ? (
          <p>
            That selection is no longer available.{" "}
            <button type="button" className="underline" onClick={reset}>
              Start again
            </button>
          </p>
        ) : data.step === "result" ? (
          sel.need ? (
            <Result data={data} need={sel.need} />
          ) : (
            <fieldset>
              <legend className="text-lg font-semibold">
                What do you need for your {data.vehicle}?
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {NEEDS.map((n) => (
                  <button
                    key={n.value}
                    type="button"
                    className="min-h-11 rounded border border-black/20 bg-white px-4 py-2 text-left"
                    onClick={() => {
                      trackPublicEvent("finder_completed", {
                        vehicle_category: sel.category!,
                        need: n.value,
                      });
                      setSel({ ...sel, need: n.value });
                    }}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )
        ) : (
          <StepChooser
            data={data}
            sel={sel}
            onChoose={choose}
            onYear={(y) => setSel({ ...sel, year: y })}
            onNotSure={() => setNotSure(true)}
            label={STEP_LABEL[data.step]}
          />
        )}
      </div>
    </div>
  );
}

function StepChooser(props: {
  data: Extract<Step, { options: Option[] }>;
  sel: Record<string, string | undefined>;
  label: string;
  onChoose: (k: "category" | "brand" | "model" | "variant", v: string) => void;
  onYear: (y: string) => void;
  onNotSure: () => void;
}) {
  const { data, sel } = props;
  if (data.options.length === 0) {
    return (
      <p>
        No {props.label.toLowerCase()} options are listed yet.{" "}
        <a className="underline" href="/request-quote">
          Ask us about your vehicle
        </a>
        .
      </p>
    );
  }
  let options = data.options;
  if (data.step === "variant" && sel.year) {
    const y = Number(sel.year);
    options = options.filter(
      (o) => o.yearFrom == null || (o.yearFrom <= y && (o.yearTo ?? 9999) >= y),
    );
  }
  return (
    <fieldset>
      <legend className="text-lg font-semibold">Choose {props.label.toLowerCase()}</legend>
      {data.step === "variant" && data.years.length > 0 && (
        <div className="mt-2">
          <label htmlFor="finder-year" className="block text-sm font-medium">
            Model year (optional)
          </label>
          <select
            id="finder-year"
            className="min-h-11 rounded border border-black/30 px-2"
            value={sel.year ?? ""}
            onChange={(e) => props.onYear(e.target.value)}
          >
            <option value="">Any year / not sure</option>
            {data.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.slug}
            type="button"
            className="min-h-11 rounded border border-black/20 bg-white px-4 py-2 text-left"
            onClick={() => props.onChoose(data.step as "category", o.slug)}
          >
            {o.label}
            {o.hint && <span className="block text-sm">{o.hint}</span>}
          </button>
        ))}
        <button
          type="button"
          className="min-h-11 rounded border border-dashed border-black/40 px-4 py-2 text-left"
          onClick={props.onNotSure}
        >
          Not sure / not listed
        </button>
      </div>
    </fieldset>
  );
}

function Result({ data, need }: { data: Extract<Step, { step: "result" }>; need: string }) {
  const showProducts = need === "replace" || need === "parts";
  return (
    <div className="space-y-3 rounded bg-white p-4">
      <p className="text-lg font-semibold">{data.vehicle}</p>
      <p>
        <a className="underline" href={data.variantPath}>
          Battery information for this vehicle
        </a>
      </p>
      {showProducts &&
        (data.products.length === 0 ? (
          <p>No linked products yet. We can check options for you.</p>
        ) : (
          <ul className="space-y-2">
            {data.products.map((p) => (
              <li key={p.path}>
                <a className="font-medium underline" href={p.path}>
                  {p.name}
                </a>{" "}
                — <span data-fitment={p.fitment}>{FITMENT_TEXT[p.fitment] ?? p.fitment}</span>
                {p.restrictions && <span className="block text-sm">{p.restrictions}</span>}
              </li>
            ))}
          </ul>
        ))}
      <p className="text-sm">A matching voltage or capacity alone never means a battery fits.</p>
      <a
        className="inline-block min-h-11 rounded bg-brand px-5 py-3 font-semibold text-white"
        href={need === "repair" || need === "diagnostics" ? "/book-repair" : "/request-quote"}
      >
        {need === "repair" || need === "diagnostics" ? "Book an assessment" : "Request a quote"}
      </a>
    </div>
  );
}
