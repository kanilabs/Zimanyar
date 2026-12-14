import { describe, expect, it } from "vitest";
import { ckb, gloss, SimpleLexicon, segmentation } from "../src/index.js";

const {
  CkbAnalyzer,
  conjugate,
  decline,
  FormIndex,
  loadCoreVerbs,
  makeVerb,
  normalize,
  toIpa,
  validateWord,
} = ckb;

describe("orthography, from the rule catalogue", () => {
  it.each([
    ["كتێب", "کتێب"], // Arabic kaf
    ["رۆژ", "ڕۆژ"], // word-initial reh
    ["مەەر", "مەر"], // doubled ae
    ["به‌ڕێوه‌به‌ر", "بەڕێوەبەر"], // legacy heh
  ])("%s becomes %s", (wrong, right) => {
    expect(normalize(wrong)).toBe(right);
  });

  it("leaves digits and punctuation to its options", () => {
    expect(normalize("1?")).toBe("١؟");
    expect(normalize("1?", { digits: "keep", kurdishPunctuation: false })).toBe("1?");
  });

  it("is idempotent", () => {
    const text = "كتێب رۆژ به‌ڕێوه‌به‌ر";
    expect(normalize(normalize(text))).toBe(normalize(text));
  });

  it("names what is wrong with a word", () => {
    expect(validateWord("")).toEqual(["empty"]);
    expect(validateWord("کتێب")).toEqual([]);
    expect(validateWord("اسپ")).toContain("initial vowel without ئ");
    expect(validateWord("رۆژ")).toContain("initial ر should be ڕ");
    expect(validateWord("كت")[0]).toContain("non-Kurdish character(s): U+0643");
  });
});

describe("phonology", () => {
  it("decides و and ی from their neighbours", () => {
    expect(toIpa("و")).toBe("u"); // the conjunction
    expect(toIpa("چای")).toBe("tʃaːj"); // ی after a vowel is a glide
    expect(toIpa("میر")).toBe("miːɾ"); // ی between consonants is a vowel
  });

  it("marks the bizroke, the unwritten vowel", () => {
    expect(toIpa("برد")).toContain("(ɯ)");
    expect(ckb.syllables("برد").join("")).not.toContain("(");
  });

  it("renders a whole text, keeping punctuation", () => {
    expect(ckb.textToIpa("چای .")).toBe("tʃaːj .");
  });
});

describe("verbs", () => {
  const core = loadCoreVerbs();
  const known = new Map(core.map((verb) => [verb.infinitive, verb]));
  const forms = (infinitive: string) => conjugate(known.get(infinitive) as ckb.Verb).map((form) => form.form);

  it("agrees with the agent by a clitic in the past of a transitive verb", () => {
    expect(forms("کردن")).toContain("کردم");
    expect(forms("کردن")).toContain("نەمکرد");
  });

  it("keeps the irregular cells", () => {
    expect(forms("هاتن")).toContain("مەیە");
    expect(forms("هاتن")).toContain("وەرە");
  });

  it("gives ویستن clitic subjects, and its rare imperative and passive", () => {
    expect(forms("ویستن")).toContain("دەمەوێت");
    expect(forms("ویستن")).toContain("بتەوێ");
    expect(forms("ویستن")).toContain("ویسترا");
  });

  it("puts ب after a preverb, with the bare form as a variant", () => {
    const verb = makeVerb("هەڵگرتن", null, null, "core", known) as ckb.Verb;
    const found = conjugate(verb).filter(
      (form) => form.features["mood"] === "imperative" && form.features["person"] === "2sg",
    );
    expect(found.find((form) => !form.features["polarity"] && !form.features["variant"])?.form).toBe(
      "هەڵبگرە",
    );
    expect(found.find((form) => form.features["variant"] === "no_b")?.form).toBe("هەڵگرە");
  });

  it("spaces a form as the written standard does", () => {
    const spell = (infinitive: string, form: string) => {
      const verb = makeVerb(infinitive, null, null, "core", known) as ckb.Verb;
      const found = conjugate(verb).find((f) => f.form === form && !f.features["variant"]) as ckb.VerbForm;
      return ckb.standardSpelling(verb, found);
    };
    expect(spell("هەڵگرتن", "هەڵمگرت")).toBe("هەڵم گرت");
    expect(spell("هەڵگرتن", "هەڵدەگرم")).toBe("هەڵدەگرم");
    expect(spell("دەستپێکردن", "دەستپێدەکەم")).toBe("دەست پێ دەکەم");
    expect(spell("دەستپێکردن", "دەستپێمکرد")).toBe("دەستم پێ کرد");
    expect(spell("خواردن", "خواردم")).toBe("خواردم");
  });

  it("reads a verb written over several tokens, and leaves ordinary pairs alone", () => {
    const index = new FormIndex([
      ...core,
      makeVerb("هەڵگرتن", null, null, "core", known) as ckb.Verb,
      makeVerb("دەستپێکردن", null, null, "core", known) as ckb.Verb,
    ]);
    expect(index.lookupSplit(["هەڵم", "گرت"])?.[0]).toBe(2);
    expect(index.lookupSplit(["دەست", "پێ", "دەکەم"])?.[0]).toBe(3);
    expect(index.lookupSplit(["دەستم", "پێ", "کرد"])?.[0]).toBe(3);
    expect(index.lookupSplit(["پیاو", "هات"])).toBeNull();
    expect(index.lookupSplit(["هات"])).toBeNull();
  });

  it("builds verbs it was never told about", () => {
    expect(makeVerb("قاز")).toBeNull();
    expect(makeVerb("نووسین")).toMatchObject({ past: "نووسی", present: "نووس", transitive: true });
    // A preverb and ەوە are taken apart when the rest is known.
    const withSuffix = makeVerb("کردنەوە", null, null, "guess", known);
    expect(withSuffix).toMatchObject({ suffix: "ەوە", past: "کرد" });
  });

  it("guesses a present stem from a past one", () => {
    expect(ckb.guessPresentStem("شکاند")).toBe("شکێن");
    expect(ckb.guessPresentStem("نارد")).toBe("نێر");
    expect(ckb.guessPresentStem("دروو")).toBe("دروو");
    expect(ckb.guessPresentStem("دڕا", false)).toBe("دڕێ");
    expect(ckb.guessPresentStem("زز")).toBe("زز");
    expect(ckb.pastStemOf("کردنەوە")).toBe("کرد");
    expect(ckb.pastStemOf("زز")).toBeNull();
  });

  it("merges persons that share a form", () => {
    const index = new FormIndex(core);
    const readings = index.lookup("دەکەن");
    expect(readings[0]?.features["person"]).toBe("2pl|3pl");
    expect(index.lookup("ززز")).toEqual([]);
    const size = index.verbs.size;
    index.add(core[0] as ckb.Verb);
    expect(index.verbs.size).toBe(size);
  });
});

describe("the analyzer", () => {
  const analyzer = new CkbAnalyzer();

  it("peels nominal suffixes", () => {
    const best = analyzer.best("کتێبەکەم");
    expect(best && segmentation(best)).toBe("کتێب+ەکە+م");
    expect(best?.features).toMatchObject({ definite: "def", number: "sg", enclitic: "1sg" });
  });

  it("finds a verb by its paradigm", () => {
    expect(analyzer.best("دەکەم")).toMatchObject({ lemma: "کردن", pos: "VERB" });
    expect(analyzer.lemmatize("دەکەم")).toBe("کردن");
  });

  it("has nothing to say about nothing", () => {
    expect(analyzer.analyze("")).toEqual([]);
    expect(analyzer.best("")).toBeNull();
    expect(analyzer.lemmatize("")).toBe("");
  });

  it("uses the lexicon for stems, proclitics and scores", () => {
    const lexicon = new SimpleLexicon();
    lexicon.add("ماڵ", "NOUN", null, 1000);
    const withLexicon = new CkbAnalyzer(lexicon);
    const best = withLexicon.best("لەماڵ");
    expect(best?.segments).toEqual([
      ["لە", "PREP.LE"],
      ["ماڵ", "STEM"],
    ]);
    expect(best?.surface).toBe("لەماڵ");
  });

  it("does not take a verb's infinitive with suffixes for a verb", () => {
    const lexicon = new SimpleLexicon();
    lexicon.add("کردن", "VERB", null, 10);
    const best = new CkbAnalyzer(lexicon).analyze("کردنەکە").find((reading) => reading.lemma === "کردن");
    expect(best?.pos).toBe("NOUN");
  });

  it("splits enclitics and definite suffixes", () => {
    expect(ckb.splitEnclitic("کتێبمان")).toEqual(["کتێب", "مان"]);
    expect(ckb.splitEnclitic("مم")).toEqual(["مم", null]);
    expect(ckb.splitDefinite("کتێبەکە")).toEqual(["کتێب", "ەکە"]);
    expect(ckb.splitDefinite("دەرگاکە")).toEqual(["دەرگا", "کە"]);
    expect(ckb.splitDefinite("کتێب")).toEqual(["کتێب", null]);
    expect(ckb.splitDefinite("کتکە")).toEqual(["کتکە", null]);
  });

  it("knows glides from vowels", () => {
    expect(ckb.endsWithVowel("پیاو")).toBe(false);
    expect(ckb.endsWithVowel("کوردی")).toBe(true);
    expect(ckb.endsWithVowel("دوو")).toBe(true);
    expect(ckb.endsWithVowel("")).toBe(false);
  });

  it("chooses the allomorph by sound in declension", () => {
    const cell = (stem: string, name: string) => decline(stem).find(([c]) => c === name)?.[1];
    expect(cell("دەرگا", "def.sg")).toBe("دەرگاکە");
    expect(cell("پیاو", "def.sg")).toBe("پیاوەکە");
    expect(cell("ماسی", "def.sg")).toBe("ماسییەکە");
    expect(cell("باکە", "pl")).toBeNull();
  });
});

describe("known zimankit limitations, to improve on and then record as exceptions", () => {
  it("puts the agent clitic of a noun and light verb on the noun part", () => {
    const verb = ckb.defaultIndex().verbs.get("دەستپێکردن") as ckb.Verb;
    const found = conjugate(verb).find(
      (form) =>
        form.features["agent"] === "1sg" &&
        form.features["tense"] === "past" &&
        form.features["aspect"] === "perfective" &&
        !form.features["variant"] &&
        !form.features["polarity"],
    ) as ckb.VerbForm;
    expect(ckb.standardSpelling(verb, found)).toBe("دەستم پێ کرد");
  });

  it("keeps both readings of vowel + یان: مامۆستایان", () => {
    const glosses = new ckb.CkbAnalyzer().analyze("مامۆستایان").map(gloss);
    expect(glosses).toContain("STEM+PL");
    expect(glosses).toContain("STEM+3PL");
  });

  it("puts the clitic before دە in the progressive of a preverb verb", () => {
    const verb = ckb.defaultIndex().verbs.get("هەڵگرتن") as ckb.Verb;
    const found = conjugate(verb).filter(
      (form) =>
        form.features["agent"] === "3sg" &&
        form.features["aspect"] === "progressive" &&
        !form.features["polarity"],
    );
    expect(found.find((form) => !form.features["variant"])?.form).toBe("هەڵیدەگرت");
    expect(found.find((form) => form.features["variant"] === "clitic_late")?.form).toBe("هەڵدەیگرت");
  });

  it.todo("vowel + یان uses the sentence to choose plural or the 3pl clitic");

  it("reads object clitics, the eastern marker and more", () => {
    const analyzer = new ckb.CkbAnalyzer();
    expect(analyzer.analyze("دەتبینم")[0]).toMatchObject({ lemma: "بینین", features: { object: "2sg" } });
    expect(analyzer.analyze("ئەچم")[0]).toMatchObject({ lemma: "چوون", features: { variant: "dialect_ae" } });
    expect(analyzer.analyze("گرتمی")[0]).toMatchObject({
      lemma: "گرتن",
      features: { object: "1sg", agent: "3sg" },
    });
    expect(analyzer.analyze("بینیمیت")[0]).toMatchObject({ lemma: "بینین", features: { object: "2sg" } });
    expect(analyzer.analyze("بۆمی")[0]).toMatchObject({ lemma: "بۆ", pos: "ADP" });
  });

  it("reads words built from known words", () => {
    const lexicon = new SimpleLexicon();
    lexicon.add("کار", "NOUN");
    lexicon.add("گوڵ", "NOUN");
    lexicon.add("گەنم", "NOUN");
    lexicon.add("خێرا", "ADJ");
    lexicon.add("ڕەش", "ADJ");
    lexicon.add("ماسی", "NOUN");
    lexicon.add("پەنجەرە", "NOUN");
    const analyzer = new ckb.CkbAnalyzer(lexicon);
    expect(analyzer.analyze("بێکار").map(gloss)).toContain("PRIV+STEM");
    expect(analyzer.analyze("گوڵەگەنم").map(gloss)).toContain("STEM+LINK+STEM");
    expect(analyzer.analyze("بەخێرایی").map(gloss)).toContain("CONFIX.BE+STEM+CONFIX.Y");
    expect(analyzer.analyze("ماسێکە").map((reading) => reading.lemma)).toContain("ماسی");
    expect(analyzer.analyze("پەنجەران").map((reading) => reading.lemma)).toContain("پەنجەرە");
  });

  it("reports the written standard, separately from what is impossible", () => {
    expect(ckb.validateWord("نیە")).toContain("the standard spelling is نییە");
    expect(ckb.structuralProblems("نیە")).toEqual([]);
    expect(ckb.validateWord("ڵات")).toContain("initial ڵ");
    expect(ckb.validateWord("چو").join()).toContain("final و");
    expect(ckb.validateWord(`سپی${String.fromCodePoint(0x200c)}یە`).join()).toContain("ZWNJ");
    expect(ckb.validateWord("ووشە").join()).toContain("initial وو");
    expect(ckb.validateWord("سەیییی").join()).toContain("more than three");
    expect(ckb.validateWord("")).toEqual(["empty"]);
  });

  it("keeps ڵڵ and ییی, and tells ر from ڕ", () => {
    const zwnj = String.fromCodePoint(0x200c);
    expect(ckb.normalize("ئەڵڵا")).toBe("ئەڵڵا");
    expect(ckb.normalize("سنەییی")).toBe("سنەییی");
    expect(ckb.normalize(`من${zwnj}و تۆ`)).toBe("من و تۆ");
    expect(ckb.normalize(`سپی${zwnj}یە`)).toBe("سپییە");
  });
});

// zimankit 0.4.0: the verb template slots of Ahmadi (2021, Table 1), ordinals and the regional ەوە.
describe("verb elements stripped before lookup", () => {
  const analyzer = new ckb.CkbAnalyzer();
  it.each([
    ["دەچمەوە", "چوونەوە", {}],
    ["نەیدەگرتەوە", "گرتن", { polarity: "neg", particle: "ewe" }],
    ["ئەهاتە", "هاتن", { variant: "dialect_ae", goal: "yes" }],
    ["ڕۆیشتووەتە", "ڕۆیشتن", { goal: "yes" }],
    ["بمردایە", "مردن", { mood: "conditional" }],
    ["نەشیانبینیبووم", "بینین", { additive: "yes", object: "1sg" }],
    ["هەڵیشیدەگرت", "هەڵگرتن", { additive: "yes" }],
    ["نەمدەکردن", "کردن", { object: "2pl|3pl" }],
    ["هاتمەوانێ", "هاتنەوە", { particle_variant: "ewanê" }],
    ["گەڕامەو", "گەڕانەوە", { particle_variant: "ew" }],
  ] as const)("%s is a form of %s", (word, lemma, features) => {
    const best = analyzer.best(word);
    expect([best?.lemma, best?.pos]).toEqual([lemma, "VERB"]);
    expect(best?.features).toMatchObject(features);
  });

  it("leaves listed words alone", () => {
    const lexicon = new SimpleLexicon();
    lexicon.add("نەخۆش", "ADJ");
    lexicon.add("گۆشت", "NOUN");
    const withLexicon = new ckb.CkbAnalyzer(lexicon);
    for (const word of ["نەخۆشن", "گۆشتی"]) expect(withLexicon.best(word)?.pos).not.toBe("VERB");
  });
});

describe("ordinals", () => {
  const analyzer = new ckb.CkbAnalyzer();
  it.each([
    ["شەشەم", "شەشەم"],
    ["شەشەمین", "شەشەم"],
    ["سێیەم", "سێیەم"],
    ["دەیەم", "دەیەم"],
    ["یەکەم", "یەکەم"],
    ["یەکەمیان", "یەکەم"],
    ["چوارەمی", "چوارەم"],
  ])("%s is the ordinal %s", (word, lemma) => {
    const best = analyzer.best(word);
    expect([best?.lemma, best?.pos, best?.features["numtype"]]).toEqual([lemma, "ADJ", "ord"]);
  });

  it("needs a numeral before the ending", () => {
    for (const word of ["زەمین", "شیرین", "دەم", "کەم"]) {
      expect(analyzer.best(word)?.features["numtype"]).toBeUndefined();
    }
  });
});

describe("zimankit 0.5.0: the rezmanikurdi audit", () => {
  it.each([
    ["ژییان", "ژیان"],
    ["ئەلفوبێ", "ئەلفبێ"],
    ["حەوتسەد", "حەوت سەد"],
  ])("names the standard spelling of %s", (word, standard) => {
    expect(validateWord(word)).toContain(`the standard spelling is ${standard}`);
  });

  it("flags a single ی before the copula only with a lexicon", () => {
    const known = new Set(["سپی", "کوردی", "مامۆستا", "قسە"]);
    expect(validateWord("سپیە", known)).toContain("the standard spelling is سپییە");
    expect(validateWord("کوردیە", known)).toContain("the standard spelling is کوردییە");
    for (const word of ["سپییە", "مامۆستایە", "قسەیە", "سوریە"])
      expect(validateWord(word, known)).toEqual([]);
    expect(validateWord("سپیە")).toEqual([]);
    expect(validateWord("سپیە", new Set([...known, "سپیە"]))).toEqual([]);
  });

  it.each([
    ["مەسەلان", "مەسەلە"],
    ["پەنجەران", "پەنجەرە"],
    ["شاران", "شار"],
    ["قوتابخانان", "قوتابخانە"],
  ])("reads the plural %s of an ە-final noun as %s, the commoner word winning", (word, lemma) => {
    const frequencies: Record<string, number> = {
      مەسەل: 300,
      مەسەلە: 20000,
      نام: 460,
      نامە: 20584,
      پەنجەر: 303,
      پەنجەرە: 3464,
      شار: 55445,
      شارە: 34891,
      قوتابخانە: 9000,
    };
    const lexicon = new SimpleLexicon();
    for (const [lemmaWord, frequency] of Object.entries(frequencies))
      lexicon.add(lemmaWord, "NOUN", null, frequency);
    const analyzer = new CkbAnalyzer(lexicon);
    const best = analyzer.best(word);
    expect([best?.lemma, best?.features["number"]]).toEqual([lemma, "pl"]);
    // نا+مان "we put" is a verb form, so نامە+ان is not preferred.
    expect(analyzer.best("نامان")?.pos).toBe("VERB");
  });

  it("recognises the vocative endings ێ and ینە", () => {
    const lexicon = new SimpleLexicon();
    for (const word of ["کچ", "کوڕ", "شیر", "شیرینە"]) lexicon.add(word, "NOUN");
    const analyzer = new CkbAnalyzer(lexicon);
    expect(
      analyzer
        .analyze("کچێ")
        .some((reading) => reading.lemma === "کچ" && reading.features["vocative"] === "f"),
    ).toBe(true);
    for (const [word, lemma] of [
      ["کچینە", "کچ"],
      ["کوڕینە", "کوڕ"],
    ] as const) {
      const best = analyzer.best(word);
      expect([best?.lemma, best?.features["vocative"], best?.features["number"]]).toEqual([
        lemma,
        "pl",
        "pl",
      ]);
    }
    expect(analyzer.best("شیرینە")?.lemma).toBe("شیرینە");
    // دەبین+ە is a verb.
    expect(analyzer.analyze("دەبینە").some((reading) => "vocative" in reading.features)).toBe(false);
  });

  it("writes the preverb دەر apart and still reads it solid", () => {
    const index = ckb.defaultIndex();
    const verb = index.verbs.get("دەرچوون") as ckb.Verb;
    const forms = new Map(
      conjugate(verb)
        .filter((form) => !form.features["variant"])
        .map((form) => [form.form, ckb.standardSpelling(verb, form)]),
    );
    expect(forms.get("دەردەچم")).toBe("دەر دەچم");
    expect(forms.get("دەرچووم")).toBe("دەر چووم");
    expect(index.lookup("دەردەچم").length).toBeGreaterThan(0);
    expect(index.lookupSplit(["دەر", "دەچم"])?.[1].lemma).toBe("دەرچوون");
  });
});

describe("zimankit 0.7.0: two person markers on one verb", () => {
  const firstVerb = (order: ckb.PersonOrder, word: string) =>
    new CkbAnalyzer(undefined, undefined, order).analyze(word).find((reading) => reading.pos === "VERB");

  it.each([
    ["both", "گرتمی", "agent_last", "3sg"],
    ["both", "گرتیانم", "agent_first", "3pl"],
    ["both", "گرتمیان", "agent_last", "3pl"],
    ["agent_last", "گرتمی", "agent_last", "3sg"],
    ["agent_first", "گرتیانم", "agent_first", "3pl"],
    ["agent_last_3sg", "گرتمی", "agent_last", "3sg"],
    ["agent_last_3sg", "گرتیانم", "agent_first", "3pl"],
  ] as const)("with %s, reads %s as %s", (order, word, expected, agent) => {
    expect(firstVerb(order, word)?.features).toMatchObject({ order: expected, agent, object: "1sg" });
  });

  it.each([
    ["agent_last", "گرتیانم"],
    ["agent_first", "گرتمی"],
    ["agent_first", "گرتمیان"],
    ["agent_last_3sg", "گرتمیان"],
  ] as const)("with %s, has no verb reading of %s", (order, word) => {
    expect(firstVerb(order, word)).toBeUndefined();
  });

  it("segments the stem, the object and the agent", () => {
    expect(firstVerb("both", "گرتیانم")?.segments).toEqual([
      ["گرت", "VERB"],
      ["یان", "A.3PL"],
      ["م", "P.1SG"],
    ]);
  });

  it("refuses an unknown order", () => {
    expect(() => new CkbAnalyzer(undefined, undefined, "agent" as ckb.PersonOrder)).toThrow(RangeError);
  });
});

describe("zimankit 0.7.0: words kept whole without a lexicon", () => {
  const analyzer = new CkbAnalyzer();

  it("splits a place noun but keeps its lemma", () => {
    expect(analyzer.best("قوتابخانە")).toMatchObject({
      lemma: "قوتابخانە",
      segments: [
        ["قوتاب", "STEM"],
        ["خانە", "PLACE"],
      ],
      features: { derivation: "place" },
    });
  });

  it("keeps the ی of قوتابی in the stem", () => {
    expect(analyzer.best("قوتابی")?.segments).toEqual([["قوتابی", "STEM"]]);
  });

  it("reads the copula after a common adjective", () => {
    expect(analyzer.best("باشن")).toMatchObject({
      lemma: "باش",
      pos: "ADJ",
      features: { copula: "2pl|3pl" },
    });
  });
});

// Oxford Handbook of Kurdish Linguistics ch. 3 §3.4.4.1, p. 70: he- and nî- take the copular endings.
describe("existential person forms", () => {
  it.each([
    ["نیم", { polarity: "neg", person: "1sg" }],
    ["نیت", { polarity: "neg", person: "2sg" }],
    ["نین", { polarity: "neg", number: "pl" }],
    ["نیە", { polarity: "neg" }],
    ["هەین", { polarity: "pos", person: "1pl" }],
    ["هەن", { polarity: "pos", number: "pl" }],
  ])("reads %s as the existential", (word, features) => {
    const best = new ckb.CkbAnalyzer(new SimpleLexicon()).best(word);
    expect(best?.pos).toBe("VERB");
    expect(best?.features).toMatchObject({ existential: "yes", ...features });
  });

  it.each(["هەنێک", "هەنێکیان", "نیەکان", "هەیتێکی", "بەهەن", "هەینیان"])(
    "does not read %s, with a suffix or a preposition, as the existential",
    (word) => {
      const lexicon = new SimpleLexicon();
      lexicon.add("هەن", "ADV", null, 50);
      lexicon.add("نیە", "ADJ", null, 50);
      expect(new ckb.CkbAnalyzer(lexicon).analyze(word).every((reading) => reading.pos !== "VERB")).toBe(
        true,
      );
    },
  );

  it("lists هەم nowhere, as it is also the conjunction هەم … هەم", () => {
    expect(ckb.existentialPersonForms().has("هەم")).toBe(false);
    expect([...ckb.existentialPersonForms()].sort()).toEqual(
      ["نیت", "نیم", "نین", "نیە", "هەن", "هەیت", "هەین"].sort(),
    );
  });
});

// Oxford Handbook ch. 11, Rule 4 (p. 318) and Table 11.11 (p. 322).
describe("preverb verbs on کەوتن", () => {
  it.each([
    ["سەرکەوتم", "سەرکەوتن", "past"],
    ["سەردەکەوین", "سەرکەوتن", "present"],
    ["هەڵکەوت", "هەڵکەوتن", "past"],
  ])("reads %s as %s, %s", (word, lemma, tense) => {
    const best = new ckb.CkbAnalyzer(new SimpleLexicon()).best(word);
    expect(best).toMatchObject({ pos: "VERB", lemma });
    expect(best?.features["tense"]).toBe(tense);
  });
});
