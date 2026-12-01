/** Currency is determined on the server from the saved company country. */
export type Currency = "INR" | "USD";
export function currencyForCountry(country: string | null | undefined): Currency {
  const value = country?.trim().toLowerCase();
  return !value || ["india", "in", "ind", "republic of india", "भारत"].includes(value) ? "INR" : "USD";
}
export function snapshotCurrency(value: unknown): Currency {
  return value === "USD" ? "USD" : "INR";
}
export function formatMoney(amount: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency }).format(amount / 100);
}
export function selectedRate(inr: number, usd: number | null | undefined, currency: Currency): number | null {
  return currency === "INR" ? inr : usd ?? null;
}
export function depositLabel(config: { depositPaise: number; depositCents?: number | null }, currency: Currency): string {
  const amount = selectedRate(config.depositPaise, config.depositCents, currency);
  return amount === null ? "USD rate pending organizer confirmation" : formatMoney(amount, currency);
}
