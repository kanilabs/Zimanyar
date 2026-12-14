import {
  CKB_ADDITIVE_TAILS,
  CKB_CLITIC_ADPOSITIONS,
  CKB_CLITICS,
  CKB_COMMON_ADJECTIVES,
  CKB_DERIV_PREFIXES,
  CKB_DERIVED_TAGS,
  CKB_ENCLITIC_TAGS,
  CKB_FULL_SCORE_WORDS,
  CKB_FUNCTION_WORDS_TSV,
  CKB_I_STEMS,
  CKB_INTERFIXES,
  CKB_PERSON_ORDERS,
  CKB_PLACE_ENDINGS,
  CKB_POS_PRIORITY,
  CKB_PREVERBS,
  CKB_PROCLITICS,
  CKB_SET2,
  CKB_SLOTS,
  CKB_VOWEL_END,
} from "../generated/tables.js";
import { length, round, trimEnd, trimStart } from "../python.js";
import {
  type Analysis,
  emptyLexicon,
  gloss,
  type LexiconLike,
  parseFunctionWords,
  segmentation,
} from "../schema.js";
import { normalizeWord } from "./orthography.js";
import { defaultIndex, type FormIndex, PERSONS, type Verb, type VerbForm, withSuffix } from "./verbs.js";

interface Affix {
  form: string;
  tag: string;
  features: Record<string, string>;
  after: "C" | "V" | "UU" | "DA" | "Y" | "ADJ" | null;
  posHint: string | null;
}
interface PeeledAffix {
  affix: Affix;
  /** The first slot holding this affix, as an affix may appear in two. */
  slot: string;
}
type Slot = readonly [name: string, affixes: readonly PeeledAffix[]];

const ZWNJ = "‌";
const SOLID_VOWELS = "اەۆێ"; // ا ە ۆ ێ

const firstSlot = new Map<string, string>();
const SLOTS: readonly Slot[] = (CKB_SLOTS as unknown as [string, Affix[]][]).map(([name, affixes]) => [
  name,
  affixes.map((affix) => {
    const key = JSON.stringify(affix);
    if (!firstSlot.has(key)) firstSlot.set(key, name);
    return { affix, slot: firstSlot.get(key) as string };
  }),
]);

const fullScoreWords = new Set<string>(CKB_FULL_SCORE_WORDS);
const derivedTags = new Set<string>(CKB_DERIVED_TAGS);
const cliticAdpositions: readonly string[] = CKB_CLITIC_ADPOSITIONS;
const encliticTags = new Set<string>(CKB_ENCLITIC_TAGS);
const SHORT_DERIVATIONS = new Set(["گەر", "چی", "وان", "ساز", "مەند", "ناک", "خانە"]);
const SHORT_STEM_TAGS = new Set(["AGENT", "POSSR", "DIM", "SCIENCE", "PLACE"]);
/**
 * Nouns whose final ی belongs to the stem: never stem + ezafe or clitic ی (قوتابی هات, not قوتاب+ی).
 * Their ezafe is written یی: قوتابیی باش. Without a lexicon these must be listed.
 */
const I_STEMS = new Set<string>(CKB_I_STEMS);
/**
 * Common adjectives, so that a bare modifier after the ezafe is an adjective without a lexicon
 * (کتێبێکی نوێ, پیاوێکی باش). A word missing here stays a noun modifier: پیاوێکی هەولێر.
 */
const COMMON_ADJECTIVES = new Set<string>(CKB_COMMON_ADJECTIVES);
const PERSON_TAGS = new Set(["1PL", "2PL", "3PL", "1SG", "2SG", "3SG"]);
const SET2 = CKB_SET2 as Record<string, string>;

/**
 * The place ending of قوتابخانە, نەخۆشخانە, کوردستان, دارستان, if the stem is long enough: shorter
 * words ending in ستان are usually plurals or clitics (دۆست+ان, دەس+تان).
 */
function placeNoun(stem: string): string | null {
  for (const [end, size] of CKB_PLACE_ENDINGS as [string, number][]) {
    if (stem.endsWith(end) && length(stem) >= size) return end;
  }
  return null;
}

/** Which marker comes last when a third person agent and an object ending share a past verb. */
export type PersonOrder = "both" | "agent_last" | "agent_first" | "agent_last_3sg";
const PERSON_ORDERS = CKB_PERSON_ORDERS as readonly string[];
const OPEN_TAGS = new Set(["NISBA", "ABST", "ADVZ", "SCIENCE", "DIM"]);
const CLOSED_POS = new Set(["PRON", "DET", "NUM"]);
/** After a verb-internal یش. */
const additiveTails = new Set<string>(CKB_ADDITIVE_TAILS);
const PREVERB_LIST = CKB_PREVERBS as readonly string[];
/** What an object clitic can follow at the start of a verb: دە+ت+بینم, ب+م+گرە, هەڵ+ی+دەگرم. */
const CLITIC_HEADS = ["دە", "نا", "ب", "نە", "مە", ...PREVERB_LIST];
const CLITIC_LIST = CKB_CLITICS as readonly string[];
const CLITICS_LONGEST_FIRST = [...CLITIC_LIST].sort((a, b) => length(b) - length(a));
const OBJECT_PERSONS = new Set<string>(PERSONS);
/** The agent persons that can take a patient ending after them. */
const SPEECH_PERSONS = new Set(["1sg", "2sg", "1pl", "2pl"]);

let functionWordTable: ReturnType<typeof parseFunctionWords> | undefined;

export function functionWords(): ReturnType<typeof parseFunctionWords> {
  functionWordTable ??= parseFunctionWords(CKB_FUNCTION_WORDS_TSV);
  return functionWordTable;
}

/**
 * هەیە and نییە are the existential in running text. Its person forms (هەن, نیم, نیە …) are a verb only
 * standing alone: هەنێک, نیەکان and بە+هەن are read as if the person forms were not listed.
 */
const BASE_EXISTENTIALS = new Set(["هەیە", "نییە"]);

/** هەیت, هەین, هەن, نیم, نیت, نین, نیە: a verb only standing alone, and never an infinitive. */
export function existentialPersonForms(): ReadonlySet<string> {
  const out = new Set<string>();
  for (const [word, [, features]] of functionWords()) {
    if (features["existential"] === "yes" && !BASE_EXISTENTIALS.has(word)) out.add(word);
  }
  return out;
}

/**
 * Phonological, not orthographic: a final و or ی after a vowel letter is a glide. پیاو and چای end
 * in consonants, while کوردی and دوو end in vowels.
 */
export function endsWithVowel(stem: string): boolean {
  if (stem === "") return false;
  const last = stem.at(-1) as string;
  if (SOLID_VOWELS.includes(last)) return true;
  if (last === "و" || last === "ی") {
    const before = stem.at(-2);
    if (before === last) return true;
    return !(before !== undefined && SOLID_VOWELS.includes(before));
  }
  return false;
}

const after = (stem: string, afterConsonant: string, afterVowel: string) =>
  stem + (endsWithVowel(stem) ? afterVowel : afterConsonant);

/** The nominal forms of a noun, as cell and form. A cell's form is null where it does not exist. */
export function decline(stem: string): [cell: string, form: string | null][] {
  // وو takes the consonant endings: خانووەکە, خانووێک, خانووان
  const uu = stem.endsWith("وو");
  const vowel = endsWithVowel(stem) && !uu;
  const last = stem.at(-1);
  const glide = vowel && (last === "ی" || last === "ێ");
  const definiteSingular = stem + (glide ? "یەکە" : vowel ? "کە" : "ەکە");
  const definitePlural = stem + (glide ? "یەکان" : vowel ? "کان" : "ەکان");
  const ending = (afterConsonant: string, afterVowel: string) =>
    uu ? stem + afterConsonant : after(stem, afterConsonant, afterVowel);
  return [
    ["bare", stem],
    ["def.sg", definiteSingular],
    ["def.pl", definitePlural],
    ["ind.sg", ending("ێک", "یەک")],
    ["pl", stem.endsWith("ە") ? null : ending("ان", "یان")],
    ["ezafe", `${stem}ی`],
    ["dem", ending("ە", "یە")],
    ["ind.ezafe", ending("ێکی", "یەکی")],
    ["def.sg.add", `${definiteSingular}ش`],
    ...PERSONS.map((p, i): [string, string] => [`def.sg+${p}`, definiteSingular + CKB_CLITICS[i]]),
    ...PERSONS.map((p, i): [string, string] => [`bare+${p}`, stem + CKB_CLITICS[i]]),
  ];
}

/** Can `prefix` stand before the marker دە? Nothing, a preverb, نە and one clitic: نەی+دە, هەڵم+دە. */
function verbHead(prefix: string): boolean {
  for (const pre of ["", ...PREVERB_LIST]) {
    if (!prefix.startsWith(pre)) continue;
    const rest = prefix.slice(pre.length);
    if (rest === "" || rest === "نە" || CLITIC_LIST.includes(rest)) return true;
    if (CLITIC_LIST.some((clitic) => rest === `نە${clitic}` || rest === `${clitic}نە`)) return true;
  }
  return false;
}

/** `form` less a leading subjunctive ب; a clitic after it goes back to the end: بمکرد gives کردم. */
function withoutB(form: string): string[] {
  if (!form.startsWith("ب") || length(form) < 4) return [];
  const out = [form.slice(1)];
  for (const clitic of CLITICS_LONGEST_FIRST) {
    if (form.startsWith(clitic, 1) && length(form) > length(clitic) + 3) {
      out.push(form.slice(1 + clitic.length) + clitic);
    }
  }
  return out;
}

type Features = Record<string, string>;
/** A shorter form, the features the element adds, which readings it allows, and whether only core verbs count. */
type Rewrite = [
  shorter: string,
  extra: Features,
  test: (features: Features, verb: Verb) => boolean,
  coreOnly: boolean,
];
type FallbackHit = [form: VerbForm, object: string | null, extra: Features];

type Candidate = [stem: string, segments: PeeledAffix[]];

function peel(word: string, slot: number, segments: PeeledAffix[], out: Candidate[]): void {
  out.push([word, [...segments]]);
  if (out.length > 400) return;
  for (let i = slot; i < SLOTS.length; i++) {
    const [name, affixes] = SLOTS[i] as Slot;
    if (name === "ADD2" && segments.some(({ affix }) => affix.tag === "ADD")) continue;
    for (const peeled of affixes) {
      const { affix } = peeled;
      if (!word.endsWith(affix.form)) continue;
      const stem = word.slice(0, -affix.form.length);
      if (length(stem.replaceAll(ZWNJ, "")) < 2) continue;
      if (affix.after === "UU" && !stem.endsWith("وو")) continue;
      // ماڵ+دا+م, not سە+دا+م
      if (affix.after === "DA" && (!stem.endsWith("دا") || length(stem) < 5)) continue;
      if (affix.after === "Y" && !(stem.endsWith("ی") && length(stem) > 3)) continue;
      if (affix.after === "ADJ" && !COMMON_ADJECTIVES.has(stem)) continue;
      if (affix.after === "C" && endsWithVowel(stem)) continue;
      if (affix.after === "V" && !endsWithVowel(stem)) continue;
      peel(trimEnd(stem, ZWNJ), i + 1, [peeled, ...segments], out);
    }
  }
}

/** Stem, object (P) and agent (A) of a verb whose two markers have a contested order: گرت+م+یان. */
function markerSegments(word: string, form: VerbForm, object: string): [string, string][] {
  const order = form.features["order"];
  const agent = String(form.features["agent"] ?? "None");
  const base = form.form;
  const a = SET2[agent] ?? "";
  if (!order || !a || !word.startsWith(base)) return [[word, "VERB"]];
  const pTag = `P.${(object.split("|")[0] as string).toUpperCase()}`;
  const aTag = `A.${agent.toUpperCase()}`;
  const tail = word.slice(base.length);
  if (order === "agent_last" && tail.endsWith(a) && tail.length > a.length) {
    return [
      [base, "VERB"],
      [tail.slice(0, -a.length), pTag],
      [a, aTag],
    ];
  }
  if (order === "agent_first" && tail.startsWith(a) && tail.length > a.length) {
    return [
      [base, "VERB"],
      [a, aTag],
      [tail.slice(a.length), pTag],
    ];
  }
  if (
    order === "agent_first" &&
    a.startsWith("ی") &&
    base.endsWith("ی") &&
    tail.startsWith(a.slice(1)) &&
    tail.length > a.length - 1
  ) {
    // One ی written for two: بینی+ان+ین
    return [
      [base, "VERB"],
      [a.slice(1), aTag],
      [tail.slice(a.length - 1), pTag],
    ];
  }
  if (order === "agent_first" && base.endsWith(a) && tail) {
    // The agent inside the listed form: گرتم+یان
    return [
      [base.slice(0, -a.length), "VERB"],
      [a, aTag],
      [tail, pTag],
    ];
  }
  return [[word, "VERB"]];
}

/**
 * Rank-ordered readings of Central Kurdish tokens: every way of peeling suffixes, then scored.
 *
 * `personOrder` settles a point the sources disagree on: which marker comes last when a third person
 * agent and an object ending share a past verb with no other host. "agent_last": گرت+م+ی, گرت+م+یان;
 * "agent_first": گرت+ی+م, گرت+یان+م; "agent_last_3sg" (Wirya Omer Amin, رێزمانی کار): agent last only
 * for a third person singular agent, agent first otherwise, the object always a set-2 ending; "both"
 * (the default) accepts every order and ranks agent-last first where one spelling allows both readings.
 */
export class CkbAnalyzer {
  // A private copy: withoutFunctionWord takes an entry out for a moment.
  private readonly fw = new Map(functionWords());
  private readonly bareFw = existentialPersonForms();

  constructor(
    private readonly lexicon: LexiconLike = emptyLexicon,
    private readonly verbs: FormIndex = defaultIndex(),
    private readonly personOrder: PersonOrder = "both",
  ) {
    if (!PERSON_ORDERS.includes(personOrder)) {
      throw new RangeError(`personOrder must be one of ${PERSON_ORDERS.join(", ")}, not '${personOrder}'`);
    }
  }

  private known(word: string): boolean {
    return this.lexicon.has(word) || this.fw.has(word) || I_STEMS.has(word);
  }

  /** شەش+ەم, سێ+یەم: a cardinal numeral with the ordinal ending. */
  private ordinal(stem: string): boolean {
    if (this.fw.get(stem)?.[1]["numtype"] === "ord") return true;
    for (const suffix of ["یەم", "ەم"]) {
      const base = stem.slice(0, -suffix.length);
      if (stem.endsWith(suffix) && base !== "" && (suffix === "ەم" || endsWithVowel(base))) {
        if (this.fw.get(base)?.[0] === "NUM" || this.lexicon.posOf(base).has("NUM")) return true;
      }
    }
    return false;
  }

  private stemScore(stem: string): number {
    // Above the accidental readings: دەیەم is "tenth" before "my decade".
    if (this.ordinal(stem)) return 8;
    if (this.fw.has(stem) && !fullScoreWords.has(stem)) return 4;
    if (this.lexicon.has(stem)) return 5 + Math.log1p(this.lexicon.freq(stem)) / 4;
    if (this.fw.has(stem)) return 4;
    // قوتابخانە kept whole (not قوتابخ+ان+ە); قوتابی is not قوتاب+ی.
    if (placeNoun(stem) || I_STEMS.has(stem) || COMMON_ADJECTIVES.has(stem)) return 2;
    const frequency = this.lexicon.freq(stem);
    return -3 + (frequency ? Math.log1p(frequency) / 3 : 0);
  }

  private choosePos(stem: string, hint: string | null, inflected: boolean): string {
    const functionWord = this.fw.get(stem);
    // ئەوانە+ی stays a pronoun.
    if (functionWord && CLOSED_POS.has(functionWord[0])) return functionWord[0];
    const listed = this.lexicon.posOf(stem);
    const known = new Set(listed.size > 0 ? listed : COMMON_ADJECTIVES.has(stem) ? ["ADJ"] : []);
    // An infinitive with nominal suffixes is a verbal noun.
    if (inflected) known.delete("VERB");
    if (functionWord) known.add(functionWord[0]);
    if (hint && (known.has(hint) || known.size === 0)) return hint;
    for (const pos of CKB_POS_PRIORITY) if (known.has(pos)) return pos;
    return hint ?? "NOUN";
  }

  private nominal(word: string, prefix: [string, string][]): Analysis[] {
    const candidates: Candidate[] = [];
    peel(word, 0, [], candidates);
    return candidates.flatMap(([stem, segments]) => {
      if (this.bareFw.has(stem) && (segments.length > 0 || prefix.length > 0)) {
        return this.withoutFunctionWord(stem, () => this.nominalOne(word, prefix, stem, segments));
      }
      return this.nominalOne(word, prefix, stem, segments);
    });
  }

  /** Runs fn with stem not listed as a function word. */
  private withoutFunctionWord<T>(stem: string, fn: () => T): T {
    const entry = this.fw.get(stem);
    this.fw.delete(stem);
    try {
      return fn();
    } finally {
      if (entry) this.fw.set(stem, entry);
    }
  }

  private nominalOne(
    word: string,
    prefix: [string, string][],
    peeledStem: string,
    segments: Candidate[1],
  ): Analysis[] {
    {
      let stem = peeledStem;
      const inLexicon = this.lexicon.has(stem);
      let score = this.stemScore(stem);
      // قوتابی is a stem: قوتاب+ی is never the reading, not even before a modifier.
      if (segments[0]?.affix.form === "ی" && I_STEMS.has(`${stem}ی`)) return [];
      // The unwritten glide (کوردیە) only right on a known ی-word: not بار+زانی+ە, سۆز+ان+ی+ە.
      if (segments.some(({ affix }, k) => affix.after === "Y" && (k > 0 || !this.known(stem)))) return [];
      // باش+ن "they are good" takes no preposition: بەتاڵن is بەتاڵ+ن, not بە+تاڵ+ن.
      if (prefix.length > 0 && segments.some(({ affix }) => affix.after === "ADJ")) return [];
      const features: Record<string, string> = {};
      let posHint: string | null = null;
      let previousSlot: string | null = null;
      for (const peeled of segments) {
        const { affix, slot } = peeled;
        const { form, tag } = affix;
        const size = length(form);
        score -= 0.4 + (size === 1 && !inLexicon ? 0.5 : 0);
        // Long affixes are rarely accidental string matches.
        score += size >= 3 ? 0.9 : size === 2 ? 0.4 : 0;
        // ەکە+م, ەکان+ی: an enclitic after a definite suffix.
        if (size === 1 && previousSlot === "NUMDEF") score += 0.6;
        previousSlot = slot;
        if (OPEN_TAGS.has(tag) && !inLexicon) score -= 1.5;
        // Short and easily accidental.
        if (SHORT_DERIVATIONS.has(form) && !inLexicon) score -= 3;
        // سە+یلە+م is not a diminutive.
        if (SHORT_STEM_TAGS.has(tag) && form !== "کار" && form !== "دار" && length(stem) < 3) score -= 12;
        // پیاوێکە is پیاو+ێک+ە.
        if ((form === "ێکە" || form === "ێکان") && !this.lexicon.has(`${stem}ی`)) score -= 12;
        // بێ+کار is the prefix, not a preposition with an agent suffix.
        if (derivedTags.has(tag) && this.fw.has(stem)) score -= 6;
        const upTo = segments.findIndex((other) => other.affix === affix);
        const inner =
          stem +
          segments
            .slice(0, upTo + 1)
            .map((other) => other.affix.form)
            .join("");
        // A listed word stays whole: کوردستان+ە, not کورد+ستان+ە.
        if ((slot === "DERIV" || slot === "PL0") && this.lexicon.has(inner)) score -= 3;
        // هەندێک+یش, not هەند+ێک+یش.
        if (this.fw.has(inner) && !this.fw.has(stem)) score -= 3;
        // Short and easily accidental: لە+سێ, not لەس+ێ.
        if (form === "ێ" || form === "ەک") score -= inLexicon ? 1.5 : 3.5;
        // Final only: سەرەک+ی, not سەر+ەک+ی.
        if (form === "ەک" && peeled !== segments.at(-1)) score -= 6;
        // After ا it is ایی or a listed word: کۆتایی; یی follows ە ۆ ێ: سنەیی, شنۆیی.
        if (form === "یی" && stem.endsWith("ا")) score -= 12;
        // ڕەش+ایی, not کۆت+ایی.
        if (form === "ایی" && !this.lexicon.posOf(stem).has("ADJ")) score -= 12;
        // ین makes the attributive ordinal only: شەشەمین ساڵ.
        if (tag === "ORD" && !(affix === segments[0]?.affix && this.ordinal(stem))) score -= 12;
        // A typo for لەگەڵ, not لە+گەل.
        if (tag === "PL.GEL" && this.fw.has(stem)) score -= 6;
        const next = segments[upTo + 1];
        if (
          form === "ان" &&
          tag === "PL" &&
          next !== undefined &&
          PERSON_TAGS.has(next.affix.tag) &&
          length(stem) >= 2 &&
          !endsWithVowel(stem) &&
          !this.fw.has(stem) &&
          !COMMON_ADJECTIVES.has(stem) &&
          !this.verbs.verbs.has(`${stem}ان`)
        ) {
          // Plural and possessor stack: دۆست+ان+تان, ژن+ان+مان; not on گوزەران, وەرگێڕان, تاڵان, خۆمان, ئەوان.
          score += 0.1;
        }
        // Ranked below a listed or standard reading.
        if (affix.features["spelling"] === "informal") score -= 1;
        // A listed word stays whole.
        if ((tag === "E" || tag === "PL+E") && (this.lexicon.has(word) || this.fw.has(word))) score -= 3;
        // مامۆستایەکە reads first as the definite allomorph یەکە.
        if (tag === "E" && upTo > 0 && segments[upTo - 1]?.affix.form === "یەک") score -= 0.5;
        if (
          (form === "ەکە" || form === "ەکان") &&
          length(stem) > 2 &&
          stem.endsWith("ی") &&
          "اۆێوە".includes(stem.at(-2) as string)
        ) {
          // Unlisted مامۆستای+ەکە: the glide reading مامۆستا+یەکە comes first; a listed ezafe form (نامەی) loses to نامە+یەکە.
          if (!this.lexicon.has(stem)) score -= 0.2;
          else if (this.lexicon.has(stem.slice(0, -1))) score -= 0.5;
        }
        if (tag.startsWith("VOC")) {
          // Only on a listed word, alone: کچ+ینە, but not شیرینە (listed); ێ stays behind the indefinite.
          if (!inLexicon || segments.length > 1) score -= 12;
          else if (tag === "VOC.PL" && this.notPluralVocative(word, stem)) score -= 12;
          // ینە is rare in running text: ranked low, still returned.
          score -= tag === "VOC" ? 0.2 : 3;
        }
        // A verb is a verb: بووە, کردە, نیشاندام.
        if (
          (tag === "E" || tag.startsWith("COP")) &&
          (this.verbs.lookup(word).length > 0 || this.verbs.lookup(word.slice(0, -form.length)).length > 0)
        ) {
          score -= 12;
        }
        Object.assign(features, affix.features);
        posHint ??= affix.posHint;
      }
      const tags = segments.map(({ affix }) => affix);
      const results: Analysis[] = [];
      // The listed word behind a changed stem: ماس+ێکە is ماسی, پەنجەر+ان is پەنجەرە.
      if (tags.some(({ form }) => form === "ێکە" || form === "ێکان") && this.lexicon.has(`${stem}ی`)) {
        stem += "ی";
      } else if (this.lexicon.has(`${stem}ە`) && tags.some(({ tag }) => tag === "PL")) {
        const gain = this.stemScore(`${stem}ە`) - this.stemScore(stem);
        if (!this.lexicon.has(stem)) {
          score += gain;
          stem += "ە";
        } else if (
          tags.some(({ form, tag }) => form === "ان" && tag === "PL") &&
          !endsWithVowel(stem) &&
          !this.fw.has(stem) &&
          !this.lexicon.has(`${stem}ان`) &&
          !this.lexicon.has(word) &&
          this.verbs.lookup(word).length === 0
        ) {
          // Both listed: پەنجەر+ان or پەنجەرە with ە dropped; the commoner word wins (پەنجەرە, but شار).
          // Not after a vowel (خۆیان), not for a verb (نامان, دایان), and not when the plural or the
          // whole word is listed (پلان, کێشان, کۆبانی).
          results.push(
            this.nominalResult(
              word,
              prefix,
              `${stem}ە`,
              segments,
              { ...features },
              posHint,
              score + gain - 0.3,
            ),
          );
        }
      }
      results.push(this.nominalResult(word, prefix, stem, segments, features, posHint, score));
      return results;
    }
  }

  /**
   * ینە is rarely the vocative in running text: ڕەنگین+ە, زێڕین+ە, چوارەمین+ە, بە+زۆرینە.
   *
   * Keep it for a noun (or a noun listed as ADJ, like کوڕ) whose ین-form is not listed or is rare
   * (کوڕ+ینە; کوڕین is under 1% of کوڕ).
   */
  private notPluralVocative(word: string, stem: string): boolean {
    const known = this.lexicon.posOf(stem);
    if (this.lexicon.has(word) || this.ordinal(stem) || !(known.has("NOUN") || known.has("ADJ"))) return true;
    // کردین+ە, بمێنین: a verb with the directional ە.
    if (this.verbs.lookup(`${stem}ین`).length > 0) return true;
    // بە+زۆرینە, لە+چینە.
    if (["بە", "لە", "بۆ"].some((p) => word.startsWith(p) && this.lexicon.has(word.slice(p.length))))
      return true;
    return this.lexicon.freq(`${stem}ین`) * 100 >= Math.max(this.lexicon.freq(stem), 1);
  }

  private nominalResult(
    word: string,
    prefix: [string, string][],
    stem: string,
    segments: PeeledAffix[],
    features: Record<string, string>,
    posHint: string | null,
    baseScore: number,
  ): Analysis {
    let score = baseScore;
    const tags = segments.map(({ affix }) => affix);
    let pos = this.choosePos(stem, posHint, segments.length > 0);
    if (this.ordinal(stem)) {
      pos = "ADJ";
      features["numtype"] ??= "ord";
    }
    const functionWord = this.fw.get(stem);
    if (functionWord && segments.length === 0) {
      pos = functionWord[0];
      Object.assign(features, functionWord[1]);
    } else if (cliticAdpositions.includes(stem) && tags.every(({ tag }) => encliticTags.has(tag))) {
      pos = "ADP";
      features["adptype"] = "bare";
      score += 5;
    }
    const written =
      segments.length > 0
        ? word.slice(0, word.length - tags.reduce((total, { form }) => total + form.length, 0))
        : stem;
    const stemSegments: [string, string][] = [[written, "STEM"]];
    const end = placeNoun(stem);
    if (end && written === stem) {
      // قوتاب+خانە, کورد+ستان: a derived place noun, its lemma the whole word.
      stemSegments.splice(0, 1, [stem.slice(0, -end.length), "STEM"], [end, "PLACE"]);
      features["derivation"] ??= "place";
    }
    return {
      surface: prefix.map(([morph]) => morph).join("") + word,
      lemma: stem,
      pos,
      features,
      segments: [
        ...prefix,
        ...stemSegments,
        ...segments.map(({ affix }): [string, string] => [affix.form, affix.tag]),
      ],
      score: round(score - 0.3 * prefix.length, 3),
    };
  }

  /** بە+خێرا+یی, بە+جوان+ی: the adverbs of manner, when the middle is a known word. */
  private manner(word: string): Analysis[] {
    const out: Analysis[] = [];
    if (!word.startsWith("بە")) return out;
    for (const end of ["یی", "ی"]) {
      const stem = word.slice(2, -end.length);
      const known = this.lexicon.posOf(stem);
      if (word.endsWith(end) && length(stem) >= 3 && (known.has("ADJ") || known.has("NOUN"))) {
        out.push({
          surface: word,
          lemma: stem,
          pos: "ADV",
          features: { derivation: "manner" },
          segments: [
            ["بە", "CONFIX.BE"],
            [stem, "STEM"],
            [end, "CONFIX.Y"],
          ],
          score: this.stemScore(stem) - 0.3,
        });
      }
    }
    return out;
  }

  /** Two clitics on one adposition: بۆ+م+ی (بۆمی نووسی "he wrote to me"). */
  private stackedAdposition(word: string): Analysis[] {
    const out: Analysis[] = [];
    const clitics = CKB_CLITICS as readonly string[];
    for (const host of cliticAdpositions) {
      if (!word.startsWith(host)) continue;
      const rest = word.slice(host.length);
      for (const first of clitics) {
        const second = rest.slice(first.length);
        if (rest.startsWith(first) && clitics.includes(second)) {
          out.push({
            surface: word,
            lemma: host,
            pos: "ADP",
            features: { adptype: "bare" },
            segments: [
              [host, "STEM"],
              [first, "CLITIC"],
              [second, "CLITIC"],
            ],
            score: 8,
          });
        }
      }
    }
    return out;
  }

  /** بێ+کار, ها+و: only when the remainder is a known word. */
  private prefixed(word: string): Analysis[] {
    const out: Analysis[] = [];
    for (const [pre, tag] of CKB_DERIV_PREFIXES as [string, string][]) {
      const rest = word.slice(pre.length);
      if (word.startsWith(pre) && length(rest) >= 2 && this.lexicon.has(rest)) {
        out.push({
          surface: word,
          lemma: word,
          pos: "ADJ",
          features: { derivation: tag.toLowerCase() },
          segments: [
            [pre, tag],
            [rest, "STEM"],
          ],
          score: this.stemScore(rest) - 0.3,
        });
      }
    }
    return out;
  }

  /** Two known content words, with or without a linker. Scored below any known or function stem. */
  private compound(word: string): Analysis[] {
    const out: Analysis[] = [];
    for (let i = 2; i < length(word) - 1; i++) {
      const left = word.slice(0, i);
      if (!this.lexicon.has(left) || this.fw.has(left)) continue;
      for (const link of CKB_INTERFIXES as string[]) {
        const right = word.slice(i + link.length);
        if (
          word.startsWith(link, i) &&
          length(right) >= 2 &&
          this.lexicon.has(right) &&
          !this.fw.has(right)
        ) {
          out.push({
            surface: word,
            lemma: word,
            pos: "NOUN",
            features: { compound: link || "zero" },
            segments: [
              [left, "STEM"],
              ...(link ? ([[link, "LINK"]] as [string, string][]) : []),
              [right, "STEM"],
            ],
            score: 3,
          });
        }
      }
    }
    return out;
  }

  /**
   * Forms with a pronoun object: دەتبینم, هەڵیدەگرم, بمگرە, بینیمیت, گرتمی, بردینیان. They multiply the paradigm
   * by six, so they are recognised by stripping the object and looking the rest up, not listed. A reading needs
   * a transitive verb, and a first or second person object must differ from the subject.
   */
  private objectClitic(word: string): [form: VerbForm, object: string][] {
    const found: [VerbForm, string][] = [];
    const verbOf = (form: VerbForm) =>
      this.verbs.verbs.get(form.lemma) as NonNullable<ReturnType<typeof this.verbs.verbs.get>>;
    const transitive = (form: string, coreOnly: boolean) =>
      this.verbs.lookup(form).filter((f) => {
        const verb = verbOf(f);
        return verb.transitive && (verb.source === "core" || !coreOnly);
      });
    const add = (
      form: string,
      object: string,
      ok: (features: Record<string, string>) => boolean,
      coreOnly: boolean,
    ) => {
      for (const f of transitive(form, coreOnly)) {
        // "I see me" needs خۆ; only a third person can differ from a subject of the same person.
        const subject = f.features["person"] ?? f.features["agent"] ?? "None";
        if (ok(f.features) && (object.startsWith("3") || !subject.includes(object))) found.push([f, object]);
      }
    };
    const isPresent = (features: Record<string, string>, clitic: string) => {
      // No "see yourself" order.
      if (features["mood"] === "imperative") return clitic !== "ت" && clitic !== "تان";
      return features["tense"] === "present" && !("voice" in features) && "person" in features;
    };
    const isPast = (features: Record<string, string>) =>
      features["tense"] === "past" &&
      features["aspect"] === "perfective" &&
      !("polarity" in features) &&
      !("voice" in features);

    for (const [i, clitic] of (CKB_CLITICS as string[]).entries()) {
      const object = PERSONS[i] as string;
      // دە+ت+بینم, بم+گرە, and on a preverb هەڵ+ی+دەگرم, ڕا+م+بهێنە
      for (const head of CLITIC_HEADS) {
        if (!word.startsWith(head) || !word.startsWith(clitic, head.length)) continue;
        const rest = word.slice(head.length + clitic.length);
        if (length(rest) >= 2) {
          // A short remainder is too easily another word on a guessed verb: دەیلی
          add(head + rest, object, (features) => isPresent(features, clitic), length(rest) < 4);
        }
      }
    }
    // یان is not an object here: "I caught them" is گرت+م+ن, never گرتمیان (Wirya Omer Amin).
    for (const [end, object] of [
      ["یت", "2sg"],
      ["م", "1sg"],
      ["ین", "1pl"],
      ["ن", "2pl|3pl"],
    ] as const) {
      // بینیم+یت, ڕامهێنا+یت. Core verbs only: on guessed ones these match other words (بریتین, بریتانی, درامی).
      if (word.endsWith(end) && length(word) > length(end) + 2) {
        add(
          word.slice(0, -end.length),
          object,
          (features) =>
            isPast(features) && ["1sg", "2sg", "1pl", "2pl"].includes(features["agent"] as string),
          true,
        );
      }
    }
    // The agent clitic stands before the stem, so any agent may be followed by a patient ending.
    const frontedAgent = (features: Features) => {
      if (!OBJECT_PERSONS.has(features["agent"] as string) || "voice" in features || "mood" in features)
        return false;
      // نەیانبینیبوو+م
      if (features["tense"] === "past_perfect") return features["polarity"] === "neg";
      return (
        features["tense"] === "past" &&
        (features["polarity"] === "neg" || features["aspect"] === "progressive")
      );
    };
    const finalAgent = (features: Features) =>
      ["present_perfect", "past_perfect", "past_subj", "pluperfect_subj"].includes(
        features["tense"] as string,
      ) &&
      !("polarity" in features) &&
      !("voice" in features) &&
      SPEECH_PERSONS.has(features["agent"] as string);
    // The same endings in the other past tenses (the patient slot of Ahmadi 2021, Table 1).
    for (const [end, object] of [
      ["یت", "2sg"],
      ["م", "1sg"],
      ["ین", "1pl"],
      ["ن", "2pl|3pl"],
    ] as const) {
      if (!word.endsWith(end) || length(word) <= length(end) + 3) continue;
      const rest = word.slice(0, -end.length);
      add(rest, object, frontedAgent, true); // نەمدەکرد+ن, دەیانکرد+ین
      // بینیبووم+ن, کردبام+ن
      add(rest, object, (features) => finalAgent(features) && features["tense"] !== "present_perfect", true);
      // کردووم+ن
      add(
        `${rest}ە`,
        object,
        (features) => finalAgent(features) && features["tense"] === "present_perfect",
        true,
      );
    }
    // A third person agent with an object ending: which comes last is contested (personOrder).
    const external = (stem: string) =>
      transitive(stem, true).filter((f) => isPast(f.features) && f.features["agent"] === "external");
    const order = this.personOrder;
    if (order !== "agent_first") {
      // Agent last: گرت+م+ی, برد+ین+یان. Wirya Omer Amin (رێزمانی کار, pp. 22-23) allows it only for a
      // third person singular agent, and only with a set-2 object ending: نارد+ن+ی, ناسی+ین+ی.
      const ends: [string, string][] = [
        ["م", "1sg"],
        ["یت", "2sg"],
        ["ین", "1pl"],
        ["ن", "2pl|3pl"],
      ];
      // گرتتی: spoken for گرتیتی (spelling=informal); مان, تان are never objects here.
      if (order !== "agent_last_3sg") ends.push(["ت", "2sg"]);
      const agents: [string, string][] =
        order === "agent_last_3sg"
          ? [["3sg", "ی"]]
          : [
              ["3sg", "ی"],
              ["3pl", "یان"],
            ];
      // Longest first, stable for equal lengths.
      const sorted = ends
        .map((e, i) => [e, i] as const)
        .sort(([a, i], [b, j]) => length(b[0]) - length(a[0]) || i - j)
        .map(([e]) => e);
      for (const [agent, clitic] of agents) {
        if (!word.endsWith(clitic)) continue;
        const bare = word.slice(0, -clitic.length);
        for (const [end, object] of sorted) {
          const stem = bare.slice(0, -end.length);
          if (bare.endsWith(end) && length(stem) >= 2) {
            // One ی written for two: ناسی+ین+ی is ناسینی.
            let forms = external(stem);
            if (forms.length === 0 && end.startsWith("ی")) forms = external(`${stem}ی`);
            const extra: Features = end === "ت" ? { spelling: "informal" } : {};
            for (const f of forms) {
              found.push([
                {
                  form: f.form,
                  lemma: f.lemma,
                  features: { ...f.features, ...extra, agent, order: "agent_last" },
                },
                object,
              ]);
            }
          }
        }
      }
    }
    if (order !== "agent_last") {
      // Agent first (Ahmadi 2021, 5.1): گرت+ی+م, گرت+یان+م, برد+یان+ین. ی+ن is left out: گرتین, بینین
      // are other words far more often than "he caught them".
      const agents: [string, string, [string, string][]][] = [
        [
          "3pl",
          "یان",
          [
            ["م", "1sg"],
            ["یت", "2sg"],
            ["ین", "1pl"],
            ["ن", "2pl|3pl"],
          ],
        ],
      ];
      if (order !== "agent_last_3sg") {
        agents.unshift([
          "3sg",
          "ی",
          [
            ["م", "1sg"],
            ["یت", "2sg"],
            ["ین", "1pl"],
          ],
        ]);
      }
      for (const [agent, clitic, ends] of agents) {
        for (const [end, object] of ends) {
          const marker = clitic + end;
          const stem = word.slice(0, -marker.length);
          if (word.endsWith(marker) && length(stem) >= 2) {
            // بینی+یان+ین is written بینییانین, or with one ی (بینیانین, بینییت): restore it.
            let forms = external(stem);
            if (forms.length === 0) forms = external(`${stem}ی`);
            for (const f of forms) {
              found.push([
                { form: f.form, lemma: f.lemma, features: { ...f.features, agent, order: "agent_first" } },
                object,
              ]);
            }
          }
        }
      }
    }
    return found;
  }

  /**
   * Ways to take one productive element off a verb form. These elements multiply every paradigm cell, so
   * they are stripped and never listed. The inventory is the verb template of Ahmadi (2021, Table 1): the
   * additive یش inside the verb, the directional ە, the particle ەوە, the conditional ایە, and the marker
   * ئە for دە (Ahmadi et al. 2024, Table 4).
   */
  private rewrites(word: string): Rewrite[] {
    const out: Rewrite[] = [];
    const finite = (features: Features) => "person" in features || "agent" in features;

    // ئەچم, ئەیکەم, نەیئەکرد, هەڵئەگرم
    const i = word.indexOf("ئە");
    if (i >= 0 && verbHead(word.slice(0, i))) {
      out.push([`${word.slice(0, i)}دە${word.slice(i + 2)}`, { variant: "dialect_ae" }, finite, true]);
    }
    // ەوە on a verb the list has without it: دەیخۆمەوە, خواردیانەوە, کڕیومەتەوە, بیخۆرەوە
    for (const cut of [2, 3, 4]) {
      const base = word.slice(0, -cut);
      const tail = word.slice(-cut);
      if (length(base) < 3 || !tail.endsWith("وە")) continue;
      if (withSuffix(base, "ەوە") === word) {
        out.push([
          base,
          { particle: "ewe" },
          (features, verb) =>
            finite(features) &&
            !verb.suffix &&
            !("goal" in features) &&
            features["tense"] !== "present_perfect",
          false,
        ]);
      } else if (tail === "تەوە" && base.endsWith("ە")) {
        out.push([
          base,
          { particle: "ewe" },
          (features, verb) => !verb.suffix && features["tense"] === "present_perfect",
          false,
        ]);
      } else if (tail === "رەوە" && "ەۆێ".includes(base.at(-1) as string)) {
        out.push([
          base,
          { particle: "ewe" },
          (features, verb) => !verb.suffix && features["mood"] === "imperative",
          false,
        ]);
      }
    }
    // Regional shapes of ەوە (Ahmadi et al. 2024, Table 4): ەوانێ in Sulaymaniyah, ەو in Sanandaj.
    if (word.endsWith("ەوانێ")) {
      out.push([`${word.slice(0, -5)}ەوە`, { particle_variant: "ewanê" }, finite, false]);
    } else if (word.endsWith("ەو") && length(word) >= 5) {
      out.push([`${word}ە`, { particle_variant: "ew" }, finite, false]);
    }
    // Directional ە: دەچمە, هاتنە, هاتیتە; تە after the perfect: هاتوومەتە
    if (word.endsWith("ە") && !CKB_VOWEL_END.includes(word.at(-2) as string)) {
      out.push([
        word.slice(0, -1),
        { goal: "yes" },
        (features) => finite(features) && !("goal" in features) && features["tense"] !== "present_perfect",
        true,
      ]);
    }
    if (word.endsWith("ەتە")) {
      out.push([
        word.slice(0, -2),
        { goal: "yes" },
        (features) => features["tense"] === "present_perfect",
        true,
      ]);
    }
    // Conditional ایە on the past: بکردایە, بهاتمایە, بمکردایە, نەهاتایە, کردبووایە
    const conditionalBase = word.endsWith("ایە") ? word.slice(0, -3) : "";
    if (length(conditionalBase) >= 2) {
      const conditional = (features: Features) =>
        (features["tense"] === "past" || features["tense"] === "past_perfect") &&
        features["aspect"] !== "progressive" &&
        !("mood" in features) &&
        !("goal" in features);
      for (const base of [conditionalBase, ...withoutB(conditionalBase)]) {
        out.push([base, { mood: "conditional" }, conditional, false]);
      }
    }
    // ب before the past subjunctive: بهاتبام, بمکردبا
    for (const base of withoutB(word)) {
      out.push([
        base,
        {},
        (features) =>
          (features["tense"] === "past_subj" || features["tense"] === "pluperfect_subj") &&
          !("polarity" in features),
        false,
      ]);
    }
    // Additive یش / ش: after the first element (نەشیکرد, هەڵیشیدەگرت) or before the ending (هاتیشم, کردمیش).
    // The first element must then be what it looks like: بشارین is not ب+ش+بارین.
    const heads = new Map<number, string>();
    for (const head of ["دە", "نە", "نا", "مە", "ئە", "ب", ...PREVERB_LIST]) {
      if (word.startsWith(head)) heads.set(head.length, head);
    }
    const afterHead =
      (head: string | undefined) =>
      (features: Features, verb: Verb): boolean => {
        if (!finite(features) || head === "دە" || head === "ئە" || head === undefined)
          return finite(features);
        if (PREVERB_LIST.includes(head)) return verb.preverb === head;
        if (head === "ب") {
          return (
            !("polarity" in features) &&
            (features["mood"] === "subjunctive" || features["mood"] === "imperative")
          );
        }
        return features["polarity"] === "neg";
      };
    for (let k = 1; k < word.length; k++) {
      const previous = word[k - 1] as string;
      for (const [mark, fits] of [
        ["یش", !"اەۆێ".includes(previous) && k > 1],
        ["ش", CKB_VOWEL_END.includes(previous) || k === 1],
      ] as const) {
        if (!fits || !word.startsWith(mark, k)) continue;
        const tail = word.slice(k + mark.length);
        if (
          (heads.has(k) || additiveTails.has(tail)) &&
          // نەخۆش+ن is the adjective. Checked last, as it is the costly test.
          !this.lexicon.has(word.slice(0, k + mark.length))
        ) {
          out.push([word.slice(0, k) + tail, { additive: "yes" }, afterHead(heads.get(k)), true]);
        }
      }
    }
    return out.filter(([shorter]) => length(shorter) >= 3);
  }

  /** Readings of `word` as a listed form plus up to three of the elements in `rewrites`. */
  private verbFallback(word: string, depth = 0): FallbackHit[] {
    const found: FallbackHit[] = [];
    for (const [shorter, extra, test, coreOnly] of this.rewrites(word)) {
      const ok = (form: VerbForm) => {
        const verb = this.verbs.verbs.get(form.lemma) as Verb;
        return !this.fw.has(form.lemma) && test(form.features, verb) && (verb.source === "core" || !coreOnly);
      };
      const listed = this.verbs.lookup(shorter);
      // A known word with a clitic is the nominal analysis: هێشتا+یە, داخەوە+ش
      if (listed.length === 0 && (this.lexicon.has(shorter) || this.fw.has(shorter))) continue;
      const direct: [VerbForm, string | null][] = [
        ...listed.map((form): [VerbForm, null] => [form, null]),
        ...this.objectClitic(shorter),
      ];
      let hits: FallbackHit[] = direct
        .filter(([form]) => ok(form))
        .map(([form, object]) => [form, object, extra]);
      if (hits.length === 0 && depth < 2) {
        hits = this.verbFallback(shorter, depth + 1)
          .filter(
            ([form, , more]) =>
              ok(form) &&
              Object.keys(extra).every((key) => !(key in more)) &&
              // دەچمەوە is not دەچمە + وە
              !("particle" in extra && "goal" in more),
          )
          .map(([form, object, more]) => [form, object, { ...more, ...extra }]);
      }
      found.push(...hits);
    }
    return found;
  }

  private verbal(word: string): Analysis[] {
    const out: Analysis[] = [];
    const listed = this.verbs.lookup(word).length > 0;
    const known = this.lexicon.has(word) || this.fw.has(word);
    const withoutPos = (features: Record<string, string>) => {
      const { pos: _pos, ...rest } = features;
      return rest;
    };
    if (!listed && !known) {
      for (const [form, object] of this.objectClitic(word)) {
        const features = withoutPos(form.features);
        let score = this.verbs.verbs.get(form.lemma)?.source === "core" ? 6 : 4.5;
        // One spelling, both orders possible: agent-last ranks first.
        if (features["order"] === "agent_first" && this.personOrder === "both") score -= 0.1;
        // نارد+ن+ی is far more often the verbal noun ناردن+ی "the sending of": an alternative only.
        if (object === "2pl|3pl" && features["order"] === "agent_last") score = -4.5;
        out.push({
          surface: word,
          lemma: form.lemma,
          pos: "VERB",
          features: { ...features, object, transitivity: "transitive" },
          segments: markerSegments(word, form, object),
          score,
        });
      }
    }
    if (out.length === 0 && length(word) >= 4 && !listed && !known) {
      for (const [form, object, extra] of this.verbFallback(word)) {
        const verb = this.verbs.verbs.get(form.lemma) as Verb;
        let lemma = form.lemma;
        // خواردنەوە is its own verb where the list has it.
        if (extra["particle"] === "ewe" && this.verbs.verbs.has(`${lemma}ەوە`)) lemma += "ەوە";
        const features: Features = { ...withoutPos(form.features), ...extra };
        if (object) features["object"] = object;
        features["transitivity"] = verb.transitive ? "transitive" : "intransitive";
        out.push({
          surface: word,
          lemma,
          pos: "VERB",
          features,
          segments: [[word, "VERB"]],
          // The one-letter additive is the weakest evidence: a known word with a clitic outranks it (نەخۆش+ن).
          score: "additive" in extra ? 4.3 : verb.source === "core" ? 6 : 4.5,
        });
      }
    }
    const forms = this.verbs.lookup(word);
    for (const form of forms) {
      // A verb guessed from a function word: یان.
      if (this.fw.has(form.lemma)) continue;
      const verb = this.verbs.verbs.get(form.lemma);
      let score =
        (verb === undefined || verb.source === "core" ? 7 : 5.5) + Math.log1p(this.lexicon.freq(word)) / 4;
      const functionWord = this.fw.get(word);
      // بێ the adposition, برا "brother".
      if (functionWord && (form.features["variant"] || functionWord[0] === "NOUN")) score -= 4;
      const rivals = forms.some((other) => other.lemma !== form.lemma);
      const agent = form.features["agent"];
      // A listed verb wins: دیاریکرد is دیاریکردن, not دیار+ی+کرد.
      if (verb?.light && rivals && agent !== undefined && agent !== "external") score -= 0.5;
      const features = withoutPos(form.features);
      if (features["form"] === "infinitive") score += 0.2;
      if (verb) features["transitivity"] = verb.transitive ? "transitive" : "intransitive";
      out.push({
        surface: word,
        lemma: form.lemma,
        pos: "VERB",
        features,
        segments: [[word, "VERB"]],
        score,
      });
    }
    return out;
  }

  analyze(token: string, normalized = false): Analysis[] {
    const word = normalized ? token : normalizeWord(token);
    if (word === "") return [];
    const verbal = this.verbal(word);
    let nominal = this.nominal(word, []);
    // دەبین+ە, نامین+ە are verbs, not vocatives.
    if (verbal.length > 0) nominal = nominal.filter((reading) => !("vocative" in reading.features));
    const results = [...verbal, ...nominal];
    const known = this.lexicon.has(word) || this.fw.has(word);
    for (const [pre, tag] of CKB_PROCLITICS as [string, string][]) {
      const rest = trimStart(word.slice(pre.length), ZWNJ);
      if (word.startsWith(pre) && length(rest) >= 2 && !known) {
        results.push(
          ...this.nominal(rest, [[pre, tag]]).filter((reading) => this.lexicon.has(reading.lemma)),
        );
      }
    }
    if (!known && this.verbs.lookup(word).length === 0) {
      results.push(
        ...this.prefixed(word),
        ...this.compound(word),
        ...this.stackedAdposition(word),
        ...this.manner(word),
      );
    }
    const best = new Map<string, Analysis>();
    for (const reading of results) {
      const key = `${segmentation(reading)}\0${gloss(reading)}\0${reading.pos}`;
      const existing = best.get(key);
      if (existing === undefined || reading.score > existing.score) best.set(key, reading);
    }
    // A stable sort: equal scores stay in the order they were first found, as in zimankit.
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  best(token: string): Analysis | null {
    return this.analyze(token)[0] ?? null;
  }

  lemmatize(token: string): string {
    return this.best(token)?.lemma ?? token;
  }
}

const ENCLITICS = ["مان", "تان", "یان", "م", "ت", "ی"];
const DEFINITES = ["ەکان", "یەکان", "کان", "ەکە", "یەکە", "کە"];

/** Take off a final pronominal enclitic, longest first. */
export function splitEnclitic(word: string): [stem: string, enclitic: string | null] {
  for (const clitic of ENCLITICS) {
    if (word.endsWith(clitic) && length(word) - length(clitic) >= 2)
      return [word.slice(0, -clitic.length), clitic];
  }
  return [word, null];
}

/** Take off a definiteness suffix. */
export function splitDefinite(word: string): [stem: string, suffix: string | null] {
  for (const suffix of DEFINITES) {
    if (word.endsWith(suffix) && length(word) - length(suffix) >= 2) {
      const stem = word.slice(0, -suffix.length);
      if (suffix.startsWith("ە") || endsWithVowel(stem)) return [stem, suffix];
    }
  }
  return [word, null];
}
