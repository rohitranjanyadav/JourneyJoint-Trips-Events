import type { TripCurrency } from "@/contract"

const symbols: Record<TripCurrency, string> = { NPR: "Rs", INR: "₹", USD: "$" }

export function formatMoney(minor: number, currency: TripCurrency = "NPR"): string {
  const formatted = (Math.abs(minor) / 100).toLocaleString(
    currency === "USD" ? "en-US" : "en-IN",
    { maximumFractionDigits: 2 },
  )
  return `${minor < 0 ? "-" : ""}${symbols[currency]} ${formatted}`
}

export function toMinorUnits(major: number): number {
  const minor = Math.round((major + Number.EPSILON) * 100)
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError("Enter a non-negative amount with no more than two decimal places.")
  }
  return minor
}
