import { useId } from "react";
import { Button, Card, Chip, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import JoinCard from "./JoinCard";
import { classPath } from "./paths";
import { useMyClasses } from "./useMyClasses";
import "@/shared/ui/classroom.css";
import "./classes.css";

function MyClasses({ classes }) {
  const id = useId();
  const rows = classes.data?.classes;
  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Your classes</h2>
      {classes.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {classes.status === "failed" && <LoadError message={classes.error} onRetry={classes.reload} />}
      {rows?.length === 0 && <p className="classroom-text">You haven't joined a class yet.</p>}
      {rows?.length > 0 && (
        <ul className="classroom-list">
          {rows.map((row) => (
            <li key={row.id} className="classroom-item">
              <div className="classroom-item__main">
                <p className="classroom-item__title">{row.name}</p>
                <p className="classroom-meta">{row.teacherName}</p>
              </div>
              {row.scanOptIn && <Chip>In scans</Chip>}
              <Button variant="secondary" to={classPath(row.id)} aria-label={`Open ${row.name}`}>Open</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// /classes (Figma 44-ST-1 486:3457): join with a code, then the classes you're in.
export default function ClassesPage() {
  const classes = useMyClasses();
  return (
    <Page title="Classes">
      <div className="classroom-stack">
        <JoinCard onJoined={classes.reload} />
        <MyClasses classes={classes} />
      </div>
    </Page>
  );
}
