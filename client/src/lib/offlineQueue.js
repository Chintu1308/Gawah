const QUEUE_KEY = 'gawah_offline_queue_v1';

export function getQueuedTurns() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function enqueueTurn(item) {
  const queue = getQueuedTurns();
  queue.push({
    ...item,
    queuedAt: new Date().toISOString(),
    idempotencyKey: item.idempotencyKey || `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  });
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return queue;
}

export function clearQueue() {
  localStorage.removeItem(QUEUE_KEY);
}

export async function flushQueue(sendFn) {
  const queue = getQueuedTurns();
  if (queue.length === 0) return { flushed: 0, remaining: 0, lastReply: null };

  const remaining = [];
  let flushed = 0;
  let lastReply = null;

  for (let i = 0; i < queue.length; i++) {
    try {
      lastReply = await sendFn(queue[i]);
      flushed++;
    } catch {
      remaining.push(...queue.slice(i));
      break;
    }
  }

  localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { flushed, remaining: remaining.length, lastReply };
}
