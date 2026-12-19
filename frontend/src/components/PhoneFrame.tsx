import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { LoadingIndicator } from "./LoadingIndicator";

export interface PhoneFrameHandle {
  // Forwards to the embedded iframe's contentWindow.postMessage, so the page
  // holding a ref doesn't need to know the iframe exists underneath.
  postMessage: (message: unknown, targetOrigin?: string) => void;
  // Whether a message came from this iframe, not one replaced by a reload.
  isSource: (event: MessageEvent) => boolean;
}

// The size of the phone the app is laid out for. The result is scaled to fit.
const WIDTH = 375;
const HEIGHT = 812;

interface PhoneFrameProps {
  src: string;
  title?: string;
  onLoad?: () => void;
}

// The real app in an iframe, inside an iPhone-shaped frame. Takes its width
// from CSS; the frame's proportions and the app scale along with it.
export const PhoneFrame = forwardRef<PhoneFrameHandle, PhoneFrameProps>(function PhoneFrame(
  { src, title = "App preview", onLoad },
  ref
) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [width, setWidth] = useState(WIDTH);

  useEffect(() => {
    const observer = new ResizeObserver(() => frameRef.current && setWidth(frameRef.current.offsetWidth));
    if (frameRef.current) observer.observe(frameRef.current);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    postMessage: (message, targetOrigin = "*") => {
      iframeRef.current?.contentWindow?.postMessage(message, targetOrigin);
    },
    isSource: (event) => event.source !== null && event.source === iframeRef.current?.contentWindow,
  }));

  function handleLoad() {
    setLoaded(true);
    onLoad?.();
  }

  const height = (width * HEIGHT) / WIDTH;
  const bezel = Math.round(width * 0.037);
  const scale = (width - 2 * bezel) / WIDTH;
  const outerRadius = Math.round(width * 0.117);
  const innerRadius = Math.round(width * 0.085);
  const indicatorWidth = Math.round(width * 0.32);
  const indicatorHeight = Math.max(3, Math.round(width * 0.011));

  return (
    <div ref={frameRef} className="phone-frame" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}`, padding: bezel, borderRadius: outerRadius }}>
      <div className="phone-frame-screen" style={{ borderRadius: innerRadius }}>
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          className="phone-frame-iframe"
          style={{ width: WIDTH, height: (height - 2 * bezel) / scale, transform: `scale(${scale})` }}
          onLoad={handleLoad}
        />

        {!loaded && (
          <div className="phone-frame-loading">
            <LoadingIndicator size="sm" label="Loading app…" />
          </div>
        )}
      </div>

      <div
        className="phone-frame-home-indicator"
        style={{ bottom: Math.round(bezel * 0.6), width: indicatorWidth, height: indicatorHeight, borderRadius: indicatorHeight }}
      />
    </div>
  );
});
