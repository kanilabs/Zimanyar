import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ROOT, run } from "./helpers.js";

const script = `${ROOT}/scripts/release/changelog.sh`;
const header = readFileSync(`${ROOT}/CHANGELOG.md`, "utf8").split("## [")[0] ?? "";
const edited = "## [1.0.0] - 2026-11-07\n\n### Added\n\n- Wording written by hand\n";

describe("changelog.sh", () => {
  let repo: string;
  let changelog: string;

  const git = (...args: string[]) => {
    const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
    const { status, stderr } = run(
      "git",
      [...identity, "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args],
      repo,
    );
    expect(status, stderr).toBe(0);
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "zimanyar-"));
    changelog = join(repo, "CHANGELOG.md");
    git("init", "--quiet");
    git("commit", "--quiet", "--allow-empty", "-m", "feat: raw commit title");
    git("tag", "-a", "v1.0.0", "-m", "1.0.0");
    git("commit", "--quiet", "--allow-empty", "-m", "fix(core): something new");
    writeFileSync(changelog, header + edited);
  });

  it("adds the new section and keeps the older ones as they were edited", () => {
    const { status, stderr } = run(script, ["1.0.1", changelog], repo);
    expect(status, stderr).toBe(0);
    const text = readFileSync(changelog, "utf8");
    expect(text.startsWith(`${header}## [1.0.1] - `)).toBe(true);
    expect(text).toContain("### Fixed\n\n- **core:** Something new\n");
    expect(text.endsWith(`\n\n${edited}`)).toBe(true);
    expect(text).not.toContain("Raw commit title");
  });

  it("refuses a version that already has a section", () => {
    const { status, stderr } = run(script, ["1.0.0", changelog], repo);
    expect(status).toBe(1);
    expect(stderr).toContain("already has a section for 1.0.0");
    expect(readFileSync(changelog, "utf8")).toBe(header + edited);
  });
});
