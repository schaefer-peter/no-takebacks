import fs from "node:fs";
import path from "node:path";

const manifestPath = process.argv[2] ?? "tmp/image-manifest.json";
const outputPath = process.argv[3] ?? "docs/image-sources.md";

if (!fs.existsSync(manifestPath)) {
  console.error(`Manifest nicht gefunden: ${manifestPath}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const entries = Array.isArray(raw)
  ? raw
  : Object.entries(raw).map(([id, value]) => ({ id, ...value }));

entries.sort((a, b) => String(a.id).localeCompare(String(b.id), "de"));

const escapeCell = (val) =>
  String(val ?? "-")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim() || "-";

const formatLink = (url) => {
  if (!url || url === "-") return "-";
  const clean = String(url).trim();
  return /^https?:\/\//i.test(clean) ? `[Quelle](${clean})` : escapeCell(clean);
};

const lines = [
  "# Bildquellen & Lizenzen",
  "",
  `Automatisch erzeugt aus \`${manifestPath}\` am ${new Date().toISOString().slice(0, 10)}.`,
  "",
  "| ID | Gericht | Status | Lizenz | Urheber | Quelle |",
  "| --- | --- | --- | --- | --- | --- |",
];

for (const e of entries) {
  lines.push(
    `| \`${escapeCell(e.id)}\` | ${escapeCell(e.name)} | \`${escapeCell(e.status)}\` | ${escapeCell(e.license)} | ${escapeCell(e.artist)} | ${formatLink(e.sourceUrl)} |`
  );
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${lines.join("\n")}\n`, "utf8");

console.log(`Geschrieben: ${outputPath} (${entries.length} Einträge)`);
