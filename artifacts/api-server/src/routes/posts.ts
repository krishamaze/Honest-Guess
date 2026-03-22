import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, socialAccountsTable } from "@workspace/db";
import { getAuthenticatedAdapter } from "../adapters";

const router: IRouter = Router();

router.get("/posts", async (req, res) => {
  const accountId = parseInt(req.query.accountId as string);
  const limit = parseInt(req.query.limit as string ?? "20");

  if (isNaN(accountId)) {
    res.status(400).json({ error: "invalid_request", message: "accountId is required" });
    return;
  }

  const [account] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, accountId));

  if (!account) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const adapter = await getAuthenticatedAdapter(
    account.platform,
    account.encryptedCredentials,
    `${account.platform}:${accountId}`
  );

  const { posts, nextCursor } = await adapter.getPosts(limit);

  res.json({ posts, nextCursor });
});

router.post("/posts", async (req, res) => {
  const { accountId, text, imageBase64 } = req.body as {
    accountId: number;
    text: string;
    imageBase64?: string;
  };

  if (!accountId || !text?.trim()) {
    res.status(400).json({ error: "invalid_request", message: "accountId and text are required" });
    return;
  }

  const [account] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, accountId));

  if (!account) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const adapter = await getAuthenticatedAdapter(
    account.platform,
    account.encryptedCredentials,
    `${account.platform}:${accountId}`
  );

  const post = await adapter.createPost(text, imageBase64);

  res.status(201).json({
    ...post,
    accountId,
    platform: account.platform,
  });
});

router.delete("/posts/:postId", async (req, res) => {
  const { postId } = req.params;
  const accountId = parseInt(req.query.accountId as string);

  if (isNaN(accountId)) {
    res.status(400).json({ error: "invalid_request", message: "accountId is required" });
    return;
  }

  const [account] = await db
    .select()
    .from(socialAccountsTable)
    .where(eq(socialAccountsTable.id, accountId));

  if (!account) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const adapter = await getAuthenticatedAdapter(
    account.platform,
    account.encryptedCredentials,
    `${account.platform}:${accountId}`
  );

  await adapter.deletePost(postId);
  res.status(204).end();
});

export default router;
