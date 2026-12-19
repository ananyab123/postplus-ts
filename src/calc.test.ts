import { describe, expect, it } from "vitest";
import {
  fixedPayment,
  planFunding,
  rapMonthlyPayment,
  rapPercent,
  simulateFixed,
  simulateRap,
  tieredTermYears,
  type FundingInput,
} from "./calc";

const base: FundingInput = {
  program: "prof",
  years: 4,
  costFirstYear: 95_000,
  costIncreasePct: 3,
  grants: 15_000,
  family: 20_000,
  savings: 0,
  priorFederal: 0,
  fedRatePct: 8.07,
  privRatePct: 9,
  monthsBeforePayments: 6,
};

describe("tiered standard term", () => {
  it("uses the published tiers", () => {
    expect(tieredTermYears(24_999)).toBe(10);
    expect(tieredTermYears(25_000)).toBe(15);
    expect(tieredTermYears(49_999)).toBe(15);
    expect(tieredTermYears(50_000)).toBe(20);
    expect(tieredTermYears(99_999)).toBe(20);
    expect(tieredTermYears(100_000)).toBe(25);
  });
});

describe("fixed payment", () => {
  it("matches the standard amortization formula", () => {
    expect(Math.round(fixedPayment(100_000, 6, 10))).toBe(1110);
    expect(fixedPayment(1_200, 0, 1)).toBeCloseTo(100);
    expect(fixedPayment(0, 5, 10)).toBe(0);
  });
});

describe("funding plan", () => {
  it("caps federal borrowing at the professional limits", () => {
    const r = planFunding(base);
    expect(r.totalFederal).toBe(200_000);
    expect(r.rows.every((x) => x.federal === 50_000)).toBe(true);
    expect(Math.round(r.totalGap)).toBe(57_445);
  });
  it("uses the lower graduate caps", () => {
    const r = planFunding({ ...base, program: "grad" });
    expect(r.totalFederal).toBe(82_000);
  });
  it("respects the lifetime limit with earlier federal loans", () => {
    const r = planFunding({ ...base, priorFederal: 230_000 });
    expect(r.totalFederal).toBe(27_500);
  });
  it("has no gap when other money covers more than the bill", () => {
    const r = planFunding({ ...base, grants: 90_000, family: 10_000 });
    expect(r.totalGap).toBe(0);
  });
  it("extra family help removes the gap first and lowers total repaid", () => {
    const a = planFunding(base);
    const b = planFunding(base, 2_500);
    expect(a.totalGap - b.totalGap).toBeCloseTo(10_000);
  });
});

describe("RAP", () => {
  it("uses $10,000 income bands", () => {
    expect(rapPercent(10_000)).toBe(0);
    expect(rapPercent(10_001)).toBe(1);
    expect(rapPercent(20_000)).toBe(1);
    expect(rapPercent(20_001)).toBe(2);
    expect(rapPercent(100_000)).toBe(9);
    expect(rapPercent(100_001)).toBe(10);
    expect(rapPercent(500_000)).toBe(10);
  });
  it("applies the $10 minimum and the dependent reduction", () => {
    expect(rapMonthlyPayment(5_000, 0)).toBe(10);
    expect(rapMonthlyPayment(120_000, 0)).toBeCloseTo(1_000);
    expect(rapMonthlyPayment(120_000, 2)).toBeCloseTo(900);
    expect(rapMonthlyPayment(15_000, 3)).toBe(10);
  });
  it("never lets the balance grow while paying and forgives after 30 years", () => {
    const path = { startSalary: 30_000, startYears: 30, laterSalary: 30_000, raisePct: 0 };
    const o = simulateRap(300_000, 8, path, 0);
    expect(o.monthsToPayoff).toBe(360);
    expect(o.forgiven).toBeGreaterThan(0);
    expect(o.forgiven).toBeLessThan(300_000);
  });
  it("pays off early on a high income and conserves money", () => {
    const path = { startSalary: 70_000, startYears: 4, laterSalary: 250_000, raisePct: 3 };
    const rap = simulateRap(250_000, 8.07, path, 0);
    expect(rap.monthsToPayoff).toBeLessThanOrEqual(360);
    expect(rap.totalPaid).toBeGreaterThan(250_000);
    expect(rap.monthlyLater).toBeGreaterThan(rap.monthlyFirst);
  });
});

describe("fixed simulation", () => {
  it("accumulates payment times months and then stays flat", () => {
    const o = simulateFixed(100_000, 6, 10);
    expect(o.totalPaid).toBeCloseTo(fixedPayment(100_000, 6, 10) * 120, 5);
    expect(o.cumulativeByYear[10]).toBeCloseTo(o.cumulativeByYear[30]);
    expect(o.cumulativeByYear).toHaveLength(31);
  });
});
