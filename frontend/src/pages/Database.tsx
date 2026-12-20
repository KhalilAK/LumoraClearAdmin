import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type TableMeta } from "../api/client";
import { Skeleton } from "../components/Skeleton";
import { ListFooter } from "../components/ListFooter";
import { SearchBox } from "../components/SearchBox";
import { Segmented } from "../components/Segmented";
import { RecordDrawer } from "../components/RecordDrawer";
import { RefreshIcon } from "../components/Icons";
import { Records } from "../components/Records";
import { fieldLabel } from "../utils/format";
import { BATCH_SIZE, useInfiniteList } from "../utils/useInfiniteList";

type View = "rows" | "columns";

export function Database() {
  const [tables, setTables] = useState<TableMeta[] | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("rows");
  const [openRow, setOpenRow] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    api
      .listTables()
      .then((res) => {
        setTables(res);
        setSelectedKey(res[0]?.key ?? null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tables"));
  }, []);

  const list = useInfiniteList<Record<string, unknown>>(
    selectedKey && JSON.stringify([selectedKey, search]),
    async (offset, limit) => {
      const res = await api.getTableRows(selectedKey!, search, limit, offset);
      const end = offset + res.rows.length;
      // Warm the next batch so scrolling doesn't have to wait for it.
      if (end < res.total) api.prefetchTableRows(selectedKey!, search, BATCH_SIZE, end);
      return { rows: res.rows, total: res.total, hasMore: end < res.total };
    },
    (row) => JSON.stringify(row)
  );

  function selectTable(key: string) {
    if (key === selectedKey) return;
    setSelectedKey(key);
    setSearch("");
    window.scrollTo({ top: 0 });
  }

  // Rows are cached for a few seconds; this skips the cache.
  function refresh() {
    if (!selectedKey) return;
    api.forgetTableRows(selectedKey);
    list.refresh();
  }

  const selectedTable = useMemo(() => tables?.find((t) => t.key === selectedKey) ?? null, [tables, selectedKey]);

  // Primary key first, then the live row's own key
  // order, which covers columns not in our static metadata.
  const columnOrder = useMemo(() => {
    if (!selectedTable) return [];
    const names = list.rows?.length ? Object.keys(list.rows[0]) : selectedTable.columns.map((c) => c.name);
    const pk = selectedTable.primaryKey;
    return names.includes(pk) ? [pk, ...names.filter((n) => n !== pk)] : names;
  }, [selectedTable, list.rows]);

  // Tables sorted into short labelled groups, in the order the API lists them.
  const groups = useMemo(() => {
    const byName = new Map<string, TableMeta[]>();
    for (const t of tables ?? []) {
      const name = t.group ?? "Tables";
      byName.set(name, [...(byName.get(name) ?? []), t]);
    }
    return [...byName];
  }, [tables]);

  const failure = error ?? (view === "rows" && !list.rows ? list.error : null);

  return (
    <div className="db-layout">
      <nav className="db-sidebar" aria-label="Tables">
        {!tables && !error && (
          <div className="skeleton-list">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} height={32} />
            ))}
          </div>
        )}
        {groups.map(([name, members]) => (
          <div key={name} className="db-group">
            <h2 className="db-group-title">{name}</h2>
            {members.map((t) => (
              <button
                key={t.key}
                onClick={() => selectTable(t.key)}
                onMouseEnter={() => api.prefetchTableRows(t.key, "", BATCH_SIZE, 0)}
                className={`db-table-item${t.key === selectedKey ? " active" : ""}`}
                aria-current={t.key === selectedKey ? "true" : undefined}
              >
                {t.displayName}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="db-sidebar-mobile">
        <label className="field-label" htmlFor="table-select">
          Table
        </label>
        <select id="table-select" className="text-input" value={selectedKey ?? ""} onChange={(e) => selectTable(e.target.value)}>
          {groups.map(([name, members]) => (
            <optgroup key={name} label={name}>
              {members.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.displayName}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="page-stack db-content">
        <div className="toolbar-row">
          <div>
            <h1 className="page-title">{selectedTable?.displayName ?? "Database"}</h1>
            {selectedTable?.description && <p className="page-subtitle">{selectedTable.description}</p>}
          </div>
          {selectedTable && (
            <div className="db-actions">
              <Segmented<View>
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: "rows", label: "Rows", count: list.total },
                  { value: "columns", label: "Columns", count: selectedTable.columns.length },
                ]}
              />
              <button className="btn-secondary" onClick={refresh} disabled={list.loading}>
                <RefreshIcon size={15} />
                Refresh
              </button>
            </div>
          )}
        </div>

        {selectedTable && view === "rows" && (
          <SearchBox
            key={selectedTable.key}
            label={`Search ${selectedTable.displayName}`}
            hint={selectedTable.columns.some((c) => c.name === "email_hash") ? "full email, ID, date or any value" : "any value, date or time"}
            onSearch={setSearch}
          />
        )}

        {failure && <div className="error-banner">{failure}</div>}

        {!failure && (!tables || (view === "rows" && selectedTable && !list.rows)) && (
          <section className="card">
            <div className="skeleton-list">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} height={36} />
              ))}
            </div>
          </section>
        )}

        {selectedTable && view === "rows" && list.rows && (
          <section className="card card-flush" aria-busy={list.loading}>
            {list.rows.length === 0 ? (
              <p className="empty-state">{search ? `Nothing matches "${search}".` : "This table has no rows."}</p>
            ) : (
              <Records table={selectedTable} columns={columnOrder} rows={list.rows} onOpen={setOpenRow} />
            )}
            <ListFooter list={list} />
          </section>
        )}

        {selectedTable && view === "columns" && (
          <section className="card card-flush">
            <table className="schema-table">
              <thead>
                <tr>
                  <th scope="col">Column</th>
                  <th scope="col">Type</th>
                  <th scope="col">Required</th>
                  <th scope="col">Links to</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                {selectedTable.columns.map((c) => (
                  <tr key={c.name}>
                    <th scope="row">
                      {fieldLabel(c.name)}
                      {c.name === selectedTable.primaryKey && <span className="badge">Primary key</span>}
                      <span className="column-name">{c.name}</span>
                    </th>
                    <td data-label="Type">{c.type}</td>
                    <td data-label="Required">{c.nullable ? "No" : "Yes"}</td>
                    <td data-label="Links to">{c.fk ?? "—"}</td>
                    <td data-label="Notes">{c.description ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      {selectedTable && openRow && (
        <RecordDrawer table={selectedTable} columns={columnOrder} row={openRow} onClose={() => setOpenRow(null)} />
      )}
    </div>
  );
}
