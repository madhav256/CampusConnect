import { useState, memo } from "react";
import { Heart, MessageSquare, Users, Globe2 } from "lucide-react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import Card from "../ui/Card";
import Avatar from "../ui/Avatar";
import Button from "../ui/Button";
import CommentList from "./CommentList";
import { usePostLike } from "../../hooks/usePostLike";

function formatTimestamp(timestamp) {
  if (!timestamp) return "Just now";

  // Handle Firestore Timestamp
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);

  if (!Number.isFinite(date.getTime())) return "Date unavailable";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function PostCard({ post, currentUserId, onDelete, updatePost, canModerate = false, showContext = false }) {
  const [showComments, setShowComments] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { isLiked, isPending, toggleLike } = usePostLike(post.id, currentUserId, updatePost);
  const isAuthor = currentUserId === post.authorId;
  const canDelete = isAuthor || canModerate;

  const handleLikeClick = async () => {
    try {
      await toggleLike();
    } catch (err) {
      console.error("Failed to toggle like:", err);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(post.id);
    } catch (err) {
      console.error("Failed to delete post:", err);
      setIsDeleting(false);
      setIsConfirmingDelete(false);
    }
  };

  return (
    <Card padding={showContext ? "sm" : "md"} className="mb-4 min-w-0" data-testid="post-card">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={post.authorName} photoURL={post.authorAvatar} size="md" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="break-words font-semibold leading-snug text-ink">
              {showContext && post.authorId ? (
                <Link to={`/users/${post.authorId}`} className="rounded-sm transition hover:text-terracotta-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
                  {post.authorName}
                </Link>
              ) : post.authorName}
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              {formatTimestamp(post.createdAt)}
            </p>
          </div>
        </div>

        {canDelete && (
          isConfirmingDelete ? (
            <div className="flex items-center gap-1.5" data-testid="post-delete-confirm-group">
              <span className="text-xs text-ink-muted font-medium">
                {isAuthor ? "Delete post?" : "Moderate post?"}
              </span>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                data-testid={isAuthor ? "confirm-delete-button" : "confirm-moderate-button"}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting ? "Deleting..." : isAuthor ? "Delete" : "Moderate"}
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingDelete(false)}
                disabled={isDeleting}
                className="rounded-lg border border-border-warm bg-surface px-2 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsConfirmingDelete(true)}
              data-testid={isAuthor ? "delete-post-button" : "moderate-post-button"}
              className="text-stone-400 hover:bg-rose-50 hover:text-rose-600"
              title={isAuthor ? "Delete post" : "Moderate post"}
            >
              {isAuthor ? "Delete" : "Moderate"}
            </Button>
          )
        )}
      </div>

      {showContext && (
        <div className="mt-3">
          {post.communityId ? (
            <Link to={`/communities/${post.communityId}`} className="inline-flex items-center gap-1.5 rounded-md border border-terracotta-200/70 bg-terracotta-50/80 px-2 py-1 text-xs font-medium text-terracotta-800 transition hover:bg-terracotta-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
              <Users className="h-3.5 w-3.5" aria-hidden="true" /> Community post
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border-warm bg-paper px-2 py-1 text-xs font-medium text-ink-muted">
              <Globe2 className="h-3.5 w-3.5" aria-hidden="true" /> Campus update
            </span>
          )}
        </div>
      )}
      <div className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-ink leading-relaxed">
        {post.content}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border-warm/70 pt-2">
        <button
          type="button"
          onClick={handleLikeClick}
          disabled={isPending || !currentUserId}
          aria-label={isLiked ? "Unlike post" : "Like post"}
          aria-pressed={isLiked}
          className={`group flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
            isLiked
              ? "text-terracotta-600 hover:text-terracotta-700"
              : "text-stone-500 hover:bg-stone-50 hover:text-stone-700"
          } ${isPending ? "cursor-not-allowed opacity-60" : ""}`}
        >
          <motion.span
            animate={{ scale: isLiked ? [1, 1.25, 1] : 1 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex items-center"
          >
            <Heart
              className={`h-5 w-5 transition-colors ${
                isLiked
                  ? "fill-terracotta-600 text-terracotta-600"
                  : "text-stone-400 group-hover:text-stone-600"
              }`}
              aria-hidden="true"
            />
          </motion.span>
          <span>{post.likesCount || 0}</span>
          <span>
            {post.likesCount === 1 ? "Like" : "Likes"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowComments(!showComments)}
          aria-expanded={showComments}
          className="group flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-stone-500 transition hover:bg-stone-50 hover:text-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
        >
          <MessageSquare className="h-4 w-4 text-stone-400 group-hover:text-terracotta-600 transition-colors" aria-hidden="true" />
          <span>
            {post.commentsCount || 0} {post.commentsCount === 1 ? "Comment" : "Comments"}
          </span>
        </button>
      </div>

      <AnimatePresence>
        {showComments && (
          <motion.div
            key="comments"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <CommentList postId={post.id} updatePost={updatePost} />
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

export default memo(PostCard);