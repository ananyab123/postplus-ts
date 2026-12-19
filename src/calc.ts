/**
 * Pure calculation code. No DOM access here, so it can be unit tested.
 *
 * Rules modeled (checked December 2026, sources listed in the app):
 * - Federal loan limits for new borrowers from July 1, 2026.
 * - Tiered Standard repayment term by principal balance.
 * - Repayment Assistance Plan (RAP): 1% to 10% of AGI in $10,000 steps, minus $50 per
 *   dependent, $10 minimum, unpaid interest waived, principal match up to $50, 30 year forgiveness.
 * Not modeled: origination fees, capitalization rules, forbearance, PSLF, taxes on forgiveness.
 */

export type ProgramType = "prof" | "grad";

export const CAPS: Record<ProgramType, { annual: number; aggregate: number }> = {
  prof: { annual: 50_000, aggregate: 200_000 },
  grad: { annual: 20_500, aggregate: 100_000 },
};
export const LIFETIME_CAP = 257_500;

export interface FundingInput {
  program: ProgramType;
  years: number;
  costFirstYear: number;
  costIncreasePct: number;
  grants: number;
  family: number;
  savings: number;
  priorFederal: number;
  fedRatePct: number;
  privRatePct: number;
  monthsBeforePayments: number;
}

export interface YearRow {
  year: number;
  cost: number;
  grants: number;
  family: number;
  savings: number;
  federal: number;
  gap: number;
}

export interface FundingResult {
  rows: YearRow[];
  totalCost: number;
  totalOwn: number;
  totalFederal: number;
  totalGap: number;
  /** Federal balance when repayment starts, including interest accrued. */
  fedBalance: number;
  privBalance: number;
}

/** Tiered Standard term in years, set by total principal when you enter repayment. */
export function tieredTermYears(principal: number): 10 | 15 | 20 | 25 {
  if (principal < 25_000) return 10;
  if (principal < 50_000) return 15;
  if (principal < 100_000) return 20;
  return 25;
}

/** Fixed monthly payment that pays off `balance` in `years` years. */
export function fixedPayment(balance: number, ratePct: number, years: number): number {
  const n = Math.round(years * 12);
  const r = ratePct / 1200;
  if (balance <= 0 || n <= 0) return 0;
  if (r === 0) return balance / n;
  return (balance * r) / (1 - Math.pow(1 + r, -n));
}

export function planFunding(p: FundingInput, extraFamilyPerYear = 0): FundingResult {
  const caps = CAPS[p.program];
  let aggregateLeft = caps.aggregate;
  let lifetimeLeft = Math.max(0, LIFETIME_CAP - p.priorFederal);
  let fedBalance = 0;
  let privBalance = 0;
  let totalCost = 0;
  let totalOwn = 0;
  let totalFederal = 0;
  let totalGap = 0;
  const rows: YearRow[] = [];

  for (let y = 0; y < p.years; y++) {
    const cost = p.costFirstYear * Math.pow(1 + p.costIncreasePct / 100, y);
    let left = cost;
    const grants = Math.min(p.grants, left);
    left -= grants;
    const family = Math.min(p.family + extraFamilyPerYear, left);
    left -= family;
    const savings = Math.min(p.savings, left);
    left -= savings;

    const need = left;
    const federal = Math.max(0, Math.min(need, caps.annual, aggregateLeft, lifetimeLeft));
    aggregateLeft -= federal;
    lifetimeLeft -= federal;
    const gap = need - federal;

    // Simple interest from each year's disbursement until payments begin.
    const yearsOfInterest = p.years - y + p.monthsBeforePayments / 12;
    fedBalance += federal * (1 + (p.fedRatePct / 100) * yearsOfInterest);
    privBalance += gap * (1 + (p.privRatePct / 100) * yearsOfInterest);

    totalCost += cost;
    totalOwn += grants + family + savings;
    totalFederal += federal;
    totalGap += gap;
    rows.push({ year: y + 1, cost, grants, family, savings, federal, gap });
  }
  return { rows, totalCost, totalOwn, totalFederal, totalGap, fedBalance, privBalance };
}

/* ------------------------------ Repayment plans ------------------------------ */

export interface IncomePath {
  startSalary: number;
  startYears: number;
  laterSalary: number;
  raisePct: number;
}

/** Salary (used as AGI) in a given month of repayment, 0 = first payment. */
export function agiAtMonth(path: IncomePath, month: number): number {
  const y = Math.floor(month / 12);
  const g = 1 + path.raisePct / 100;
  return y < path.startYears
    ? path.startSalary * Math.pow(g, y)
    : path.laterSalary * Math.pow(g, y - path.startYears);
}

/** RAP base percentage of AGI: 0 at or under $10,000 (flat $10), then 1% per $10,000 band up to 10%. */
export function rapPercent(agi: number): number {
  if (agi <= 10_000) return 0;
  return Math.min(10, Math.floor((agi - 1) / 10_000));
}

export function rapMonthlyPayment(agi: number, dependents: number): number {
  const base = (rapPercent(agi) / 100) * agi / 12;
  return Math.max(10, base - 50 * dependents);
}

export interface RepaymentOutcome {
  monthlyFirst: number;
  monthlyLater: number;
  monthsToPayoff: number;
  totalPaid: number;
  forgiven: number;
  /** Cumulative dollars paid at the end of each year, index 0 = start, up to 30 years. */
  cumulativeByYear: number[];
}

const MAX_MONTHS = 360;

export function simulateFixed(balance: number, ratePct: number, years: number): RepaymentOutcome {
  const pay = fixedPayment(balance, ratePct, years);
  const n = Math.round(years * 12);
  const cumulativeByYear: number[] = [];
  for (let y = 0; y <= 30; y++) cumulativeByYear.push(pay * Math.min(y * 12, n));
  return {
    monthlyFirst: pay,
    monthlyLater: pay,
    monthsToPayoff: balance > 0 ? n : 0,
    totalPaid: pay * n,
    forgiven: 0,
    cumulativeByYear,
  };
}

export function simulateRap(
  balance: number,
  ratePct: number,
  path: IncomePath,
  dependents: number,
): RepaymentOutcome {
  const r = ratePct / 1200;
  let bal = balance;
  let paid = 0;
  let months = 0;
  let first = 0;
  let later = 0;
  const cumulativeByYear: number[] = [0];

  for (let m = 0; m < MAX_MONTHS; m++) {
    if (bal > 0.005) {
      const agi = agiAtMonth(path, m);
      const scheduled = rapMonthlyPayment(agi, dependents);
      const interest = bal * r;
      const pay = Math.min(scheduled, bal + interest);
      if (m === 0) first = pay;
      if (m === Math.round(path.startYears * 12)) later = pay;

      // Part of the payment that reduces principal after interest is covered.
      let principalCut = Math.max(0, pay - interest);
      // Unpaid interest is waived (never added to the balance) when the full payment is made.
      // Principal match: bring the principal cut up to $50, or to what was paid if that is less.
      const matchTarget = Math.min(50, pay);
      if (principalCut < matchTarget) principalCut = matchTarget;
      bal = Math.max(0, bal - principalCut);
      paid += pay;
      months = m + 1;
    }
    if ((m + 1) % 12 === 0) cumulativeByYear.push(paid);
  }
  if (later === 0) later = first;
  return {
    monthlyFirst: first,
    monthlyLater: later,
    monthsToPayoff: months,
    totalPaid: paid,
    forgiven: bal > 0.5 ? bal : 0,
    cumulativeByYear,
  };
}
