import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { Button, Card, CardsSkeleton, EmptyState, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import { plural } from "@/shared/lib/plural";
import { lastReadingLine } from "./copy";
import ClassDialog from "./ClassDialog";
import ReceivedReports from "./ReceivedReports";
import { useClasses } from "./useTeaching";
import { useSessionHousekeeping } from "./session/sessionHousekeeping";
import "@/shared/ui/classroom.css";
import "./teaching.css";

function ClassCard({ row }) {
  return (
    <li>
      <Card as={Link} to={`/teaching/${row.id}`} interactive className="classroom-card teach-class">
        <span className="teach-class__name">{row.name}</span>
        <span className="teach-class__members">{[row.section, plural(row.memberCount, "member")].filter(Boolean).join(" · ")}</span>
        <span className="classroom-meta">{lastReadingLine(row)}</span>
      </Card>
    </li>
  );
}

// /teaching (Figma 45-TC-1 487:676): the teacher's classes and New class, then reports students sent.
export default function TeachingPage() {
  const navigate = useNavigate();
  const { status, data, error, reload } = useClasses();
  useSessionHousekeeping();
  const [creating, setCreating] = useState(false);
  const classes = data?.classes;

  return (
    <Page title="Teaching">
      <div className="classroom-stack">
        {status === "loading" && <CardsSkeleton />}
        {status === "failed" && <LoadError message={error} onRetry={reload} />}
        {classes?.length === 0 && (
          <EmptyState icon={GraduationCap} title="No classes yet" actions={<Button onClick={() => setCreating(true)}>New class</Button>}>
            Create a class, then give your students its join code.
          </EmptyState>
        )}
        {classes?.length > 0 && (
          <>
            <div className="classroom-row">
              <h2 className="classroom-title">Your classes</h2>
              <Button onClick={() => setCreating(true)}>New class</Button>
            </div>
            <ul className="teach-classes">
              {classes.map((row) => <ClassCard key={row.id} row={row} />)}
            </ul>
          </>
        )}
        <ReceivedReports />
      </div>
      {creating && (
        <ClassDialog mode="create" onClose={() => setCreating(false)} onSaved={(created) => navigate(`/teaching/${created.id}`)} />
      )}
    </Page>
  );
}
