import { formatMessageTime, toMessageDate } from "./messagePresentation";

/**
 * Renders an individual chat message bubble with distinct styles
 * for sender vs recipient.
 *
 * @param {{
 *   message: object,
 *   isOwn: boolean,
 * }} props
 */
export default function MessageBubble({ message, isOwn, grouped = false }) {
  const timeFormatted = formatMessageTime(message.createdAt);

  return (
    <div
      className={`flex w-full ${isOwn ? "justify-end" : "justify-start"} ${grouped ? "mt-1" : "mt-3"}`}
    >
      <div
        className={`relative min-w-0 max-w-[90%] sm:max-w-[75%] rounded-2xl px-3 py-2.5 sm:px-4 shadow-xs transition ${
          isOwn
            ? "bg-terracotta-600 text-white"
            : "border border-border-warm bg-surface text-ink"
        } ${isOwn ? "rounded-br-md" : "rounded-bl-md"}`}
      >
        <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed select-text">
          {message.content}
        </p>

        {timeFormatted && (
          <div
            className={`mt-1 flex items-center gap-1 text-[11px] ${
              isOwn
                ? "justify-end text-white/85"
                : "justify-start text-ink-muted"
            }`}
          >
            <time dateTime={toMessageDate(message.createdAt)?.toISOString() || ""} title={toMessageDate(message.createdAt)?.toLocaleString()}>
              {timeFormatted}
            </time>
          </div>
        )}
      </div>
    </div>
  );
}
