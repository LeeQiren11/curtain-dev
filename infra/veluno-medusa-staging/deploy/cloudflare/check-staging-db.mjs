// This deployment has a dedicated Neon test database. Fail closed outside Neon
// or if TLS is disabled before attempting migrations.
const connection = process.env.DATABASE_URL;
try {
  const url = new URL(connection);
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") throw new Error();
  if (!url.hostname.endsWith(".neon.tech") || url.hostname.includes("-pooler.")) throw new Error();
  if (!["require", "verify-ca", "verify-full"].includes(url.searchParams.get("sslmode"))) throw new Error();
} catch {
  console.error("DATABASE_URL must be a direct Neon PostgreSQL connection with TLS.");
  process.exit(1);
}
