import { useEffect, useRef } from "react";

// The h1 of a full-screen step. It takes focus when it appears, so a screen reader reads the new screen
// out. Style it with `className`.
export default function FocusHeading({ className, children }) {
  const ref = useRef(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return <h1 ref={ref} tabIndex={-1} className={className}>{children}</h1>;
}
