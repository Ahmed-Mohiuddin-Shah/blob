import { JOB_STATUS } from "@/lib/jobs/types";
import { prisma } from "@/lib/prisma";

/** A lease only expires when the process died or hung, so a job that keeps doing it is given up. */
export const MAX_ATTEMPTS = 3;

const GIVE_UP_MESSAGE = `Stopped after ${MAX_ATTEMPTS} tries: the worker crashed or stopped responding each time. It may have run out of memory.`;

/**
 * Reset expired leases so another worker (or local fallback) can pick them up.
 * After MAX_ATTEMPTS the job fails instead, or one bad file would crash workers forever.
 */
export async function reclaimExpiredLeases(): Promise<number> {
  const expired = {
    status: { in: [JOB_STATUS.leased, JOB_STATUS.running] },
    leaseExpiresAt: { lt: new Date() },
  };

  const spent = await prisma.job.findMany({
    where: { ...expired, attempts: { gte: MAX_ATTEMPTS } },
    select: { id: true },
  });
  for (const { id } of spent) {
    // Only one app instance gets count 1, so the failure is recorded once.
    const { count } = await prisma.job.updateMany({
      where: { id, ...expired },
      data: {
        status: JOB_STATUS.failed,
        workerId: null,
        ownerAppInstanceId: null,
        leaseExpiresAt: null,
        lastError: GIVE_UP_MESSAGE,
      },
    });
    if (count === 0) continue;
    try {
      // Lazy: complete.ts imports enqueue.ts, which imports this file.
      const { failJob } = await import("@/lib/jobs/complete");
      await failJob({ jobId: id, message: GIVE_UP_MESSAGE });
    } catch (err) {
      // For example, the sticker was deleted. Claiming other jobs must go on.
      console.error("Could not record the failed job:", id.toString(), err);
    }
  }

  const result = await prisma.job.updateMany({
    where: { ...expired, attempts: { lt: MAX_ATTEMPTS } },
    data: {
      status: JOB_STATUS.pending,
      workerId: null,
      ownerAppInstanceId: null,
      leaseExpiresAt: null,
      lastError: "lease expired",
    },
  });
  return result.count;
}
