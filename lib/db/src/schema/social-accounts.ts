import { pgTable, text, serial, timestamp, pgEnum, unique } from "drizzle-orm/pg-core";

export const platformEnum = pgEnum("platform", ["instagram", "threads"]);
export const accountStatusEnum = pgEnum("account_status", ["active", "error", "disconnected"]);

export const socialAccountsTable = pgTable("social_accounts", {
  id: serial("id").primaryKey(),
  platform: platformEnum("platform").notNull(),
  username: text("username").notNull(),
  nickname: text("nickname").notNull(),
  encryptedCredentials: text("encrypted_credentials"),
  status: accountStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("one_account_per_platform").on(table.platform),
]);

export type SocialAccount = typeof socialAccountsTable.$inferSelect;
export type InsertSocialAccount = typeof socialAccountsTable.$inferInsert;
