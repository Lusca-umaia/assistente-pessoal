import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import "dayjs/locale/pt-br";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.locale("pt-br");

/** No servidor vem de TIME_ZONE; no navegador, de NEXT_PUBLIC_TIME_ZONE (as outras variáveis não chegam lá). */
const TZ = process.env.NEXT_PUBLIC_TIME_ZONE ?? process.env.TIME_ZONE ?? "America/Sao_Paulo";

/** Converte qualquer data para o fuso configurado. */
const inTz = (value?: dayjs.ConfigType) => dayjs(value).tz(TZ);

/** Uma data YYYY-MM-DD interpretada no fuso configurado. */
export const day = (date: string) => dayjs.tz(date, TZ);

/** Data de hoje (YYYY-MM-DD). */
export const today = () => inTz().format("YYYY-MM-DD");

/** Data (YYYY-MM-DD) de um instante. */
export const toDateKey = (value: dayjs.ConfigType) => inTz(value).format("YYYY-MM-DD");

/** Último dia útil antes da data (segunda → sexta). */
export function previousBusinessDay(date: string) {
  let d = day(date).subtract(1, "day");
  while (d.day() === 0 || d.day() === 6) d = d.subtract(1, "day");
  return d.format("YYYY-MM-DD");
}

export const formatTime = (value: dayjs.ConfigType) => inTz(value).format("HH:mm");

/** Ex.: "segunda-feira, 23 de novembro". */
export const formatDayLong = (date: string) => day(date).format("dddd, D [de] MMMM");

export const isDateKey = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).isValid();

export { dayjs };
