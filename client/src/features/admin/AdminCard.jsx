import { useId } from "react";
import { Card } from "@/shared/ui";

// A titled card for one chart or list (Figma 42-AD-1): the heading, one quiet line under it, then the content.
export default function AdminCard({ title, subtitle, children }) {
  const id = useId();
  return (
    <Card as="section" className="admin-card" aria-labelledby={id}>
      <header className="admin-card__header">
        <h2 id={id} className="admin-card__title">{title}</h2>
        {subtitle && <p className="admin-card__subtitle">{subtitle}</p>}
      </header>
      {children}
    </Card>
  );
}
