import { useEffect, useState } from "react";
import { hasCamera } from "./engine/camera";

// Whether this device can offer the face check: null while the browser is asked, then true or false.
// The offer, the Wellbeing card and the route all wait for a real "yes".
export default function useHasCamera() {
  const [has, setHas] = useState(null);
  useEffect(() => {
    let live = true;
    hasCamera().then((answer) => {
      if (live) setHas(answer);
    });
    return () => {
      live = false;
    };
  }, []);
  return has;
}
