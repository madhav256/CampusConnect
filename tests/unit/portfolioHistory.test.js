import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { buildPortfolioFixtures, PORTFOLIO_USER } from "../../src/portfolio/fixtures.js";
import { ADDITIONAL_PORTFOLIO_STUDENTS } from "../../src/portfolio/portfolioStudents.js";

const now = Date.UTC(2027, 0, 2, 15);
const day = 86400000;
const data = buildPortfolioFixtures(now);
const north = "apex-university";
const south = "st-jude-university";
const roots = (collection) => [...data].filter(([path]) => path.startsWith(collection + "/") && path.split("/").length === 2);
const children = (collection) => [...data].filter(([path]) => path.startsWith(collection + "/") && path.split("/").length === collection.split("/").length + 1);
const profile = uid => data.get("publicProfiles/" + uid);
const account = uid => data.get("users/" + uid);

describe("one year of fictional campus history", () => {
  it("provides more than 100 new North students, detailed biographies, and a distinct South campus", () => {
    expect(ADDITIONAL_PORTFOLIO_STUDENTS.filter(s => s.campusId === north)).toHaveLength(120);
    expect(ADDITIONAL_PORTFOLIO_STUDENTS.filter(s => s.campusId === south)).toHaveLength(16);
    const profiles = roots("publicProfiles");
    expect(profiles).toHaveLength(143);
    const names = new Set(ADDITIONAL_PORTFOLIO_STUDENTS.map(p => p.displayName));
    const bios = new Set(ADDITIONAL_PORTFOLIO_STUDENTS.map(p => p.bio));
    expect(names.size).toBe(136);
    expect(bios.size).toBe(136);
    for (const p of ADDITIONAL_PORTFOLIO_STUDENTS) {
      expect(p.bio.length).toBeGreaterThanOrEqual(150);
      expect(p.bio.length).toBeLessThanOrEqual(280);
      expect(p.skills.length).toBeGreaterThanOrEqual(3);
      expect(profile(p.uid).campusId).toBe(p.campusId);
      expect(data.get("directoryIndex/" + p.uid).campusId).toBe(p.campusId);
      expect(account(p.uid).campusId).toBe(p.campusId);
      expect(account(p.uid).email).toMatch(/@demo\.example$/);
    }
    expect(roots("directoryIndex").filter(([, p]) => p.campusId === north)).toHaveLength(126);
    expect(roots("directoryIndex").filter(([, p]) => p.campusId === south)).toHaveLength(17);
  });

  it("spans a full year of campus posts, with real local likes/comments and valid author scope", () => {
    const posts = roots("posts");
    const northPosts = posts.filter(([, p]) => p.campusId === north);
    expect(northPosts.length).toBeGreaterThanOrEqual(75);
    expect(Math.min(...northPosts.map(([, p]) => +p.createdAt))).toBeLessThanOrEqual(now - 365 * day);
    expect(Math.max(...northPosts.map(([, p]) => +p.createdAt))).toBeGreaterThan(now - day);
    expect(northPosts.filter(([, p]) => p.commentsCount >= 2).length).toBeGreaterThan(15);
    const contents = new Set(posts.map(([, p]) => p.content));
    expect(contents.size).toBe(posts.length);
    for (const [path, p] of posts) {
      expect(profile(p.authorId)?.campusId).toBe(p.campusId);
      expect(+account(p.authorId).createdAt).toBeLessThanOrEqual(+p.createdAt);
      if (p.communityId) expect(data.get("communities/" + p.communityId)?.campusId).toBe(p.campusId);
      expect(children(path + "/likes")).toHaveLength(p.likesCount);
      expect(children(path + "/comments")).toHaveLength(p.commentsCount);
      for (const [, like] of children(path + "/likes")) expect(profile(like.userId)?.campusId).toBe(p.campusId);
      for (const [, comment] of children(path + "/comments")) {
        expect(profile(comment.authorId)?.campusId).toBe(p.campusId);
        expect(+comment.createdAt).toBeGreaterThanOrEqual(+p.createdAt);
      }
    }
  });

  it("provides photographed past/upcoming events and genuine RSVP documents without breaking the scripted waitlist", () => {
    const events = roots("events");
    const northEvents = events.filter(([, e]) => e.campusId === north);
    expect(northEvents.filter(([, e]) => +e.endAt < now).length).toBeGreaterThan(25);
    expect(northEvents.filter(([, e]) => +e.startAt > now).length).toBeGreaterThan(20);
    expect(Math.min(...northEvents.map(([, e]) => +e.startAt))).toBeLessThan(now - 365 * day);
    expect(new Set(northEvents.map(([, e]) => e.imageURL)).size).toBeGreaterThanOrEqual(10);
    for (const [, e] of events) {
      expect(data.get("communities/" + e.communityId)?.campusId).toBe(e.campusId);
      expect(e.description.length).toBeGreaterThan(60);
      expect(e.imageURL).toMatch(/^\.\/portfolio-events\/[a-z]+\.webp$/);
      expect(existsSync(new URL("../../public/" + e.imageURL.slice(2), import.meta.url))).toBe(true);
      expect(+e.endAt).toBeGreaterThanOrEqual(+e.startAt);
    }
    for (const [path, r] of roots("eventRsvps")) {
      const event = data.get("events/" + r.eventId);
      expect(path).toBe("eventRsvps/" + r.eventId + "_" + r.userId);
      expect(event?.campusId).toBe(r.campusId);
      expect(profile(r.userId)?.campusId).toBe(r.campusId);
      expect(+r.createdAt).toBeLessThanOrEqual(+event.startAt);
    }
    expect(roots("eventRsvps").filter(([, r]) => r.eventId === "portfolio-waitlist-workshop")).toHaveLength(2);
    expect(data.get("eventCapacities/portfolio-waitlist-workshop").confirmedCount).toBe(2);
  });

  it("uses canonical same-campus relationships and chronological conversation histories", () => {
    const uid = PORTFOLIO_USER.uid;
    const relationships = roots("connections");
    const local = relationships.filter(([, r]) => r.users.includes(uid));
    expect(local.filter(([, r]) => r.status === "accepted").length).toBeGreaterThanOrEqual(35);
    expect(local.filter(([, r]) => r.status === "pending").length).toBeGreaterThanOrEqual(6);
    for (const [path, r] of relationships) {
      expect(path).toBe("connections/" + [...r.users].sort().join("_"));
      expect(new Set(r.users).size).toBe(2);
      expect(r.users).toContain(r.senderId);
      expect(r.users).toContain(r.receiverId);
      for (const user of r.users) expect(profile(user)?.campusId).toBe(r.campusId);
      expect(+r.updatedAt).toBeGreaterThanOrEqual(+r.createdAt);
    }
    const conversations = roots("conversations");
    expect(conversations.length).toBeGreaterThanOrEqual(20);
    let messagesCount = 0;
    for (const [path, c] of conversations) {
      expect(path).toBe("conversations/" + [...c.participants].sort().join("_"));
      expect(data.get("connections/" + c.id)?.status).toBe("accepted");
      const messages = children(path + "/messages").map(([, m]) => m).sort((a, b) => +a.createdAt - +b.createdAt);
      messagesCount += messages.length;
      expect(messages.at(-1).id).toBe(c.lastMessage.id);
      expect(messages.at(-1).createdAt).toEqual(c.updatedAt);
      for (const m of messages) {
        expect(c.participants).toContain(m.senderId);
        expect(m.conversationId).toBe(c.id);
        expect(+m.createdAt).toBeGreaterThanOrEqual(+c.createdAt);
      }
    }
    expect(messagesCount).toBeGreaterThanOrEqual(120);
    expect(children("conversations/e2e-student-a_e2e-student-b/messages").length).toBeGreaterThan(25);
  });
});
