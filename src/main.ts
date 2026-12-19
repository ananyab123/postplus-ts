import "./style.css";
import "./restore";
import {
  CAPS,
  LIFETIME_CAP,
  fixedPayment,
  planFunding,
  simulateFixed,
  simulateRap,
  tieredTermYears,
  type FundingInput,
  type IncomePath,
  type ProgramType,
} from "./calc";

/** Set to a payment or signup link to show the early-access button. Leave empty to hide it. */
const EARLY_ACCESS_URL = "";

/* ----------------------------- form definition ----------------------------- */

type Kind = "money" | "pct" | "int";
interface NumField { id: string; label: string; hint?: string; kind: Kind; min: number; max: number; def: number }
interface SelField { id: string; label: string; hint?: string; options: [string, string][]; def: string }
type AnyField = ({ type: "num" } & NumField) | ({ type: "sel" } & SelField);
interface Group { title: string; intro?: string; fields: AnyField[] }

const n = (f: NumField): AnyField => ({ type: "num", ...f });
const s = (f: SelField): AnyField => ({ type: "sel", ...f });

const GROUPS: Group[] = [
  {
    title: "Your program",
    fields: [
      s({ id: "prog", label: "Program type", def: "prof", options: [["prof", "Medicine, dentistry, pharmacy or law"], ["grad", "Another graduate program"]] }),
      n({ id: "years", label: "Years in the program", kind: "int", min: 1, max: 8, def: 4 }),
      n({ id: "coa", label: "Cost for the first year", hint: "Tuition, fees, housing, food and insurance. Use your school's published cost of attendance.", kind: "money", min: 0, max: 1_000_000, def: 95_000 }),
      n({ id: "infl", label: "Expected yearly cost increase", kind: "pct", min: 0, max: 15, def: 3 }),
    ],
  },
  {
    title: "Money you bring each year",
    fields: [
      n({ id: "grants", label: "Scholarships and grants", kind: "money", min: 0, max: 1_000_000, def: 15_000 }),
      n({ id: "family", label: "Family help", kind: "money", min: 0, max: 1_000_000, def: 20_000 }),
      n({ id: "savings", label: "Your savings or earnings", kind: "money", min: 0, max: 1_000_000, def: 0 }),
      n({ id: "prior", label: "Federal loans you already owe", hint: "Undergraduate federal loans count toward the $257,500 lifetime limit.", kind: "money", min: 0, max: 1_000_000, def: 0 }),
    ],
  },
  {
    title: "Loan assumptions",
    intro: "A good guess is fine here. You can change it later.",
    fields: [
      n({ id: "fedRate", label: "Federal interest rate", hint: "8.07% is the 2026-27 rate for graduate unsubsidized loans.", kind: "pct", min: 0, max: 25, def: 8.07 }),
      s({ id: "fedTerm", label: "Federal repayment term", hint: "Automatic follows the Tiered Standard rule for your balance.", def: "auto", options: [["auto", "Automatic (Tiered Standard)"], ["10", "10 years"], ["15", "15 years"], ["20", "20 years"], ["25", "25 years"]] }),
      n({ id: "privRate", label: "Private loan interest rate", hint: "A guess until you have a lender quote. Rates vary a lot.", kind: "pct", min: 0, max: 25, def: 9 }),
      n({ id: "privTerm", label: "Private loan term, in years", kind: "int", min: 1, max: 30, def: 15 }),
      n({ id: "months", label: "Months after graduating before payments start", hint: "Interest keeps building until then.", kind: "int", min: 0, max: 120, def: 6 }),
    ],
  },
  {
    title: "Your income after you graduate",
    intro: "Used only for the repayment comparison. Use before-tax yearly income.",
    fields: [
      n({ id: "sal1", label: "Starting yearly income", hint: "For doctors this is a residency salary.", kind: "money", min: 0, max: 5_000_000, def: 70_000 }),
      n({ id: "sal1Years", label: "Years at the starting income", kind: "int", min: 0, max: 10, def: 4 }),
      n({ id: "sal2", label: "Yearly income after that", kind: "money", min: 0, max: 5_000_000, def: 250_000 }),
      n({ id: "raise", label: "Yearly raise", kind: "pct", min: 0, max: 10, def: 3 }),
      n({ id: "deps", label: "Dependents on your tax return", kind: "int", min: 0, max: 10, def: 0 }),
    ],
  },
];

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error("Missing element " + id);
  return el as T;
};

function buildForm(): void {
  const form = $("inputs");
  for (const g of GROUPS) {
    const fs = document.createElement("fieldset");
    const lg = document.createElement("legend");
    lg.textContent = g.title;
    fs.appendChild(lg);
    if (g.intro) {
      const p = document.createElement("p");
      p.className = "fgroup-intro";
      p.textContent = g.intro;
      fs.appendChild(p);
    }
    for (const f of g.fields) fs.appendChild(fieldEl(f));
    form.appendChild(fs);
  }
  form.addEventListener("submit", (e) => e.preventDefault());
}

function fieldEl(f: AnyField): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const describedBy = [f.hint ? `h-${f.id}` : "", `e-${f.id}`].filter(Boolean).join(" ");
  const label = `<label for="${f.id}">${f.label}</label>`;
  let control = "";
  if (f.type === "sel") {
    control = `<select id="${f.id}" aria-describedby="${describedBy}">${f.options
      .map(([v, t]) => `<option value="${v}"${v === f.def ? " selected" : ""}>${t}</option>`)
      .join("")}</select>`;
  } else {
    const prefix = f.kind === "money" ? "$" : "";
    const suffix = f.kind === "pct" ? "%" : "";
    const mode = f.kind === "pct" ? "decimal" : "numeric";
    control = `<div class="control" id="c-${f.id}">${prefix ? `<span class="aff" aria-hidden="true">${prefix}</span>` : ""}<input id="${f.id}" type="text" inputmode="${mode}" autocomplete="off" value="${fmtInput(f.def, f.kind)}" aria-describedby="${describedBy}" aria-invalid="false">${suffix ? `<span class="aff" aria-hidden="true">${suffix}</span>` : ""}</div>`;
  }
  wrap.innerHTML = `${label}${control}${f.hint ? `<p class="hint" id="h-${f.id}">${f.hint}</p>` : ""}<p class="error" id="e-${f.id}" hidden></p>`;
  return wrap;
}

/* --------------------------------- helpers --------------------------------- */

const money = (v: number): string => "$" + Math.round(v).toLocaleString("en-US");
const fmtInput = (v: number, kind: Kind): string =>
  kind === "money" ? Math.round(v).toLocaleString("en-US") : String(v);
function span(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} month${m === 1 ? "" : "s"}`;
  return m === 0 ? `${y} years` : `${y} years ${m} months`;
}
const kShort = (v: number): string => (v <= 0 ? "$0" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : `$${Math.round(v / 1000)}K`);

const ALL_NUM = GROUPS.flatMap((g) => g.fields).filter((f): f is { type: "num" } & NumField => f.type === "num");

function readNum(id: string): number {
  const f = ALL_NUM.find((x) => x.id === id);
  if (!f) throw new Error("Unknown field " + id);
  const input = $<HTMLInputElement>(id);
  const err = $(`e-${id}`);
  const box = $(`c-${id}`);
  const raw = input.value.replace(/[$,%\s,]/g, "");
  let v = raw === "" ? NaN : Number(raw);
  let msg = "";
  if (raw === "") {
    v = f.min;
    if (f.min > 0) msg = `Enter a number. Using ${f.min} for now.`;
  } else if (!Number.isFinite(v)) {
    v = f.def;
    msg = `That is not a number. Using ${fmtInput(f.def, f.kind)} for now.`;
  } else if (v < f.min || v > f.max) {
    const clamped = Math.min(f.max, Math.max(f.min, v));
    msg = `Use a number from ${fmtInput(f.min, f.kind)} to ${fmtInput(f.max, f.kind)}. Using ${fmtInput(clamped, f.kind)} for now.`;
    v = clamped;
  }
  if (f.kind === "int") v = Math.round(v);
  err.textContent = msg;
  err.hidden = msg === "";
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  box.dataset.invalid = msg ? "true" : "false";
  return v;
}

interface Params extends FundingInput {
  fedTerm: "auto" | number;
  privTerm: number;
  income: IncomePath;
  deps: number;
}

function readParams(): Params {
  const program: ProgramType = $<HTMLSelectElement>("prog").value === "grad" ? "grad" : "prof";
  const ft = $<HTMLSelectElement>("fedTerm").value;
  return {
    program,
    years: readNum("years"),
    costFirstYear: readNum("coa"),
    costIncreasePct: readNum("infl"),
    grants: readNum("grants"),
    family: readNum("family"),
    savings: readNum("savings"),
    priorFederal: readNum("prior"),
    fedRatePct: readNum("fedRate"),
    privRatePct: readNum("privRate"),
    monthsBeforePayments: readNum("months"),
    fedTerm: ft === "auto" ? "auto" : Number(ft),
    privTerm: readNum("privTerm"),
    deps: readNum("deps"),
    income: {
      startSalary: readNum("sal1"),
      startYears: readNum("sal1Years"),
      laterSalary: readNum("sal2"),
      raisePct: readNum("raise"),
    },
  };
}

/* --------------------------------- render ---------------------------------- */

let summaryText = "";
let liveTimer = 0;

function render(): void {
  const p = readParams();
  const r = planFunding(p);
  const caps = CAPS[p.program];
  document.getElementById("h-prog")?.remove();
  const progHint = document.createElement("p");
  progHint.className = "hint";
  progHint.id = "h-prog";
  progHint.textContent = `Federal limit: ${money(caps.annual)} a year and ${money(caps.aggregate)} in total. Across all your federal loans: ${money(LIFETIME_CAP)}.`;
  $("prog").parentElement?.insertBefore(progHint, $("e-prog"));
  $("prog").setAttribute("aria-describedby", "h-prog e-prog");

  /* summary */
  const gapEl = $("gap-num");
  gapEl.textContent = money(r.totalGap);
  gapEl.className = "big " + (r.totalGap < 1 ? "ok" : "warn");
  const firstGap = r.rows.find((x) => x.gap > 0.5);
  $("gap-text").textContent =
    r.totalGap < 1
      ? `Federal loans and the money you bring cover the whole ${money(r.totalCost)} bill. You would borrow ${money(r.totalFederal)} from the federal government.`
      : `Federal loans would cover ${money(r.totalFederal)} of your ${money(r.totalCost)} total cost. About ${money(r.totalGap)} is left that neither you nor federal loans cover. It first shows up in year ${firstGap?.year ?? 1}. To close it you would need private loans, more family help, or more scholarships.`;
  const pc = (v: number) => (r.totalCost > 0 ? (v / r.totalCost) * 100 : 0);
  $("comp").innerHTML = `<span class="seg-own" style="width:${pc(r.totalOwn)}%"></span><span class="seg-fed" style="width:${pc(r.totalFederal)}%"></span><span class="seg-gap" style="width:${pc(r.totalGap)}%"></span>`;
  $("comp").setAttribute("aria-label", `Share of the total cost: you bring ${Math.round(pc(r.totalOwn))} percent, federal loans ${Math.round(pc(r.totalFederal))} percent, not covered ${Math.round(pc(r.totalGap))} percent.`);
  $("comp-legend").innerHTML =
    `<li><span class="sw seg-own"></span>You bring ${money(r.totalOwn)} (${Math.round(pc(r.totalOwn))}%)</li>` +
    `<li><span class="sw seg-fed"></span>Federal loans ${money(r.totalFederal)} (${Math.round(pc(r.totalFederal))}%)</li>` +
    `<li><span class="sw seg-gap"></span>Not covered ${money(r.totalGap)} (${Math.round(pc(r.totalGap))}%)</li>`;

  /* years */
  const maxCost = Math.max(1, ...r.rows.map((x) => x.cost));
  $("bars").innerHTML = r.rows
    .map((x) => {
      const w = (v: number) => (x.cost > 0 ? (v / x.cost) * 100 : 0).toFixed(2);
      return `<div class="yr"><span class="y">Year ${x.year}</span><div class="track" style="width:${((x.cost / maxCost) * 100).toFixed(2)}%"><span class="seg-own" style="width:${w(x.grants + x.family + x.savings)}%"></span><span class="seg-fed" style="width:${w(x.federal)}%"></span><span class="seg-gap" style="width:${w(x.gap)}%"></span></div></div>`;
    })
    .join("");
  $("rows").innerHTML = r.rows
    .map((x) => `<tr><th scope="row">Year ${x.year}</th><td>${money(x.cost)}</td><td>${money(x.grants + x.family + x.savings)}</td><td>${money(x.federal)}</td><td class="g">${money(x.gap)}</td></tr>`)
    .join("");
  $("foot").innerHTML = `<th scope="row">Total</th><td>${money(r.totalCost)}</td><td>${money(r.totalOwn)}</td><td>${money(r.totalFederal)}</td><td class="g">${money(r.totalGap)}</td>`;

  /* repayment comparison */
  const principal = r.totalFederal + p.priorFederal;
  const fedYears = p.fedTerm === "auto" ? tieredTermYears(principal) : p.fedTerm;
  const privPay = fixedPayment(r.privBalance, p.privRatePct, p.privTerm);
  const hasFed = r.totalFederal > 0.5;
  $("rp-body").hidden = !hasFed;
  let tsTotal = 0;
  let rapTotal = 0;
  let rapMonthly = 0;
  let tsMonthly = 0;
  if (hasFed) {
    const ts = simulateFixed(r.fedBalance, p.fedRatePct, fedYears);
    const rap = simulateRap(r.fedBalance, p.fedRatePct, p.income, p.deps);
    tsTotal = ts.totalPaid;
    rapTotal = rap.totalPaid;
    tsMonthly = ts.monthlyFirst;
    rapMonthly = rap.monthlyFirst;
    $("ts-sub").textContent = `The same payment every month for ${fedYears} years${p.fedTerm === "auto" ? ", set by your balance" : ""}.`;
    $("ts-dl").innerHTML =
      row("Monthly payment", money(ts.monthlyFirst)) +
      row("Paid off in", span(ts.monthsToPayoff)) +
      row("Total paid", money(ts.totalPaid)) +
      row("Interest paid", money(ts.totalPaid - r.totalFederal));
    const laterNote = p.income.startYears > 0 ? "Monthly payment at first" : "Monthly payment";
    $("rap-dl").innerHTML =
      row(laterNote, money(rap.monthlyFirst)) +
      (p.income.startYears > 0 ? row("After your income rises", money(rap.monthlyLater)) : "") +
      row("Paid off in", rap.forgiven > 0 ? "Not within 30 years" : span(rap.monthsToPayoff)) +
      row("Total paid", money(rap.totalPaid)) +
      row("Balance forgiven", rap.forgiven > 0 ? money(rap.forgiven) : "None");
    const diff = rap.totalPaid - ts.totalPaid;
    $("rp-verdict").textContent =
      `On these income numbers, RAP would total ${money(rap.totalPaid)} against ${money(ts.totalPaid)} for Tiered Standard, which is ${money(Math.abs(diff))} ${diff < 0 ? "less" : "more"} over time. ` +
      (rap.forgiven > 0
        ? `RAP would forgive ${money(rap.forgiven)} after 30 years. Forgiven amounts can be taxed, and that is not counted here. `
        : `RAP pays the loan off in ${span(rap.monthsToPayoff)}, ${rap.monthsToPayoff < ts.monthsToPayoff ? "sooner" : "later"} than Tiered Standard. `) +
      "This is an estimate to compare, not a recommendation. Your plan choice, public service work and your income can change the picture.";
    drawChart(ts.cumulativeByYear, rap.cumulativeByYear);
  }
  $("private-note").textContent =
    r.totalGap > 0.5
      ? `Private loans for the uncovered ${money(r.totalGap)} are not part of the comparison above. At ${p.privRatePct}% over ${p.privTerm} years, they would be about ${money(privPay)} a month starting with a balance of ${money(r.privBalance)}.`
      : "";

  lastParams = p;
  updateExtra();

  summaryText = [
    "Post-PLUS planner summary",
    `Program: ${p.program === "prof" ? "professional" : "graduate"}, ${p.years} years`,
    `Total cost: ${money(r.totalCost)}`,
    `You bring: ${money(r.totalOwn)}`,
    `Federal loans: ${money(r.totalFederal)}`,
    `Not covered: ${money(r.totalGap)}`,
    hasFed ? `Federal loans, Tiered Standard (${fedYears} years): ${money(tsMonthly)} a month, ${money(tsTotal)} total` : "",
    hasFed ? `Federal loans, RAP: ${money(rapMonthly)} a month at first, ${money(rapTotal)} total` : "",
    r.totalGap > 0.5 ? `Private loans if borrowed: about ${money(privPay)} a month` : "",
    "Estimates only. Not financial advice. Confirm with your financial aid office.",
  ].filter(Boolean).join("\n");
  $("sumtext").textContent = summaryText;

  window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => {
    $("live").textContent = r.totalGap < 1
      ? `Federal loans cover the whole bill of ${money(r.totalCost)}.`
      : `Not covered by you or federal loans: ${money(r.totalGap)} of ${money(r.totalCost)}.`;
  }, 900);
}

function row(k: string, v: string): string {
  return `<div><dt>${k}</dt><dd>${v}</dd></div>`;
}

let lastParams: Params | null = null;

function updateExtra(): void {
  const p = lastParams;
  if (!p) return;
  const input = $<HTMLInputElement>("extra");
  const extra = Math.max(0, Number(input.value.replace(/[^0-9.]/g, "")) || 0);
  const base = planFunding(p);
  const alt = planFunding(p, extra / p.years);
  const totalRepaid = (x: typeof base): number => {
    const fy = p.fedTerm === "auto" ? tieredTermYears(x.totalFederal + p.priorFederal) : p.fedTerm;
    return fixedPayment(x.fedBalance, p.fedRatePct, fy) * fy * 12 + fixedPayment(x.privBalance, p.privRatePct, p.privTerm) * p.privTerm * 12;
  };
  const saved = totalRepaid(base) - totalRepaid(alt);
  const less = base.totalFederal + base.totalGap - (alt.totalFederal + alt.totalGap);
  $("wi-save").textContent = extra > 0 ? `${money(Math.max(0, saved))} less to repay` : "";
  $("wi-text").textContent =
    extra > 0
      ? `An extra ${money(extra)} over ${p.years} years means you borrow ${money(Math.max(0, less))} less and repay about ${money(Math.max(0, saved))} less in total, counting interest. This uses the Tiered Standard plan for federal loans.`
      : "Enter an amount to compare.";
}

function setupExtra(): void {
  const input = $<HTMLInputElement>("extra");
  input.addEventListener("input", updateExtra);
  input.addEventListener("blur", () => {
    const v = Math.max(0, Number(input.value.replace(/[^0-9.]/g, "")) || 0);
    input.value = Math.round(v).toLocaleString("en-US");
    updateExtra();
  });
}

function drawChart(a: number[], b: number[]): void {
  const W = 640, H = 320, L = 64, R = 34, T = 14, B = 40;
  const maxRaw = Math.max(...a, ...b, 1);
  const step = niceStep(maxRaw / 4);
  const yMax = Math.ceil(maxRaw / step) * step;
  const x = (yr: number) => L + (yr / 30) * (W - L - R);
  const y = (v: number) => T + (1 - v / yMax) * (H - T - B);
  const pts = (arr: number[]) => arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  let grid = "";
  for (let v = 0; v <= yMax + 0.1; v += step) grid += `<line class="ax" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${kShort(v)}</text>`;
  for (let yr = 0; yr <= 30; yr += 5) grid += `<text class="tick" x="${x(yr)}" y="${H - 16}" text-anchor="middle">${yr === 0 ? "Start" : "Year " + yr}</text>`;
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chart-cap chart-desc"><desc id="chart-desc">Line chart of total dollars paid over 30 years. Tiered Standard ends at ${money(a[30] ?? 0)}. RAP ends at ${money(b[30] ?? 0)}.</desc>${grid}<polyline class="l1" points="${pts(a)}"/><polyline class="l2" points="${pts(b)}"/></svg>`;
  $("chart-legend").innerHTML =
    `<li><span class="sw line" style="border-color:var(--accent)"></span>Tiered Standard</li><li><span class="sw line dash" style="border-color:var(--plan2)"></span>RAP</li>`;
  $("chart-rows").innerHTML = [0, 5, 10, 15, 20, 25, 30]
    .map((yr) => `<tr><th scope="row">${yr === 0 ? "Start" : yr + " years"}</th><td>${money(a[yr] ?? 0)}</td><td>${money(b[yr] ?? 0)}</td></tr>`)
    .join("");
}

function niceStep(raw: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

/* ------------------------------- display prefs ------------------------------ */

function store(key: string, val?: string): string | null {
  try {
    if (val === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, val);
  } catch { /* storage can be blocked; preferences just will not persist */ }
  return val ?? null;
}

const THEMES = ["auto", "light", "dark"] as const;
type Theme = (typeof THEMES)[number];
function applyTheme(t: Theme): void {
  if (t === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", t);
  $("theme").textContent = `Theme: ${t === "auto" ? "match my device" : t}`;
}
function initPrefs(): void {
  let theme = (store("pp-theme") as Theme) || "auto";
  if (!THEMES.includes(theme)) theme = "auto";
  applyTheme(theme);
  $("theme").addEventListener("click", () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
    store("pp-theme", theme);
    applyTheme(theme);
  });
  const big = $("big");
  const setBig = (on: boolean) => {
    document.documentElement.classList.toggle("big", on);
    big.setAttribute("aria-pressed", String(on));
  };
  setBig(store("pp-big") === "1");
  big.addEventListener("click", () => {
    const on = big.getAttribute("aria-pressed") !== "true";
    setBig(on);
    store("pp-big", on ? "1" : "0");
  });
}

/* ---------------------------------- start ---------------------------------- */

buildForm();
initPrefs();
setupExtra();
$("inputs").addEventListener("input", render);
$("inputs").addEventListener("change", render);
$("inputs").addEventListener("focusout", (e) => {
  const t = e.target as HTMLElement;
  if (t instanceof HTMLInputElement && t.id !== "extra") {
    const f = ALL_NUM.find((x) => x.id === t.id);
    if (f) {
      const v = readNum(t.id);
      t.value = fmtInput(v, f.kind);
    }
  }
});
$("copy").addEventListener("click", () => {
  const done = (m: string) => { $("copied").textContent = m; };
  try {
    void navigator.clipboard.writeText(summaryText).then(() => done("Copied."), () => done("Copying was blocked. Open the summary text and select it."));
  } catch { done("Copying was blocked. Open the summary text and select it."); }
});
if (EARLY_ACCESS_URL) {
  $("early").hidden = false;
  $<HTMLAnchorElement>("early-link").href = EARLY_ACCESS_URL;
}
render();
