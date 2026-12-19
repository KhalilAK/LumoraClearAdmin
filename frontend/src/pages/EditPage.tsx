import { useState } from "react";
import { ColorScheme } from "./ColorScheme";
import { LayoutEditor } from "./LayoutEditor";
import { ContentEditor } from "./ContentEditor";
import { CardStyleEditor } from "./CardStyleEditor";
import { Segmented } from "../components/Segmented";

type EditTarget = "colors" | "layout" | "content" | "cardStyle";

const OPTIONS: { value: EditTarget; label: string }[] = [
  { value: "colors", label: "Colors" },
  { value: "layout", label: "Layout" },
  { value: "content", label: "Content" },
  { value: "cardStyle", label: "Card style" },
];

// Hosts the editors (each still a full page component with its own
// state/live-preview/save logic) behind one set of tabs instead of separate
// routes. Switching tabs unmounts the previous editor — same as
// navigating away from a route would have — so its live simulator reloads
// fresh on the next selection.
export function EditPage() {
  const [target, setTarget] = useState<EditTarget>("colors");

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div>
          <h1 className="page-title">Edit app</h1>
          <p className="page-subtitle">Nothing changes in the app until you save.</p>
        </div>
        <Segmented label="What to edit" options={OPTIONS} value={target} onChange={setTarget} />
      </div>

      {target === "colors" && <ColorScheme />}
      {target === "layout" && <LayoutEditor />}
      {target === "content" && <ContentEditor />}
      {target === "cardStyle" && <CardStyleEditor />}
    </div>
  );
}
