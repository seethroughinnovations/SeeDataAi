export function formatDay(iso: string) {
  const date = new Date(iso + "T12:00:00");
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}
