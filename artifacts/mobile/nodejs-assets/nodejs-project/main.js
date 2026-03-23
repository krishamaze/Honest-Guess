'use strict';

// This file runs inside the Node.js thread provided by nodejs-mobile-react-native.
// It has access to the full Node.js API (crypto, https, Buffer, etc.).
// The React Native UI communicates with this thread via JSON messages over rn-bridge.
//
// Message protocol (both directions):
//   RN → Node.js: { id: string, type: string, payload: object }
//   Node.js → RN: { id: string, result: object }  |  { id: string, error: string }
//   Node.js → RN (unsolicited): { type: 'READY' }

const rn_bridge = require('rn-bridge');
const { IgApiClient, IgLoginTwoFactorRequiredError, IgCheckpointError } = require('instagram-private-api');

// In-memory map of username → IgApiClient.
// Restored from serialized session data sent by the RN side (which stores it in AsyncStorage).
const igClients = new Map();

function getIgClient(username) {
  if (!igClients.has(username)) {
    const ig = new IgApiClient();
    ig.state.generateDevice(username);
    igClients.set(username, ig);
  }
  return igClients.get(username);
}

function respond(id, result) {
  rn_bridge.channel.send(JSON.stringify({ id, result }));
}

function respondError(id, err) {
  const message = err instanceof Error ? err.message : String(err);
  rn_bridge.channel.send(JSON.stringify({ id, error: message }));
}

rn_bridge.channel.on('message', async (rawMsg) => {
  let msg;
  try {
    msg = JSON.parse(rawMsg);
  } catch {
    return;
  }

  const { id, type, payload = {} } = msg;

  try {
    switch (type) {

      // ── Instagram: session restore ────────────────────────────────────────
      case 'IG_RESTORE_SESSION': {
        const { username, sessionData } = payload;
        const ig = new IgApiClient();
        ig.state.generateDevice(username);
        await ig.state.deserialize(sessionData);
        igClients.set(username, ig);
        const user = await ig.account.currentUser();
        respond(id, { ok: true, userId: user.pk.toString() });
        break;
      }

      // ── Instagram: password login ─────────────────────────────────────────
      case 'IG_LOGIN': {
        const { username, password } = payload;
        const ig = new IgApiClient();
        ig.state.generateDevice(username);
        await ig.simulate.preLoginFlow();
        igClients.set(username, ig);
        try {
          const user = await ig.account.login(username, password);
          process.nextTick(async () => {
            try { await ig.simulate.postLoginFlow(); } catch {}
          });
          const sessionData = await ig.state.serialize();
          delete sessionData.constants;
          respond(id, { type: 'success', userId: user.pk.toString(), sessionData });
        } catch (err) {
          if (err instanceof IgLoginTwoFactorRequiredError) {
            const info = err.response.body.two_factor_info;
            respond(id, {
              type: 'two_factor',
              twoFactorInfo: {
                twoFactorIdentifier: info.two_factor_identifier,
                totpTwoFactorOn: info.totp_two_factor_on,
              },
            });
          } else if (err instanceof IgCheckpointError) {
            await ig.challenge.auto(true);
            respond(id, { type: 'challenge' });
          } else {
            throw err;
          }
        }
        break;
      }

      // ── Instagram: 2FA verification ───────────────────────────────────────
      case 'IG_TWO_FACTOR': {
        const { username, code, twoFactorIdentifier, totpTwoFactorOn } = payload;
        const ig = getIgClient(username);
        const user = await ig.account.twoFactorLogin({
          username,
          verificationCode: code,
          twoFactorIdentifier,
          verificationMethod: totpTwoFactorOn ? '0' : '1',
          trustThisDevice: '1',
        });
        const sessionData = await ig.state.serialize();
        delete sessionData.constants;
        respond(id, { userId: user.pk.toString(), sessionData });
        break;
      }

      // ── Instagram: checkpoint / security challenge ────────────────────────
      case 'IG_CHALLENGE': {
        const { username, code } = payload;
        const ig = getIgClient(username);
        await ig.challenge.sendSecurityCode(code);
        const user = await ig.account.currentUser();
        const sessionData = await ig.state.serialize();
        delete sessionData.constants;
        respond(id, { userId: user.pk.toString(), sessionData });
        break;
      }

      // ── Instagram: logout ─────────────────────────────────────────────────
      case 'IG_LOGOUT': {
        const { username } = payload;
        const ig = igClients.get(username);
        if (ig) {
          try { await ig.account.logout(); } catch {}
          igClients.delete(username);
        }
        respond(id, { ok: true });
        break;
      }

      // ── Instagram: inbox ──────────────────────────────────────────────────
      case 'IG_GET_INBOX': {
        const { username, limit = 30 } = payload;
        const ig = getIgClient(username);
        const inbox = ig.feed.directInbox();
        const threads = await inbox.items();
        const result = threads.slice(0, limit).map((t) => {
          const user = t.users && t.users[0];
          const lastItem = t.items && t.items[0];
          let snippet = '';
          if (lastItem) {
            if (lastItem.item_type === 'text') snippet = lastItem.text || '';
            else if (lastItem.item_type === 'media') snippet = '📷 Photo';
            else snippet = `[${lastItem.item_type}]`;
          }
          const lastSeenAt = t.last_seen_at;
          const hasUnread = !lastSeenAt || Object.keys(lastSeenAt).length === 0;
          return {
            id: t.thread_id,
            platform: 'instagram',
            accountId: 0,
            accountNickname: username,
            participantName: (user && (user.full_name || user.username)) || 'Unknown',
            participantHandle: (user && user.username) || '',
            participantAvatar: user && user.profile_pic_url,
            snippet,
            unreadCount: hasUnread ? 1 : 0,
            lastMessageAt: lastItem && lastItem.timestamp
              ? new Date(Number(lastItem.timestamp) / 1000).toISOString()
              : new Date().toISOString(),
          };
        });
        respond(id, { threads: result });
        break;
      }

      // ── Instagram: thread messages ────────────────────────────────────────
      case 'IG_GET_MESSAGES': {
        const { username, threadId, limit = 50, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const thread = ig.feed.directThread({ thread_id: threadId, oldest_cursor: '' });
        const items = await thread.items();
        const result = items.slice(0, limit).map((item) => {
          const mediaItem = item.media;
          return {
            id: item.item_id,
            conversationId: threadId,
            platform: 'instagram',
            accountId: 0,
            senderId: item.user_id ? item.user_id.toString() : '',
            senderName: item.user_id && item.user_id.toString() === myUserId ? 'You' : 'Them',
            text: item.item_type === 'text' ? (item.text || '') : `[${item.item_type}]`,
            imageUrl: item.item_type === 'media' && mediaItem && mediaItem.image_versions2
              ? (mediaItem.image_versions2.candidates[0] && mediaItem.image_versions2.candidates[0].url)
              : undefined,
            isFromMe: item.user_id ? item.user_id.toString() === myUserId : false,
            sentAt: item.timestamp
              ? new Date(Number(item.timestamp) / 1000).toISOString()
              : new Date().toISOString(),
          };
        });
        respond(id, { messages: result });
        break;
      }

      // ── Instagram: send message in existing thread ────────────────────────
      case 'IG_SEND_MESSAGE': {
        const { username, threadId, text, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const broadcastResult = await ig.entity.directThread([threadId]).broadcastText(text);
        const p = broadcastResult.payload || broadcastResult;
        respond(id, {
          message: {
            id: (p.item_id) || Date.now().toString(),
            conversationId: threadId,
            platform: 'instagram',
            accountId: 0,
            senderId: myUserId,
            senderName: 'You',
            text,
            isFromMe: true,
            sentAt: new Date().toISOString(),
          },
        });
        break;
      }

      // ── Instagram: send new message (new thread) ──────────────────────────
      case 'IG_SEND_NEW_MESSAGE': {
        const { username, recipientHandle, text, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const user = await ig.user.searchExact(recipientHandle);
        const thread = ig.entity.directThread([]);
        thread.userIds = [user.pk.toString()];
        const broadcastResult = await thread.broadcastText(text);
        const root = broadcastResult;
        const threadId =
          (root.message_metadata && root.message_metadata[0] && root.message_metadata[0].thread_id) ||
          (root.payload && root.payload.thread_id) ||
          root.thread_id ||
          Date.now().toString();
        respond(id, {
          conversation: {
            id: threadId,
            platform: 'instagram',
            accountId: 0,
            accountNickname: username,
            participantName: user.full_name || user.username,
            participantHandle: user.username,
            participantAvatar: user.profile_pic_url,
            snippet: text,
            unreadCount: 0,
            lastMessageAt: new Date().toISOString(),
          },
        });
        break;
      }

      // ── Instagram: user's own posts ───────────────────────────────────────
      case 'IG_GET_MY_POSTS': {
        const { username, limit = 20, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const userFeed = ig.feed.user(myUserId);
        const items = await userFeed.items();
        const result = items.slice(0, limit).map((item) => ({
          id: item.id || (item.pk && item.pk.toString()) || '',
          platform: 'instagram',
          accountId: 0,
          text: item.caption ? item.caption.text : '',
          imageUrl: item.image_versions2 && item.image_versions2.candidates && item.image_versions2.candidates[0]
            ? item.image_versions2.candidates[0].url
            : undefined,
          likesCount: item.like_count || 0,
          commentsCount: item.comment_count || 0,
          createdAt: item.taken_at
            ? new Date(item.taken_at * 1000).toISOString()
            : new Date().toISOString(),
        }));
        respond(id, { posts: result });
        break;
      }

      // ── Instagram: publish photo post ─────────────────────────────────────
      case 'IG_CREATE_POST': {
        const { username, caption, imageBase64 } = payload;
        if (!imageBase64) throw new Error('Instagram requires an image for posts.');
        const ig = getIgClient(username);
        const file = Buffer.from(imageBase64, 'base64');
        const publishResult = await ig.publish.photo({ file, caption });
        respond(id, {
          post: {
            id: publishResult.media.id,
            platform: 'instagram',
            accountId: 0,
            text: caption,
            imageUrl: publishResult.media.image_versions2 &&
              publishResult.media.image_versions2.candidates &&
              publishResult.media.image_versions2.candidates[0]
              ? publishResult.media.image_versions2.candidates[0].url
              : undefined,
            likesCount: 0,
            commentsCount: 0,
            createdAt: new Date().toISOString(),
          },
        });
        break;
      }

      // ── Instagram: delete post ────────────────────────────────────────────
      case 'IG_DELETE_POST': {
        const { username, postId } = payload;
        const ig = getIgClient(username);
        await ig.media.delete({ mediaId: postId });
        respond(id, { ok: true });
        break;
      }

      // ── Threads: login ────────────────────────────────────────────────────
      // threads-api is ESM; use dynamic import from this CJS module (Node.js 18+)
      case 'TH_LOGIN': {
        const { username, password } = payload;
        const { ThreadsAPI } = await import('threads-api');
        const api = new ThreadsAPI({ username, password });
        await api.login();
        const userId = await api.getUserIDfromUsername(username);
        const state = typeof api.getSessionState === 'function' ? api.getSessionState() : {};
        respond(id, {
          userId: userId || '',
          sessionData: {
            username,
            userId: userId || '',
            token: (state && state.token) || '',
            deviceId: (state && state.deviceId) || '',
          },
        });
        break;
      }

      // ── Threads: get user's posts ─────────────────────────────────────────
      case 'TH_GET_POSTS': {
        const { username, limit = 20, userId: myUserId, token, deviceId } = payload;
        const { ThreadsAPI } = await import('threads-api');
        const api = new ThreadsAPI({ username, token, deviceId, userId: myUserId });
        const threads = await api.getUserProfileThreads(myUserId);
        const result = threads.slice(0, limit).map((t) => {
          const post = t.thread_items && t.thread_items[0] && t.thread_items[0].post;
          return {
            id: (post && post.id) || t.id || '',
            platform: 'threads',
            accountId: 0,
            text: (post && post.caption && post.caption.text) || '',
            imageUrl: post && post.image_versions2 && post.image_versions2.candidates &&
              post.image_versions2.candidates[0]
              ? post.image_versions2.candidates[0].url
              : undefined,
            likesCount: (post && post.like_count) || 0,
            commentsCount: (post && post.text_post_app_info && post.text_post_app_info.direct_reply_count) || 0,
            createdAt: post && post.taken_at
              ? new Date(post.taken_at * 1000).toISOString()
              : new Date().toISOString(),
          };
        });
        respond(id, { posts: result });
        break;
      }

      // ── Threads: publish text post ────────────────────────────────────────
      case 'TH_CREATE_POST': {
        const { username, text, token, deviceId, userId: myUserId } = payload;
        const { ThreadsAPI } = await import('threads-api');
        const api = new ThreadsAPI({ username, token, deviceId, userId: myUserId });
        const postId = await api.publish({ text });
        respond(id, {
          post: {
            id: postId || Date.now().toString(),
            platform: 'threads',
            accountId: 0,
            text,
            likesCount: 0,
            commentsCount: 0,
            createdAt: new Date().toISOString(),
          },
        });
        break;
      }

      // ── Threads: delete post ──────────────────────────────────────────────
      case 'TH_DELETE_POST': {
        const { username, postId, token, deviceId, userId: myUserId } = payload;
        const { ThreadsAPI } = await import('threads-api');
        const api = new ThreadsAPI({ username, token, deviceId, userId: myUserId });
        await api.delete(postId);
        respond(id, { ok: true });
        break;
      }

      default:
        respond(id, { error: `Unknown message type: ${type}` });
    }
  } catch (err) {
    respondError(id, err);
  }
});

// Tell the RN side we're ready to receive messages
rn_bridge.channel.send(JSON.stringify({ type: 'READY' }));
