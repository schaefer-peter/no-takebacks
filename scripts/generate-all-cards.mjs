import fs from "node:fs";
import path from "node:path";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error("OPENROUTER_API_KEY fehlt.");
  process.exit(1);
}

const model = "meta/muse-image-2";
const categoryArg =
  process.argv.find((a) => a.startsWith("--category="))?.split("=")[1] ?? "potatoes";
const onlyArg = process.argv.find((a) => a.startsWith("--only="))?.split("=")[1];
const onlyIds = onlyArg ? new Set(onlyArg.split(",").map((s) => s.trim())) : null;

const manifest = JSON.parse(fs.readFileSync("data/categories/manifest.json", "utf8"));
const cat = manifest.categories.find((c) => c.id === categoryArg);
if (!cat) {
  console.error(`Unbekannte Kategorie "${categoryArg}" im Manifest.`);
  process.exit(1);
}

const rawData = JSON.parse(fs.readFileSync(cat.dataFile, "utf8"));
const items = Array.isArray(rawData) ? rawData : rawData?.items;
if (!Array.isArray(items) || items.length === 0) {
  console.error(`Kategorie "${categoryArg}" enthält keine items.`);
  process.exit(1);
}

const defaultStylePrefix =
  "Minimalist flat vector food illustration for a mobile game card icon. Bold dark-brown outlines (#2B2118), warm golden-yellow and earthy colors with terracotta (#D97724) and mustard (#E09F3E) accents, solid warm cream background (#FAF3E0), centered 1:1 square, generous padding, simple recognizable silhouette. NO text, NO letters, NO numbers, NO watermark, NO border frame: ";
const stylePrefix =
  !Array.isArray(rawData) && typeof rawData?.style === "string" && rawData.style.trim()
    ? rawData.style
    : defaultStylePrefix;

const outDir =
  categoryArg === "potatoes" ? "tmp/raw-images" : path.join("tmp/raw-images", categoryArg);
fs.mkdirSync(outDir, { recursive: true });

let generated = 0;
let skipped = 0;
let totalCost = 0;

for (const item of items) {
  if (onlyIds && !onlyIds.has(item.id)) continue;
  const target = path.join(outDir, `${item.id}.png`);
  if (!onlyIds && fs.existsSync(target)) {
    skipped++;
    continue;
  }

  const subject = item.visualPrompt ?? item.name;
  const res = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt: `${stylePrefix}${subject}`,
    }),
  });

  if (!res.ok) {
    console.error(`Fehler bei ${item.id}: HTTP ${res.status}`, await res.text());
    continue;
  }

  const data = await res.json();
  const entry = data.data?.[0];

  if (entry?.b64_json) {
    fs.writeFileSync(target, Buffer.from(entry.b64_json, "base64"));
  } else if (entry?.url?.startsWith("data:image/")) {
    const [, b64] = entry.url.split(",");
    fs.writeFileSync(target, Buffer.from(b64, "base64"));
  } else if (entry?.url) {
    const imgRes = await fetch(entry.url);
    fs.writeFileSync(target, Buffer.from(await imgRes.arrayBuffer()));
  } else {
    console.error(`Unbekanntes Format für ${item.id}`);
    continue;
  }

  const cost = Number(data.usage?.cost ?? 0);
  totalCost += cost;
  generated++;
  console.log(`OK [${generated}]: ${item.id} ($${cost.toFixed(4)})`);
  await new Promise((r) => setTimeout(r, 400));
}

console.log(
  `\nFertig (${categoryArg}): ${generated} generiert, ${skipped} übersprungen, Kosten: $${totalCost.toFixed(4)}`
);
