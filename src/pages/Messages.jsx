import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { MessageSquare } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useConversations } from "../hooks/useConversations";
import Navbar from "../components/layout/Navbar";
import ConversationList from "../components/messages/ConversationList";
import MessageThread from "../components/messages/MessageThread";
import EmptyState from "../components/ui/EmptyState";

export default function Messages() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const currentUid = user?.uid;

  const { conversations, isLoading, error } = useConversations();
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);

  useEffect(() => {
    document.title = "Messages | CampusConnect";
  }, []);

  const activeConversation =
    conversations.find((c) => c.id === conversationId) || null;

  return (
    <div className="flex h-dvh flex-col bg-paper text-ink overflow-hidden">
      <Navbar />

      <main
        id="main-content"
        tabIndex="-1"
        className="flex-1 mx-auto w-full max-w-7xl p-2 sm:p-4 lg:p-6 overflow-hidden min-h-0"
      >
        <h1 className="sr-only">Messages</h1>

        <div className="flex h-full w-full overflow-hidden rounded-2xl border border-border-warm bg-surface shadow-sm">
          {/* Left Pane: Conversation List */}
          {/* Visible on desktop (lg+), or on mobile when no conversation is selected */}
          <div
            className={`w-full lg:w-80 xl:w-88 shrink-0 flex flex-col min-h-0 h-full lg:border-r border-border-warm bg-surface ${
              conversationId ? "hidden lg:flex" : "flex"
            }`}
          >
            <ConversationList
              conversations={conversations}
              currentUid={currentUid}
              activeConversationId={conversationId}
              isLoading={isLoading}
              error={error}
              query={query}
              onQueryChange={setQuery}
              unreadOnly={unreadOnly}
              onUnreadOnlyChange={setUnreadOnly}
            />
          </div>

          {/* Right Pane: Active Thread or Placeholder */}
          {/* Visible on desktop (lg+), or on mobile when a conversation is selected */}
          <div
            className={`flex-1 flex flex-col h-full min-w-0 min-h-0 bg-surface ${
              conversationId ? "flex" : "hidden lg:flex"
            }`}
          >
            {conversationId ? (
              <MessageThread
                key={conversationId}
                conversationId={conversationId}
                currentUid={currentUid}
                conversation={activeConversation}
                onBack={() => navigate("/messages")}
              />
            ) : (
              <div className="hidden lg:flex flex-1 items-center justify-center p-8 text-center bg-paper-warm/40">
                <EmptyState
                  compact
                  icon={MessageSquare}
                  title="Your campus conversations"
                  description="Pick a conversation from your inbox to keep the conversation going."
                />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
