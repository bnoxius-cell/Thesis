import { OutcomeBar } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { outcomes } from "./adminChartData";

// "Is it helping?" (Figma 42-AD-1 460:1944): for each measure, how many people got better, stayed about the
// same or got worse between their first and latest result, with n. The split stays hidden below minGroup.
export default function EffectivenessCard({ effectiveness, effectMinDays, minGroup }) {
  return (
    <AdminCard
      title="Is it helping?"
      subtitle={`Each person's first check-in compared with their latest. Only people with 2 or more check-ins at least ${effectMinDays} days apart.`}
    >
      <div className="admin-outcomes">
        {outcomes(effectiveness).map(({ key, ...outcome }) => (
          <OutcomeBar key={key} {...outcome} hiddenText={`Too few people yet. Shows once ${minGroup} are counted.`} />
        ))}
      </div>
      <p className="admin-card__note">This shows what changed, not why. Scores move for many reasons, and it is not a clinical result.</p>
    </AdminCard>
  );
}
