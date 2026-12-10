import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { Button, Card, CardsSkeleton, EmptyState, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import { dayOf } from "@/shared/lib/dates";
import { plural } from "@/shared/lib/plural";
import NewClassDialog from "./NewClassDialog";
import ReceivedReports from "./ReceivedReports";
import { useClasses, useLastScans } from "./useTeaching";
import "@/shared/ui/classroom.css";
import "./teaching.css";

// "Last scan Dec 11", "No scans yet", or nothing while it is still being asked.
function lastScanLine(createdAt) {
  if (createdAt === undefined) return "\u00a0"; // holds the line, so the card doesn't grow when it arrives
  return createdAt ? `Last scan ${dayOf(createdAt)}` : "No scans yet";
}

function ClassCard({ row, lastScan }) {
  return (
    <li>
      <Card as={Link} to={`/teaching/${row.id}`} interactive className="classroom-card teach-class">
        <span className="teach-class__name">{row.name}</span>
        <span className="teach-class__members">{[row.section, plural(row.memberCount, "member")].filter(Boolean).join(" · ")}</span>
        <span className="classroom-meta">{lastScanLine(lastScan)}</span>
      </Card>
    </li>
  );
}

// /teaching (Figma 44-TC-1 486:2702): the teacher's classes and New class, then reports students sent.
export default function TeachingPage() {
  const navigate = useNavigate();
  const { status, data, error, reload } = useClasses();
  const lastScans = useLastScans(data?.classes);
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
              {classes.map((row) => <ClassCard key={row.id} row={row} lastScan={lastScans[row.id]} />)}
            </ul>
          </>
        )}
        <ReceivedReports />
      </div>
      {creating && (
        <NewClassDialog onClose={() => setCreating(false)} onCreated={(created) => navigate(`/teaching/${created.id}`)} />
      )}
    </Page>
  );
}
