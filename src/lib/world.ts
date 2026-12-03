import { cachedQuery } from "@/lib/query-client";
import { fetchQuotes } from "@/services/world/markets";
import { fetchWeather } from "@/services/world/weather";

/** Clima da cidade, com cache de 15 min. */
export const getWeather = (city: string | null = null) => cachedQuery(["weather", city ?? ""], 15 * 60_000, () => fetchWeather(city));

/** Cotações, com cache de 10 min. */
export const getQuotes = () => cachedQuery(["quotes"], 10 * 60_000, fetchQuotes);
