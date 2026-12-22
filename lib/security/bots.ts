/**
 * Programs that open a link without anyone reading it: chat previews (WhatsApp, Facebook, Telegram, Slack,
 * iMessage, which introduces itself as Facebook and Twitter), search engines and scanners. The apps' own
 * browsers (FBAN, Instagram) are people and stay out of the list,
 * and so do Cubot phones.
 */
const BOT =
  /(?<!cu)bot\b|crawl|spider|slurp|preview|scan|monitor|headless|lighthouse|facebookexternalhit|facebookcatalog|meta-external|WhatsApp\/|Google-|curl|wget|python|axios|node-fetch|okhttp|Go-http|Java\//i;

/** Without a User-Agent it is not a browser either. */
export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}
