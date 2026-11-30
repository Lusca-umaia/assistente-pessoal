import { getJson, memo } from "@/lib/memo";

export interface Quote {
  code: "USD" | "EUR" | "BTC";
  label: string;
  value: number; // em reais
  changePct: number | null; // variação do dia, em %
}

interface AwesomeQuote {
  bid: string;
  pctChange: string;
}

const LABELS = { USD: "Dólar", EUR: "Euro", BTC: "Bitcoin" } as const;

/** Cotações em reais (AwesomeAPI; se falhar, só o dólar pela open.er-api). Cache de 10 min. */
export function getQuotes() {
  return memo("quotes", 10 * 60_000, async (): Promise<Quote[]> => {
    try {
      const data = await getJson<Record<string, AwesomeQuote>>(
        "https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL",
      );
      return (["USD", "EUR", "BTC"] as const)
        .filter((code) => data[`${code}BRL`])
        .map((code) => ({
          code,
          label: LABELS[code],
          value: Number(data[`${code}BRL`].bid),
          changePct: Number(data[`${code}BRL`].pctChange),
        }));
    } catch {
      const data = await getJson<{ rates: Record<string, number> }>("https://open.er-api.com/v6/latest/USD");
      return [{ code: "USD", label: LABELS.USD, value: data.rates.BRL, changePct: null }];
    }
  });
}
