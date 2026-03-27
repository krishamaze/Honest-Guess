'use strict';

// Node.js bridge — runs inside nodejs-mobile-react-native on the Android device.
// Message protocol:
//   RN → Node: { id, type, payload }
//   Node → RN: { id, result }  |  { id, error }
//   Node → RN (push, no id): { type, payload }

const rn_bridge = require('rn-bridge');
const {
  IgApiClient,
  IgLoginTwoFactorRequiredError,
  IgCheckpointError,
} = require('instagram-private-api');
const { withRealtime, GraphQLSubscriptions, SkywalkerSubscriptions } = require('instagram_mqtt');

// ─── State ────────────────────────────────────────────────────────────────────
const igClients         = new Map(); // username → IgApiClient
const realtimeClients   = new Map(); // username → RealtimeClient
const sessionSaveTimers = new Map(); // username → debounce timer (Fix 7)
const realtimeBackoff   = new Map(); // username → { delay, intentional, timer } (Fix 5)

// ─── Helpers ──────────────────────────────────────────────────────────────────
function push(type, payload) {
  rn_bridge.channel.send(JSON.stringify(payload !== undefined ? { type, payload } : { type }));
}
function respond(id, result) {
  rn_bridge.channel.send(JSON.stringify({ id, result }));
}
function respondError(id, err) {
  rn_bridge.channel.send(JSON.stringify({ id, error: err instanceof Error ? err.message : String(err) }));
}

// Throws clearly instead of silently creating an unauthenticated client (Fix 5 supporting)
function getIgClient(username) {
  if (!igClients.has(username)) {
    throw new Error(`No authenticated client for @${username}. Please log in again.`);
  }
  return igClients.get(username);
}

// Fix 7: Debounced session auto-save — fires at most once per 2 s per user.
function attachSessionAutoSave(ig, username) {
  ig.request.end$.subscribe(() => {
    const existing = sessionSaveTimers.get(username);
    if (existing) clearTimeout(existing);
    sessionSaveTimers.set(username, setTimeout(async () => {
      sessionSaveTimers.delete(username);
      try {
        if (!igClients.has(username)) return;
        const serialized = await ig.state.serialize();
        delete serialized.constants;
        push('IG_SESSION_UPDATE', { username, sessionData: serialized });
      } catch {}
    }, 2000));
  });
}

// Fix 5: MQTT init with exponential backoff on unintentional disconnect.
// Fix 4: Suppresses own-echo (Instagram reflects your own sends via MQTT).
async function initRealtime(ig, username) {
  if (realtimeClients.has(username)) return;

  if (!realtimeBackoff.has(username)) {
    realtimeBackoff.set(username, { delay: 5_000, intentional: false, timer: null });
  }
  const backoff = realtimeBackoff.get(username);
  backoff.intentional = false;

  try {
    const { realtime } = withRealtime(ig);
    realtimeClients.set(username, realtime);

    realtime.on('message', (wrapper) => {
      if (wrapper.delta_type !== 'deltaNewMessage') return;
      const threadId = wrapper?.message?.thread_id ?? wrapper?.message?.thread_v2_id;
      if (!threadId) return;
      const item = wrapper.message;

      // Fix 4: skip own-echo
      if (item.user_id && item.user_id.toString() === ig.state.cookieUserId) return;

      push('IG_NEW_MESSAGE', {
        username,
        threadId,
        message: {
          id: item.item_id,
          conversationId: threadId,
          platform: 'instagram',
          senderId: item.user_id ? item.user_id.toString() : '',
          text: item.item_type === 'text' ? (item.text || '') : `[${item.item_type}]`,
          isFromMe: false,
          sentAt: item.timestamp
            ? new Date(Number(item.timestamp) / 1000).toISOString()
            : new Date().toISOString(),
        },
      });
    });

    realtime.on('error', (err) => {
      console.error('MQTT error:', err.message);
      realtimeClients.delete(username);
    });

    realtime.on('close', () => {
      realtimeClients.delete(username);
      const st = realtimeBackoff.get(username);
      if (!st || st.intentional) return; // intentional logout — no reconnect

      // Exponential backoff: 5s → 10s → 20s → 40s → cap 60s
      const delay = st.delay;
      st.delay = Math.min(st.delay * 2, 60_000);
      st.timer = setTimeout(() => {
        st.timer = null;
        const currentIg = igClients.get(username);
        if (currentIg) initRealtime(currentIg, username).catch(() => {});
      }, delay);
    });

    await realtime.connect({
      graphQlSubs: [
        GraphQLSubscriptions.getAppPresenceSubscription(),
        GraphQLSubscriptions.getZeroProvisionSubscription(ig.state.phoneId),
        GraphQLSubscriptions.getDirectStatusSubscription(),
        GraphQLSubscriptions.getDirectTypingSubscription(ig.state.cookieUserId),
        GraphQLSubscriptions.getAsyncAdSubscription(ig.state.cookieUserId),
      ],
      skywalkerSubs: [
        SkywalkerSubscriptions.directSub(ig.state.cookieUserId),
        SkywalkerSubscriptions.liveSub(ig.state.cookieUserId),
      ],
      irisData: await ig.feed.directInbox().request(),
    });

    backoff.delay = 5_000; // reset on successful connect
  } catch (err) {
    console.error('MQTT init failed (non-fatal):', err.message);
    realtimeClients.delete(username);
  }
}

// ─── Message router ───────────────────────────────────────────────────────────
rn_bridge.channel.on('message', async (rawMsg) => {
  let msg;
  try { msg = JSON.parse(rawMsg); } catch { return; }
  const { id, type, payload = {} } = msg;

  try {
    switch (type) {

      // Fix 1 (server half) + Fix 2: idempotent restore, checkpoint detection
      case 'IG_RESTORE_SESSION': {
        const { username, sessionData } = payload;

        // Idempotent: concurrent calls from InboxScreen + PostsScreen both mount at once
        if (igClients.has(username)) {
          const existing = igClients.get(username);
          respond(id, { type: 'success', ok: true, userId: existing.state.cookieUserId });
          break;
        }

        const ig = new IgApiClient();
        ig.state.generateDevice(username);
        await ig.state.deserialize(sessionData);
        igClients.set(username, ig);
        attachSessionAutoSave(ig, username);

        try {
          const user = await ig.account.currentUser();
          respond(id, { type: 'success', ok: true, userId: user.pk.toString() });
          initRealtime(ig, username).catch(() => {});
        } catch (err) {
          igClients.delete(username); // never keep unverified client
          if (err instanceof IgCheckpointError) {
            try { await ig.challenge.auto(true); } catch {}
            respond(id, { type: 'checkpoint' });
          } else {
            throw err;
          }
        }
        break;
      }

      case 'IG_LOGIN': {
        const { username, password } = payload;
        const ig = new IgApiClient();
        ig.state.generateDevice(username);
        try { await ig.launcher.preLoginSync(); } catch {}
        igClients.set(username, ig);
        attachSessionAutoSave(ig, username);

        try {
          const user = await ig.account.login(username, password);
          process.nextTick(async () => {
            try { await ig.feed.reelsTray('cold_start').request(); } catch {}
            try { await ig.feed.timeline('cold_start_fetch').request(); } catch {}
            try { await initRealtime(ig, username); } catch {}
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
        initRealtime(ig, username).catch(() => {});
        break;
      }

      case 'IG_CHALLENGE': {
        const { username, code } = payload;
        const ig = getIgClient(username);
        await ig.challenge.sendSecurityCode(code);
        const user = await ig.account.currentUser();
        const sessionData = await ig.state.serialize();
        delete sessionData.constants;
        respond(id, { userId: user.pk.toString(), sessionData });
        initRealtime(ig, username).catch(() => {});
        break;
      }

      // Fix 5: intentional flag prevents reconnect loop after logout
      case 'IG_LOGOUT': {
        const { username } = payload;
        const st = realtimeBackoff.get(username);
        if (st) {
          st.intentional = true;
          if (st.timer) { clearTimeout(st.timer); st.timer = null; }
        }
        realtimeBackoff.delete(username);
        const rt = realtimeClients.get(username);
        if (rt) { try { await rt.disconnect(); } catch {} realtimeClients.delete(username); }
        const ig = igClients.get(username);
        if (ig) { try { await ig.account.logout(); } catch {} igClients.delete(username); }
        const saveTimer = sessionSaveTimers.get(username);
        if (saveTimer) { clearTimeout(saveTimer); sessionSaveTimers.delete(username); }
        respond(id, { ok: true });
        break;
      }

      case 'IG_GET_INBOX': {
        const { username, limit = 30 } = payload;
        const ig = getIgClient(username);
        const threads = await ig.feed.directInbox().items();
        const result = threads.slice(0, limit).map((t) => {
          const user = t.users && t.users[0];
          const lastItem = t.items && t.items[0];
          let snippet = '';
          if (lastItem) {
            if (lastItem.item_type === 'text') snippet = lastItem.text || '';
            else if (lastItem.item_type === 'media') snippet = '📷 Photo';
            else snippet = `[${lastItem.item_type}]`;
          }
          const hasUnread = !t.last_seen_at || Object.keys(t.last_seen_at).length === 0;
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

      case 'IG_SEND_MESSAGE': {
        const { username, threadId, text, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const broadcastResult = await ig.entity.directThread(threadId).broadcastText(text);
        const p = broadcastResult.payload || broadcastResult;
        respond(id, {
          message: {
            id: p.item_id || Date.now().toString(),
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

      case 'IG_SEND_NEW_MESSAGE': {
        const { username, recipientHandle, text, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const user = await ig.user.searchExact(recipientHandle);
        const broadcastResult = await ig.entity.directThread([user.pk.toString()]).broadcastText(text);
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

      case 'IG_GET_MY_POSTS': {
        const { username, limit = 20, userId: myUserId } = payload;
        const ig = getIgClient(username);
        const userFeed = ig.feed.user(Number(myUserId)); // must be number
        const items = await userFeed.items();
        const result = items.slice(0, limit).map((item) => ({
          id: item.id || (item.pk && item.pk.toString()) || '',
          platform: 'instagram',
          accountId: 0,
          text: item.caption ? item.caption.text : '',
          imageUrl: item.image_versions2 && item.image_versions2.candidates && item.image_versions2.candidates[0]
            ? item.image_versions2.candidates[0].url : undefined,
          likesCount: item.like_count || 0,
          commentsCount: item.comment_count || 0,
          createdAt: item.taken_at ? new Date(item.taken_at * 1000).toISOString() : new Date().toISOString(),
        }));
        respond(id, { posts: result });
        break;
      }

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
              ? publishResult.media.image_versions2.candidates[0].url : undefined,
            likesCount: 0,
            commentsCount: 0,
            createdAt: new Date().toISOString(),
          },
        });
        break;
      }

      case 'IG_DELETE_POST': {
        const { username, postId } = payload;
        const ig = getIgClient(username);
        await ig.media.delete({ mediaId: postId });
        respond(id, { ok: true });
        break;
      }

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
              post.image_versions2.candidates[0] ? post.image_versions2.candidates[0].url : undefined,
            likesCount: (post && post.like_count) || 0,
            commentsCount: (post && post.text_post_app_info && post.text_post_app_info.direct_reply_count) || 0,
            createdAt: post && post.taken_at ? new Date(post.taken_at * 1000).toISOString() : new Date().toISOString(),
          };
        });
        respond(id, { posts: result });
        break;
      }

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

push('READY');
