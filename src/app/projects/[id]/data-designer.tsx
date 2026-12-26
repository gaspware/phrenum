"use client";

/** Tables and relations drawn as boxes, and the database changes written from what was changed. */
import { useEffect, useState, type PointerEvent } from "react";

import { Button } from "@/components/ui/button";
import { migrationSql, TYPES, type Column, type DataModel, type DataTable } from "@/lib/data-design";
import type { Database } from "@/lib/database";
import type { Engine } from "@/lib/database/sql";
import { T, useT } from "@/lib/i18n/client";
import { prefill, writeFiles } from "@/lib/ui/hand";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

const field = "bg-background border-input min-w-0 rounded-md border p-1 text-sm";
const FILE = "design/data.json";
const WIDTH = 200;
const ROW = 18;
const HEAD = 26;

type Saved = { engine: Engine; before: DataModel; tables: DataModel };

const column = (name: string, type: string, key = false): Column => ({ name, type, key, required: key, ref: "" });

function Diagram({ tables, onMove }: { tables: DataModel; onMove: (index: number, x: number, y: number) => void }) {
  const tr = useT();
  const [drag, setDrag] = useState<{ index: number; dx: number; dy: number }>();
  const height = Math.max(220, ...tables.map((t) => t.y + HEAD + t.columns.length * ROW + 20));
  const width = Math.max(600, ...tables.map((t) => t.x + WIDTH + 20));
  const at = (event: PointerEvent) => {
    const box = (event.currentTarget as SVGElement).closest("svg")!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const rowOf = (table: DataTable, name: string) => HEAD + Math.max(0, table.columns.findIndex((c) => c.name === name)) * ROW + 12;
  return (
    <div className="bg-card max-h-[28rem] overflow-auto rounded-lg border">
      <svg
        width={width} height={height} role="img" aria-label={tr("Tables and relations")} className="text-xs"
        onPointerMove={(e) => {
          if (!drag) return;
          const p = at(e);
          onMove(drag.index, Math.max(0, p.x - drag.dx), Math.max(0, p.y - drag.dy));
        }}
        onPointerUp={() => setDrag(undefined)} onPointerLeave={() => setDrag(undefined)}
      >
        {tables.flatMap((table) => table.columns.flatMap((c) => {
          const dot = c.ref.lastIndexOf(".");
          const other = tables.find((t) => t.name === c.ref.slice(0, dot));
          if (!c.ref || !other) return [];
          const left = other.x + WIDTH / 2 < table.x + WIDTH / 2;
          const from = { x: table.x + (left ? 0 : WIDTH), y: table.y + rowOf(table, c.name) };
          const to = { x: other.x + (left ? WIDTH : 0), y: other.y + rowOf(other, c.ref.slice(dot + 1)) };
          const bend = left ? -40 : 40;
          return [(
            <g key={`${table.name}.${c.name}`} className="stroke-primary fill-none">
              <path d={`M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`} />
              <circle cx={to.x} cy={to.y} r={3} />
            </g>
          )];
        }))}
        {tables.map((table, i) => (
          <g
            key={i} transform={`translate(${table.x},${table.y})`} className="cursor-move touch-none select-none"
            onPointerDown={(e) => { const p = at(e); setDrag({ index: i, dx: p.x - table.x, dy: p.y - table.y }); }}
          >
            <rect width={WIDTH} height={HEAD + table.columns.length * ROW + 6} rx={6} className="fill-background stroke-border" />
            <text x={8} y={17} className="fill-foreground font-semibold">{table.name}</text>
            {table.columns.map((c, row) => (
              <g key={row} transform={`translate(0,${HEAD + row * ROW + 12})`} className="fill-muted-foreground">
                <text x={8}>{c.key ? "● " : ""}{c.name}</text>
                <text x={WIDTH - 8} textAnchor="end">{c.type.slice(0, 14)}</text>
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DataDesigner({ projectId, scope, chat }: { projectId: string; scope: string; chat: boolean }) {
  const tr = useT();
  const [design, setDesign] = useState<Saved>();
  const [databases, setDatabases] = useState<Database[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = scoped(`/api/projects/${projectId}/database`, scope);
  const join = base.includes("?") ? "&" : "?";

  useEffect(() => {
    const read = async () => {
      const file = await fetch(scoped(`/api/projects/${projectId}/file?path=${encodeURIComponent(FILE)}`, scope));
      const found = file.ok ? ((await file.json()) as { content?: string }).content : undefined;
      try {
        const saved = found ? (JSON.parse(found) as Saved) : undefined;
        if (saved && Array.isArray(saved.tables) && Array.isArray(saved.before)) return saved;
      } catch { /* A file of something else: start empty. */ }
      return { engine: "postgres" as Engine, before: [], tables: [] };
    };
    void read().catch(() => ({ engine: "postgres" as Engine, before: [], tables: [] })).then(setDesign);
    void fetch(base).then((r) => (r.ok ? (r.json() as Promise<Database[]>) : [])).catch(() => []).then(setDatabases);
  }, [projectId, scope, base]);

  if (!design) return <p className="text-muted-foreground text-sm"><T k="Loading…" /></p>;
  const { tables, engine } = design;
  const change = (next: DataModel) => { setNotice(""); setDesign({ ...design, tables: next }); };
  const edit = (i: number, table: Partial<DataTable>) => change(tables.map((t, n) => (n === i ? { ...t, ...table } : t)));
  const sql = migrationSql(design.before, tables, engine);

  /** A new name is carried into the relations that pointed at the old one. */
  const rename = (i: number, j: number | null, name: string) => {
    const table = tables[i];
    const from = j === null ? `${table.name}.` : `${table.name}.${table.columns[j].name}`;
    const to = j === null ? `${name}.` : `${table.name}.${name}`;
    change(tables.map((t, n) => {
      const columns = t.columns.map((c, m) => ({
        ...c,
        ...(n === i && m === j && { name }),
        ref: (j === null ? c.ref.startsWith(from) : c.ref === from) ? to + c.ref.slice(from.length) : c.ref,
      }));
      return { ...t, columns, ...(n === i && j === null && { name }) };
    }));
  };

  async function load(database: string) {
    setError("");
    const response = await fetch(`${base}${join}database=${encodeURIComponent(database)}&design=1`).catch(() => null);
    if (!response?.ok) return setError(await problem(response, tr("Could not read the database")));
    const found = (await response.json()) as { engine: Engine; tables: DataModel };
    setDesign({ engine: found.engine, before: found.tables, tables: structuredClone(found.tables) });
  }

  async function save(withSql: boolean) {
    setError("");
    const files = [{ path: FILE, content: `${JSON.stringify(design, null, 2)}\n` }];
    if (withSql) files.push({ path: "design/database.sql", content: `${sql}\n` });
    const failed = await writeFiles(projectId, scope, files);
    setError(failed);
    if (failed) return;
    setNotice(tr("Saved in the project's design folder."));
    if (withSql && chat) prefill(tr("Add the database changes in design/database.sql to this project as a migration, the way it does them, and update the code that uses those tables."));
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {databases.length > 0 && (
          <select aria-label={tr("Start from a database")} className={field} value="" onChange={(e) => {
            if (!tables.length || window.confirm(tr("Replace the design with what is in the database?"))) void load(e.target.value);
          }}>
            <option value="" disabled>{tr("Start from a database")}</option>
            {databases.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        )}
        <select aria-label={tr("Kind of database")} className={field} value={engine} onChange={(e) => setDesign({ ...design, engine: e.target.value as Engine })}>
          <option value="postgres">{"PostgreSQL"}</option>
          <option value="mariadb">{"MariaDB / MySQL"}</option>
          <option value="sqlite">{"SQLite"}</option>
        </select>
        <Button type="button" size="sm" variant="outline" onClick={() => change([...tables, {
          name: `table_${tables.length + 1}`, columns: [column("id", "integer", true)], x: (tables.length % 3) * 240, y: Math.floor(tables.length / 3) * 200,
        }])}><T k="Add table" /></Button>
      </div>
      {error && <p role="alert" className="text-destructive">{tr(error)}</p>}
      {notice && <p role="status">{notice}</p>}
      {tables.length > 0 && <Diagram tables={tables} onMove={(i, x, y) => edit(i, { x, y })} />}
      <datalist id="column-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
      {tables.map((table, i) => (
        <details key={i} className="bg-card rounded-lg border p-2">
          <summary className="cursor-pointer font-medium">{table.name}</summary>
          <div className="mt-2 space-y-2">
            <input aria-label={tr("Table name")} className={field} value={table.name} onChange={(e) => rename(i, null, e.target.value)} />
            {table.columns.map((c, j) => {
              const set = (next: Partial<Column>) => edit(i, { columns: table.columns.map((o, m) => (m === j ? { ...o, ...next } : o)) });
              return (
                <div key={j} className="flex flex-wrap items-center gap-2">
                  <input aria-label={tr("Column name")} className={`${field} w-32`} value={c.name} onChange={(e) => rename(i, j, e.target.value)} />
                  <input aria-label={tr("Type")} list="column-types" className={`${field} w-32`} value={c.type} onChange={(e) => set({ type: e.target.value })} />
                  <label className="flex items-center gap-1"><input type="checkbox" checked={c.key} onChange={(e) => set({ key: e.target.checked })} /><T k="Key" /></label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={c.required} onChange={(e) => set({ required: e.target.checked })} /><T k="Required" /></label>
                  <select aria-label={tr("Points to")} className={field} value={c.ref} onChange={(e) => set({ ref: e.target.value })}>
                    <option value="">{tr("No relation")}</option>
                    {c.ref && !tables.some((t) => t.columns.some((o) => `${t.name}.${o.name}` === c.ref)) && <option value={c.ref}>{c.ref}</option>}
                    {tables.flatMap((t) => t.columns.filter((o) => o.key).map((o) => <option key={`${t.name}.${o.name}`} value={`${t.name}.${o.name}`}>→ {t.name}.{o.name}</option>))}
                  </select>
                  <button type="button" className="text-destructive underline" onClick={() => edit(i, { columns: table.columns.filter((_, m) => m !== j) })}><T k="Remove" /></button>
                </div>
              );
            })}
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => edit(i, { columns: [...table.columns, column(`column_${table.columns.length + 1}`, "text")] })}><T k="Add column" /></Button>
              <Button type="button" size="sm" variant="outline" onClick={() => { if (window.confirm(tr("Remove the table {name}?", { name: table.name }))) change(tables.filter((_, n) => n !== i)); }}><T k="Remove table" /></Button>
            </div>
          </div>
        </details>
      ))}
      {sql && <pre className="bg-card max-h-64 overflow-auto rounded-lg border p-2 font-mono text-xs">{sql}</pre>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!sql} onClick={() => void save(true)}><T k="Write the database changes" /></Button>
        <Button type="button" size="sm" variant="outline" disabled={!tables.length} onClick={() => void save(false)}><T k="Save the design" /></Button>
      </div>
    </div>
  );
}
