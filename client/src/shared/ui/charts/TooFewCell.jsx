import { EyeOff } from "lucide-react";
import "./charts.css";

// Stands where a number would be when too few people are behind it (Figma 42-CH-1). `minGroup` comes from the API.
export default function TooFewCell({ minGroup, className = "" }) {
  return (
    <div className={`too-few ${className}`.trim()}>
      <EyeOff size={20} aria-hidden="true" />
      <p className="too-few__title">Too few people yet</p>
      <p className="too-few__text">Numbers show once at least {minGroup} people are counted. This keeps everyone anonymous.</p>
    </div>
  );
}
