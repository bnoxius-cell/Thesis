import { useParams } from "react-router-dom";
import { CardsSkeleton, LoadError } from "@/shared/ui";
import NotFound from "@/app/NotFound";
import usePageTitle from "@/app/usePageTitle";
import { useTeachingClass } from "./useTeaching";
import "@/shared/ui/classroom.css";

// The class behind a reading screen (class scan or class mood): `children(row)` with the teacher's class
// from the address; one that isn't theirs is Not found.
export default function ForClass({ title, children }) {
  const { classId } = useParams();
  const { status, found, error, reload } = useTeachingClass(classId);
  usePageTitle(title);

  if (found === null) return <NotFound />;
  if (found) return children(found);
  return (
    <div className="classroom-focus">
      {status === "failed" ? <LoadError message={error} onRetry={reload} /> : <CardsSkeleton />}
    </div>
  );
}
