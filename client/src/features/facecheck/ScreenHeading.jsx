import { useEffect, useRef } from "react";

// The top of every face check screen: an optional icon chip, the small label, the title and a lead.
// Focus lands on the title when the screen appears, so a screen reader reads the new screen out.
// `spin` turns the icon slowly, for a wait. The look comes from the check-in screens (checkin.css), which these screens share.
export default function ScreenHeading({ icon: Icon, tone = "accent", spin = false, eyebrow, title, children }) {
  const heading = useRef(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <>
      {Icon && (
        <span className={`checkin-icon fc-icon fc-icon--${tone}${spin ? " fc-icon--spin" : ""}`} aria-hidden="true"><Icon size={28} /></span>
      )}
      <header className="checkin-heading">
        <p className="checkin-eyebrow">{eyebrow}</p>
        <h1 ref={heading} tabIndex={-1} className="checkin-title">{title}</h1>
        {children && <p className="checkin-lead">{children}</p>}
      </header>
    </>
  );
}
