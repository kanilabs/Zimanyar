import { describe, expect, it } from "vitest";
import { addresses, countProblems, relativeTargets, staleLines } from "../checks/check-docs.js";

describe("staleLines", () => {
  it.each([
    "Zimanyar **1.0.0** is out.",
    "Install zimanyar-cli_1.4.0_amd64.deb",
    "https://github.com/kanilabs/Zimanyar/releases/tag/v1.4.0",
    "Zimanyar has no release yet.",
    "Once 1.0.0 is out, it gets fixes.",
    "The desktop app is being built.",
    "https://img.shields.io/badge/status-in%20development-febd11",
    "https://0xdolan.github.io/Zimanyar/",
    "https://github.com/0xdolan/Zimanyar/issues",
  ])("flags %s", (line) => {
    expect(staleLines("README.md", `fine\n${line}`)).toEqual([expect.stringMatching(/^README\.md:2: /)]);
  });

  it.each([
    "https://github.com/kanilabs/Zimanyar/releases/latest",
    "sudo add-apt-repository ppa:0xdolan/zimanyar",
    "https://launchpad.net/~0xdolan/+archive/ubuntu/zimanyar",
    "npm install -g ./zimanyar-X.Y.Z.tgz",
    "## Limitations zimankit 0.7.0 removed",
    "The packages CI built for 0.1.0 passed on Debian 12.",
    "Zimanyar **1.0.0** was the first release. <!-- check-docs: allow -->",
  ])("accepts %s", (line) => {
    expect(staleLines("README.md", line)).toEqual([]);
  });
});

describe("relativeTargets", () => {
  it("finds links and images, without anchors, addresses or code", () => {
    const text =
      '[a](docs/a.md#part) [b](#here) [c](https://x.org) <img src="assets/i.png"> `[d](d.md)`\n```\n[e](e.md)\n```';
    expect(relativeTargets(text)).toEqual(["docs/a.md", "assets/i.png"]);
  });
});

describe("countProblems", () => {
  it("accepts counts that match the data and names the ones that do not", () => {
    const readme = "46 lessons and an 880 000-form lexicon";
    expect(countProblems(readme, 881_524, 46)).toEqual([]);
    expect(countProblems(readme, 891_000, 48)).toEqual([
      'README.md: should say "890 000-form lexicon"',
      'README.md: should say "48 lessons"',
    ]);
  });
});

describe("addresses", () => {
  it("drops closing punctuation and anchors", () => {
    expect(addresses("See <https://a.org/b#c>, (https://d.org/e) [f](https://f.org/g_(h)).")).toEqual([
      "https://a.org/b",
      "https://d.org/e",
      "https://f.org/g_(h)",
    ]);
  });
});
