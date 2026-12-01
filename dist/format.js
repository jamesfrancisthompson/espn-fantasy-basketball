export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export const dateText = (d, year = false) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

export function statText(value, key, digits = 1) {
  if (value == null) return "—";
  return key === "fg" || key === "ft"
    ? (value * 100).toFixed(digits) + "%"
    : value.toFixed(digits);
}
