import { Router, type IRouter } from "express";
import multer from "multer";
import { eq } from "drizzle-orm";
import { db, socialAccountsTable } from "@workspace/db";
import { getAuthenticatedAdapter } from "../adapters";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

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

  const enrichedPosts = posts.map((p) => ({
    ...p,
    accountId,
    platform: account.platform,
  }));

  res.json({ posts: enrichedPosts, nextCursor });
});

router.post("/posts", upload.single("image"), async (req, res) => {
  const accountId = parseInt(req.body.accountId as string);
  const text: string = req.body.text ?? "";
  const imageFile = req.file;

  if (!accountId || isNaN(accountId) || !text.trim()) {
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

  const imageBase64 = imageFile
    ? imageFile.buffer.toString("base64")
    : undefined;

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
