import { normalizeName, removeMissing, splitTitle, TITLE_PATTERN } from "./client-details";
import { mxPhone } from "./format";
import { completeGreeting, greetingName, isNotPerson, leadingNameUnit } from "./follow-up";
import { standardMessage } from "./pricing";
import type { EditedDetails, EditQuoteBody } from "./schemas";
import type { Quote } from "./types";

/**
 * The owner corrects the client and job details that Coti misunderstood. The WhatsApp
 * message was already written with the previous details, so it is corrected using them:
 * otherwise the client would receive the wrong name or job.
 */

const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
const plan = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex source for a name phrase, allowing optional period after a leading title and flexible spaces. */
function phrasePattern(phrase: string): string {
  const { title, rest } = splitTitle(phrase);
  if (title && rest) {
    return `${escape(title.replace(/\.$/, ""))}\\.?\\s+${escape(rest).replace(/ /g, "\\s+")}`;
  }
  return escape(phrase).replace(/ /g, "\\s+");
}

type NameParts = {
  full: string;
  title: string;
  rest: string;
  greeting: string;
  first: string;
  surname: string;
  surnames: string;
  person: boolean;
};

function parseName(raw: string): NameParts {
  const full = normalizeName(raw);
  if (!full || isNotPerson(full)) {
    return { full, title: "", rest: full, greeting: full, first: "", surname: "", surnames: "", person: false };
  }
  const { title, rest } = splitTitle(full);
  const first = leadingNameUnit(rest);
  const surnames = rest.slice(first.length).trim();
  const surname = leadingNameUnit(surnames);
  return { full, title, rest, greeting: greetingName(full), first, surname, surnames, person: true };
}

type Replacement = { pattern: string; replacement: string; weight: number };

/**
 * The message with the corrected name; null if it cannot be changed safely (something of
 * the previous name would remain for a different person).
 */
export function renameInMessage(message: string, before: string, after: string): string | null {
  const b = parseName(before);
  const a = parseName(after);
  const tokens = (s: string) => words(s).map(plan).filter((p) => p.length > 2);
  const previous = tokens(b.full);
  const inMessage = new Set(tokens(message));
  if (!b.full || !previous.some((p) => inMessage.has(p))) return message;
  if (!a.full) return null;

  const onlyTitleChanged = b.person && a.person && plan(b.rest) === plan(a.rest);
  const samePerson =
    b.person &&
    a.person &&
    (plan(b.first) === plan(a.first) || (b.surname !== "" && a.surname !== "" && plan(b.surname) === plan(a.surname)));

  const seen = new Set<string>();
  const entries: Replacement[] = [];
  const add = (pattern: string, replacement: string, weight: number) => {
    if (!pattern || seen.has(pattern)) return;
    seen.add(pattern);
    entries.push({ pattern, replacement, weight });
  };
  const addPhrase = (phrase: string, replacement: string) => {
    if (phrase) add(phrasePattern(phrase), replacement, phrase.length);
  };
  const addWithAnyTitle = (phrase: string, replacement: string) => {
    if (phrase) add(`${TITLE_PATTERN}\\s+${phrasePattern(phrase)}`, replacement, phrase.length + 5);
  };

  // Full name (and without title when `before` had a title; or with any title already in the message when `after` has one).
  addPhrase(b.full, a.full);
  if (b.title && b.rest && (b.surname || onlyTitleChanged)) {
    addPhrase(b.rest, a.full);
  }
  if (a.title && !b.title && b.person) {
    addWithAnyTitle(b.full, a.full);
  }

  // Standard greeting form ("Laura" ↔ "Sra. Laura", "Sr. Roberto" ↔ "Ing. Roberto", "Sra. de la Torre" ↔ "De la Torre").
  if (b.greeting !== b.full) {
    addPhrase(b.greeting, a.greeting);
    if (a.title && !b.title && b.person) {
      addWithAnyTitle(b.greeting, a.greeting);
    }
  }
  if (b.person && b.title && b.first && b.first !== b.greeting && (b.surname || onlyTitleChanged)) {
    addPhrase(b.first, a.greeting);
  }

  // Title + surname greeting ("Hola Sra. Mendoza") when the person is the same (title change or typo correction).
  if (samePerson && b.surname) {
    const nextSurnames = a.title && a.surnames ? `${a.title} ${a.surnames}` : a.greeting;
    const nextSurname = a.title && a.surname ? `${a.title} ${a.surname}` : a.greeting;
    if (b.title) {
      if (b.surnames && b.surnames !== b.surname) addPhrase(`${b.title} ${b.surnames}`, nextSurnames);
      addPhrase(`${b.title} ${b.surname}`, nextSurname);
    } else if (a.title) {
      if (b.surnames && b.surnames !== b.surname) addWithAnyTitle(b.surnames, nextSurnames);
      addWithAnyTitle(b.surname, nextSurname);
    }
  }

  // Guards for the new name already present in the message (avoid "Sra. Sra. Laura" or repeated surnames).
  addPhrase(a.full, a.full);
  if (a.greeting !== a.full) addPhrase(a.greeting, a.greeting);

  entries.sort((x, y) => y.weight - x.weight);

  const combined = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${entries.map((e) => `(${e.pattern})`).join("|")})(?![\\p{L}\\p{N}])`,
    "giu"
  );
  // "Luz", "Rosa" and "Cruz" are also words of the job: "la instalación de luz" is not the client.
  const capitalized = /\p{Lu}/u;
  const renamed = message.replace(combined, (...args) => {
    if (capitalized.test(b.full) && !capitalized.test(args[0])) return args[0];
    for (let i = 0; i < entries.length; i++) {
      if (args[i + 1] !== undefined) return entries[i].replacement;
    }
    return args[0];
  });

  if (onlyTitleChanged) return renamed;
  const newNameTokens = new Set(tokens(a.full));
  const remaining = new Set(tokens(renamed));
  return previous.some((p) => !newNameTokens.has(p) && remaining.has(p)) ? null : renamed;
}

/**
 * A detail about to be replaced is no longer the one the owner saw (`before`): it was corrected elsewhere. If it
 * already says the new one, there is nothing to lose.
 */
export function detailsConflict(
  quote: Pick<Quote, "client" | "job">,
  details: EditedDetails,
  before: NonNullable<EditQuoteBody["before"]>
): boolean {
  const { name, phone, address } = quote.client;
  const { description, timing, notes } = quote.job;
  const now = { name, phone, address, description, timing, notes };
  const next = { ...details.client, ...details.job };
  return (Object.keys(before) as (keyof typeof now)[]).some((field) => {
    const current = now[field] ?? "";
    // The form shows the phone with spaces.
    const shown = field === "phone" && current ? mxPhone(current) : current;
    return shown.trim() !== before[field]!.trim() && current !== next[field];
  });
}

export function applyDetails(
  quote: Pick<Quote, "client" | "job" | "message" | "missing">,
  details: EditedDetails
): Pick<Quote, "client" | "job" | "message" | "missing"> {
  const client = { ...quote.client, ...details.client };
  const job = { ...quote.job, ...details.job };
  const standard = () => standardMessage(client.name, job.description);

  let message = quote.message;
  // What the client would receive: a quote from before may have its greeting cut short.
  const sent = completeGreeting(message, quote.client.name);
  // The usual message follows the details; one written by the AI is only corrected.
  if (job.description !== quote.job.description || sent === standardMessage(quote.client.name, quote.job.description)) message = standard();
  else if (client.name !== quote.client.name) {
    message = renameInMessage(sent, quote.client.name, client.name) ?? standard();
  }

  return {
    client,
    job,
    message,
    missing: removeMissing(quote.missing, {
      name: details.client?.name !== undefined,
      phone: details.client?.phone !== undefined,
    }),
  };
}
