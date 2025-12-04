// Normalize stored transaction items (names/units) to keep data consistent.
// Run manually: npm run normalize:items

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const normalizeItem = (rawName, rawUnit) => {
  const nameLower = (rawName || "").trim().toLowerCase();
  const unitLower = (rawUnit || "").trim().toLowerCase();

  const rules = [
    { match: /telor|telur/, unit: "kg", name: "Telur" },
    { match: /indomie|indomi|mi\s|mie\s|mie\b/, unit: "pcs" },
    { match: /minyak/, unit: "liter" },
    { match: /gula/, unit: "kg" },
    { match: /kecap/, unit: "botol" },
    { match: /sunlight|sun light/, unit: "botol" },
    { match: /softkin|sofkin|liquid/, unit: "liter" },
    { match: /totole/, unit: "pcs" },
    { match: /kispray/, unit: "botol" },
    { match: /susu/, unit: "pcs" },
  ];

  let unit = unitLower || "";
  let displayName = (rawName || "").trim();
  for (const rule of rules) {
    if (rule.match.test(nameLower)) {
      unit = unit || rule.unit;
      if (rule.name) displayName = rule.name;
      break;
    }
  }

  const titleCase = (str) =>
    str
      .split(" ")
      .filter(Boolean)
      .map((s) => s[0]?.toUpperCase() + s.slice(1))
      .join(" ");

  return { name: titleCase(displayName), unit: unit || unitLower || "" };
};

async function main() {
  const txs = await prisma.transaction.findMany({
    select: { id: true, itemsJson: true },
  });

  let updated = 0;
  for (const tx of txs) {
    if (!tx.itemsJson) continue;
    let items;
    try {
      items = JSON.parse(tx.itemsJson);
      if (!Array.isArray(items)) continue;
    } catch {
      continue;
    }

    let changed = false;
    const normalized = items.map((it) => {
      const norm = normalizeItem(it.item_name ?? "", it.unit);
      if (norm.name !== (it.item_name ?? "") || norm.unit !== (it.unit ?? "")) changed = true;
      return { ...it, item_name: norm.name, unit: norm.unit || null };
    });

    if (changed) {
      await prisma.transaction.update({
        where: { id: tx.id },
        data: { itemsJson: JSON.stringify(normalized) },
      });
      updated += 1;
    }
  }

  console.log(`Normalized items for ${updated} transaction(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
