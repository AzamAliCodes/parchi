/** Formats integer paise without any floating point arithmetic on the amount. */
export function formatPaise(paise: number): string {
  if (!Number.isInteger(paise)) throw new Error("Money must be integer paise.");
  const digits = String(Math.abs(paise)).padStart(3, "0");
  // Indian digit grouping: the last three rupee digits, then pairs.
  const rupees = digits.slice(0, -2).replace(/\B(?=(?:\d\d)*\d{3}$)/g, ",");
  return `${paise < 0 ? "-" : ""}₹${rupees}.${digits.slice(-2)}`;
}
