import { useLayoutEffect, useState } from "react";

// The live pixel width of an element, so an SVG can be drawn at its real size and keep its text at 13px
// instead of scaling down with a viewBox. 0 until the first measure.
export default function useElementWidth(ref) {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}
