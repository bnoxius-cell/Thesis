import { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";

// Back to the class from a reading screen. Esc does the same as Exit while `escapes`, so it can't throw
// away a finished reading.
export default function useLeaveClass(classId, escapes) {
  const navigate = useNavigate();
  const leave = useCallback(() => navigate(`/teaching/${classId}`, { replace: true }), [navigate, classId]);

  useEffect(() => {
    if (!escapes) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escapes, leave]);

  return leave;
}
