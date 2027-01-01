import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dbPath = path.resolve(process.cwd(), 'data/zain.db');
const outPath = path.resolve(process.cwd(), 'cloudflare/seed.sql');

if (!fs.existsSync(dbPath)) {
  console.error('Missing data/zain.db. Start the local dev server once so initial data is seeded.');
  process.exit(1);
}

const db = new Database(dbPath, { readonly: true });

// Export only public catalog + demo demand tables (never admins, personal reservations, or logs)
const TABLES_TO_EXPORT = [
  'properties',
  'property_units',
  'property_gap_templates',
  'property_blocked_dates',
  'property_ical_sources',
  'offers',
  'demands',
  'demand_dispatches',
  'demand_offers',
] as const;

function sqlValue(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

const lines: string[] = [
  '-- Auto-generated Cloudflare D1 seed from local data/zain.db',
  '-- Import locally:  npx wrangler d1 execute zain-db --local --file=cloudflare/seed.sql',
  '-- Import remotely: npx wrangler d1 execute zain-db --remote --file=cloudflare/seed.sql',
  'PRAGMA foreign_keys = OFF;',
  '',
];

let totalRows = 0;

for (const table of TABLES_TO_EXPORT) {
  const colsInfo = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (colsInfo.length === 0) continue;
  const cols = colsInfo.map((c) => c.name);
  const rows = db.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
  if (rows.length === 0) continue;

  lines.push(`-- Table: ${table} (${rows.length} rows)`);
  const colList = cols.map((c) => `"${c}"`).join(', ');
  for (const row of rows) {
    const vals = cols.map((c) => sqlValue(row[c])).join(', ');
    lines.push(`INSERT OR IGNORE INTO "${table}" (${colList}) VALUES (${vals});`);
    totalRows++;
  }
  lines.push('');
}

lines.push('PRAGMA foreign_keys = ON;');
lines.push('');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
db.close();

console.log(`Exported ${totalRows} rows across ${TABLES_TO_EXPORT.length} tables to cloudflare/seed.sql`);
