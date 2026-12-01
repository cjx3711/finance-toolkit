export function formatNumber(value: number | string, decimals?: number): string {
  const text =
    typeof value === "number" && decimals !== undefined
      ? value.toFixed(decimals)
      : String(value);

  return text.replace(/^-?\d+(?=(?:\.\d+)?$)/, (integer) =>
    integer.replace(/\B(?=(\d{3})+$)/g, ","),
  );
}
