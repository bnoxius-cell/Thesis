import { forwardRef } from "react";
import { Check } from "lucide-react";
import "./check-row.css";

// A required tick as a whole bordered row (Figma "Checkbox row", 467:1717 ticked, 467:1723 unticked):
// the row is the tap target, the border turns accent once ticked. `children` is the label, `hint` an
// optional smaller line under it. Other props (checked, onChange, disabled, ...) go to the <input>.
const CheckRow = forwardRef(function CheckRow({ hint, className = "", children, ...input }, ref) {
  return (
    <label className={`ui-check-row ${className}`.trim()}>
      <span className="ui-check-row__box">
        <input ref={ref} type="checkbox" className="ui-check-row__input" {...input} />
        <Check className="ui-check-row__mark" size={16} strokeWidth={3} aria-hidden="true" />
      </span>
      <span className="ui-check-row__text">
        <span className="ui-check-row__label">{children}</span>
        {hint && <span className="ui-check-row__hint">{hint}</span>}
      </span>
    </label>
  );
});

export default CheckRow;
