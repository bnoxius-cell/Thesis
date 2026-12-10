import { Segment } from "@/shared/ui";
import { RANGE_OPTIONS } from "./progressWords";

export default function RangeSwitch({ value, onChange }) {
  return <Segment className="progress-range" label="Time range" options={RANGE_OPTIONS} value={value} onChange={onChange} />;
}
