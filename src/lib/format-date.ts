const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export function formatUtcDateTime(iso: string | null): string {
  if (!iso) return "Never";
  return `${dateTimeFormatter.format(new Date(iso))} UTC`;
}

export function formatUtcTime(iso: string): string {
  return `${timeFormatter.format(new Date(iso))} UTC`;
}
