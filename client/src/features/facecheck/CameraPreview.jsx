// The student's own picture while the check runs (Figma 469:2209), mirrored like a mirror. It is the
// one <video> the useFaceCheck hook needs from the first moment, so it is always on the page: out of
// sight (but still a real, playing video) until the sampling starts. Nothing here is recorded.
export default function CameraPreview({ videoRef, live }) {
  return (
    <div className={`fc-preview${live ? "" : " fc-preview--standby"}`} aria-hidden="true">
      <video ref={videoRef} className="fc-preview__video" muted playsInline />
      {live && (
        <>
          <span className="fc-preview__guide" />
          <span className="fc-preview__tag">
            <span className="fc-preview__dot" />
            Camera on, nothing is recorded
          </span>
        </>
      )}
    </div>
  );
}
