/** Leitor de RSS enxuto: só o que a central usa (título, link, data, imagem e texto). */

export interface FeedItem {
  title: string;
  link: string;
  publishedAt: string | null; // ISO
  image: string | null;
  text: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(text: string) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name: string) => NAMED[name]);
}

const unwrap = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();

/** Conteúdo da primeira tag com esse nome. */
function tag(xml: string, name: string) {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? unwrap(match[1]) : "";
}

/** HTML (às vezes codificado) → texto corrido. */
export function toPlainText(html: string) {
  const decoded = html.includes("&lt;") ? decodeEntities(html) : html;
  return decodeEntities(
    decoded
      .replace(/<(script|style|iframe|figure)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

const isHttp = (url: string | undefined | null): url is string => !!url && /^https?:\/\//i.test(url);

/** Imagem da notícia: media:content, enclosure ou a primeira <img> do texto. */
function imageOf(item: string) {
  const candidates = [
    item.match(/<media:content[^>]*\burl="([^"]+)"/i)?.[1],
    tag(item, "imagem-destaque"), // Agência Brasil
    item.match(/<media:thumbnail[^>]*\burl="([^"]+)"/i)?.[1],
    item.match(/<enclosure[^>]*\burl="([^"]+)"/i)?.[1],
    decodeEntities(item).match(/<img[^>]*\bsrc="([^"]+)"/i)?.[1],
  ];
  const url = candidates.find(isHttp);
  return url ? decodeEntities(url).replace(/^http:/, "https:") : null;
}

export function parseRss(xml: string): FeedItem[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items
    .map((item) => {
      const date = new Date(tag(item, "pubDate"));
      const subtitle = toPlainText(tag(item, "atom:subtitle"));
      const description = toPlainText(tag(item, "description")) || toPlainText(tag(item, "content:encoded"));
      return {
        title: toPlainText(tag(item, "title")),
        link: decodeEntities(tag(item, "link")),
        publishedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
        image: imageOf(item),
        text: [subtitle, description].filter(Boolean).join(" ").slice(0, 900),
      };
    })
    .filter((item) => item.title && isHttp(item.link));
}
