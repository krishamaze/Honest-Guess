// RN side of the nodejs-mobile-react-native bridge.
// bridge.call(type, payload) → Promise (30 s timeout)
// bridge.on(type, handler)   → unsolicited push events, returns unsubscribe fn
//
// Fix 6: consecutive-timeout crash detection — after 2 timeouts in a row the
// bridge resets itself and emits a BRIDGE_CRASHED push event so the app can
// show a recovery banner and re-authenticate.

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodejs = require('nodejs-mobile-react-native') as {
  start: (filename: string) => void;
  channel: {
    send: (message: string) => void;
    addListener: (event: 'message', handler: (msg: string) => void) => void;
  };
};

type Pending    = { resolve: (v: unknown) => void; reject: (e: Error) => void };
type PushHandler = (payload: unknown) => void;

let started              = false;
let ready                = false;
let consecutiveTimeouts  = 0;
const MAX_TIMEOUTS       = 2;
const BRIDGE_TIMEOUT_MS  = 30_000;

const pending       = new Map<string, Pending>();
const queued: string[] = [];
const pushListeners = new Map<string, Set<PushHandler>>();

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function dispatchPush(type: string, payload: unknown) {
  const handlers = pushListeners.get(type);
  if (handlers) for (const h of handlers) h(payload);
}

function resetBridge() {
  // Drain all in-flight calls with an error
  for (const [, p] of pending) p.reject(new Error('Bridge restarting after crash'));
  pending.clear();
  queued.length = 0;
  started = false;
  ready   = false;
  consecutiveTimeouts = 0;
  dispatchPush('BRIDGE_CRASHED', undefined);
}

function onMessage(rawMsg: string) {
  let msg: { id?: string; type?: string; result?: unknown; error?: string; payload?: unknown };
  try { msg = JSON.parse(rawMsg); } catch { return; }

  // Push events have no id
  if (!msg.id && msg.type) {
    if (msg.type === 'READY') {
      ready = true;
      for (const m of queued) nodejs.channel.send(m);
      queued.length = 0;
    }
    dispatchPush(msg.type, msg.payload);
    return;
  }

  if (!msg.id) return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  consecutiveTimeouts = 0; // successful response — reset crash counter
  if (msg.error) p.reject(new Error(msg.error));
  else p.resolve(msg.result);
}

function ensureStarted() {
  if (started) return;
  started = true;
  nodejs.channel.addListener('message', onMessage);
  nodejs.start('main.js');
}

export function on(type: string, handler: PushHandler): () => void {
  ensureStarted();
  if (!pushListeners.has(type)) pushListeners.set(type, new Set());
  pushListeners.get(type)!.add(handler);
  return () => pushListeners.get(type)?.delete(handler);
}

export function call(type: string, payload: Record<string, unknown>): Promise<unknown> {
  ensureStarted();
  return new Promise((resolve, reject) => {
    const id = uid();

    const timer = setTimeout(() => {
      pending.delete(id);
      consecutiveTimeouts++;
      if (consecutiveTimeouts >= MAX_TIMEOUTS) {
        resetBridge(); // Fix 6: crash recovery
      }
      reject(new Error(`Bridge call "${type}" timed out after ${BRIDGE_TIMEOUT_MS / 1000}s`));
    }, BRIDGE_TIMEOUT_MS);

    pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject:  (e) => { clearTimeout(timer); reject(e); },
    });

    const msg = JSON.stringify({ id, type, payload });
    if (ready) nodejs.channel.send(msg);
    else queued.push(msg);
  });
}

export const bridge = { call, on };
