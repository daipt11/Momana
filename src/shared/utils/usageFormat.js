export const fmtTokens = (n) => {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n || 0);
};

export const fmtNumber = (n) => new Intl.NumberFormat().format(n || 0);

export const fmtCost = (n, digits = 2) => `$${(n || 0).toFixed(digits)}`;

export const PERIODS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
  { value: "all", label: "All" },
];

export const periodPhrase = (value) => {
  if (value === "today") return "today";
  if (value === "all") return "all time";
  return `last ${PERIODS.find((p) => p.value === value)?.label ?? value}`;
};
