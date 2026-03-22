import { pgTable, text, serial, timestamp, integer, pgEnum, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { platformEnum } from "./social-accounts";

export const friendsTable = pgTable("friends", {
  id: serial("id").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const friendPlatformHandlesTable = pgTable(
  "friend_platform_handles",
  {
    id: serial("id").primaryKey(),
    friendId: integer("friend_id")
      .notNull()
      .references(() => friendsTable.id, { onDelete: "cascade" }),
    platform: platformEnum("platform").notNull(),
    handle: text("handle").notNull(),
    platformUserId: text("platform_user_id"),
  },
  (t) => [unique("friend_platform_unique").on(t.friendId, t.platform)]
);

export const insertFriendSchema = createInsertSchema(friendsTable).omit({
  id: true,
  createdAt: true,
});
export const insertFriendHandleSchema = createInsertSchema(friendPlatformHandlesTable).omit({
  id: true,
});

export type InsertFriend = z.infer<typeof insertFriendSchema>;
export type Friend = typeof friendsTable.$inferSelect;
export type FriendPlatformHandle = typeof friendPlatformHandlesTable.$inferSelect;
