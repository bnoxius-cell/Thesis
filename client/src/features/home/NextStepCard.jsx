import { CalendarClock, Lightbulb, Moon } from "lucide-react";
import { Button, Card } from "@/shared/ui";
import { ideaTitle } from "@/utils/suggestions";
import { nextStepFor } from "./nextStep";

const ICON = { sleep: Moon, move: CalendarClock, tip: Lightbulb, empty: Lightbulb };

// What to say for each kind of next step: a title, a line under it, and the buttons.
function contentFor(step, { moves, isNewUser, now }) {
  switch (step.kind) {
    case "sleep":
      return { title: "Aim for an earlier night", detail: step.sleep.text };
    case "move": {
      const { idea } = step;
      const open = moves.openerFor(idea);
      return {
        title: ideaTitle(idea, now),
        detail: idea.why,
        actions: (
          <>
            {open && <Button onClick={open}>Open task</Button>}
            <Button variant="ghost" onClick={() => moves.dismiss(idea)}>Not now</Button>
          </>
        ),
      };
    }
    case "tip":
      return { title: step.tip.title, detail: step.tip.text };
    default:
      return {
        title: "Nothing to change",
        detail: isNewUser
          ? "Add your classes or a task, and ideas for your week show up here."
          : "Your plan looks steady right now.",
      };
  }
}

// Next step (Figma 16:109): one suggestion, never a list.
export default function NextStepCard({ moves, work, now }) {
  const step = nextStepFor({ work, moves, now });
  const content = contentFor(step, { moves, isNewUser: work.insights.isNewUser, now });
  const Icon = ICON[step.kind];

  return (
    <Card as="section" className="home-next" aria-labelledby="home-next">
      <header className="home-card__head">
        <span className="home-chip home-chip--good" aria-hidden="true"><Icon size={18} /></span>
        <h2 id="home-next" className="home-card__title">Next step</h2>
      </header>
      <p className="home-next__title">{content.title}</p>
      <p className="home-next__detail">{content.detail}</p>
      {content.actions && <div className="home-next__actions">{content.actions}</div>}
    </Card>
  );
}
