import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { Button, Skeleton } from "@/shared/ui";
import Page from "@/app/shell/Page";
import useAddHere from "@/app/shell/add/useAddHere";
import { useAuth } from "@/pages/authentication/AuthContext";
import useNow from "@/shared/hooks/useNow";
import useHashScroll, { scrollToId } from "@/shared/hooks/useHashScroll";
import { nextDueSurvey } from "@/features/checkin/surveyDue";
import useWeekData from "@/features/workload/useWeekData";
import useWorkload from "@/features/workload/useWorkload";
import useMoveSuggestions from "@/features/tasks/useMoveSuggestions";
import useTaskDone from "@/features/tasks/useTaskDone";
import useTaskEdit from "@/features/tasks/useTaskEdit";
import useItemDetail from "@/features/details/useItemDetail";
import useOpenWeekDay from "@/features/workload/useOpenWeekDay";
import ProgressSection from "@/features/progress/ProgressSection";
import useWorkloadSnapshot from "@/features/progress/useWorkloadSnapshot";
import CheckInCards from "./CheckInCards";
import FeelingSection from "./FeelingSection";
import HowThisWorks from "./HowThisWorks";
import LoadHero from "./LoadHero";
import RhythmCard from "./RhythmCard";
import SleepCard from "./SleepCard";
import SleepExplainer from "./SleepExplainer";
import { sleepSummary } from "./sleepSummary";
import "./wellbeing.css";

function WellbeingSkeleton() {
  return (
    <div className="wellbeing-stack" role="status" aria-label="Loading Wellbeing">
      <Skeleton className="wellbeing-skeleton" height="280px" />
      <Skeleton className="wellbeing-skeleton" height="140px" />
      <Skeleton className="wellbeing-skeleton" height="120px" />
    </div>
  );
}

// Wellbeing (Figma 51:2 desktop, 52:117 phone, 53:170 Why open, 53:459 new account): this week's load,
// their progress over time, how the student has been (the check-in cards), tonight's sleep, their rhythm
// and how it all works. #load, #feeling and #sleep are the targets of the sidebar links.
export default function WellbeingPage() {
  const { userData } = useAuth();
  const now = useNow();
  const data = useWeekData();
  const work = useWorkload({ tasks: data.tasks, overview: data.overview, userData, now });
  const savedLoads = useWorkloadSnapshot({ userId: userData?._id, data, work });
  const setDone = useTaskDone(data.setTasks);
  const subjects = useMemo(() => [...data.subjectsById.values()], [data.subjectsById]);
  const edit = useTaskEdit({ subjects, setTasks: data.setTasks, onSubjectCreated: data.reload });
  const detail = useItemDetail({
    subjects,
    onToggle: setDone,
    context: "wellbeing",
    onEditTask: edit.onEditTask,
    onDeleteTask: edit.onDeleteTask,
  });
  const moves = useMoveSuggestions({
    userId: userData?._id,
    tasks: data.tasks,
    onOpenTask: detail.openTask,
    fixedTasks: work.examTasks,
    profile: work.profile,
    overview: data.overview,
    strained: work.strained,
    now,
  });
  const openWeekDay = useOpenWeekDay({ detail, overview: data.overview, tasks: data.tasks, subjects, profile: work.profile, now });
  const sleep = sleepSummary({ week: work.week, profile: work.profile, usualWakeTime: userData?.usualWakeTime });
  const { pathname, search, hash } = useLocation();
  const ready = data.status === "ready";
  // An add from the header or the empty hero changes the week, so fetch it again.
  useAddHere({ onAdded: data.reload });
  useHashScroll(ready);

  // The header button goes to whichever check-in is due (a Later on Home doesn't hide it here); with
  // none due it scrolls down to the cards instead.
  const due = useMemo(() => nextDueSurvey(userData, () => null, now), [userData, now]);
  const checkIn = due ? (
    <Button variant="secondary" to={`/wellbeing/check-in/${due.kind}`} state={{ from: pathname + search + hash }}>
      Check in
    </Button>
  ) : (
    <Button variant="secondary" onClick={() => scrollToId("feeling")}>Check in</Button>
  );

  return (
    <Page title="Wellbeing" action={checkIn}>
      {data.status === "loading" && <WellbeingSkeleton />}
      {data.status === "failed" && (
        <div className="wellbeing-failed" role="alert">
          <p>{data.error}</p>
          <Button variant="secondary" onClick={data.reload}>Try again</Button>
        </div>
      )}
      {ready && (
        <div className="wellbeing-stack">
          <LoadHero work={work} moves={moves} now={now} onOpenDay={openWeekDay} />
          <ProgressSection user={userData} now={now} refreshKey={savedLoads} />
          <FeelingSection>
            <CheckInCards user={userData} now={now} />
          </FeelingSection>
          <SleepCard summary={sleep} user={userData} />
          <SleepExplainer summary={sleep} />
          <RhythmCard profile={work.profile} user={userData} />
          <HowThisWorks />
        </div>
      )}
      {detail.dialog}
      {edit.dialog}
    </Page>
  );
}
