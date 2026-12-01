import { useEffect, useState } from "react";
import { fetchRatesToUSD } from "./currencyUtils";

export function useReviewRates(rows: { currency: string }[]) {
  const currencies = [...new Set(rows.map((row) => row.currency.toUpperCase()))].sort().join(",");
  const [result, setResult] = useState<{ currencies: string; rates: Map<string, number> }>();
  useEffect(() => {
    let active = true;
    fetchRatesToUSD(currencies ? currencies.split(",") : []).then((rates) => {
      if (active) setResult({ currencies, rates });
    });
    return () => { active = false; };
  }, [currencies]);
  return result?.currencies === currencies ? result.rates : null;
}
