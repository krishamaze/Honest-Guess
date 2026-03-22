import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, socialAccountsTable } from "@workspace/db";
import { encrypt } from "../lib/crypto";
import { createAdapter, invalidateCache, getAuthenticatedAdapter } from "../adapters";
import type { Platform } from "../adapters";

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
  const { platform, username, password, nickname } = req.body as {
    platform: Platform;
    username: string;
    password: string;
    nickname: string;
  };

  if (!platform || !username || !password || !nickname) {
    res.status(400).json({ error: "invalid_request", message: "Missing required fields" });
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

  let validated = false;
  try {
    const adapter = createAdapter(platform);
    validated = await adapter.validateCredentials({ username, password });
  } catch (err) {
    req.log.warn({ err }, "Credential validation failed");
  }

  if (!validated) {
    res.status(401).json({ error: "invalid_credentials", message: "Could not authenticate with the platform. Check your credentials." });
    return;
  }

  const encryptedCredentials = encrypt(JSON.stringify({ username, password }));

  const [created] = await db
    .insert(socialAccountsTable)
    .values({
      platform,
      username,
      nickname,
      encryptedCredentials,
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
  const { nickname, password } = req.body as { nickname?: string; password?: string };

  const [existing] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, id));

  if (!existing) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const updates: Partial<typeof socialAccountsTable.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (nickname) updates.nickname = nickname;

  if (password) {
    const newEncrypted = encrypt(JSON.stringify({ username: existing.username, password }));
    updates.encryptedCredentials = newEncrypted;
    invalidateCache(`${existing.platform}:${id}`);
  }

  const [updated] = await db
    .update(socialAccountsTable)
    .set(updates)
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

  invalidateCache(`${existing.platform}:${id}`);

  await db.delete(socialAccountsTable).where(eq(socialAccountsTable.id, id));
  res.status(204).end();
});

export default router;
