interface SegmentedProps<T extends string> {
  options: { value: T; label: string; count?: number }[];
  value: T | null;
  onChange: (value: T) => void;
  label: string; // accessible name for the group
}

// Every option visible at once, one click to switch.
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`segment${option.value === value ? " active" : ""}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span className="segment-count">{option.count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}
