import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./helpers.js";

// The maps and figures from the Oxford Handbook of Kurdish Linguistics keep their own
// licences (CC BY 4.0 and CC BY-NC-ND 4.0). They must be credited in their README, used
// unmodified, and shown on the website only.
const FOLDERS = ["assets/maps", "assets/figures"];
const IMAGE = /\.(png|jpe?g|webp|svg)$/i;
const HANDBOOK = join(ROOT, "apps/web/src/lib/handbook.ts");

function images(folder: string): string[] {
  return readdirSync(join(ROOT, folder)).filter((name) => IMAGE.test(name));
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx|js|mjs|astro|json|html|css|mdx?|rs|toml)$/.test(name)) out.push(path);
  }
  return out;
}

describe("Handbook images", () => {
  it.each(FOLDERS)("every image in %s is listed in its README with a licence", (folder) => {
    const readme = readFileSync(join(ROOT, folder, "README.md"), "utf8");
    const found = images(folder);
    expect(found.length).toBeGreaterThan(0);
    for (const name of found) {
      const row = readme.split("\n").find((line) => line.includes(`\`${name}\``));
      expect(row, `${folder}/${name} is not in the README`).toBeDefined();
      expect(row).toMatch(/CC BY(-NC-ND)? 4\.0/);
    }
  });

  it.each(FOLDERS)("every file the README of %s lists exists", (folder) => {
    const readme = readFileSync(join(ROOT, folder, "README.md"), "utf8");
    for (const [, name] of readme.matchAll(/^\| `([^`]+)` \|/gm)) {
      expect(existsSync(join(ROOT, folder, name as string)), `${folder}/${name}`).toBe(true);
    }
  });

  it("every image the website imports exists", () => {
    const source = readFileSync(HANDBOOK, "utf8");
    const paths = [...source.matchAll(/from "(\.\.\/[^"]+\.(?:png|jpe?g))"/g)].map((m) => m[1] as string);
    expect(paths.length).toBe(9);
    for (const path of paths) expect(existsSync(join(HANDBOOK, "..", path)), path).toBe(true);
  });

  it("only the website uses them: not the extension, desktop app, CLI or packages", () => {
    const users = ["apps/extension", "apps/desktop", "apps/cli", "packages"]
      .filter((dir) => existsSync(join(ROOT, dir)))
      .flatMap((dir) => sourceFiles(join(ROOT, dir)))
      .filter((file) => /assets\/(maps|figures)\//.test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file));
    expect(users).toEqual([]);
  });
});
