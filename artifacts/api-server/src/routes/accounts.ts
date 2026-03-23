import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, socialAccountsTable } from "@workspace/db";

const router: IRouter = Router();

router.get("/accounts", async (_req, res) => {
  const accounts = await db
    .select({
      id: socialAccountsTable.id,
      platform: socialAccountsTable.platform,
      username: socialAccountsTable.username,
      nickname: socialAccountsTable.nickname,
      status: socialAccountsTable.status,
      createdAt: socialAccountsTable.createdAt,
      updatedAt: socialAccountsTable.updatedAt,
    })
    .from(socialAccountsTable);
  res.json(accounts);
});

router.get("/accounts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [account] = await db
    .select({
      id: socialAccountsTable.id,
      platform: socialAccountsTable.platform,
      username: socialAccountsTable.username,
      nickname: socialAccountsTable.nickname,
      status: socialAccountsTable.status,
      createdAt: socialAccountsTable.createdAt,
      updatedAt: socialAccountsTable.updatedAt,
    })
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, id));

  if (!account) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }
  res.json(account);
});

router.post("/accounts", async (req, res) => {
  const { platform, username, nickname } = req.body as {
    platform: "instagram" | "threads";
    username: string;
    nickname: string;
  };

  if (!platform || !username || !nickname) {
    res.status(400).json({ error: "invalid_request", message: "platform, username, and nickname are required" });
    return;
  }

  const existing = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.platform, platform));

  if (existing.length > 0) {
    res.status(409).json({
      error: "conflict",
      message: `A ${platform} account is already connected. Remove it first.`,
    });
    return;
  }

  const [created] = await db
    .insert(socialAccountsTable)
    .values({
      platform,
      username,
      nickname,
      encryptedCredentials: null,
      status: "active",
    })
    .returning({
      id: socialAccountsTable.id,
      platform: socialAccountsTable.platform,
      username: socialAccountsTable.username,
      nickname: socialAccountsTable.nickname,
      status: socialAccountsTable.status,
      createdAt: socialAccountsTable.createdAt,
      updatedAt: socialAccountsTable.updatedAt,
    });

  res.status(201).json(created);
});

router.put("/accounts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const { nickname } = req.body as { nickname?: string };

  const [existing] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const [updated] = await db
    .update(socialAccountsTable)
    .set({
      ...(nickname ? { nickname } : {}),
      updatedAt: new Date(),
    })
    .where(eq(socialAccountsTable.id, id))
    .returning({
      id: socialAccountsTable.id,
      platform: socialAccountsTable.platform,
      username: socialAccountsTable.username,
      nickname: socialAccountsTable.nickname,
      status: socialAccountsTable.status,
      createdAt: socialAccountsTable.createdAt,
      updatedAt: socialAccountsTable.updatedAt,
    });

  res.json(updated);
});

router.delete("/accounts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [existing] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  await db.delete(socialAccountsTable).where(eq(socialAccountsTable.id, id));
  res.status(204).end();
});

export default router;
