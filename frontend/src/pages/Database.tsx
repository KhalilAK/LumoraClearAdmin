import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type TableMeta, type TableRowsResponse } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { AccordionItem, AccordionField, Chevron } from "../components/Accordion";
import { Pager } from "../components/Pager";

const PAGE_SIZE = 25;

export function Database() {
  const [tables, setTables] = useState<TableMeta[] | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [rowsResponse, setRowsResponse] = useState<TableRowsResponse | null>(null);
  const [offset, setOffset] = useState(0);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Accordion expand state — which schema columns / row indices (on the
  // current page) are expanded. Table/page switches start collapsed.
  const [expandedColumns, setExpandedColumns] = useState<Set<string>>(new Set());
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  // Whether the Schema/Rows section cards themselves are expanded — both
  // start closed.
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [rowsOpen, setRowsOpen] = useState(false);

  useEffect(() => {
    api
      .listTables()
      .then((res) => {
        setTables(res);
        setSelectedKey(res[0]?.key ?? null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tables"));
  }, []);

  useEffect(() => {
    if (!selectedKey) return;
    setOffset(0);
    setExpandedColumns(new Set());
    // Otherwise the previous table's row count/rows stay on screen — behind
    // the loading skeleton once it kicks in, but visible in the interim.
    setRowsResponse(null);
  }, [selectedKey]);

  useEffect(() => {
    setExpandedRows(new Set());
  }, [selectedKey, offset]);

  function toggleColumn(name: string) {
    setExpandedColumns((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function toggleRow(index: number) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  useEffect(() => {
    if (!selectedKey) return;
    // Ignore responses for a table/page the user has already moved past.
    let cancelled = false;
    setLoadingRows(true);
    setError(null);
    api
      .getTableRows(selectedKey, PAGE_SIZE, offset)
      .then((res) => {
        if (cancelled) return;
        setRowsResponse(res);
        // Warm the next page so "Next" is instant.
        if (offset + PAGE_SIZE < res.total) api.prefetchTableRows(selectedKey, PAGE_SIZE, offset + PAGE_SIZE);
      })
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "Failed to load rows"))
      .finally(() => !cancelled && setLoadingRows(false));
    return () => {
      cancelled = true;
    };
  }, [selectedKey, offset]);

  const selectedTable = useMemo(() => tables?.find((t) => t.key === selectedKey) ?? null, [tables, selectedKey]);

  const columnOrder = useMemo(() => {
    if (!selectedTable) return [];
    if (!rowsResponse?.rows.length) return selectedTable.columns.map((c) => c.name);
    // Prefer the live row's own key order (covers columns not in our static metadata).
    return Object.keys(rowsResponse.rows[0]);
  }, [selectedTable, rowsResponse]);

  return (
    <div className="db-layout">
      <aside className="card db-sidebar">
        <div className="card-title" style={{ fontSize: 15 }}>
          Tables
        </div>
        {!tables && !error && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} height={36} />
            ))}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {tables?.map((t) => (
            <button
              key={t.key}
              onClick={() => setSelectedKey(t.key)}
              onMouseEnter={() => api.prefetchTableRows(t.key, PAGE_SIZE, 0)}
              className={`db-table-item${t.key === selectedKey ? " active" : ""}`}>
              {t.displayName}
            </button>
          ))}
        </div>
      </aside>

      <div className="db-sidebar-mobile">
        <label className="field-label" htmlFor="table-select">
          Table
        </label>
        <select id="table-select" className="text-input" value={selectedKey ?? ""} onChange={(e) => setSelectedKey(e.target.value)}>
          {tables?.map((t) => (
            <option key={t.key} value={t.key}>
              {t.displayName}
            </option>
          ))}
        </select>
      </div>

      <div className="db-content">
        <div>
          <h1 className="page-title">{selectedTable?.displayName ?? "Database"}</h1>
          {selectedTable?.description && <p className="meta-text">{selectedTable.description}</p>}
        </div>

        {error && <div className="error-banner">{error}</div>}

        {!tables && !error && (
          <>
            <section className="card">
              <Skeleton width="20%" height={20} style={{ marginBottom: 12 }} />
              <Skeleton height={140} />
            </section>
            <section className="card">
              <Skeleton width="20%" height={20} style={{ marginBottom: 12 }} />
              <Skeleton height={140} />
            </section>
          </>
        )}

        {selectedTable && (
          <section className="card">
            <button className="section-toggle" onClick={() => setSchemaOpen((o) => !o)}>
              <span className="card-title" style={{ margin: 0 }}>
                Schema
              </span>
              <Chevron open={schemaOpen} />
            </button>

            {schemaOpen && (
              <div className="accordion-list" style={{ marginTop: 12 }}>
                {selectedTable.columns.map((c) => (
                  <AccordionItem
                    key={c.name}
                    expanded={expandedColumns.has(c.name)}
                    onToggle={() => toggleColumn(c.name)}
                    label={
                      <>
                        {c.name}
                        {c.name === selectedTable.primaryKey && (
                          <span className="badge">PK</span>
                        )}
                      </>
                    }
                  >
                    <AccordionField label="Type" value={c.type} />
                    <AccordionField label="Nullable" value={c.nullable ? "yes" : "no"} />
                    <AccordionField label="References" value={c.fk ?? "—"} />
                    <AccordionField label="Notes" value={c.description ?? "—"} />
                  </AccordionItem>
                ))}
              </div>
            )}
          </section>
        )}

        {selectedTable && (
          <section className="card">
            <div className="toolbar-row">
              <button className="section-toggle" onClick={() => setRowsOpen((o) => !o)}>
                <span className="card-title" style={{ margin: 0 }}>
                  Rows{rowsResponse ? ` (${rowsResponse.total})` : ""}
                </span>
                <Chevron open={rowsOpen} />
              </button>

              {rowsOpen && rowsResponse && (
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span className="meta-text">
                    {rowsResponse.total === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE_SIZE, rowsResponse.total)} of {rowsResponse.total}
                  </span>
                  <Pager offset={offset} limit={PAGE_SIZE} total={rowsResponse.total} onOffsetChange={setOffset} disabled={loadingRows} />
                </div>
              )}
            </div>

            {rowsOpen && loadingRows && !rowsResponse && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} height={44} />
                ))}
              </div>
            )}

            {rowsOpen && rowsResponse && (
              <div className={`accordion-list${loadingRows ? " is-loading" : ""}`} style={{ marginTop: 12 }} aria-busy={loadingRows}>
                {rowsResponse.rows.map((row, i) => {
                  const pkValue = row[selectedTable.primaryKey];
                  const label = pkValue !== undefined && pkValue !== null ? `${selectedTable.primaryKey}: ${pkValue}` : `Row ${offset + i + 1}`;
                  return (
                    <AccordionItem key={i} label={label} expanded={expandedRows.has(i)} onToggle={() => toggleRow(i)}>
                      {columnOrder.map((name) => (
                        <AccordionField key={name} label={name} value={formatCell(row[name])} />
                      ))}
                    </AccordionItem>
                  );
                })}
                {rowsResponse.rows.length === 0 && (
                  <div className="meta-text" style={{ padding: "12px 4px" }}>
                    No rows.
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function formatCell(value: unknown): string | JSX.Element {
  if (value === null || value === undefined) {
    return <span className="null-cell">null</span>;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
