import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { trackPublicEvent } from "./track";
import { PENDING_KEY } from "./EnquiryConfirmation";

type Kind = "repair" | "quote" | "fleet";
interface Option {
  slug: string;
  label: string;
}
interface Loc {
  slug: string;
  name: string;
  cities: { slug: string; name: string; areas: { slug: string; name: string }[] }[];
}
interface Props {
  kind: Kind;
  categories: { slug: string; name: string }[];
  noticeVersion: string;
  turnstileToken: string | null;
  product?: { slug: string; name: string } | null;
}

const SYMPTOMS: Record<Kind, { value: string; label: string }[]> = {
  repair: [
    { value: "not_charging", label: "Not charging" },
    { value: "reduced_range", label: "Reduced range" },
    { value: "warning_light", label: "Warning light or error" },
    { value: "physical_damage", label: "Physical damage" },
    { value: "water_exposure", label: "Water exposure" },
    { value: "other", label: "Something else" },
  ],
  quote: [
    { value: "replacement_need", label: "Replacement battery" },
    { value: "parts_need", label: "Spare part" },
    { value: "other", label: "Something else" },
  ],
  fleet: [
    { value: "fleet_maintenance", label: "Fleet battery maintenance" },
    { value: "replacement_need", label: "Fleet battery replacement" },
    { value: "other", label: "Something else" },
  ],
};
const SAFETY = [
  { key: "heat", label: "The battery is unusually hot" },
  { key: "smoke", label: "Smoke, burning smell or hissing" },
  { key: "swelling", label: "Swollen or bulging pack" },
  { key: "water", label: "The vehicle was in water or flooding" },
  { key: "fire", label: "There has been a fire" },
] as const;
const STEPS = ["Vehicle", "Issue and safety", "Location", "Contact", "Review"] as const;
const FORM_TYPE: Record<Kind, "booking" | "quote" | "fleet"> = {
  repair: "booking",
  quote: "quote",
  fleet: "fleet",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-lg font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export default function EnquiryForm({
  kind,
  categories,
  noticeVersion,
  turnstileToken,
  product = null,
}: Props) {
  const idempotencyKey = useRef(crypto.randomUUID());
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [locations, setLocations] = useState<Loc[]>([]);
  const [brands, setBrands] = useState<Option[]>([]);
  const [models, setModels] = useState<Option[]>([]);
  const [variants, setVariants] = useState<Option[]>([]);
  const [f, setF] = useState({
    categorySlug: "",
    brandSlug: "",
    modelSlug: "",
    variantSlug: "",
    vehicleText: "",
    notSure: false,
    symptom: SYMPTOMS[kind][0]!.value,
    description: "",
    safety: { heat: false, smoke: false, swelling: false, water: false, fire: false },
    stateSlug: "",
    citySlug: "",
    areaSlug: "",
    pin: "",
    serviceMode: "workshop" as "workshop" | "pickup" | "unsure",
    preferredWindow: "this_week" as "asap" | "this_week" | "flexible",
    fleetSize: "",
    companyName: "",
    name: "",
    phone: "",
    email: "",
    noticeAccepted: false,
    marketingOptIn: false,
    referralInterest: false,
    website: "",
  });
  const urgent = Object.values(f.safety).some(Boolean);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    if (!started.current) {
      started.current = true;
      trackPublicEvent(kind === "quote" ? "quote_started" : "booking_started", {
        service_category: "general",
      });
    }
    setF((prev) => ({ ...prev, [k]: v }));
  };

  useEffect(() => {
    fetch("/api/v1/catalogue/locations")
      .then(async (r) => setLocations(((await r.json()) as { states: Loc[] }).states))
      .catch(() => setLocations([]));
  }, []);
  useEffect(() => heading.current?.focus(), [step]);

  async function loadOptions(params: Record<string, string>, setter: (o: Option[]) => void) {
    const res = await fetch(`/api/v1/catalogue/finder?${new URLSearchParams(params)}`);
    if (!res.ok) return setter([]);
    const body = (await res.json()) as { options?: Option[] };
    setter(body.options ?? []);
  }
  useEffect(() => {
    setBrands([]);
    setModels([]);
    setVariants([]);
    if (f.categorySlug) void loadOptions({ category: f.categorySlug }, setBrands);
  }, [f.categorySlug]);
  useEffect(() => {
    setModels([]);
    setVariants([]);
    if (f.brandSlug) void loadOptions({ category: f.categorySlug, brand: f.brandSlug }, setModels);
  }, [f.brandSlug]);
  useEffect(() => {
    setVariants([]);
    if (f.modelSlug)
      void loadOptions(
        { category: f.categorySlug, brand: f.brandSlug, model: f.modelSlug },
        setVariants,
      );
  }, [f.modelSlug]);

  const state = locations.find((s) => s.slug === f.stateSlug);
  const city = state?.cities.find((c) => c.slug === f.citySlug);
  const summary = useMemo(() => {
    const cat = categories.find((c) => c.slug === f.categorySlug)?.name ?? "Not specified";
    const vehicle = f.variantSlug
      ? `${brands.find((b) => b.slug === f.brandSlug)?.label ?? ""} ${models.find((m) => m.slug === f.modelSlug)?.label ?? ""} ${variants.find((v) => v.slug === f.variantSlug)?.label ?? ""}`.trim()
      : f.vehicleText || "Not sure";
    return { cat, vehicle };
  }, [f, categories, brands, models, variants]);

  function validate(s: number): Record<string, string> {
    const e: Record<string, string> = {};
    if (s === 0 && kind !== "quote" && !f.categorySlug) e.categorySlug = "Choose a vehicle type.";
    if (s === 0 && kind === "fleet" && f.fleetSize && !/^\d{1,6}$/.test(f.fleetSize))
      e.fleetSize = "Enter a number.";
    if (s === 2 && !f.stateSlug) e.stateSlug = "Choose a state.";
    if (s === 2 && f.pin && !/^\d{6}$/.test(f.pin)) e.pin = "PIN code has 6 digits.";
    if (s === 3) {
      if (f.name.trim().length < 2) e.name = "Enter your name.";
      if (!/^(?:\+?91|0)?[6-9]\d{9}$/.test(f.phone.replace(/[\s\-()]/g, "")))
        e.phone = "Enter a 10-digit Indian mobile number.";
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email))
        e.email = "Check the email address.";
      if (!f.noticeAccepted)
        e.noticeAccepted = "Please confirm you have read how we use your details.";
    }
    return e;
  }

  function next() {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) {
      trackPublicEvent("form_error", { form_type: FORM_TYPE[kind], error_code: "validation" });
      return;
    }
    trackPublicEvent("form_step_completed", { form_type: FORM_TYPE[kind], step: String(step + 1) });
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    const body = {
      kind,
      idempotencyKey: idempotencyKey.current,
      ...(f.categorySlug ? { categorySlug: f.categorySlug } : {}),
      ...(f.variantSlug && !f.notSure
        ? { brandSlug: f.brandSlug, modelSlug: f.modelSlug, variantSlug: f.variantSlug }
        : {}),
      ...(f.vehicleText && (f.notSure || !f.variantSlug) ? { vehicleText: f.vehicleText } : {}),
      ...(product ? { productSlug: product.slug } : {}),
      symptom: f.symptom,
      safety: f.safety,
      ...(f.description ? { description: f.description } : {}),
      stateSlug: f.stateSlug,
      ...(f.citySlug ? { citySlug: f.citySlug } : {}),
      ...(f.areaSlug ? { areaSlug: f.areaSlug } : {}),
      ...(f.pin ? { pin: f.pin } : {}),
      serviceMode: urgent && f.serviceMode === "pickup" ? "unsure" : f.serviceMode,
      preferredWindow: f.preferredWindow,
      ...(kind === "fleet" && f.fleetSize ? { fleetSize: Number(f.fleetSize) } : {}),
      ...(kind === "fleet" && f.companyName ? { companyName: f.companyName } : {}),
      name: f.name,
      phone: f.phone,
      email: f.email,
      noticeAccepted: true,
      noticeVersion,
      marketingOptIn: f.marketingOptIn,
      referralInterest: f.referralInterest,
      website: f.website,
    };
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (turnstileToken) headers["x-turnstile-token"] = turnstileToken;
    try {
      const res = await fetch("/api/v1/leads", {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        reference?: string;
        error?: string;
        fields?: Record<string, string>;
      };
      if (res.ok && data.reference) {
        try {
          sessionStorage.setItem(
            PENDING_KEY,
            JSON.stringify({ reference: data.reference, fresh: res.status === 201 }),
          );
        } catch {
          /* storage unavailable: confirmation page shows the generic message */
        }
        window.location.assign("/enquiry-received");
        return;
      }
      trackPublicEvent("form_error", {
        form_type: FORM_TYPE[kind],
        error_code: res.status === 429 ? "rate_limited" : "server_rejected",
      });
      setFormError(
        res.status === 403 && data.error === "sign_in_required"
          ? "Please sign in to send a request."
          : res.status === 429
            ? "Too many requests. Please wait a few minutes and try again."
            : res.status === 503
              ? "Requests are temporarily unavailable. Please try again later."
              : "Some details need attention. Please review the form.",
      );
      if (data.fields)
        setErrors(
          Object.fromEntries(Object.keys(data.fields).map((k) => [k, "Please check this value."])),
        );
    } catch {
      setFormError(
        "We could not send your request. Check your connection and try again — your details are kept.",
      );
    }
    setBusy(false);
  }

  const err = (k: string) =>
    errors[k] ? (
      <p id={`${k}-error`} className="mt-1 text-sm text-danger">
        {errors[k]}
      </p>
    ) : null;
  const input = "mt-1 min-h-11 w-full rounded border border-black/30 px-3";

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? "step" : undefined}
            className={`rounded px-2 py-1 ${i === step ? "bg-brand text-white" : "bg-white ring-1 ring-black/10"}`}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
        {STEPS[step]}
      </h2>
      {formError && (
        <p role="alert" className="rounded border-l-4 border-danger bg-white p-3">
          {formError}
        </p>
      )}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input
          id="website"
          tabIndex={-1}
          autoComplete="off"
          value={f.website}
          onChange={(e) => set("website", e.target.value)}
        />
      </div>

      {step === 0 && (
        <Section title="Your vehicle">
          {product && (
            <p className="rounded bg-white p-3">
              Product: <strong>{product.name}</strong>
            </p>
          )}
          {kind === "fleet" && (
            <>
              <label className="block font-medium" htmlFor="companyName">
                Company (optional)
              </label>
              <input
                id="companyName"
                className={input}
                maxLength={120}
                value={f.companyName}
                onChange={(e) => set("companyName", e.target.value)}
              />
              <label className="block font-medium" htmlFor="fleetSize">
                Number of vehicles (optional)
              </label>
              <input
                id="fleetSize"
                className={input}
                inputMode="numeric"
                value={f.fleetSize}
                aria-describedby={errors.fleetSize ? "fleetSize-error" : undefined}
                onChange={(e) => set("fleetSize", e.target.value)}
              />
              {err("fleetSize")}
            </>
          )}
          <label className="block font-medium" htmlFor="categorySlug">
            Vehicle type{kind === "quote" ? " (optional)" : ""}
          </label>
          <select
            id="categorySlug"
            className={input}
            value={f.categorySlug}
            aria-invalid={!!errors.categorySlug}
            aria-describedby={errors.categorySlug ? "categorySlug-error" : undefined}
            onChange={(e) => {
              set("categorySlug", e.target.value);
              set("brandSlug", "");
              set("modelSlug", "");
              set("variantSlug", "");
            }}
          >
            <option value="">Choose…</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          {err("categorySlug")}
          {f.categorySlug && !f.notSure && brands.length > 0 && (
            <>
              <label className="block font-medium" htmlFor="brandSlug">
                Brand
              </label>
              <select
                id="brandSlug"
                className={input}
                value={f.brandSlug}
                onChange={(e) => {
                  set("brandSlug", e.target.value);
                  set("modelSlug", "");
                  set("variantSlug", "");
                }}
              >
                <option value="">Choose…</option>
                {brands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.label}
                  </option>
                ))}
              </select>
            </>
          )}
          {f.brandSlug && !f.notSure && models.length > 0 && (
            <>
              <label className="block font-medium" htmlFor="modelSlug">
                Model
              </label>
              <select
                id="modelSlug"
                className={input}
                value={f.modelSlug}
                onChange={(e) => {
                  set("modelSlug", e.target.value);
                  set("variantSlug", "");
                }}
              >
                <option value="">Choose…</option>
                {models.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.label}
                  </option>
                ))}
              </select>
            </>
          )}
          {f.modelSlug && !f.notSure && variants.length > 0 && (
            <>
              <label className="block font-medium" htmlFor="variantSlug">
                Variant
              </label>
              <select
                id="variantSlug"
                className={input}
                value={f.variantSlug}
                onChange={(e) => set("variantSlug", e.target.value)}
              >
                <option value="">Choose…</option>
                {variants.map((v) => (
                  <option key={v.slug} value={v.slug}>
                    {v.label}
                  </option>
                ))}
              </select>
            </>
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={f.notSure}
              onChange={(e) => set("notSure", e.target.checked)}
              className="h-5 w-5"
            />
            My vehicle isn't listed or I'm not sure of the variant
          </label>
          {(f.notSure || (f.categorySlug && brands.length === 0)) && (
            <>
              <label className="block font-medium" htmlFor="vehicleText">
                Describe your vehicle (make, model, year if known)
              </label>
              <input
                id="vehicleText"
                className={input}
                maxLength={120}
                value={f.vehicleText}
                onChange={(e) => set("vehicleText", e.target.value)}
              />
              <p className="text-sm">Please don't open the battery pack to look for labels.</p>
            </>
          )}
        </Section>
      )}

      {step === 1 && (
        <Section title="What do you need?">
          <div role="radiogroup" aria-label="Issue" className="grid gap-2 sm:grid-cols-2">
            {SYMPTOMS[kind].map((s) => (
              <label
                key={s.value}
                className="flex min-h-11 items-center gap-2 rounded bg-white px-3 ring-1 ring-black/10"
              >
                <input
                  type="radio"
                  name="symptom"
                  value={s.value}
                  checked={f.symptom === s.value}
                  onChange={() => set("symptom", s.value)}
                />
                {s.label}
              </label>
            ))}
          </div>
          <p className="font-medium">Safety check — tick anything that applies</p>
          {SAFETY.map((s) => (
            <label key={s.key} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={f.safety[s.key]}
                onChange={(e) => set("safety", { ...f.safety, [s.key]: e.target.checked })}
              />
              {s.label}
            </label>
          ))}
          {urgent && (
            <div
              role="alert"
              className="rounded border-l-4 border-danger bg-white p-4"
              data-testid="urgent-warning"
            >
              <p className="font-semibold">Possible battery hazard</p>
              <p>
                Move people away from the vehicle. If there is fire, smoke or immediate danger, call
                emergency services (112). Do not charge, open, move or ride the vehicle. We will
                treat your request as urgent; pickup is not available for this request.
              </p>
            </div>
          )}
          <label className="block font-medium" htmlFor="description">
            Anything else we should know? (optional)
          </label>
          <textarea
            id="description"
            rows={3}
            maxLength={1000}
            className="w-full rounded border border-black/30 p-2"
            value={f.description}
            onChange={(e) => set("description", e.target.value)}
          />
          <p className="text-sm">
            Please don't include passwords, bank details or vehicle registration numbers.
          </p>
        </Section>
      )}

      {step === 2 && (
        <Section title="Where are you?">
          <label className="block font-medium" htmlFor="stateSlug">
            State
          </label>
          <select
            id="stateSlug"
            className={input}
            value={f.stateSlug}
            aria-invalid={!!errors.stateSlug}
            aria-describedby={errors.stateSlug ? "stateSlug-error" : undefined}
            onChange={(e) => {
              set("stateSlug", e.target.value);
              set("citySlug", "");
              set("areaSlug", "");
            }}
          >
            <option value="">Choose…</option>
            {locations.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
          {err("stateSlug")}
          {locations.length === 0 && (
            <p className="text-sm">
              No service locations are published yet, so online requests can't be sent right now.
            </p>
          )}
          {state && (
            <>
              <label className="block font-medium" htmlFor="citySlug">
                City
              </label>
              <select
                id="citySlug"
                className={input}
                value={f.citySlug}
                onChange={(e) => {
                  set("citySlug", e.target.value);
                  set("areaSlug", "");
                }}
              >
                <option value="">My city isn't listed</option>
                {state.cities.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {city && city.areas.length > 0 && (
            <>
              <label className="block font-medium" htmlFor="areaSlug">
                Area (optional)
              </label>
              <select
                id="areaSlug"
                className={input}
                value={f.areaSlug}
                onChange={(e) => set("areaSlug", e.target.value)}
              >
                <option value="">Other / not sure</option>
                {city.areas.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    {a.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <label className="block font-medium" htmlFor="pin">
            PIN code (optional)
          </label>
          <input
            id="pin"
            className={input}
            inputMode="numeric"
            maxLength={6}
            value={f.pin}
            aria-describedby={errors.pin ? "pin-error" : undefined}
            onChange={(e) => set("pin", e.target.value)}
          />
          {err("pin")}
          {kind !== "quote" && (
            <div role="radiogroup" aria-label="Service preference" className="space-y-1">
              <p className="font-medium">Service preference</p>
              {(["workshop", "pickup", "unsure"] as const).map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="serviceMode"
                    checked={f.serviceMode === m}
                    disabled={m === "pickup" && urgent}
                    onChange={() => set("serviceMode", m)}
                  />
                  {m === "workshop"
                    ? "Bring to a workshop"
                    : m === "pickup"
                      ? `Pickup${urgent ? " (not available for this request)" : ""}`
                      : "Not sure"}
                </label>
              ))}
            </div>
          )}
        </Section>
      )}

      {step === 3 && (
        <Section title="How can we reach you?">
          <label className="block font-medium" htmlFor="name">
            Name
          </label>
          <input
            id="name"
            className={input}
            autoComplete="name"
            maxLength={80}
            value={f.name}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "name-error" : undefined}
            onChange={(e) => set("name", e.target.value)}
          />
          {err("name")}
          <label className="block font-medium" htmlFor="phone">
            Mobile number
          </label>
          <input
            id="phone"
            className={input}
            autoComplete="tel"
            inputMode="tel"
            maxLength={20}
            placeholder="98765 43210"
            value={f.phone}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? "phone-error" : undefined}
            onChange={(e) => set("phone", e.target.value)}
          />
          {err("phone")}
          <label className="block font-medium" htmlFor="email">
            Email (optional)
          </label>
          <input
            id="email"
            className={input}
            autoComplete="email"
            type="email"
            maxLength={254}
            value={f.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            onChange={(e) => set("email", e.target.value)}
          />
          {err("email")}
          <label className="block font-medium" htmlFor="preferredWindow">
            When do you need help?
          </label>
          <select
            id="preferredWindow"
            className={input}
            value={f.preferredWindow}
            onChange={(e) => set("preferredWindow", e.target.value as typeof f.preferredWindow)}
          >
            <option value="asap">As soon as possible</option>
            <option value="this_week">This week</option>
            <option value="flexible">I'm flexible</option>
          </select>
          <div className="space-y-2 rounded bg-white p-3">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={f.noticeAccepted}
                aria-describedby={errors.noticeAccepted ? "noticeAccepted-error" : undefined}
                onChange={(e) => set("noticeAccepted", e.target.checked)}
              />
              <span>
                I agree that BatteryRepair.in may use these details to respond to this request. We
                do not share them with any other business without asking you first.
              </span>
            </label>
            {err("noticeAccepted")}
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={f.marketingOptIn}
                onChange={(e) => set("marketingOptIn", e.target.checked)}
              />
              <span>Send me occasional offers and tips (optional).</span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={f.referralInterest}
                onChange={(e) => set("referralInterest", e.target.checked)}
              />
              <span>
                If we can't help directly, I'm open to hearing about an approved partner. We'll ask
                for your permission again before sharing anything (optional).
              </span>
            </label>
          </div>
        </Section>
      )}

      {step === 4 && (
        <Section title="Check and send">
          <dl className="grid gap-2 rounded bg-white p-4 sm:grid-cols-2">
            <dt className="font-medium">Vehicle type</dt>
            <dd>{summary.cat}</dd>
            <dt className="font-medium">Vehicle</dt>
            <dd>{summary.vehicle}</dd>
            <dt className="font-medium">Issue</dt>
            <dd>{SYMPTOMS[kind].find((s) => s.value === f.symptom)?.label}</dd>
            <dt className="font-medium">Location</dt>
            <dd>{[city?.name, state?.name].filter(Boolean).join(", ") || "Not specified"}</dd>
            <dt className="font-medium">Contact</dt>
            <dd>
              {f.name} · {f.phone}
            </dd>
            {urgent && (
              <>
                <dt className="font-medium">Safety</dt>
                <dd className="text-danger">Urgent — possible hazard reported</dd>
              </>
            )}
          </dl>
          <p className="text-sm">
            Sending this request does not book an appointment. Our team will contact you to confirm.
          </p>
        </Section>
      )}

      <div className="flex gap-3">
        {step > 0 && (
          <button
            type="button"
            className="min-h-11 rounded border border-graphite px-4"
            onClick={() => setStep((s) => s - 1)}
          >
            Back
          </button>
        )}
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            className="min-h-11 rounded bg-brand px-5 font-semibold text-white"
            onClick={next}
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            className="min-h-11 rounded bg-brand px-5 font-semibold text-white disabled:opacity-60"
            disabled={busy}
            onClick={submit}
          >
            {busy ? "Sending…" : "Send request"}
          </button>
        )}
      </div>
    </div>
  );
}
