import { pgTable, text, serial, timestamp, pgEnum, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const platformEnum = pgEnum("platform", ["instagram", "threads"]);
export const accountStatusEnum = pgEnum("account_status", ["active", "error", "disconnected"]);

export const socialAccountsTable = pgTable("social_accounts", {
  id: serial("id").primaryKey(),
  platform: platformEnum("platform").notNull(),
  username: text("username").notNull(),
  nickname: text("nickname").notNull(),
  encryptedCredentials: text("encrypted_credentials").notNull(),
  status: accountStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("one_account_per_platform").on(table.platform),
]);

export const insertSocialAccountSchema = createInsertSchema(socialAccountsTable).omit({
  id: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertSocialAccount = z.infer<typeof insertSocialAccountSchema>;
export type SocialAccount = typeof socialAccountsTable.$inferSelect;
