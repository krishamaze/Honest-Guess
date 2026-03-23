// React Native side of the nodejs-mobile-react-native bridge.
// Starts the Node.js engine once and routes JSON messages to/from it.
// All callers use bridge.call(type, payload) which returns a Promise.

// nodejs-mobile-react-native has no TypeScript declarations; type it manually.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodejs = require('nodejs-mobile-react-native') as {
  start: (filename: string) => void;
  channel: {
    send: (message: string) => void;
    addListener: (event: 'message', handler: (msg: string) => void) => void;
  };
};

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

let started = false;
let ready = false;
const pending = new Map<string, Pending>();
const queued: string[] = [];

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function onMessage(rawMsg: string) {
  let msg: { id?: string; type?: string; result?: unknown; error?: string };
  try {
    msg = JSON.parse(rawMsg);
  } catch {
    return;
  }

  if (msg.type === 'READY') {
    ready = true;
    for (const m of queued) nodejs.channel.send(m);
    queued.length = 0;
    return;
  }

  if (!msg.id) return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);

  if (msg.error) {
    p.reject(new Error(msg.error));
  } else {
    p.resolve(msg.result);
  }
}

function ensureStarted() {
  if (started) return;
  started = true;
  nodejs.channel.addListener('message', onMessage);
  nodejs.start('main.js');
}

function call(type: string, payload: Record<string, unknown>): Promise<unknown> {
  ensureStarted();
  return new Promise((resolve, reject) => {
    const id = uid();
    pending.set(id, { resolve, reject });
    const msg = JSON.stringify({ id, type, payload });
    if (ready) {
      nodejs.channel.send(msg);
    } else {
      queued.push(msg);
    }
  });
}

export const bridge = { call };
