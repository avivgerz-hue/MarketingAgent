export interface NumberFormat {
  decimals?: number | undefined;
  prefix?: string | undefined;
  suffix?: string | undefined;
  /** Group thousands with commas. */
  separator?: boolean | undefined;
}

/** Formats a counter value. Pure and locale independent, so frames never depend on the machine. */
export function formatNumber(value: number, format: NumberFormat = {}): string {
  const decimals = format.decimals ?? 0;
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole = "0", fraction] = fixed.split(".");
  const grouped = format.separator ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole;
  const sign = value < 0 && Number(fixed) !== 0 ? "-" : "";
  return `${format.prefix ?? ""}${sign}${grouped}${fraction ? `.${fraction}` : ""}${format.suffix ?? ""}`;
}
