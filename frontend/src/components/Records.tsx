import type { TableMeta } from "../api/client";
import { useMediaQuery } from "../utils/useMediaQuery";
import { fieldLabel, formatValue } from "../utils/format";

type Row = Record<string, unknown>;

interface RecordsProps {
  table: TableMeta;
  columns: string[]; // primary key first
  rows: Row[];
  onOpen: (row: Row) => void;
}

const MAX_TABLE_COLUMNS = 8;

// Shows every field without sideways scrolling: a plain table when the columns
// fit across the screen, otherwise one block per record with wrapping fields.
export function Records(props: RecordsProps) {
  const wide = useMediaQuery("(min-width: 1200px)");
  return wide && props.columns.length <= MAX_TABLE_COLUMNS ? <RecordTable {...props} /> : <RecordList {...props} />;
}

function RecordTable({ columns, rows, onOpen }: RecordsProps) {
  return (
    <table className="record-table">
      <thead>
        <tr>
          {columns.map((name) => (
            <th key={name} scope="col" title={name}>
              {fieldLabel(name)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} onClick={() => onOpen(row)}>
            {columns.map((name, col) => {
              const text = formatValue(row[name]) ?? "—";
              return (
                <td key={name}>
                  {/* The button is the keyboard entry point; its click bubbles to the row. */}
                  {col === 0 ? <button className="record-open">{text}</button> : <span className="clamp">{text}</span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecordList({ table, columns, rows, onOpen }: RecordsProps) {
  const pk = table.primaryKey;
  const fields = columns.filter((name) => name !== pk);

  return (
    <ul className="record-list">
      {rows.map((row, i) => {
        const filled = fields.map((name) => ({ name, text: formatValue(row[name]) })).filter((f) => f.text !== null);
        const empty = fields.filter((name) => formatValue(row[name]) === null);

        return (
          <li key={i} className="record" onClick={() => onOpen(row)}>
            <button className="record-open">
              {fieldLabel(pk)} {formatValue(row[pk]) ?? "—"}
            </button>
            <dl className="record-grid">
              {filled.map(({ name, text }) => (
                <div key={name} className={text!.length > 60 ? "record-wide" : undefined}>
                  <dt title={name}>{fieldLabel(name)}</dt>
                  <dd className="clamp">{text}</dd>
                </div>
              ))}
            </dl>
            {empty.length > 0 && <p className="record-empty">Empty: {empty.map(fieldLabel).join(", ")}</p>}
          </li>
        );
      })}
    </ul>
  );
}
