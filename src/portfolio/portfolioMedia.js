// Original generated illustrations for the fictional, local-only demo.
// Paths are relative to the deployed mount (including /CampusConnect/).
// These URLs never originate from the live Firestore profile service.
export const portfolioPortrait = (uid) => `./portfolio-portraits/${uid}.webp`;

const communityCovers = {
  "apex-ai-club": "robotics",
  "apex-design-collective": "design",
  "st-jude-medical-society": "medical",
  "demo-north-research": "research",
  "demo-north-careers": "career",
  "demo-north-green": "green",
  "demo-north-sports": "sports",
  "demo-north-performing-arts": "performing-arts",
  "demo-north-volunteers": "volunteer",
};

/**
 * Apply original demo media to seeded records after the history expansion.
 * Resolve every denormalized avatar from the same public-profile photo, so
 * posts, comments, notifications, messages and directory cards agree. Private
 * account records, scopes and all historical relationships stay unchanged.
 */
export function applyPortfolioMedia(records) {
  const photos = new Map();
  for (const [path, record] of records) {
    if (/^publicProfiles\/[^/]+$/.test(path)) {
      const photoURL = portfolioPortrait(record.uid);
      photos.set(record.uid, photoURL);
      records.set(path, { ...record, photoURL });
    }
  }
  for (const [path, record] of records) {
    if (/^directoryIndex\/[^/]+$/.test(path)) {
      records.set(path, { ...record, photoURL: photos.get(record.uid) || null });
    } else if (/^posts\/[^/]+(?:\/comments\/[^/]+)?$/.test(path)) {
      records.set(path, { ...record, authorAvatar: photos.get(record.authorId) || null });
    } else if (/^users\/[^/]+\/notifications\/[^/]+$/.test(path)) {
      records.set(path, { ...record, actorAvatar: photos.get(record.actorId) || null });
    } else if (/^conversations\/[^/]+$/.test(path)) {
      const participantProfiles = Object.fromEntries(Object.entries(record.participantProfiles || {})
        .map(([uid, profile]) => [uid, { ...profile, photoURL: photos.get(uid) || null }]));
      records.set(path, { ...record, participantProfiles });
    } else if (/^communities\/[^/]+$/.test(path)) {
      const cover = communityCovers[record.id];
      if (cover) records.set(path, { ...record, bannerURL: `./portfolio-communities/${cover}.webp` });
    }
  }
}
