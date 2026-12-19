import { useRef } from "react";
import { ChevronIcon, GripIcon } from "./Icons";

export interface ReorderItem {
  key: string;
  label: string;
}

interface ReorderListProps {
  items: ReorderItem[];
  onMove: (from: number, to: number) => void;
  selectedKey?: string; // highlighted
}

// Drag-to-reorder list (handle icon, native HTML5 DnD) plus up/down buttons as a
// touch-friendly fallback — dragging doesn't work well on mobile. Used by any
// page-layout reorder editor (Dashboard, Profile Tabs, future ones).
export function ReorderList({ items, onMove, selectedKey }: ReorderListProps) {
  const dragIndexRef = useRef<number | null>(null);

  return (
    <div className="reorder-list">
      {items.map((item, index) => (
        <div
          key={item.key}
          className={`reorder-item${item.key === selectedKey ? " selected" : ""}`}
          draggable
          onDragStart={() => {
            dragIndexRef.current = index;
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragIndexRef.current !== null) onMove(dragIndexRef.current, index);
            dragIndexRef.current = null;
          }}
        >
          <span className="reorder-handle" aria-hidden="true">
            <GripIcon size={16} />
          </span>
          <span className="reorder-label">{item.label}</span>
          <div className="reorder-buttons">
            <button className="icon-button" disabled={index === 0} onClick={() => onMove(index, index - 1)} aria-label={`Move ${item.label} up`}>
              <ChevronIcon size={15} style={{ transform: "rotate(-90deg)" }} />
            </button>
            <button
              className="icon-button"
              disabled={index === items.length - 1}
              onClick={() => onMove(index, index + 1)}
              aria-label={`Move ${item.label} down`}
            >
              <ChevronIcon size={15} style={{ transform: "rotate(90deg)" }} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
