import { env } from "@/lib/env";
import { getJson, memo } from "@/lib/memo";

/** Códigos WMO usados pelo Open-Meteo, em português. */
const WMO: Record<number, string> = {
  0: "céu limpo",
  1: "predominantemente limpo",
  2: "parcialmente nublado",
  3: "nublado",
  45: "neblina",
  48: "neblina com geada",
  51: "garoa fraca",
  53: "garoa",
  55: "garoa forte",
  56: "garoa congelante",
  57: "garoa congelante forte",
  61: "chuva fraca",
  63: "chuva",
  65: "chuva forte",
  66: "chuva congelante",
  67: "chuva congelante forte",
  71: "neve fraca",
  73: "neve",
  75: "neve forte",
  77: "grãos de neve",
  80: "pancadas de chuva fracas",
  81: "pancadas de chuva",
  82: "pancadas de chuva fortes",
  85: "pancadas de neve",
  86: "pancadas de neve fortes",
  95: "trovoadas",
  96: "trovoadas com granizo",
  99: "trovoadas fortes com granizo",
};

export const describeWeather = (code: number) => WMO[code] ?? "tempo indefinido";

export interface WeatherDay {
  date: string;
  code: number;
  max: number;
  min: number;
  rainChance: number;
}

export interface Weather {
  city: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  code: number;
  description: string;
  isDay: boolean;
  today: WeatherDay;
  week: WeatherDay[];
}

interface Geo {
  results?: { name: string; latitude: number; longitude: number; admin1?: string }[];
}

interface Forecast {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    weather_code: number;
    is_day: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: (number | null)[];
  };
}

/** Cidade escolhida na tela Integrações ou, na falta dela, a do .env. */
export async function locate(chosen: string | null) {
  const { latitude, longitude } = env.world;
  const city = chosen ?? env.world.city;
  if (!chosen && latitude != null && longitude != null) return { name: city, latitude, longitude };

  const geo = await getJson<Geo>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt&format=json`,
  );
  const place = geo.results?.[0];
  if (!place) throw new Error(`Cidade "${city}" não encontrada.`);
  return place;
}

/** Clima atual e previsão da semana (Open-Meteo, sem chave). Cache de 15 min. */
export function getWeather(city: string | null = null) {
  return memo(`weather:${city ?? ""}`, 15 * 60_000, async (): Promise<Weather> => {
    const place = await locate(city);
    const params = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      timezone: env.timeZone,
      forecast_days: "7",
    });
    const f = await getJson<Forecast>(`https://api.open-meteo.com/v1/forecast?${params}`, 10_000);

    const week = f.daily.time.map((date, i) => ({
      date,
      code: f.daily.weather_code[i],
      max: Math.round(f.daily.temperature_2m_max[i]),
      min: Math.round(f.daily.temperature_2m_min[i]),
      rainChance: f.daily.precipitation_probability_max[i] ?? 0,
    }));

    return {
      city: place.name,
      temperature: Math.round(f.current.temperature_2m),
      feelsLike: Math.round(f.current.apparent_temperature),
      humidity: Math.round(f.current.relative_humidity_2m),
      wind: Math.round(f.current.wind_speed_10m),
      code: f.current.weather_code,
      description: describeWeather(f.current.weather_code),
      isDay: f.current.is_day === 1,
      today: week[0],
      week,
    };
  });
}
