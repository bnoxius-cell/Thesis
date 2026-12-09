import { Loader } from "lucide-react";
import { Button } from "@/shared/ui";
import { DOWNLOAD_NOTE } from "./copy";
import ScreenHeading from "./ScreenHeading";

// While the model downloads, then while the browser asks for the camera (Figma 469:2188). The camera is
// only asked for once the model is ready, so its light never comes on during the download. The model
// gives no byte count, so the bar is a quiet back-and-forth, not a percentage.
export default function LoadingScreen({ asking, onCancel }) {
  return (
    <>
      <ScreenHeading icon={Loader} spin eyebrow="Getting ready" title="Loading the face check">
        {asking ? "Your browser may ask to use your camera. Choose Allow." : `${DOWNLOAD_NOTE} This is the only thing that downloads.`}
      </ScreenHeading>
      <div className="fc-wait" role="progressbar" aria-label="Loading the face check">
        <span className="fc-wait__fill" />
      </div>
      <div className="checkin-actions">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </>
  );
}
