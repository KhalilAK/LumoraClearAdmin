import { CheckIcon } from "./Icons";

interface EditorHeaderProps {
  title: string;
  saving: boolean;
  saved: boolean;
  onSave?: () => void;
  onReset?: () => void;
}

// Title + Reset/Save row at the top of every editor card. Stays pinned while
// scrolling, so Save is always within reach on long forms.
export function EditorHeader({ title, saving, saved, onSave, onReset }: EditorHeaderProps) {
  return (
    <div className="editor-header editor-header-sticky">
      <h2 className="card-title">{title}</h2>
      <div className="editor-actions">
        <span role="status">
          {saved && (
            <span className="status status-success">
              <CheckIcon size={14} />
              Saved
            </span>
          )}
        </span>
        {onReset && (
          <button className="btn-secondary" onClick={onReset}>
            Reset to default
          </button>
        )}
        {onSave && (
          <button className="btn-primary" onClick={onSave} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        )}
      </div>
    </div>
  );
}
