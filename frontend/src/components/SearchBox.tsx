import { useEffect, useRef, useState } from "react";
import { SearchIcon } from "./Icons";

const DELAY_MS = 300;

interface SearchBoxProps {
  label: string; // e.g. "Search logs"
  hint?: string;
  onSearch: (query: string) => void;
}

// Searches as you type, once typing pauses. Give it a `key` to clear it when
// the thing being searched changes.
export function SearchBox({ label, hint, onSearch }: SearchBoxProps) {
  const [text, setText] = useState("");
  const latest = useRef(onSearch);
  latest.current = onSearch;

  useEffect(() => {
    const timer = setTimeout(() => latest.current(text.trim()), DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(text.trim());
      }}
    >
      <SearchIcon size={18} />
      <input
        type="search"
        className="text-input"
        aria-label={label}
        placeholder={hint ? `${label} by ${hint}` : label}
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
      />
    </form>
  );
}
