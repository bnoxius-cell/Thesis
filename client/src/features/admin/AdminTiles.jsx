import { StatTile } from "@/shared/ui/charts";
import { tiles } from "./adminChartData";

export default function AdminTiles({ totals }) {
  return (
    <div className="admin-tiles">
      {tiles(totals).map(({ key, ...tile }) => <StatTile key={key} {...tile} />)}
    </div>
  );
}
