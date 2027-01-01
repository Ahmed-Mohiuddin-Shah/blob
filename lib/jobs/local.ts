/**
 * In-process job fallback when no capable remote worker is online.
 * Two lanes, each with concurrency 1:
 * - encode: canvas/FFmpeg, which must never overlap on the app host
 * - ai: caption jobs, which mostly wait on Ollama and would otherwise hold up
 *   every upload during a backfill. Their own FFmpeg work goes through
 *   `runInEncodeLane`.
 */

type Task = () => Promise<void>;
export type LocalLane = "encode" | "ai";

type QueueState = {
  chain: Promise<void>;
  depth: number;
};

function queue(lane: LocalLane): QueueState {
  const g = globalThis as unknown as {
    __blobLocalJobLanes?: Record<LocalLane, QueueState>;
  };
  g.__blobLocalJobLanes ??= {
    encode: { chain: Promise.resolve(), depth: 0 },
    ai: { chain: Promise.resolve(), depth: 0 },
  };
  return g.__blobLocalJobLanes[lane];
}

/** Enqueue work behind the lane's process-wide mutex. */
export function enqueueLocal(task: Task, lane: LocalLane = "encode"): void {
  const q = queue(lane);
  q.depth += 1;
  q.chain = q.chain.then(async () => {
    try {
      await task();
    } catch (err) {
      console.error("Local job fallback failed:", err);
    } finally {
      q.depth -= 1;
    }
  });
}

/** Run media work from the ai lane without overlapping an encode. */
export function runInEncodeLane<T>(work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    enqueueLocal(() => work().then(resolve, reject));
  });
}

export function localQueueDepth(): number {
  return queue("encode").depth + queue("ai").depth;
}
