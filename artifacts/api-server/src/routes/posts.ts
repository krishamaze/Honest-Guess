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
  const limit = parseInt((req.query.limit as string) ?? "20");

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

  let adapter;
  try {
    adapter = await getAuthenticatedAdapter(
      account.platform,
      account.encryptedCredentials,
      `${account.platform}:${accountId}`
    );
  } catch (err: unknown) {
    req.log.error({ err, accountId }, "getAuthenticatedAdapter failed for listPosts");
    res.status(503).json({
      error: "adapter_unavailable",
      message: err instanceof Error ? err.message : "Could not connect to platform.",
    });
    return;
  }

  try {
    const { posts, nextCursor } = await adapter.getPosts(limit);
    const enrichedPosts = posts.map((p) => ({
      ...p,
      accountId,
      platform: account.platform,
    }));
    res.json({ posts: enrichedPosts, nextCursor });
  } catch (err: unknown) {
    req.log.error({ err, accountId }, "getPosts failed");
    res.status(422).json({
      error: "fetch_failed",
      message: err instanceof Error ? err.message : "Failed to fetch posts from platform.",
    });
  }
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

  const imageBase64 = imageFile ? imageFile.buffer.toString("base64") : undefined;

  let adapter;
  try {
    adapter = await getAuthenticatedAdapter(
      account.platform,
      account.encryptedCredentials,
      `${account.platform}:${accountId}`
    );
  } catch (err: unknown) {
    req.log.error({ err, accountId }, "getAuthenticatedAdapter failed for createPost");
    res.status(503).json({
      error: "adapter_unavailable",
      message: err instanceof Error ? err.message : "Could not connect to platform.",
    });
    return;
  }

  try {
    const post = await adapter.createPost(text, imageBase64);
    res.status(201).json({
      ...post,
      accountId,
      platform: account.platform,
    });
  } catch (err: unknown) {
    req.log.error({ err, accountId }, "createPost failed");
    res.status(422).json({
      error: "create_failed",
      message: err instanceof Error ? err.message : "Failed to create post on platform.",
    });
  }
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

  let adapter;
  try {
    adapter = await getAuthenticatedAdapter(
      account.platform,
      account.encryptedCredentials,
      `${account.platform}:${accountId}`
    );
  } catch (err: unknown) {
    req.log.error({ err, accountId }, "getAuthenticatedAdapter failed for deletePost");
    res.status(503).json({
      error: "adapter_unavailable",
      message: err instanceof Error ? err.message : "Could not connect to platform.",
    });
    return;
  }

  try {
    await adapter.deletePost(postId);
    res.status(204).end();
  } catch (err: unknown) {
    req.log.error({ err, postId, accountId }, "deletePost failed");
    res.status(422).json({
      error: "delete_failed",
      message: err instanceof Error ? err.message : "Failed to delete post on platform.",
    });
  }
});

export default router;
