import { useState } from "react";
import { Search, Users, X } from "lucide-react";
import { DIRECTORY_LIMIT, useUserSearch } from "../hooks/useUserSearch";
import { useOptionalCampus } from "../hooks/useCampus";
import { useAuth } from "../hooks/useAuth";
import Navbar from "../components/layout/Navbar";
import PageContainer from "../components/layout/PageContainer";
import StudentCard from "../components/search/StudentCard";
import QuickConnectDialog from "../components/search/QuickConnectDialog";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";

function filterOptions(students, field, placeholder) {
  return [...new Set(students.map((student) => student[field])
    .filter((value) => value && value !== placeholder))].sort((a, b) => a.localeCompare(b));
}

const DIRECTORY_PAGE_SIZE = 12;
const selectClass = "w-full rounded-xl border border-border-warm bg-surface px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-terracotta-500/40";

export default function Discover() {
  const { user } = useAuth();
  const campusContext = useOptionalCampus();
  const campus = campusContext?.campus || null;
  const campusId = campusContext?.campusId || null;
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [department, setDepartment] = useState("");
  const [year, setYear] = useState("");
  const [visibleCount, setVisibleCount] = useState(DIRECTORY_PAGE_SIZE);
  const { results, students = [], isLoading, error, debouncedTerm, retry } = useUserSearch(searchTerm, campusId);
  const departments = filterOptions(students, "department", "Department not added");
  const years = filterOptions(students, "year", "Academic year not added");
  const trimmedTerm = debouncedTerm.trim();
  const isQueryTooShort = searchTerm.trim().length === 1 || (!campusId && !searchTerm.trim());
  const visible = results.filter((student) =>
    (!department || student.department === department) &&
    (!year || student.year === year)
  );
  const hasFilters = Boolean(searchTerm.trim() || department || year);
  const clearFilters = () => { setSearchTerm(""); setDepartment(""); setYear(""); setVisibleCount(DIRECTORY_PAGE_SIZE); };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Navbar />
      <PageContainer>
        <div className="mb-6">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="font-serif text-2xl font-bold tracking-tight text-ink min-[380px]:text-3xl">Discover Students</h1>
            {campus && (
              <span id="discover-campus-badge" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200/60">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
                {campus.shortName || campus.name}
              </span>
            )}
          </div>
          <p className="mt-1 text-ink-muted">
            {campus
              ? `Find classmates at ${campus.name} by name or interest.`
              : "Find classmates by name, department, year, or skill."}
          </p>
        </div>

        <Card padding="sm" className="mb-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-[2fr_1fr_1fr]">
            <div className="min-w-0 col-span-2 lg:col-span-1">
              <label htmlFor="student-search" className="mb-1.5 block text-sm font-medium text-ink">Search students</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
                <input id="student-search" type="text" value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setVisibleCount(DIRECTORY_PAGE_SIZE); }}
                  placeholder="Name, department, year or skill"
                  className={`w-full rounded-xl border border-border-warm bg-surface py-2.5 pl-9 text-sm text-ink placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-terracotta-500/40 ${searchTerm ? "pr-10" : "pr-3"}`}
                />
                {searchTerm && (
                  <button type="button" onClick={() => { setSearchTerm(""); setVisibleCount(DIRECTORY_PAGE_SIZE); }}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-ink"
                    aria-label="Clear search"><X className="h-4 w-4" aria-hidden="true" /></button>
                )}
              </div>
            </div>
            <div className="min-w-0">
              <label htmlFor="student-department" className="mb-1.5 block text-sm font-medium text-ink">Department</label>
              <select id="student-department" className={selectClass} value={department} onChange={(e) => { setDepartment(e.target.value); setVisibleCount(DIRECTORY_PAGE_SIZE); }}>
                <option value="">All</option>
                {departments.map((value) => <option key={value}>{value}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="student-year" className="mb-1.5 block text-sm font-medium text-ink">Academic year</label>
              <select id="student-year" className={selectClass} value={year} onChange={(e) => { setYear(e.target.value); setVisibleCount(DIRECTORY_PAGE_SIZE); }}>
                <option value="">All</option>
                {years.map((value) => <option key={value}>{value}</option>)}
              </select>
            </div>
          </div>
          {hasFilters && (
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={clearFilters}
                className="text-sm font-medium text-terracotta-700 hover:underline">Clear filters</button>
            </div>
          )}
        </Card>

        {error ? (
          <Card className="text-center" role="alert">
            <h3 className="text-base font-semibold text-ink">Couldn't load students</h3>
            <p className="mt-1 text-sm text-ink-muted">{error}</p>
            <button type="button" onClick={retry}
              className="mt-4 rounded-xl bg-terracotta-600 px-4 py-2 text-sm font-medium text-white hover:bg-terracotta-700">Try Again</button>
          </Card>
        ) : isQueryTooShort ? (
          <EmptyState icon={Users} title="Find Your Classmates"
            description={campusId ? "Enter at least 2 characters to search, or clear the search to browse the directory." : "Enter at least 2 characters to search students by name, department, year, or skill."} />
        ) : isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading students">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="animate-pulse rounded-2xl border border-border-warm bg-surface p-4 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="h-16 w-16 shrink-0 rounded-full bg-stone-200" />
                  <div className="flex-1 space-y-2"><div className="h-4 w-3/4 rounded bg-stone-200" /><div className="h-3 w-1/2 rounded bg-stone-200" /></div>
                </div>
                <div className="mt-4 space-y-2"><div className="h-3 w-full rounded bg-stone-100" /><div className="h-3 w-3/4 rounded bg-stone-100" /><div className="h-6 w-1/2 rounded bg-stone-100" /></div>
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border-warm pt-3"><div className="h-10 rounded-xl bg-stone-100" /><div className="h-10 rounded-xl bg-stone-100" /></div>
              </div>
            ))}
          </div>
        ) : (
          <section aria-labelledby="directory-heading">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 id="directory-heading" className="font-serif text-xl font-semibold text-ink">{hasFilters ? "Search results" : "Campus directory"}</h2>
              <p role="status" className="text-sm text-ink-muted">
                {visible.length} {visible.length === 1 ? "student" : "students"}{hasFilters ? " found" : " to explore"}
              </p>
            </div>
            {students.length >= DIRECTORY_LIMIT && (
              <p className="mb-4 text-xs text-ink-muted">Showing the {DIRECTORY_LIMIT} most recently updated directory profiles. Search and filters apply to these profiles.</p>
            )}
            {visible.length === 0 ? (
              <EmptyState icon={hasFilters ? Search : Users}
                title={hasFilters ? "No students found" : "No discoverable students yet"}
                description={hasFilters ? (trimmedTerm ? `No students match "${trimmedTerm}" and your selected filters. Try another search or clear the filters.` : "Try choosing a different department or academic year.") : "Discoverable student profiles will appear here as classmates join."}
                action={hasFilters && <button type="button" onClick={clearFilters} className="rounded-xl border border-border-warm px-4 py-2 text-sm font-medium text-ink hover:bg-stone-50">Reset search</button>}
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visible.slice(0, visibleCount).map((student) => <StudentCard key={student.uid} user={student}
                    isOwnProfile={student.uid === user?.uid}
                    directoryCampusId={campusId}
                    onQuickConnect={user?.uid && campusId && student.campusId === campusId ? setSelectedStudent : undefined} />)}
                </div>
                {visible.length > DIRECTORY_PAGE_SIZE && (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-ink-muted">Showing {Math.min(visibleCount, visible.length)} of {visible.length} students</p>
                    {visibleCount < visible.length && (
                      <button type="button" className="rounded-xl border border-border-warm bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-stone-300 focus-visible:ring-2 focus-visible:ring-terracotta-500"
                        onClick={() => setVisibleCount(count => count + DIRECTORY_PAGE_SIZE)}>Show more students</button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </PageContainer>
      {selectedStudent && selectedStudent.uid !== user?.uid && (
        <QuickConnectDialog key={selectedStudent.uid} student={selectedStudent} onClose={() => setSelectedStudent(null)} />
      )}
    </div>
  );
}
