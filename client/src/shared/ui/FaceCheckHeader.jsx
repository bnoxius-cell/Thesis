import Logo from "@/assets/logo.png";
import "./FaceCheckHeader.css";

export default function FaceCheckHeader({ children, individual = false }) {
  return (
    <header className={individual ? "checkin-top face-check-header" : "face-check-header"}>
      {children}
      <span className="face-check-header__brand">
        <img src={Logo} alt="" width="28" height="28" />
        StressCare
      </span>
      {individual && <span className="checkin-top__label">Face check</span>}
    </header>
  );
}
