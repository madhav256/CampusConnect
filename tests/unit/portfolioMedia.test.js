import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { buildPortfolioFixtures, PORTFOLIO_USER } from "../../src/portfolio/fixtures.js";

const records = buildPortfolioFixtures(Date.UTC(2027, 0, 2, 15));
const profile = (uid) => records.get("publicProfiles/" + uid);
const asset = (localURL) => new URL("../../public/" + localURL.slice(2), import.meta.url);
const hash = (localURL) => createHash("sha256").update(readFileSync(asset(localURL))).digest("hex");

describe("fictional portfolio media", () => {
  it("bundles a unique optimized local portrait for every fictional student", () => {
    const portraits = [...records]
      .filter(([path]) => /^publicProfiles\/[^/]+$/.test(path))
      .map(([, entry]) => entry);
    expect(portraits).toHaveLength(143);
    const urls = portraits.map((p) => p.photoURL);
    expect(new Set(urls).size).toBe(143);
    expect(PORTFOLIO_USER.photoURL).toBe(profile(PORTFOLIO_USER.uid).photoURL);
    for (const p of portraits) {
      expect(p.photoURL).toMatch(/^\.\/portfolio-portraits\/[a-z0-9-]+\.webp$/);
      expect(existsSync(asset(p.photoURL))).toBe(true);
      expect(statSync(asset(p.photoURL)).size).toBeLessThan(30_000);
      expect(records.get("directoryIndex/" + p.uid).photoURL).toBe(p.photoURL);
      expect(records.get("directoryIndex/" + p.uid).campusId).toBe(p.campusId);
    }
    expect(new Set(urls.map(hash)).size).toBe(143);
  });

  it("keeps author, actor and conversation-avatar snapshots consistent with public identities", () => {
    for (const [path, record] of records) {
      if (/^posts\/[^/]+(?:\/comments\/[^/]+)?$/.test(path)) {
        expect(record.authorAvatar).toBe(profile(record.authorId).photoURL);
      } else if (/^users\/[^/]+\/notifications\/[^/]+$/.test(path)) {
        expect(record.actorAvatar).toBe(profile(record.actorId).photoURL);
      } else if (/^conversations\/[^/]+$/.test(path)) {
        for (const [uid, snapshot] of Object.entries(record.participantProfiles)) {
          expect(snapshot.photoURL).toBe(profile(uid).photoURL);
        }
      }
    }
  });

  it("keeps nine distinct optimized local community covers", () => {
    const covers = [...records]
      .filter(([path]) => /^communities\/[^/]+$/.test(path))
      .map(([, community]) => community.bannerURL);
    expect(covers).toHaveLength(9);
    expect(new Set(covers).size).toBe(9);
    for (const url of covers) {
      expect(url).toMatch(/^\.\/portfolio-communities\/[a-z-]+\.webp$/);
      expect(existsSync(asset(url))).toBe(true);
      expect(statSync(asset(url)).size).toBeLessThan(100_000);
    }
    expect(new Set(covers.map(hash)).size).toBe(9);
  });
});
