import { useEffect, useRef } from "react";
import type { TableMeta } from "../api/client";
import { CloseIcon } from "./Icons";
import { fieldLabel, formatValue } from "../utils/format";

interface RecordDrawerProps {
  table: TableMeta;
  columns: string[];
  row: Record<string, unknown>;
  onClose: () => void;
}

// Every field of one record, untruncated. A native modal <dialog>, so Escape
// and focus handling come from the browser.
export function RecordDrawer({ table, columns, row, onClose }: RecordDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="drawer-title"
      onClose={onClose}
      // The panel fills the dialog, so a click on the dialog itself is the backdrop.
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="drawer-panel">
        <header className="drawer-header">
          <div>
            <p className="meta-text">{table.displayName}</p>
            <h2 className="card-title" id="drawer-title">
              {fieldLabel(table.primaryKey)} {formatValue(row[table.primaryKey]) ?? "—"}
            </h2>
          </div>
          <button className="icon-button" onClick={() => ref.current?.close()} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        <dl className="record-fields">
          {columns.map((name) => {
            const fk = table.columns.find((c) => c.name === name)?.fk;
            return (
              <div key={name} className="record-field">
                <dt title={name}>
                  {fieldLabel(name)}
                  {fk && <span className="meta-text">Links to {fk}</span>}
                </dt>
                <dd>{fullValue(row[name])}</dd>
              </div>
            );
          })}
        </dl>
      </div>
    </dialog>
  );
}

// Nothing shortened here; only dates and yes/no values are made readable.
function fullValue(value: unknown) {
  if (value === null || value === undefined || value === "") return <span className="null-cell">Empty</span>;
  if (typeof value === "object") return <pre>{JSON.stringify(value, null, 2)}</pre>;
  if (typeof value === "boolean" || /^\d{4}-\d{2}-\d{2}(T|$)/.test(String(value))) return formatValue(value);
  return String(value);
}
