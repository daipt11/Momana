import { describe, it, expect } from "vitest";
import { fmtTokens, fmtNumber, fmtCost, periodPhrase } from "@/shared/utils/usageFormat";

describe("usage formats", () => {
  it("abbreviates tokens", () => {
    expect([undefined, 999, 1500, 2500000].map(fmtTokens)).toEqual(["0", "999", "1.5K", "2.5M"]);
  });

  it("formats costs with 2 digits unless told otherwise", () => {
    expect(fmtCost(1.23456)).toBe("$1.23");
    expect(fmtCost(1.23456, 4)).toBe("$1.2346");
    expect(fmtCost(undefined)).toBe("$0.00");
  });

  it("groups numbers like Intl.NumberFormat", () => {
    expect(fmtNumber(1234567)).toBe(new Intl.NumberFormat().format(1234567));
    expect(fmtNumber(undefined)).toBe("0");
  });
});

describe("periodPhrase", () => {
  it("names the period for the chart label", () => {
    expect(["today", "24h", "7d", "all"].map(periodPhrase)).toEqual(["today", "last 24h", "last 7D", "all time"]);
  });
});
