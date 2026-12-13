import { useMemo, useState } from "react";
import { Share } from "lucide-react";
import { Button, EmptyState, Skeleton } from "@/shared/ui";
import { LoadError } from "@/shared/ui/LoadStates";
import { selectOnArrowKey } from "@/shared/ui/rovingKeys";
import ShareCard from "../chat/ShareCard";
import { SHARE_CARDS } from "../chat/shareCards";
import useGroupShared from "./useGroupShared";
import "./group-shared.css";

// The server's filters that can have something in them today (it also knows files and polls).
const FILTERS = [
  { value: "all", label: "All" },
  { value: "tasks", label: "Tasks" },
  { value: "study", label: "Study" },
  { value: "events", label: "Events" },
];

// A group's Shared tab (Figma F49-4): everything posted as a card, filtered by kind.
//   plan     { groupId, onAdded } from the group view
//   onPoll   from the chat, which keeps polling behind this tab (see useGroupChat)
export default function GroupShared({ plan, myId, onPoll }) {
  const [kind, setKind] = useState("all");

  return (
    <div className="group-shared">
      <div
        className="group-shared__filters"
        role="radiogroup"
        aria-label="Filter shared items"
        onKeyDown={(e) => selectOnArrowKey(e, '[role="radio"]')}
      >
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === kind}
            tabIndex={value === kind ? 0 : -1}
            className="group-shared__filter"
            onClick={() => setKind(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <SharedList key={kind} kind={kind} plan={plan} myId={myId} onPoll={onPoll} />
    </div>
  );
}

function SharedList({ kind, plan, myId, onPoll }) {
  const { status, data, error, reload, loadMore, loadingMore, markAdded } = useGroupShared(plan.groupId, kind, onPoll);
  // Adding from here also flips the card in the chat behind.
  const rowPlan = useMemo(
    () => ({
      groupId: plan.groupId,
      onAdded: (messageId) => {
        markAdded(messageId);
        plan.onAdded(messageId);
      },
    }),
    [plan, markAdded],
  );

  if (status === "failed") return <LoadError message={error} onRetry={reload} />;
  if (status === "loading") {
    return (
      <div className="group-shared__loading" role="status" aria-label="Loading shared items">
        <Skeleton className="group-shared__skeleton" height="96px" />
        <Skeleton className="group-shared__skeleton" height="96px" />
        <Skeleton className="group-shared__skeleton" height="96px" />
      </div>
    );
  }

  const cards = data.messages.filter((m) => m[SHARE_CARDS[m.type]?.field]);
  // Deletions can empty a page while older cards are still waiting behind Load more.
  if (cards.length === 0 && !data.hasMore) {
    return (
      <EmptyState icon={Share} title="Nothing shared yet" titleAs="h3" className="group-shared__empty">
        Use + in the chat to share something.
      </EmptyState>
    );
  }

  return (
    <div className="group-shared__results">
      <ul className="group-shared__list">
        {cards.map((message) => (
          <ShareCard
            key={message._id}
            row
            message={message}
            mine={message.sender?._id === myId}
            sender={message.sender}
            plan={rowPlan}
          />
        ))}
      </ul>
      {data.hasMore && (
        <Button variant="secondary" className="group-shared__more" busy={loadingMore} onClick={loadMore}>
          Load more
        </Button>
      )}
    </div>
  );
}
