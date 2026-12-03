// Cliente Prisma (ORM) conectado al MySQL/MariaDB de XAMPP mediante driver adapter
import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { config } from "./index.js";

export function crearPrisma() {
  const adapter = new PrismaMariaDb({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    connectionLimit: 5,
    connectTimeout: 3000,
  });
  return new PrismaClient({ adapter });
}
