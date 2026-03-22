import { Router, type IRouter } from "express";
import { db, socialAccountsTable } from "@workspace/db";
import { getAuthenticatedAdapter } from "../adapters";
import type { Conversation, Message } from "../adapters/platform-adapter";

const router: IRouter = Router();

router.get("/inbox", async (req, res) => {
  const limit = parseInt(req.query.limit as string ?? "30");

  const accounts = await db.select().from(socialAccountsTable);

  if (accounts.length === 0) {
    res.status(503).json({ error: "no_accounts", message: "No social accounts connected" });
    return;
  }

  const allConversations: Array<Conversation & { accountId: number; accountNickname: string; platform: string }> = [];
  const errors: string[] = [];

  await Promise.allSettled(
    accounts.map(async (account) => {
      try {
        const adapter = await getAuthenticatedAdapter(
          account.platform,
          account.encryptedCredentials,
          `${account.platform}:${account.id}`
        );
        const { conversations } = await adapter.getConversations(limit);
        for (const conv of conversations) {
          allConversations.push({
            ...conv,
            accountId: account.id,
            accountNickname: account.nickname,
            platform: account.platform,
          });
        }
      } catch (err) {
        req.log.warn({ err, accountId: account.id }, "Failed to fetch conversations");
        errors.push(`${account.platform}: ${(err as Error).message}`);
      }
    })
  );

  allConversations.sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());

  res.json({
    conversations: allConversations.slice(0, limit),
    errors: errors.length > 0 ? errors : undefined,
  });
});

router.post("/inbox/sync", async (req, res) => {
  const accounts = await db.select().from(socialAccountsTable);
  res.json({ synced: accounts.length });
});

router.get("/inbox/:conversationId/messages", async (req, res) => {
  const { conversationId } = req.params;
  const limit = parseInt(req.query.limit as string ?? "50");
  const accountId = req.query.accountId ? parseInt(req.query.accountId as string) : undefined;

  const accounts = await db.select().from(socialAccountsTable);
  
  let targetAccount = accountId
    ? accounts.find((a) => a.id === accountId)
    : undefined;

  if (!targetAccount) {
    for (const account of accounts) {
      try {
        const adapter = await getAuthenticatedAdapter(
          account.platform,
          account.encryptedCredentials,
          `${account.platform}:${account.id}`
        );
        const { messages } = await adapter.getMessages(conversationId, limit);
        if (messages.length > 0) {
          return res.json({
            messages,
            platform: account.platform,
            conversationId,
          });
        }
      } catch {
        continue;
      }
    }
    return res.status(404).json({ error: "not_found", message: "Conversation not found across any account" });
  }

  const adapter = await getAuthenticatedAdapter(
    targetAccount.platform,
    targetAccount.encryptedCredentials,
    `${targetAccount.platform}:${targetAccount.id}`
  );

  const { messages, nextCursor } = await adapter.getMessages(conversationId, limit);

  res.json({
    messages,
    platform: targetAccount.platform,
    conversationId,
    nextCursor,
  });
});

router.post("/inbox/:conversationId/reply", async (req, res) => {
  const { conversationId } = req.params;
  const { text, imageBase64, accountId } = req.body as {
    text: string;
    imageBase64?: string;
    accountId: number;
  };

  if (!text?.trim()) {
    res.status(400).json({ error: "invalid_request", message: "text is required" });
    return;
  }

  if (!accountId) {
    res.status(400).json({ error: "invalid_request", message: "accountId is required for reply" });
    return;
  }

  const accounts = await db.select().from(socialAccountsTable);
  const account = accounts.find((a) => a.id === accountId);

  if (!account) {
    res.status(404).json({ error: "not_found", message: "Account not found" });
    return;
  }

  const adapter = await getAuthenticatedAdapter(
    account.platform,
    account.encryptedCredentials,
    `${account.platform}:${account.id}`
  );

  const message = await adapter.sendMessage(conversationId, text, imageBase64);

  res.status(201).json({
    ...message,
    platform: account.platform,
    accountId: account.id,
  });
});

router.post("/inbox/new", async (req, res) => {
  const { platform, recipientHandle, text } = req.body as {
    platform: string;
    recipientHandle: string;
    text: string;
  };

  if (!platform || !recipientHandle || !text) {
    res.status(400).json({ error: "invalid_request", message: "platform, recipientHandle, and text are required" });
    return;
  }

  const accounts = await db.select().from(socialAccountsTable);
  const account = accounts.find((a) => a.platform === platform);

  if (!account) {
    res.status(400).json({
      error: "no_account",
      message: `No ${platform} account is connected. Add one in Settings.`,
    });
    return;
  }

  const adapter = await getAuthenticatedAdapter(
    account.platform,
    account.encryptedCredentials,
    `${account.platform}:${account.id}`
  );

  const conversation = await adapter.sendNewMessage(recipientHandle, text);

  res.status(201).json({
    ...conversation,
    platform: account.platform,
    accountId: account.id,
    accountNickname: account.nickname,
  });
});

export default router;
