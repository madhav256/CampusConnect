import { ADDITIONAL_PORTFOLIO_STUDENTS } from "./portfolioStudents.js";
import { PORTFOLIO_EVENT_HISTORY, PORTFOLIO_FEED_HISTORY, PORTFOLIO_CONVERSATION_HISTORY, PORTFOLIO_POST_FOLLOWUPS } from "./historyContent.js";

const NORTH = "apex-university";
const SOUTH = "st-jude-university";
const DAY = 86400000;
const MINUTE = 60000;
const uidOf = (number) => `demo-student-${String(number).padStart(3, "0")}`;
const photo = (theme) => `./portfolio-events/${theme}.webp`;
const communityIds = {
  ai: "apex-ai-club", design: "apex-design-collective",
  research: "demo-north-research", career: "demo-north-careers", green: "demo-north-green",
  sports: "demo-north-sports", arts: "demo-north-performing-arts", volunteer: "demo-north-volunteers",
};
const newCommunities = [
  ["research", "North Campus Research & Reading Circle", "Undergraduate research discussions, data literacy, reading groups and peer project feedback across academic departments.", "academic", 22, "seminar"],
  ["career", "North Campus Career & Entrepreneurship Network", "Peer-led career preparation, project matching, practice interviews and practical conversations about internships and student enterprise.", "career", 7, "career"],
  ["green", "North Campus Green Collective", "Student projects in sustainable transport, biodiversity, reuse, practical repair and the campus garden.", "interest", 10, "sustainability"],
  ["sports", "North Campus Sports & Recreation Club", "Friendly interdepartmental matches, beginner training, running groups and recreation activities focused on participation.", "sports", 29, "sports"],
  ["arts", "North Campus Performing Arts Society", "Original music, theatre, spoken word, exhibitions and welcoming student-led creative performances.", "cultural", 18, "music"],
  ["volunteer", "North Campus Student Volunteer Network", "Student-led service projects, book collections, shared-space care and practical opportunities to support the fictional campus community.", "interest", 11, "volunteering"],
];

const oldConversationMessages = [
  [380, true, "Hey Jordan! Nice meeting you at the campus welcome event."],
  [380, false, "Nice meeting you too, Alex! Let’s stay in touch."],
  [364, false, "Are you joining the winter code night? I'm helping a design team."],
  [363, true, "Yes, I might do the accessible web tools challenge."],
  [343, false, "I'm reviewing portfolios at the studio this afternoon. Want to share yours?"],
  [343, true, "I'd love feedback on the navigation flow."],
  [315, true, "The repair café was surprisingly fun. I never thought to prototype with scraps."],
  [314, false, "Low-cost prototypes are great for testing ideas quickly."],
  [286, false, "Have you tried the Friday open mic? The courtyard lighting is lovely."],
  [285, true, "Not yet! I'll join if I finish the lab report."],
  [270, true, "I drew out the new layout for the study tool. Can you look at it when you're free?"],
  [269, false, "Sure. Think about the first thing a student needs to do when they open it."],
  [243, false, "The poster gallery is open this afternoon. Are you around?"],
  [242, true, "Yes, I can stop by after my class."],
  [215, true, "The group website passed its first keyboard navigation test!"],
  [214, false, "That's great. Did you test focus visibility too?"],
  [213, true, "Good point. I'll make that a separate checklist item."],
  [182, false, "I'm putting together a team for the next makers challenge."],
  [181, true, "I'd love to join. I can handle a simple web interface."],
  [155, true, "I saw the sketchbook group in the quad today."],
  [154, false, "We were testing perspective. You should come along sometime."],
  [126, false, "I finally finished the prototype for the design review."],
  [125, true, "Congratulations! How did the peer test go?"],
  [105, false, "It's much better now. People actually found the key actions."],
  [89, true, "The data storytelling talk gave me ideas for the dashboard."],
  [88, false, "Maybe try a simple visual summary before details."],
  [73, true, "Thanks for helping me at the design-a-thon."],
  [72, false, "Of course! It was a fun team."],
  [47, false, "Have you seen the new student arts gallery?"],
  [46, true, "Not yet, I'll go after this week's exams."],
  [25, true, "How's the semester project coming along?"],
  [24, false, "Nearly done. Just writing the reflection and testing a last change."],
  [8, true, "Good luck with the project retrospective!"],
  [7, false, "Thanks Alex! I learned a lot from the critique."],
  [1, true, "I'm looking forward to catching up after the break."],
];

export function addPortfolioHistory(data, now, demoUid) {
  const put = (path, value) => data.set(path, value);
  const ago = (days) => new Date(now - days * DAY);
  const profile = (uid) => data.get("publicProfiles/" + uid);
  const account = (uid) => data.get("users/" + uid);
  const idFor = (prefix, index) => `${prefix}-${String(index + 1).padStart(3, "0")}`;
  const pick = (values, start, count) => {
    if (!values.length) return [];
    const result = [];
    for (let i = 0; i < Math.min(count, values.length); i++) result.push(values[(start + i) % values.length]);
    return result;
  };

  // The established six North Campus personas and original South Campus
  // persona are founding members, not seven-day-old accounts.
  for (const [path, entry] of data) {
    if (/^users\/[^/]+$/.test(path)) put(path, { ...entry, createdAt: ago(425) });
    if (/^campuses\/[^/]+$/.test(path) || /^communities\/[^/]+$/.test(path)) {
      put(path, { ...entry, createdAt: ago(425) });
    }
    if (/^communityMembers\/[^/]+$/.test(path)) put(path, { ...entry, joinedAt: ago(410) });
  }
  ADDITIONAL_PORTFOLIO_STUDENTS.forEach((student, i) => {
    // Founding cohorts are old enough for the oldest conversations; more
    // recent students arrived across the year.
    const age = i < 42 ? 415 - (i % 11) : 35 + ((i * 17) % 365);
    const createdAt = ago(age);
    const updatedAt = ago(1 + (i * 11) % Math.min(age - 1, 75));
    put("publicProfiles/" + student.uid, { ...student, photoURL: null,
      socialLinks: { github: "", linkedin: "", portfolio: "", website: "" } });
    const { uid, displayName, department, year, skills, campusId } = student;
    put("directoryIndex/" + uid, { uid, displayName, department, year, skills, campusId, photoURL: null, updatedAt });
    put("users/" + uid, { uid, email: uid + "@demo.example", campusId, createdAt, updatedAt,
      isDiscoverable: true, notificationPreferences: { connectionRequests: true, connectionAccepted: true,
        eventRsvps: true, eventCancellations: true, eventWaitlistOffers: true } });
  });
  const peers = [...data.entries()].filter(([path]) => /^publicProfiles\/[^/]+$/.test(path))
    .map(([, entry]) => entry);
  const north = peers.filter(p => p.campusId === NORTH).map(p => p.uid);
  const south = peers.filter(p => p.campusId === SOUTH).map(p => p.uid);
  const eligible = (uids, date) => uids.filter(uid => account(uid)?.createdAt <= date);

  for (const [key, name, description, category, lead, theme] of newCommunities) {
    const id = communityIds[key];
    put("communities/" + id, { id, campusId: NORTH, name, slug: id,
      description, category, imageURL: null, bannerURL: photo(theme), createdBy: uidOf(lead),
      status: "active", visibility: "campus_public", createdAt: ago(401), updatedAt: ago(3) });
  }

  const membersByCommunity = new Map();
  const addMember = (communityId, uid, role, joinedAt) => {
    const id = communityId + "_" + uid;
    if (!data.has("communityMembers/" + id)) {
      put("communityMembers/" + id, { id, communityId, userId: uid, campusId: profile(uid).campusId,
        role, status: "active", joinedAt, updatedAt: joinedAt });
    }
  };
  Object.entries(communityIds).forEach(([key, communityId], i) => {
    const leader = newCommunities.find(c => c[0] === key)?.[4];
    if (leader) addMember(communityId, uidOf(leader), "admin", ago(400));
    if (["research", "green", "career"].includes(key)) addMember(communityId, demoUid, "member", ago(365));
    // Different, overlapping communities with members from both the founding
    // cohort and later cohorts. Every joinedAt follows account creation.
    const pool = north.filter(uid => uid.startsWith("demo-student-"));
    const founding = pool.slice(0, 42);
    const later = pool.slice(42);
    for (const uid of [...pick(founding, i * 7, 15 + i % 6), ...pick(later, i * 13, 10 + i % 7)]) {
      addMember(communityId, uid, "member", new Date(Math.max(account(uid).createdAt.getTime(), now - 400 * DAY) + DAY));
    }
    membersByCommunity.set(communityId, [...data.values()]
      .filter(v => v.communityId === communityId && v.userId && v.status === "active" && v.role)
      .map(v => v.userId));
  });
  const southCommunity = "st-jude-medical-society";
  south.slice(0, 12).forEach((uid, i) => addMember(southCommunity, uid, i === 0 ? "admin" : "member",
    new Date(Math.max(account(uid).createdAt.getTime(), now - 400 * DAY) + DAY)));

  // Image paths are relative to the static host's mount, including GitHub Pages.
  const originalPhotos = {
    "e2e-event-ai-hackathon": "robotics", "e2e-event-design-sprint": "design",
    "e2e-event-campus-fest": "robotics", "e2e-event-st-jude-symposium": "seminar",
    "e2e-event-ai-members-only": "workshop", "e2e-event-ongoing-workshop": "robotics",
    "e2e-event-past-orientation": "seminar", "e2e-event-cancelled-lecture": "arts",
    "portfolio-waitlist-workshop": "design",
  };
  for (const [eventId, theme] of Object.entries(originalPhotos)) {
    const event = data.get("events/" + eventId);
    if (event) put("events/" + eventId, { ...event, imageURL: photo(theme) });
  }

  PORTFOLIO_EVENT_HISTORY.forEach(([slug, days, communityKey, category, theme, title, location, description], index) => {
    const communityId = communityIds[communityKey];
    const community = data.get("communities/" + communityId);
    const id = "demo-event-" + slug;
    const startAt = new Date(now + days * DAY);
    startAt.setHours(10 + index % 7, index % 3 ? 0 : 30, 0, 0);
    const endAt = new Date(startAt.getTime() + (2 + index % 5) * 3600000);
    const createdAt = days < 0 ? new Date(startAt - 15 * DAY) : ago(6 + index % 20);
    const members = membersByCommunity.get(communityId);
    const organizer = members.find(uid => data.get("communityMembers/" + communityId + "_" + uid)?.role === "admin") ||
      (communityKey === "design" ? "e2e-student-b" : demoUid);
    put("events/" + id, { id, slug, campusId: NORTH, communityId, title, description, category, location,
      startAt, endAt, imageURL: photo(theme), createdBy: organizer, organizerName: community.name,
      status: "published", visibility: "campus_public", createdAt, updatedAt: new Date(Math.min(now - MINUTE, createdAt.getTime() + 3 * DAY)) });
    // These are actual fictional RSVP docs, not invented attendee counters.
    const registeredAt = new Date(Math.min(now - 2 * 3600000, startAt.getTime() - 2 * DAY));
    const available = eligible(north.filter(uid => uid !== demoUid), registeredAt);
    const attendees = pick(available, index * 7, 8 + (index * 5) % 22);
    if (index % 5 === 0) attendees.push(demoUid);
    attendees.forEach((uid, j) => {
      const rsvpId = id + "_" + uid;
      put("eventRsvps/" + rsvpId, { id: rsvpId, eventId: id, userId: uid, campusId: NORTH,
        createdAt: new Date(Math.max(createdAt.getTime(), account(uid).createdAt.getTime(), registeredAt.getTime() - j * 23 * MINUTE)) });
    });
  });

  // A small independent South Campus timeline demonstrates that records remain
  // tenant-scoped, rather than padding North with cross-campus content.
  for (const [i, days, title, description] of [
    [1, -220, "South Campus Health Research Forum", "Students reviewed fictional research posters about community health and discussed how to explain evidence and study limitations respectfully."],
    [2, -85, "South Campus Student Wellness Workshop", "Peer-led discussion about sustainable study routines, campus support and evidence-informed approaches to wellbeing."],
    [3, 14, "South Campus Research Methods Seminar", "A practical introduction to study design, research ethics and communicating limitations, with short poster presentations from fictional student teams."],
  ]) {
    const id = "demo-south-event-" + i;
    const startAt = new Date(now + days * DAY);
    startAt.setHours(14, 0, 0, 0);
    put("events/" + id, { id, slug: id, title, description, campusId: SOUTH, communityId: southCommunity,
      category: "academic", location: "South Campus Seminar Hall", organizerName: "South Campus Medical Society",
      imageURL: photo("seminar"), startAt, endAt: new Date(startAt.getTime() + 3 * 3600000),
      createdAt: ago(days < 0 ? -days + 12 : 9), updatedAt: ago(days < 0 ? -days + 5 : 3),
      createdBy: south[0], status: "published", visibility: "campus_public" });
  }

  for (const [id, communityId, replies, reactionCount] of [
    ["demo-post-2", communityIds.ai, ["Nice work! Is there a test session planned for the next open lab?", "I'd be happy to help compare the sensor readings."], 8],
    ["demo-post-3", null, ["I'm interested. Could we start with a small open dataset?", "A shared notebook would be a good place to collect the charts."], 13],
    ["demo-post-4", null, ["I'd love to join. Let's meet near the central quad."], 6],
  ]) {
    const post = data.get("posts/" + id);
    const pool = (communityId ? membersByCommunity.get(communityId) : north).filter(uid => uid !== post.authorId && uid !== demoUid);
    const reactions = pick(eligible(pool, post.createdAt), 2, reactionCount);
    const commenters = pick(eligible(pool, post.createdAt), 5, replies.length);
    reactions.forEach((uid, index) => put("posts/" + id + "/likes/" + uid, { userId: uid,
      createdAt: new Date(Math.min(now - MINUTE, post.createdAt.getTime() + (index + 1) * 4 * MINUTE)) }));
    commenters.forEach((uid, index) => {
      const createdAt = new Date(Math.min(now - MINUTE, post.createdAt.getTime() + (index + 1) * 11 * MINUTE));
      put("posts/" + id + "/comments/" + idFor("demo-reply", index), {
        authorId: uid, authorName: profile(uid).displayName, authorAvatar: null,
        content: replies[index], createdAt, updatedAt: createdAt,
      });
    });
    put("posts/" + id, { ...post, likesCount: reactions.length, commentsCount: commenters.length });
  }

  PORTFOLIO_FEED_HISTORY.forEach(([days, key, content, reply], index) => {
    const createdAt = ago(days);
    const communityId = key ? communityIds[key] : null;
    const memberPool = communityId
      ? membersByCommunity.get(communityId).filter(uid => data.get("communityMembers/" + communityId + "_" + uid)?.joinedAt <= createdAt)
      : north;
    const authorChoices = eligible(memberPool, createdAt);
    const author = authorChoices[(index * 11 + 5) % authorChoices.length];
    const id = idFor("demo-history-post", index);
    const reactionCount = index % 13 === 11 ? 0 : 1 + (index * 3) % 21 + (index % 7 === 5 ? 9 : 0);
    const reactions = pick(eligible(memberPool.filter(uid => uid !== author && uid !== demoUid), createdAt), index * 9, reactionCount);
    const commenterChoices = eligible(memberPool.filter(uid => uid !== author && uid !== demoUid), new Date(createdAt.getTime() + MINUTE));
    const replies = index % 13 === 11 ? [] : [reply, ...(PORTFOLIO_POST_FOLLOWUPS[index] || [])];
    const commenters = pick(commenterChoices, index * 13 + 2, replies.length);
    // A real comment subdocument backs each visible comment count.
    put("posts/" + id, { authorId: author, authorName: profile(author).displayName, authorAvatar: null,
      campusId: NORTH, ...(communityId ? { communityId } : {}), content, createdAt, updatedAt: createdAt,
      likesCount: reactions.length, commentsCount: commenters.length });
    reactions.forEach((uid, j) => put("posts/" + id + "/likes/" + uid, { userId: uid,
      createdAt: new Date(Math.min(now - MINUTE, createdAt.getTime() + (j + 1) * 9 * MINUTE)) }));
    commenters.forEach((commenter, j) => {
      const stamp = new Date(Math.min(now - MINUTE, createdAt.getTime() + (10 + index % 90 + j * 17) * MINUTE));
      put("posts/" + id + "/comments/" + idFor("demo-history-reply", j), {
        authorId: commenter, authorName: profile(commenter).displayName,
        authorAvatar: null, content: replies[j], createdAt: stamp, updatedAt: stamp,
      });
    });
  });
  [
    ["South Campus research poster session was great. I appreciated how teams explained what their evidence could and couldn't support.", 75],
    ["Looking forward to the next research methods seminar. I'm preparing a short note about paper-reading strategies.", 2],
    ["The peer wellness session helped me rethink my study routine. Smaller breaks work better for me than a long session without stopping.", 180],
  ].forEach(([content, days], index) => {
    const createdAt = ago(days), candidates = eligible(south, createdAt);
    const uid = candidates[index % candidates.length];
    put("posts/demo-south-history-" + index, { authorId: uid, authorName: profile(uid).displayName,
      authorAvatar: null, content, communityId: southCommunity, campusId: SOUTH, likesCount: 0, commentsCount: 0, createdAt, updatedAt: createdAt });
  });

  // Existing Jordan thread retains its latest fixture message, so direct
  // links and the initial demo interaction still behave as before.
  const canonical = (a, b) => [a, b].sort().join("_");
  const jordan = "e2e-student-b";
  const jordanId = canonical(demoUid, jordan);
  oldConversationMessages.forEach(([days, own, content], i) => {
    const id = idFor("demo-jordan-history", i);
    put("conversations/" + jordanId + "/messages/" + id, {
      id, conversationId: jordanId, senderId: own ? demoUid : jordan, content, createdAt: new Date(ago(days).getTime() + i * 5 * MINUTE),
    });
  });
  put("conversations/" + jordanId, { ...data.get("conversations/" + jordanId), createdAt: ago(380) });
  put("connections/" + jordanId, { ...data.get("connections/" + jordanId), createdAt: ago(385), updatedAt: ago(380) });

  const makeConnection = (peer, status, sender, createdAt, updatedAt) => {
    const pair = [demoUid, peer].sort(), id = pair.join("_");
    put("connections/" + id, { users: pair, senderId: sender, receiverId: sender === demoUid ? peer : demoUid,
      status, campusId: NORTH, createdAt, updatedAt });
    return id;
  };
  // Show a healthy, established social graph without creating real accounts.
  for (let n = 1; n <= 36; n++) {
    const peer = uidOf(n);
    const lastContactDays = PORTFOLIO_CONVERSATION_HISTORY.find(thread => thread[0] === n)?.[1] ?? 0;
    const age = Math.max(lastContactDays + 14, 35 + (n * 19) % 365);
    const createdAt = ago(age);
    makeConnection(peer, "accepted", n % 2 ? demoUid : peer, createdAt, new Date(createdAt.getTime() + 2 * DAY));
  }
  for (let n = 37; n <= 42; n++) {
    const peer = uidOf(n), sender = n < 40 ? peer : demoUid, createdAt = ago((n - 36) * 0.6);
    const connectionId = makeConnection(peer, "pending", sender, createdAt, createdAt);
    if (sender === peer) {
      const id = "req_" + connectionId;
      put("users/" + demoUid + "/notifications/" + id, { id, recipientId: demoUid, actorId: peer,
        actorName: profile(peer).displayName, actorAvatar: null, type: "connection_request",
        referenceId: connectionId, isRead: n === 39, createdAt });
    }
  }
  for (let n = 1; n <= 14; n++) {
    const peer = uidOf(n * 2 - 1), connectionId = canonical(demoUid, peer);
    const id = "acc_" + connectionId;
    const createdAt = data.get("connections/" + connectionId).updatedAt;
    put("users/" + demoUid + "/notifications/" + id, { id, recipientId: demoUid, actorId: peer,
      actorName: profile(peer).displayName, actorAvatar: null, type: "connection_accepted", referenceId: connectionId,
      isRead: true, createdAt });
  }

  for (const [number, lastDays, texts] of PORTFOLIO_CONVERSATION_HISTORY) {
    const peer = uidOf(number);
    const participants = [demoUid, peer].sort(), id = participants.join("_");
    const startAt = ago(lastDays + 0.025 * (texts.length - 1));
    const messages = texts.map((content, i) => ({ id: idFor("demo-message", i), conversationId: id,
      senderId: i % 2 === 0 ? demoUid : peer, content, createdAt: new Date(startAt.getTime() + i * .025 * DAY) }));
    messages.forEach(message => put("conversations/" + id + "/messages/" + message.id, message));
    const last = messages.at(-1);
    const unread = last.senderId === peer && lastDays < 2 ? 1 : 0;
    put("conversations/" + id, { id, participants,
      participantProfiles: Object.fromEntries(participants.map(uid => [uid, { displayName: profile(uid).displayName, photoURL: null }])),
      lastMessage: { id: last.id, senderId: last.senderId, content: last.content, createdAt: last.createdAt },
      unreadCount: { [demoUid]: unread, [peer]: 0 }, createdAt: startAt, updatedAt: last.createdAt });
  }

  // Connections between other North and South peers reinforce actual tenant
  // consistency, without surfacing unrelated private chats in Alex's inbox.
  for (const list of [north.filter(uid => uid.startsWith("demo-student-")), south]) {
    list.forEach((uid, i) => {
      const peer = list[(i + 3) % list.length];
      const pair = [uid, peer].sort(), id = pair.join("_");
      if (uid === peer || data.has("connections/" + id)) return;
      const createdAt = new Date(Math.max(account(uid).createdAt.getTime(), account(peer).createdAt.getTime()) + DAY);
      put("connections/" + id, { users: pair, senderId: uid, receiverId: peer, status: "accepted",
        campusId: profile(uid).campusId, createdAt, updatedAt: new Date(createdAt.getTime() + DAY) });
    });
  }
}
