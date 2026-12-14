// The resume hook: a recorded approval looks up the parked graph thread by fixId
// and calls lane 9's resume(threadId, decision). Unknown fixIds and throwing
// resumes report {resumed:false} instead of failing — the decision is already
// stored; the parked graph is lane 9's to retry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeResumeHook, memoryThreads, type ResumeFn } from "./resume.ts";

const approval = { fixId: "fix-1", decision: "approved" as const };

test("known fixId resumes the parked thread with the decision", async () => {
  const calls: [string, string][] = [];
  const resume: ResumeFn = async (threadId, decision) => {
    calls.push([threadId, decision]);
  };
  const hook = makeResumeHook(resume, memoryThreads({ "fix-1": "thread-9" }));
  const result = await hook(approval);
  assert.deepEqual(result, { resumed: true, threadId: "thread-9" });
  assert.deepEqual(calls, [["thread-9", "approved"]]);
});

test("unknown fixId reports not-resumed and never calls resume", async () => {
  let called = false;
  const hook = makeResumeHook(
    async () => {
      called = true;
    },
    memoryThreads(),
  );
  assert.deepEqual(await hook(approval), { resumed: false });
  assert.equal(called, false);
});

test("a throwing resume is swallowed — the decision is already recorded", async () => {
  const hook = makeResumeHook(
    async () => {
      throw new Error("graph gone");
    },
    memoryThreads({ "fix-1": "thread-9" }),
  );
  assert.deepEqual(await hook(approval), { resumed: false });
});

test("a rejected decision passes through to resume verbatim", async () => {
  const calls: [string, string][] = [];
  const resume: ResumeFn = async (threadId, decision) => {
    calls.push([threadId, decision]);
  };
  const hook = makeResumeHook(resume, memoryThreads({ "fix-1": "thread-9" }));
  const result = await hook({ fixId: "fix-1", decision: "rejected" });
  assert.equal(result.resumed, true);
  assert.deepEqual(calls, [["thread-9", "rejected"]]);
});
