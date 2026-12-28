const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatTokens = (n: number) => compact.format(n);

/** For a token limit's field: short where nothing is lost, and empty for unlimited. */
export const tokenField = (n: number | null) =>
  n === null ? "" : n && n % 1_000_000 === 0 ? `${n / 1_000_000}M` : n && n % 1_000 === 0 ? `${n / 1_000}k` : String(n);

export const formatUsd = (n: number) =>
  n > 0 && n < 0.01 ? "<$0.01"
    : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatExact = (n: number) => n.toLocaleString("en-US");
