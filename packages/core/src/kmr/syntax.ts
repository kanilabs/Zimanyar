import {
  KMR_DIRECT_OF,
  KMR_DIRECT_PRONOUNS,
  KMR_OBLIQUE_PRONOUNS,
  KMR_PRONOUN_PERSON,
} from "../generated/tables.js";
import type { Analysis } from "../schema.js";
import { words } from "../tokenize.js";
import { KmrAnalyzer } from "./morphology.js";

/** What the checker needs of an analyzer, so a caller can supply a cached one. */
export interface WordAnalyzer {
  analyze(word: string): readonly Analysis[];
  best(word: string): Analysis | null;
}

const directPronouns = new Set(KMR_DIRECT_PRONOUNS);
const obliquePronouns = new Set(KMR_OBLIQUE_PRONOUNS);
const pronounPerson = KMR_PRONOUN_PERSON as Record<string, string>;
const directOf = KMR_DIRECT_OF as Record<string, string>;
const COMPLEMENTISERS = new Set(["ku", "ko"]);
const PREPOSITIONS = new Set(["di", "ji", "bi", "li", "bo", "ber", "ser", "nav", "ligel", "digel"]);
const PAST_TENSES = new Set(["past", "present_perfect", "past_perfect", "perfect_subj"]);
const SAME_FORM_FEATURES = ["tense", "mood", "polarity"] as const;

export interface Argument {
  token: string;
  index: number;
  case: string;
  person: string | null;
}

export interface AlignmentRecord {
  sentence: string;
  verb: string | null;
  lemma: string | null;
  tenseStem: "present" | "past" | null;
  transitive: boolean | null;
  alignment: "ergative" | "accusative" | null;
  agent: Argument | null;
  object: Argument | null;
  verbPerson: string | null;
  /** Which argument the verb should agree with. */
  controller: "object" | "subject" | null;
  agreementOk: boolean | null;
  notes: string[];
}

function caseOf(token: string, reading: Analysis | null): [string, string | null] {
  const lowered = token.toLowerCase();
  if (directPronouns.has(lowered)) return ["dir", pronounPerson[lowered] as string];
  if (obliquePronouns.has(lowered)) return ["obl", pronounPerson[lowered] as string];
  if (reading === null || !["NOUN", "PROPN", "ADJ"].includes(reading.pos)) return ["none", null];
  const person = (reading.features["number"] ?? "sg") === "pl" ? "pl" : "3sg";
  if (reading.features["case"] === "obl") return ["obl", person];
  if (reading.features["ezafe"]) return ["ezafe", person];
  return ["dir", person];
}

/**
 * Find a clause's finite verb, decide which alignment applies, pick the agent and object by case,
 * and check that the verb's ending agrees with the argument it should. In the past of a transitive
 * verb that is the object: Min tu dîtî.
 */
export function detectAlignment(
  sentence: string,
  analyzer: WordAnalyzer = new KmrAnalyzer(),
): AlignmentRecord {
  const tokens = words(sentence);
  const record: AlignmentRecord = {
    sentence,
    verb: null,
    lemma: null,
    tenseStem: null,
    transitive: null,
    alignment: null,
    agent: null,
    object: null,
    verbPerson: null,
    controller: null,
    agreementOk: null,
    notes: [],
  };
  const analyses = tokens.map((token) => analyzer.best(token));
  // The finite verb is the last token with a finite verbal reading. A ku/ko complement clause follows
  // the main verb: look in the main clause first (Min dîtim ku ew hat).
  let verbAt = -1;
  let verbReading: Analysis | null = null;
  const sub = tokens.findIndex((token, i) => i > 0 && COMPLEMENTISERS.has(token.toLowerCase()));
  const spans = sub >= 0 ? [sub, tokens.length] : [tokens.length];
  for (const end of spans) {
    for (let i = end - 1; i >= 0 && verbReading === null; i--) {
      for (const reading of analyzer.analyze(tokens[i] as string)) {
        if (
          reading.pos === "VERB" &&
          "person" in reading.features &&
          reading.features["mood"] !== "imperative"
        ) {
          verbAt = i;
          verbReading = reading;
          analyses[i] = reading;
          break;
        }
      }
    }
    if (verbReading !== null) break;
  }
  if (verbReading === null) {
    record.notes.push("no finite verb found");
    return record;
  }
  record.verb = tokens[verbAt] as string;
  record.lemma = verbReading.lemma;
  // A form can mark several persons (present perfect 2sg = 3sg: hatiye); keep them all.
  const chosen = verbReading;
  const persons: string[] = [];
  for (const reading of analyzer.analyze(record.verb)) {
    const person = reading.features["person"];
    if (
      reading.pos === "VERB" &&
      reading.lemma === chosen.lemma &&
      person !== undefined &&
      SAME_FORM_FEATURES.every((key) => reading.features[key] === chosen.features[key]) &&
      !persons.includes(person)
    ) {
      persons.push(person);
    }
  }
  record.verbPerson = persons.join("|") || (chosen.features["person"] ?? null);
  record.transitive = verbReading.features["transitivity"] === "transitive";
  const past = PAST_TENSES.has(verbReading.features["tense"] ?? "");
  record.tenseStem = past ? "past" : "present";
  record.alignment = past && record.transitive ? "ergative" : "accusative";

  const args: Argument[] = [];
  for (let i = 0; i < verbAt; i++) {
    const token = tokens[i] as string;
    const [argumentCase, person] = caseOf(token, analyses[i] as Analysis | null);
    if (argumentCase !== "dir" && argumentCase !== "obl") continue;
    // The object of a preposition is not a core argument.
    const previous = i > 0 ? (tokens[i - 1] as string).toLowerCase() : "";
    if (!PREPOSITIONS.has(previous)) args.push({ token, index: i, case: argumentCase, person });
  }
  let oblique = args.filter((argument) => argument.case === "obl");
  let direct = args.filter((argument) => argument.case === "dir");
  const leading = direct[0];
  if (record.alignment === "ergative" && oblique.length === 0 && direct.length >= 2 && leading) {
    // A name or noun the lexicon does not know reads whole (Nermînê, mirovî); before another direct
    // argument, its oblique reading is the agent: "Nermînê pirtûk xwend".
    if (!directPronouns.has(leading.token.toLowerCase())) {
      const reading = analyzer.analyze(leading.token).find((a) => a.features["case"] === "obl");
      if (reading !== undefined) {
        leading.case = "obl";
        leading.person = reading.features["number"] === "pl" ? "pl" : "3sg";
        oblique = [leading];
        direct = direct.slice(1);
      }
    }
  }
  const firstOblique = oblique[0] ?? null;
  const firstDirect = direct[0] ?? null;
  let target: Argument | null;
  if (record.alignment === "ergative") {
    record.agent = firstOblique;
    record.object = firstDirect;
    record.controller = "object";
    target = record.object;
    if (record.agent === null) record.notes.push("ergative clause without an overt oblique agent (pro-drop)");
    if (firstDirect && firstOblique && firstDirect.index < firstOblique.index) {
      record.notes.push("object precedes agent (marked order)");
    }
  } else {
    record.agent = firstDirect;
    record.object = firstOblique && record.transitive ? firstOblique : null;
    record.controller = "subject";
    target = record.agent;
    if (firstOblique && !firstDirect && !past && record.transitive) {
      record.notes.push("oblique-case subject with a present-tense verb: check agreement");
    }
  }
  const verbPersons = (record.verbPerson ?? "").split("|");
  const complement =
    verbAt + 1 < tokens.length && COMPLEMENTISERS.has((tokens[verbAt + 1] as string).toLowerCase());
  const agentPerson = record.agent?.person;
  if (
    record.alignment === "ergative" &&
    complement &&
    agentPerson &&
    record.verbPerson &&
    agentPerson.split("|").some((person) => verbPersons.includes(person))
  ) {
    // Thackston §18.5: "Min gotim ku…", "Min dîtim ku…": the verb may agree with the agent before a ku-clause.
    record.agreementOk = true;
    record.notes.push(
      "loss of ergativity before a ku-complement: the verb agrees with the agent (Thackston §18.5)",
    );
    return record;
  }
  const patient = oblique[1];
  if (record.alignment === "ergative" && record.object === null && patient) {
    const directForm = directOf[patient.token.toLowerCase()];
    const hint = directForm ? ` ('${directForm}')` : "";
    record.notes.push(
      `'${patient.token}' is oblique: the patient of a past transitive verb takes the direct case${hint}`,
    );
  }
  if (target?.person && record.verbPerson) {
    // ew = he/she/they
    record.agreementOk = target.person.split("|").some((person) => verbPersons.includes(person));
    if (!record.agreementOk) {
      record.notes.push(
        `verb ending marks ${record.verbPerson} but ${record.controller} '${target.token}' is ${target.person}`,
      );
    }
  } else if (target === null) {
    record.notes.push(`${record.controller} not overt; verb ending marks ${record.verbPerson}`);
  }
  return record;
}
