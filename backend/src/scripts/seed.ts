import { connectDb, disconnectDb } from '../config/db.js';
import { seedDatabase } from './seedData.js';

async function main() {
  await connectDb();
  await seedDatabase();
  await disconnectDb();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
