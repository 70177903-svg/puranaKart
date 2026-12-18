const { getDb } = require('./neon');
const { applySchema, seedDatabase } = require('./bootstrap');

async function main() {
  const db = getDb();
  if (!db.isConfigured()) {
    console.error('Error: DATABASE_URL is not set.');
    process.exit(1);
  }
  console.log('Applying Neon Postgres schema...');
  await applySchema(db);
  console.log('Seeding Pakistani market data...');
  await seedDatabase(db);
  const counts = await db.queryOne(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM categories) AS categories,
      (SELECT COUNT(*)::int FROM items) AS items,
      (SELECT COUNT(*)::int FROM rate_cards) AS rate_cards,
      (SELECT COUNT(*)::int FROM coupons) AS coupons,
      (SELECT COUNT(*)::int FROM pickups) AS pickups,
      (SELECT COUNT(*)::int FROM spare_parts) AS spare_parts,
      (SELECT COUNT(*)::int FROM factory_rfqs) AS factory_rfqs
  `);
  console.log('Migration & seed complete:', counts);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
