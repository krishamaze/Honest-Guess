import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, friendsTable, friendPlatformHandlesTable } from "@workspace/db";
import type { Platform } from "../adapters";

const router: IRouter = Router();

async function getFriendWithHandles(id: number) {
  const [friend] = await db
    .select()
    .from(friendsTable)
    .where(eq(friendsTable.id, id));

  if (!friend) return null;

  const handles = await db
    .select()
    .from(friendPlatformHandlesTable)
    .where(eq(friendPlatformHandlesTable.friendId, id));

  return { ...friend, handles };
}

router.get("/friends", async (_req, res) => {
  const friends = await db.select().from(friendsTable);

  const results = await Promise.all(
    friends.map(async (f) => {
      const handles = await db
        .select()
        .from(friendPlatformHandlesTable)
        .where(eq(friendPlatformHandlesTable.friendId, f.id));
      return { ...f, handles };
    })
  );

  res.json(results);
});

router.get("/friends/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const friend = await getFriendWithHandles(id);

  if (!friend) {
    res.status(404).json({ error: "not_found", message: "Friend not found" });
    return;
  }
  res.json(friend);
});

router.post("/friends", async (req, res) => {
  const { displayName } = req.body as { displayName: string };

  if (!displayName?.trim()) {
    res.status(400).json({ error: "invalid_request", message: "displayName is required" });
    return;
  }

  const [created] = await db
    .insert(friendsTable)
    .values({ displayName: displayName.trim() })
    .returning();

  res.status(201).json({ ...created, handles: [] });
});

router.put("/friends/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const { displayName } = req.body as { displayName: string };

  const [existing] = await db
    .select()
    .from(friendsTable)
    .where(eq(friendsTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "not_found", message: "Friend not found" });
    return;
  }

  const [updated] = await db
    .update(friendsTable)
    .set({ displayName })
    .where(eq(friendsTable.id, id))
    .returning();

  const friend = await getFriendWithHandles(updated.id);
  res.json(friend);
});

router.delete("/friends/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  await db.delete(friendsTable).where(eq(friendsTable.id, id));
  res.status(204).end();
});

router.post("/friends/:id/handles", async (req, res) => {
  const id = parseInt(req.params.id);
  const { platform, handle, platformUserId } = req.body as {
    platform: Platform;
    handle: string;
    platformUserId?: string;
  };

  const [friend] = await db
    .select()
    .from(friendsTable)
    .where(eq(friendsTable.id, id));

  if (!friend) {
    res.status(404).json({ error: "not_found", message: "Friend not found" });
    return;
  }

  const existing = await db
    .select()
    .from(friendPlatformHandlesTable)
    .where(
      and(
        eq(friendPlatformHandlesTable.friendId, id),
        eq(friendPlatformHandlesTable.platform, platform)
      )
    );

  if (existing.length > 0) {
    await db
      .update(friendPlatformHandlesTable)
      .set({ handle, platformUserId })
      .where(
        and(
          eq(friendPlatformHandlesTable.friendId, id),
          eq(friendPlatformHandlesTable.platform, platform)
        )
      );
  } else {
    await db
      .insert(friendPlatformHandlesTable)
      .values({ friendId: id, platform, handle, platformUserId });
  }

  const updated = await getFriendWithHandles(id);
  res.json(updated);
});

router.delete("/friends/:id/handles/:platform", async (req, res) => {
  const id = parseInt(req.params.id);
  const platform = req.params.platform as Platform;

  const [friend] = await db
    .select()
    .from(friendsTable)
    .where(eq(friendsTable.id, id));

  if (!friend) {
    res.status(404).json({ error: "not_found", message: "Friend not found" });
    return;
  }

  await db
    .delete(friendPlatformHandlesTable)
    .where(
      and(
        eq(friendPlatformHandlesTable.friendId, id),
        eq(friendPlatformHandlesTable.platform, platform)
      )
    );

  const updated = await getFriendWithHandles(id);
  res.json(updated);
});

export default router;
