// Fictional, local-only portfolio personas. No real accounts or contact information.
import { CAMPUS_LIST } from "./campuses.js";
import { COMMUNITY_LIST } from "../data/communities.js";
import { buildEventFixtures } from "../data/events.js";
import { createInitialEventCapacity } from "../data/eventCapacities.js";
import { addPortfolioHistory } from "./portfolioHistory.js";
import { applyPortfolioMedia, portfolioPortrait } from "./portfolioMedia.js";
import { PORTFOLIO_WAITLIST_EVENT_ID, PORTFOLIO_WAITLIST_ATTENDEE_ID } from "./waitlistScenario.js";

export const PORTFOLIO_USER = {
  uid: "e2e-student-a", email: "alex@demo.example", displayName: "Alex Chen",
  photoURL: portfolioPortrait("e2e-student-a"), emailVerified: true,
};

// Replace institutional display copy only; tenant IDs, slugs and fixture keys stay intact.
const fictionalLabel = text => text.replace(/\bApex\b/g, "North Campus").replaceAll("St. Jude", "South Campus");

export function buildPortfolioFixtures(now = Date.now()) {
  const data = new Map();
  const put = (path, value) => data.set(path, value);
  const time = (minutes = 0) => new Date(now - minutes * 60000);
  const campusId = "apex-university";
  const peers = [
    [PORTFOLIO_USER.uid, "Alex Chen", "Computer Science", "Senior", ["React", "Robotics", "TypeScript"], "Building accessible campus tools and robotics prototypes."],
    ["e2e-student-b", "Jordan Taylor", "Design", "Junior", ["Figma", "UI/UX", "Illustration"], "Designing thoughtful interfaces and community experiences."],
    ["e2e-student-c", "Casey Morgan", "Data Science", "Sophomore", ["Python", "Data Visualization", "Machine Learning"], "Exploring the stories hidden in data."],
    ["demo-rhea", "Rhea Kapoor", "Electrical Engineering", "Senior", ["IoT", "Embedded Systems", "Robotics"], "Making tiny sensors solve big problems."],
    ["demo-sam", "Sam Rivera", "Architecture", "Junior", ["SketchUp", "Sustainability", "Design"], "Interested in greener and more inclusive campus spaces."],
    ["demo-noor", "Noor Shah", "Computer Science", "Sophomore", ["Web Development", "Accessibility", "Git"], "Learning frontend development through collaborative projects."],
    ["e2e-student-st-jude", "Rohan Varma", "Computer Science", "Junior", ["Python", "Django"], "Exploring community technology."],
  ];
  for (const campus of CAMPUS_LIST) put("campuses/" + campus.id, {
    ...campus, createdAt: time(10080), updatedAt: time(10080),
  });
  for (const [uid, displayName, department, year, skills, bio] of peers) {
    const scope = uid === "e2e-student-st-jude" ? "st-jude-university" : campusId;
    const profile = { uid, displayName, department, year, skills, bio, campusId: scope, photoURL: null,
      socialLinks: { github: "", linkedin: "", portfolio: "", website: "" } };
    put("publicProfiles/" + uid, profile);
    put("directoryIndex/" + uid, { uid, displayName, department, year, skills, campusId: scope, photoURL: null, updatedAt: time(120) });
    put("users/" + uid, { uid, email: uid === PORTFOLIO_USER.uid ? PORTFOLIO_USER.email : uid + "@demo.example",
      campusId: scope, isDiscoverable: true, createdAt: time(10080), updatedAt: time(120),
      notificationPreferences: { connectionRequests: true, connectionAccepted: true, eventRsvps: true, eventCancellations: true, eventWaitlistOffers: true } });
  }
  for (const community of COMMUNITY_LIST) put("communities/" + community.id, {
    ...community, name: fictionalLabel(community.name), description: fictionalLabel(community.description),
    createdAt: time(10080), updatedAt: time(240),
  });
  for (const [communityId, uid, role] of [
    ["apex-ai-club", PORTFOLIO_USER.uid, "admin"], ["apex-ai-club", "e2e-student-b", "member"],
    ["apex-ai-club", "e2e-student-c", "member"], ["apex-ai-club", "demo-rhea", "moderator"],
    ["apex-design-collective", "e2e-student-b", "admin"], ["apex-design-collective", "demo-sam", "member"],
    ["apex-design-collective", "demo-noor", "member"],
  ]) {
    const id = communityId + "_" + uid;
    put("communityMembers/" + id, { id, communityId, userId: uid, campusId, role, status: "active", joinedAt: time(10080), updatedAt: time(300) });
  }
  for (const [id, uid, content, minutes, communityId] of [
    ["demo-post-1", "e2e-student-b", "The Design Collective is holding a portfolio critique this Friday. Bring a project in progress and leave with fresh perspectives!", 24, "apex-design-collective"],
    ["demo-post-2", "demo-rhea", "Our robotics team just completed the first sensor prototype. Looking for a teammate who enjoys embedded systems and rapid prototyping.", 82, "apex-ai-club"],
    ["demo-post-3", "e2e-student-c", "Anyone interested in a data visualization study group? We can meet in the library and turn open datasets into clear stories.", 150],
    ["demo-post-4", "demo-sam", "Sketchbook walk around campus next week! Curious to see how everyone interprets the same spaces.", 240],
  ]) {
    const profile = data.get("publicProfiles/" + uid);
    put("posts/" + id, { authorId: uid, authorName: profile.displayName, authorAvatar: null, content, campusId,
      ...(communityId ? { communityId } : {}), likesCount: 0, commentsCount: 0, createdAt: time(minutes), updatedAt: time(minutes) });
  }
  const firstPost = data.get("posts/demo-post-1");
  firstPost.likesCount = 2;
  firstPost.commentsCount = 1;
  for (const uid of ["demo-sam", "demo-noor"]) {
    put("posts/demo-post-1/likes/" + uid, { userId: uid, createdAt: time(14) });
  }
  put("posts/demo-post-1/comments/demo-comment-1", { authorId: "demo-sam", authorName: "Sam Rivera", authorAvatar: null,
    content: "Count me in! I'll bring my sustainable studio concept.", createdAt: time(12), updatedAt: time(12) });
  for (const event of buildEventFixtures(new Date(now))) {
    // The standard fixtures are uncapped; a separate scripted demo below supplies one capped scenario.
    const rest = { ...event };
    delete rest.capacity;
    delete rest.confirmedCount;
    put("events/" + event.id, { ...rest, title: fictionalLabel(rest.title).replace("2026", String(new Date(now).getFullYear())),
      description: fictionalLabel(rest.description), location: fictionalLabel(rest.location),
      organizerName: data.get("communities/" + event.communityId).name, startAt: new Date(event.startAt), endAt: new Date(event.endAt),
      createdAt: new Date(event.createdAt), updatedAt: new Date(event.updatedAt) });
  }
  const eventId = PORTFOLIO_WAITLIST_EVENT_ID;
  const workshopStart = new Date(now);
  workshopStart.setDate(workshopStart.getDate() + 3);
  workshopStart.setHours(14, 0, 0, 0);
  put("events/" + eventId, {
    id: eventId, campusId, communityId: "apex-design-collective", title: "AI Product Design Studio",
    slug: eventId, description: "A fictional hands-on studio with two workstations. Join the waitlist and simulate another student releasing their seat to explore the reservation journey.",
    category: "workshop", location: "Creative Arts Wing, Studio 4A",
    startAt: workshopStart, endAt: new Date(workshopStart.getTime() + 7200000),
    imageURL: null, createdBy: PORTFOLIO_WAITLIST_ATTENDEE_ID, organizerName: data.get("communities/apex-design-collective").name,
    status: "published", visibility: "campus_public", capacity: 2, createdAt: time(10080), updatedAt: time(120),
  });
  put("eventCapacities/" + eventId, createInitialEventCapacity({ eventId, campusId, confirmedCount: 2, timestamp: time(120) }));
  for (const uid of [PORTFOLIO_WAITLIST_ATTENDEE_ID, "e2e-student-c"]) {
    const id = eventId + "_" + uid;
    put("eventRsvps/" + id, { id, eventId, userId: uid, campusId, createdAt: time(120) });
  }
  const pendingPair = [PORTFOLIO_USER.uid, "demo-rhea"].sort();
  put("connections/" + pendingPair.join("_"), { users: pendingPair, senderId: "demo-rhea", receiverId: PORTFOLIO_USER.uid,
    status: "pending", campusId, createdAt: time(60), updatedAt: time(60) });
  put("users/" + PORTFOLIO_USER.uid + "/notifications/req_" + pendingPair.join("_"), {
    id: "req_" + pendingPair.join("_"), recipientId: PORTFOLIO_USER.uid, actorId: "demo-rhea",
    actorName: "Rhea Kapoor", actorAvatar: null, type: "connection_request", referenceId: pendingPair.join("_"),
    isRead: false, createdAt: time(60),
  });
  for (const uid of ["e2e-student-b", "e2e-student-c"]) {
    const eventId = "e2e-event-design-sprint", rsvpId = eventId + "_" + uid;
    put("eventRsvps/" + rsvpId, { id: rsvpId, eventId, userId: uid, campusId, createdAt: time(120) });
  }
  const pair = [PORTFOLIO_USER.uid, "e2e-student-b"].sort();
  const id = pair.join("_");
  put("connections/" + id, { users: pair, senderId: pair[1], receiverId: pair[0], status: "accepted", campusId, createdAt: time(500), updatedAt: time(480) });
  const message = { id: "demo-message-1", conversationId: id, senderId: pair[1], content: "Hey Alex! Are you joining the campus design sprint?", createdAt: time(40) };
  put("conversations/" + id, { id, participants: pair, participantProfiles: Object.fromEntries(pair.map(uid => [uid, {
    displayName: data.get("publicProfiles/" + uid).displayName, photoURL: null,
  }])), lastMessage: { id: message.id, senderId: message.senderId, content: message.content, createdAt: message.createdAt },
  unreadCount: { [pair[0]]: 1, [pair[1]]: 0 }, createdAt: time(40), updatedAt: time(40) });
  put("conversations/" + id + "/messages/" + message.id, message);
  addPortfolioHistory(data, now, PORTFOLIO_USER.uid);
  applyPortfolioMedia(data);
  return data;
}
