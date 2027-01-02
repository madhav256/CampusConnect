import { useState } from "react";
import { Users } from "lucide-react";
import Card from "../ui/Card";
import Textarea from "../ui/Textarea";
import Button from "../ui/Button";
import Avatar from "../ui/Avatar";
import { useAuth } from "../../hooks/useAuth";
import { useOptionalCampus } from "../../hooks/useCampus";

export default function PostComposer({ onPost }) {
  const { user } = useAuth();
  const campusContext = useOptionalCampus();
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await onPost(content);
      setContent("");
    } catch (err) {
      setError("Failed to create post. Please try again.");
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card padding="sm" className="mb-4 !border-terracotta-200/80">
      <form onSubmit={handleSubmit}>
        <div className="flex items-start gap-3">
          <div className="shrink-0 pt-0.5">
            <Avatar name={user?.name} photoURL={user?.photoURL} size="md" />
          </div>
          <div className="min-w-0 flex-1">
            <Textarea
              id="post-content"
              aria-label="Write a campus post"
              placeholder="What's on your mind?"
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                if (error) setError(null);
              }}
              disabled={isSubmitting}
              rows={2}
              className="!min-h-[58px] !bg-paper/70 text-sm leading-relaxed focus:!bg-surface"
              error={error}
            />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 text-xs leading-snug text-ink-muted">
            <Users className="h-4 w-4 shrink-0 text-terracotta-700" aria-hidden="true" />
            <span>{campusContext?.campusId ? "Visible to your campus" : "Share a campus update"}</span>
          </p>
          <Button
            type="submit"
            disabled={!content.trim() || isSubmitting}
            loading={isSubmitting}
            className="min-h-10 shrink-0"
          >
            Post
          </Button>
        </div>
      </form>
    </Card>
  );
}
