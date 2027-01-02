import { Link } from "react-router-dom";
import { ArrowUpRight, UserPlus } from "lucide-react";
import Card from "../ui/Card";
import Avatar from "../ui/Avatar";
import { CAMPUSES } from "../../data/campuses";

const actionClass = "inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2";

export default function StudentCard({ user, isOwnProfile = false, onQuickConnect, directoryCampusId = null }) {
  const skills = Array.isArray(user?.skills)
    ? user.skills.filter((skill) => typeof skill === "string" && skill.trim())
    : [];
  const visibleSkills = skills.slice(0, 2);
  const remainingSkillsCount = skills.length - visibleSkills.length;
  const hasQuickConnect = Boolean(!isOwnProfile && onQuickConnect);
  // The directory heading already identifies the active campus. Keep the
  // individual campus label for cards displayed without that scoped heading.
  const showCampus = user?.campusId && user.campusId !== directoryCampusId;

  return (
    <Card padding="sm" shadow="sm" hoverable data-testid="student-card" className="flex h-full min-w-0 flex-col">
      <div className="flex items-start gap-3">
        <Avatar name={user?.displayName} photoURL={user?.photoURL} size="lg" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-base font-semibold leading-tight text-ink">
            {user?.displayName || "CampusConnect Student"}
          </h3>
          {user?.department && (
            <p className="mt-1 break-words text-sm leading-snug text-ink-muted">{user.department}</p>
          )}
          {(user?.year || isOwnProfile) && (
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs leading-snug text-ink-muted">
              {user?.year && <span>{user.year}</span>}
              {isOwnProfile && <span className="rounded-md bg-terracotta-50 px-1.5 py-0.5 font-medium text-terracotta-700">Your profile</span>}
            </div>
          )}
          {showCampus && (
            <span data-testid="student-card-campus" className="mt-2 inline-flex rounded-md border border-border-warm bg-paper-warm px-2 py-0.5 text-xs font-medium text-ink-muted">
              {CAMPUSES[user.campusId]?.shortName || user.campusId}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex-1">
        {user?.bio && (
          <p data-testid="student-card-bio" className="line-clamp-2 break-words text-sm leading-relaxed text-ink-muted">
            {user.bio}
          </p>
        )}
        {visibleSkills.length > 0 && (
          <div className={`flex min-w-0 flex-wrap items-center gap-1.5 ${user?.bio ? "mt-3" : ""}`} role="group" aria-label="Skills">
            {visibleSkills.map((skill, index) => (
              <span key={`${skill}-${index}`} title={skill} className="max-w-full truncate rounded-md border border-border-warm bg-paper-warm px-2 py-0.5 text-xs font-medium text-ink-muted">
                {skill}
              </span>
            ))}
            {remainingSkillsCount > 0 && (
              <span className="px-1 text-xs font-medium text-ink-muted" title={skills.slice(visibleSkills.length).join(", ")}>
                +{remainingSkillsCount} more
              </span>
            )}
          </div>
        )}
      </div>

      <div className={`mt-4 grid min-w-0 gap-2 border-t border-border-warm pt-3 ${hasQuickConnect ? "grid-cols-2" : "grid-cols-1"}`}>
        {hasQuickConnect && (
          <button type="button" aria-label={`Connect with ${user.displayName}`}
            onClick={() => onQuickConnect(user)}
            className={`${actionClass} bg-terracotta-600 text-white shadow-xs hover:bg-terracotta-700`}>
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" /> Connect
          </button>
        )}
        <Link to={`/users/${user?.uid}`}
          className={`${actionClass} border border-border-warm bg-surface text-ink hover:bg-stone-50 hover:border-stone-300`}>
          View Profile
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}
