import type { Ref } from "react";
import { PhoneFrame, type PhoneFrameHandle } from "./PhoneFrame";
import { RefreshIcon } from "./Icons";
import { APP_PREVIEW_URL } from "../config/preview";

interface AppSimulatorProps {
  frameRef: Ref<PhoneFrameHandle>;
  reloadKey: number;
  onReload: () => void;
  onLoad?: () => void;
}

// The real app in a phone frame, with a reload button. Shared by every editor.
export function AppSimulator({ frameRef, reloadKey, onReload, onLoad }: AppSimulatorProps) {
  if (!APP_PREVIEW_URL) {
    return (
      <p className="empty-state">
        Set <code>VITE_APP_PREVIEW_URL</code> in frontend/.env to the deployed app's URL to preview it here.
      </p>
    );
  }

  return (
    <div className="simulator">
      <PhoneFrame ref={frameRef} key={reloadKey} src={APP_PREVIEW_URL} width={320} height={694} onLoad={onLoad} />
      <button className="btn-secondary" onClick={onReload}>
        <RefreshIcon size={15} />
        Reload app
      </button>
    </div>
  );
}
