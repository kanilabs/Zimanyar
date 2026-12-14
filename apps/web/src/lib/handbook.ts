/**
 * Figures from The Oxford Handbook of Kurdish Linguistics (OUP, 2026), shown on the website only.
 * The files in assets/maps and assets/figures are the book's own images, unchanged; the pages use
 * the imported file as it is (no resizing or re-encoding), and every use shows the credit below.
 * Figure 1.1 is CC BY 4.0, the others CC BY-NC-ND 4.0: never copy them into the extension, the
 * desktop app, the CLI or the data package. Credits and titles are citations, kept as the book has them.
 */
import type { ImageMetadata } from "astro";
import boundMorphemes from "../../../../assets/figures/ckb-bound-morphemes.png";
import rootTrees from "../../../../assets/figures/ckb-root-trees-kirdin.png";
import verbParadigms from "../../../../assets/figures/ckb-verb-paradigms.png";
import centralMap from "../../../../assets/maps/central-kurdish-dialects.jpg";
import overviewMap from "../../../../assets/maps/kurdish-geographic-overview.jpg";
import lakiMap from "../../../../assets/maps/laki-area.png";
import northernMap from "../../../../assets/maps/northern-kurdish-dialects.jpg";
import southernMap from "../../../../assets/maps/southern-kurdish-dialects.jpg";
import zazakiMap from "../../../../assets/maps/zazaki-area.png";

export const HANDBOOK_URL = "https://fdslive.oup.com/www.oup.com/academic/pdf/openaccess/9780197788936.pdf";

export const LICENCES = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY-NC-ND 4.0": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
} as const;

export interface HandbookFigure {
  image: ImageMetadata;
  figure: string;
  page: number;
  title: string;
  credit: string;
  licence: keyof typeof LICENCES;
}

const figure = (f: HandbookFigure) => f;

export const FIGURES = {
  overview: figure({
    image: overviewMap,
    figure: "1.1",
    page: 2,
    title: "Geographic overview of Kurdish",
    credit:
      "Map research: Jaffer Sheyholislami and Erik Anonby. Map construction: Adam Stone. © 2024-2026, version 2026/07/17",
    licence: "CC BY 4.0",
  }),
  kmr: figure({
    image: northernMap,
    figure: "2.1",
    page: 18,
    title: "Map of Northern Kurdish (Kurmanji)-speaking areas and its major dialect zones",
    credit: "Ch. 2, Ergin Öpengin and Geoffrey Haig. Map © 2024 Mahîr Dogan",
    licence: "CC BY-NC-ND 4.0",
  }),
  ckb: figure({
    image: centralMap,
    figure: "3.1",
    page: 51,
    title: "Map of five-way division of Central Kurdish dialects",
    credit: "Ch. 3, Ergin Öpengin",
    licence: "CC BY-NC-ND 4.0",
  }),
  sdh: figure({
    image: southernMap,
    figure: "4.1",
    page: 88,
    title: "Approximate distribution of SK dialect groups (based on Fattah, 2000, and Belelli, 2019, p. 80)",
    credit: "Ch. 4, Masoud Mohammadirad and Gholamhosein Karimi-Doostan",
    licence: "CC BY-NC-ND 4.0",
  }),
  zza: figure({
    image: zazakiMap,
    figure: "6.1",
    page: 162,
    title: "Approximate speaker area of Zazakî",
    credit: "Ch. 6, Mahîr Dogan and Ludwig Paul",
    licence: "CC BY-NC-ND 4.0",
  }),
  lki: figure({
    image: lakiMap,
    figure: "7.1",
    page: 186,
    title: "The speech zones of Laki and neighbouring varieties",
    credit: "Ch. 7, Sara Belelli. © 2023, map construction Salvatore Colella, map research Sara Belelli",
    licence: "CC BY-NC-ND 4.0",
  }),
  boundMorphemes: figure({
    image: boundMorphemes,
    figure: "11.1",
    page: 307,
    title:
      "A classification of Central Kurdish verbal grammatical bound morphemes in the Latin-based script of Kurdish",
    credit: "Ch. 11, Sina Ahmadi and Geoffrey Haig",
    licence: "CC BY-NC-ND 4.0",
  }),
  rootTrees: figure({
    image: rootTrees,
    figure: "11.2",
    page: 314,
    title: "Root-based morphological trees for verbs derived from kirdin (to do)",
    credit: "Ch. 11, Sina Ahmadi and Geoffrey Haig",
    licence: "CC BY-NC-ND 4.0",
  }),
  verbParadigms: figure({
    image: verbParadigms,
    figure: "11.3",
    page: 317,
    title: "Stems and the creation of different tense, aspect, and transitivity paradigms",
    credit: "Ch. 11, Sina Ahmadi and Geoffrey Haig",
    licence: "CC BY-NC-ND 4.0",
  }),
} satisfies Record<string, HandbookFigure>;
