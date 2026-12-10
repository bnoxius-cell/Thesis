import { useEffect } from "react";

// Paper is white: the dark theme comes off while printing and goes back on after.
export default function usePrintInLightColours() {
  useEffect(() => {
    const root = document.documentElement;
    let wasDark = false;
    const toLight = () => {
      wasDark = root.classList.contains("dark-theme");
      root.classList.remove("dark-theme");
    };
    const restore = () => {
      if (wasDark) root.classList.add("dark-theme");
    };
    window.addEventListener("beforeprint", toLight);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", toLight);
      window.removeEventListener("afterprint", restore);
    };
  }, []);
}
