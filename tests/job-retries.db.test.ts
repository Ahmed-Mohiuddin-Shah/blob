/**
 * Runs against a real Postgres, because the limit depends on conditional updates.
 * TEST_DATABASE_URL must point at a throwaway database with the schema applied.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("job retries", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let reclaim: typeof import("@/lib/jobs/reclaim");
  let failJob: typeof import("@/lib/jobs/complete").failJob;
  let userId: bigint;

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    reclaim = await import("@/lib/jobs/reclaim");
    ({ failJob } = await import("@/lib/jobs/complete"));
    const tag = randomUUID().slice(0, 12);
    const group = await prisma.appGroup.upsert({
      where: { key: "public" },
      create: { key: "public", name: "Public", minVersion: "0.0.0+0", latestVersion: "0.0.0+0" },
      update: {},
    });
    const user = await prisma.user.create({
      data: {
        zitadelId: tag,
        username: tag,
        displayName: tag,
        email: `${tag}@example.test`,
        role: "member",
        glassPrivatePrismId: randomUUID(),
        appGroupId: group.id,
      },
    });
    userId = user.id;
  });
  afterAll(() => prisma.$disconnect());

  async function runningJob(attempts: number, leaseMs: number) {
    const slug = randomUUID();
    const sticker = await prisma.sticker.create({
      data: { title: slug, slug, createdById: userId, uploadedById: userId },
    });
    const job = await prisma.job.create({
      data: {
        type: "composition_encode",
        subjectType: "sticker",
        subjectId: sticker.id,
        status: "running",
        idempotencyKey: slug,
        attempts,
        leaseExpiresAt: new Date(Date.now() + leaseMs),
      },
    });
    const now = async () => ({
      job: await prisma.job.findUniqueOrThrow({ where: { id: job.id } }),
      sticker: await prisma.sticker.findUniqueOrThrow({ where: { id: sticker.id } }),
      logs: await prisma.processingLog.count({ where: { subjectType: "sticker", subjectId: sticker.id } }),
    });
    return { id: job.id, stickerId: sticker.id, now };
  }

  it.each([1, 2])("queues a job again after crash %i", async (attempts) => {
    const job = await runningJob(attempts, -1000);
    await reclaim.reclaimExpiredLeases();
    const { job: row, sticker } = await job.now();
    expect(row).toMatchObject({ status: "pending", attempts, leaseExpiresAt: null });
    expect(sticker.processingStatus).toBe("processing");
  });

  it("fails the sticker with a reason after the third, once, even with two app instances", async () => {
    const job = await runningJob(reclaim.MAX_ATTEMPTS, -1000);
    await Promise.all([reclaim.reclaimExpiredLeases(), reclaim.reclaimExpiredLeases()]);
    const { job: row, sticker, logs } = await job.now();
    expect(row.status).toBe("failed");
    expect(sticker.processingStatus).toBe("failed");
    expect(sticker.processingError).toMatch(/after 3 tries/);
    expect(logs).toBe(1);
  });

  it("leaves a third attempt alone while it is still reporting progress", async () => {
    const job = await runningJob(reclaim.MAX_ATTEMPTS, 60_000);
    await reclaim.reclaimExpiredLeases();
    expect((await job.now()).job.status).toBe("running");
  });

  it("keeps reclaiming other jobs when a failed job's sticker is gone", async () => {
    const orphan = await runningJob(reclaim.MAX_ATTEMPTS, -1000);
    await prisma.sticker.delete({ where: { id: orphan.stickerId } });
    const other = await runningJob(1, -1000);
    await reclaim.reclaimExpiredLeases();
    expect((await prisma.job.findUniqueOrThrow({ where: { id: orphan.id } })).status).toBe("failed");
    expect((await other.now()).job.status).toBe("pending");
  });

  it("does not count a claim the worker had no room for", async () => {
    const job = await runningJob(2, 60_000);
    await failJob({ jobId: job.id, message: "no free slots" });
    expect((await job.now()).job).toMatchObject({ status: "pending", attempts: 1 });
  });
});
