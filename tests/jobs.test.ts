import { describe, expect, it } from "vitest";
import { hashWorkerKey } from "@/lib/jobs/auth";
import {
  ENRICH_JOB,
  enrichSubjectOf,
  CATALOG_REINDEX_SUBJECT_ID,
  idempotencyKey,
  JOB_SUBJECT,
  JOB_TYPE,
  leaseSeconds,
} from "@/lib/jobs/types";

describe("jobs helpers", () => {
  it("idempotencyKey is stable per type+subject", () => {
    expect(idempotencyKey(JOB_TYPE.compositionEncode, BigInt(42))).toBe(
      "composition_encode:42",
    );
    expect(idempotencyKey(JOB_TYPE.sheetEncode, BigInt(7))).toBe(
      "sheet_encode:7",
    );
    expect(
      idempotencyKey(JOB_TYPE.catalogReindex, CATALOG_REINDEX_SUBJECT_ID),
    ).toBe("catalog_reindex:0");
  });

  it("same id in different types never shares a job", () => {
    const keys = Object.values(ENRICH_JOB).map((t) => idempotencyKey(t, BigInt(5)));
    expect(new Set(keys).size).toBe(4);
    expect(enrichSubjectOf("clip_enrich")).toBe("clip");
    expect(enrichSubjectOf("clip_encode")).toBeNull();
  });

  it("catalog subject constant exists", () => {
    expect(JOB_SUBJECT.catalog).toBe("catalog");
  });

  it("hashWorkerKey is sha256 hex", () => {
    const h = hashWorkerKey("blob_wk_test");
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(hashWorkerKey("blob_wk_test")).toBe(h);
    expect(hashWorkerKey("other")).not.toBe(h);
  });

  it("leaseSeconds falls back to 120", () => {
    const prev = process.env.WORKER_LEASE_SECONDS;
    delete process.env.WORKER_LEASE_SECONDS;
    expect(leaseSeconds()).toBe(120);
    process.env.WORKER_LEASE_SECONDS = "90";
    expect(leaseSeconds()).toBe(90);
    if (prev === undefined) delete process.env.WORKER_LEASE_SECONDS;
    else process.env.WORKER_LEASE_SECONDS = prev;
  });
});
