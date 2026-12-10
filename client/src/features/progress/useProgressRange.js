import { useState } from "react";
import { RANGE_OPTIONS } from "./progressWords";

const STORE = "stresscare:progress-range";
const DEFAULT_RANGE = "30d";

function readRange() {
  try {
    const saved = localStorage.getItem(STORE);
    return RANGE_OPTIONS.some((option) => option.value === saved) ? saved : DEFAULT_RANGE;
  } catch {
    return DEFAULT_RANGE;
  }
}

// The range both progress screens show, remembered on this device.
export default function useProgressRange() {
  const [range, setRange] = useState(readRange);
  const choose = (next) => {
    setRange(next);
    try {
      localStorage.setItem(STORE, next);
    } catch {
      // The choice just won't be remembered.
    }
  };
  return [range, choose];
}
