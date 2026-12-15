import Logo from "@/assets/logo.png";
import Button from "./Button";
import IconButton from "./IconButton";
import { ArrowLeft } from "lucide-react";
import "./FaceCheckHeader.css";

export default function FaceCheckHeader({ children, individual = false, onNext, onPrevious }) {
  return (
    <header className={individual ? "checkin-top face-check-header" : "face-check-header"}>
      {children}
      <span className="face-check-header__brand">
        <img src={Logo} alt="" width="28" height="28" />
        StressCare
      </span>
      {individual && <span className="checkin-top__label">Face check</span>}
      {onNext && (
        <div className="face-check-header__accounts">
          {onPrevious && <IconButton icon={ArrowLeft} label="Previous account" onClick={onPrevious} />}
          <Button variant="secondary" onClick={onNext}>Next account</Button>
        </div>
      )}
    </header>
  );
}
