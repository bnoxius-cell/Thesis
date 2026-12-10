import { useState } from "react";
import { toast } from "react-toastify";
import { Button } from "@/shared/ui";
import { fetchAdminCsv } from "@/shared/api/admin";
import { saveBlob } from "@/shared/lib/saveBlob";
import { toISODate } from "@/utils/scheduleUtils";

// "Download CSV" (Figma 42-AD-1 toolbar): the weekly numbers of the range on screen, as a spreadsheet for the
// thesis tables. The server builds it from the same overview, so the same averages are hidden.
export default function DownloadCsvButton({ range }) {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    const { data, error } = await fetchAdminCsv(range);
    setBusy(false);
    if (error) {
      toast.error("Couldn't make the CSV. Check your connection and try again.");
      return;
    }
    saveBlob(new Blob([data], { type: "text/csv;charset=utf-8" }), `stresscare-weekly-${range}-${toISODate(new Date())}.csv`);
  };

  return (
    <Button variant="secondary" busy={busy} onClick={download}>
      Download CSV
    </Button>
  );
}
