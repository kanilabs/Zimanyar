/**
 * Fail on documentation a release has left behind: a hard-coded product version, wording from before a
 * release, an address the project has moved from, a relative link to a missing file, or a lexicon or
 * lesson count that no longer matches the data. A line with `check-docs: allow` is skipped.
 *
 *   pnpm exec tsx scripts/checks/check-docs.ts             (or: make check-docs)
 *   pnpm exec tsx scripts/checks/check-docs.ts --online    (or: make check-links) requests every address
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const STALE: [RegExp, string][] = [
  [
    /\bZimanyar[\s*_`]+v?\d+\.\d+\.\d+|\bzimanyar(-[a-z]+)*[-_]\d+\.\d+\.\d+/i,
    "names a version: link to releases/latest",
  ],
  [/Zimanyar\/releases\/(tag|download)\//i, "links to one release: link to releases/latest"],
  [
    /\bno release yet\b|\bonce \d+\.\d+\.\d+ is out\b|\bstatus-in%20development\b|\bcoming soon\b|\b(is|are) being built\b|\bnothing can be downloaded\b|\bnot (yet )?(been )?(released|published) yet\b|\barrives? with the phases?\b/i,
    "describes a time before the release",
  ],
  [/0xdolan\.github\.io\/Zimanyar|github\.com\/0xdolan\/Zimanyar/i, "uses the project's old address"],
];

/** Problems in the wording of one file, each with its line. */
export function staleLines(file: string, text: string): string[] {
  return text.split("\n").flatMap((line, index) =>
    line.includes("check-docs: allow")
      ? []
      : STALE.flatMap(([pattern, why]) => {
          const match = pattern.exec(line);
          return match === null ? [] : [`${file}:${index + 1}: "${match[0]}" ${why}`];
        }),
  );
}

/** Relative link and image targets of a Markdown file, without anchors. */
export function relativeTargets(text: string): string[] {
  const prose = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  return Array.from(prose.matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g), (match) =>
    ((match[1] ?? match[2]) as string).replace(/[#?].*$/, ""),
  ).filter((target) => target !== "" && !/^([a-z]+:|\/)/i.test(target));
}

/** The README's counts against the data, so that a lexicon or course update has to touch them. */
export function countProblems(readme: string, forms: number, lessons: number): string[] {
  const rounded = `${Math.floor(forms / 10_000)}0 000-form lexicon`;
  return [rounded, `${lessons} lessons`]
    .filter((claim) => !readme.includes(claim))
    .map((claim) => `README.md: should say "${claim}"`);
}

export function addresses(text: string): string[] {
  // A closing bracket belongs to the address only when it was opened in it, as in /wiki/Deq_(tattoo).
  return Array.from(text.matchAll(/https?:\/\/(?:\([^\s()]*\)|[^\s<>"'`()\]}|\\])+/g), (match) =>
    match[0].replace(/[.,;:]+$/, "").replace(/#.*$/, ""),
  );
}

/* v8 ignore start: reads the whole repository and the network; make lint runs the first part for real */
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

async function deadLinks(files: string[]): Promise<string[]> {
  const found = new Map<string, string>();
  for (const file of files) {
    for (const url of addresses(read(file))) {
      if (!/localhost|\.example\b|shields\.io|OWNER|X\.Y\.Z|\$/.test(url) && !found.has(url))
        found.set(url, file);
    }
  }
  const problems: string[] = [];
  const queue = [...found];
  const worker = async () => {
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      const [url, file] = next;
      try {
        const { status } = await fetch(url, {
          headers: { "user-agent": "Mozilla/5.0 (link check)" },
          signal: AbortSignal.timeout(20_000),
        });
        if (status === 404 || status === 410) problems.push(`${file}: ${url} answers ${status}`);
        else if (status >= 400) console.warn(`could not check ${url} (${status})`);
      } catch (error) {
        console.warn(`could not check ${url} (${(error as Error).message})`);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`${found.size} addresses requested`);
  return problems;
}

async function main(): Promise<number> {
  const tracked = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((file) => existsSync(join(ROOT, file)));
  // History, generated lessons and the assistant skills are not descriptions of the current release.
  const docs = tracked.filter(
    (file) => /\.mdx?$/.test(file) && !/^(CHANGELOG\.md|\.claude\/|packages\/content\/lessons\/)/.test(file),
  );
  const site = tracked.filter((file) =>
    /^(apps\/web\/src\/.*\.(astro|tsx?)|packages\/i18n\/src\/catalogues\/.*\.json|packages\/content\/marketing\/.*\.json)$/.test(
      file,
    ),
  );
  if (process.argv.includes("--online")) {
    const dead = await deadLinks([...docs, ...site]);
    for (const problem of dead) console.error(problem);
    return dead.length > 0 ? 1 : 0;
  }
  const lock = JSON.parse(read("packages/data/lexicon.lock.json"));
  const lessons = ["ckb", "kmr"].flatMap((lang) =>
    readdirSync(join(ROOT, "packages/content/lessons", lang)).filter((file) => /^\d\d-.*\.mdx$/.test(file)),
  );
  const problems = [
    ...[...docs, ...site].flatMap((file) => staleLines(file, read(file))),
    // Links in .mdx files are the website's routes, not files.
    ...docs
      .filter((file) => file.endsWith(".md"))
      .flatMap((file) =>
        relativeTargets(read(file))
          .filter((target) => !existsSync(join(ROOT, dirname(file), decodeURIComponent(target))))
          .map((target) => `${file}: links to ${target}, which does not exist`),
      ),
    ...countProblems(read("README.md"), lock.ckb.forms + lock.kmr.forms, lessons.length),
  ];
  for (const problem of problems) console.error(problem);
  return problems.length > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
/* v8 ignore stop */
