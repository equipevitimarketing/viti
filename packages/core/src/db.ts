import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "./generated/prisma/client.js";

export const coreDb = new PrismaClient({ adapter: new PrismaMariaDb(process.env.CORE_DATABASE_URL!) });
