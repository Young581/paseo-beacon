import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Allow Node's native TypeScript loader to resolve extensionless relative imports (matching tsconfig "Bundler" mode).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
        const candidate = path.resolve(parentDir, `${specifier}${ext}`);
        if (fs.existsSync(candidate)) {
          return {
            url: pathToFileURL(candidate).href,
            shortCircuit: true,
          };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const pricing = await import("../shared/pricing.ts");
const taskUtils = await import("../shared/task-utils.ts");
const usageUtils = await import("../shared/usage-utils.ts");
const audio = await import("../server/audio.ts");
const { BeaconStore } = await import("../server/store.ts");

function makeTask(overrides = {}) {
  return {
    key: "agent-1:turn-1",
    agentId: "agent-1",
    workspaceId: "ws-1",
    projectId: "proj-1",
    projectName: "CPA",
    workspaceName: "CPA",
    cwd: "D:\\work\\CPA",
    provider: "codex",
    model: "gpt-5.3-codex",
    serviceTier: null,
    title: "Refactor plugin",
    turnId: "turn-1",
    turnNumber: 1,
    state: "completed",
    unread: false,
    startedAt: 1000,
    updatedAt: 2000,
    finishedAt: 2000,
    errorMessage: null,
    pendingPermission: null,
    usage: null,
    estimatedCostUsd: null,
    costSource: "none",
    costReason: null,
    isTest: false,
    ...overrides,
  };
}

function makeReport(overrides = {}) {
  return {
    id: "antigravity",
    hostId: "local",
    hostLabel: "LAPTOP",
    sourceId: "antigravity",
    sourceLabel: "Antigravity",
    accountLabel: null,
    planLabel: null,
    status: "available",
    statusMessage: null,
    fetchedAt: "2026-12-17T02:00:00.000Z",
    windows: [
      {
        id: "gemini_weekly",
        label: "Gemini · Weekly",
        shortLabel: "Gemini wk",
        summary: true,
        usedPct: 36,
        remainingPct: 64,
        resetsAt: "2026-12-20T12:00:00.000Z",
      },
      {
        id: "claude_weekly",
        label: "Claude and GPT · Weekly",
        shortLabel: "Claude wk",
        summary: true,
        usedPct: 49,
        remainingPct: 51,
        resetsAt: "2026-12-23T12:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

test("pricing: built-in rates, custom overrides, provider cost passthrough, and invalid JSON", () => {
  const usage = {
    inputTokens: 1_000_000,
    cachedInputTokens: 200_000,
    cacheWriteTokens: 0,
    outputTokens: 100_000,
    providerCostUsd: null,
    contextWindowUsedTokens: null,
    contextWindowMaxTokens: null,
    complete: true,
  };

  // Built-in gpt-5.3-codex: 0.8M * 1.75 + 0.2M * 0.175 + 0.1M * 14 = 1.4 + 0.035 + 1.4 = 2.835
  const builtin = pricing.estimateTaskCost(usage, "gpt-5.3-codex", "standard", {
    modelPricesJson: "{}",
    pricingContext: "short",
    pricingTier: "auto",
  });
  assert.equal(builtin.source, "estimated");
  assert.ok(Math.abs(builtin.amount - 2.835) < 1e-6);

  // Fast tier doubles built-in price
  const fastTier = pricing.estimateTaskCost(usage, "gpt-5.3-codex", "fast", {
    modelPricesJson: "{}",
    pricingContext: "short",
    pricingTier: "auto",
  });
  assert.ok(Math.abs(fastTier.amount - 5.67) < 1e-6);

  // Custom override ignores tier multipliers and provider cost
  const custom = pricing.estimateTaskCost(
    { ...usage, providerCostUsd: 9.99 },
    "gpt-5.3-codex",
    "fast",
    {
      modelPricesJson: JSON.stringify({
        "gpt-5.3-codex": { input: 1, cachedInput: 0.5, output: 2 },
      }),
      pricingContext: "short",
      pricingTier: "fast",
    },
  );
  // 0.8 * 1 + 0.2 * 0.5 + 0.1 * 2 = 1.1
  assert.equal(custom.source, "estimated");
  assert.ok(Math.abs(custom.amount - 1.1) < 1e-6);

  // Provider cost passthrough when no custom override
  const providerCost = pricing.estimateTaskCost(
    { ...usage, providerCostUsd: 0.42 },
    "unknown-model",
    null,
    {
      modelPricesJson: "{}",
      pricingContext: "short",
      pricingTier: "auto",
    },
  );
  assert.equal(providerCost.source, "provider");
  assert.equal(providerCost.amount, 0.42);

  // Invalid JSON reports an error cleanly
  const badJson = pricing.parseCustomModelPrices("{broken");
  assert.ok(badJson.error);
  assert.deepEqual(badJson.prices, {});
});

test("task-utils: sortProjectTasks keeps active/blocked on top and sorts same-agent turns by turnNumber desc", () => {
  const t1 = makeTask({ key: "a:1", turnNumber: 1, state: "completed", updatedAt: 100 });
  const t2 = makeTask({ key: "a:2", turnNumber: 2, state: "completed", updatedAt: 200 });
  const t3 = makeTask({ key: "a:3", turnNumber: 3, state: "cancelled", updatedAt: 900 });
  const t4 = makeTask({ key: "a:4", turnNumber: 4, state: "completed", updatedAt: 400 });
  const t5 = makeTask({ key: "a:5", turnNumber: 5, state: "failed", updatedAt: 500 });
  const tRun = makeTask({ key: "a:6", turnNumber: 6, state: "running", updatedAt: 600 });
  const tApproval = makeTask({
    key: "b:1",
    agentId: "agent-2",
    turnNumber: 1,
    state: "waiting_approval",
    updatedAt: 50,
  });

  const sorted = taskUtils.sortProjectTasks([t1, t3, t2, t5, t4, tRun, tApproval]);
  assert.deepEqual(
    sorted.map((t) => t.key),
    ["b:1", "a:6", "a:5", "a:4", "a:3", "a:2", "a:1"],
  );

  assert.equal(taskUtils.basenameFromPath("C:\\work\\my-project\\"), "my-project");
  assert.equal(taskUtils.basenameFromPath("/home/user/repo/"), "repo");

  const totals = taskUtils.computeUsageTotals([
    makeTask({
      usage: {
        inputTokens: 1000,
        cachedInputTokens: 200,
        cacheWriteTokens: 0,
        outputTokens: 500,
        providerCostUsd: null,
        contextWindowUsedTokens: null,
        contextWindowMaxTokens: null,
        complete: false,
      },
      estimatedCostUsd: 0.05,
    }),
    makeTask({
      key: "agent-1:turn-2",
      usage: null,
      estimatedCostUsd: null,
    }),
  ]);
  assert.equal(totals.tokens, 1500);
  assert.equal(totals.metered, 1);
  assert.equal(totals.unpriced, 1);
  assert.equal(totals.partial, true);
  assert.ok(Math.abs(totals.costUsd - 0.05) < 1e-9);
});

test("usage-utils: deduplicates identical cross-host accounts and keeps distinct accounts disambiguated", () => {
  // 1. Same Antigravity account across local & remote host (matching resetsAt, slight refresh skew) -> merged
  const localAg = makeReport({
    id: "antigravity",
    hostId: "local",
    hostLabel: "LAPTOP",
    fetchedAt: "2026-12-17T02:00:00.000Z",
  });
  const remoteAgSame = makeReport({
    id: "remote-1::antigravity",
    hostId: "remote-1",
    hostLabel: "remote-1",
    fetchedAt: "2026-12-17T02:01:00.000Z",
    windows: [
      {
        id: "gemini_weekly",
        label: "Gemini · Weekly",
        shortLabel: "Gemini wk",
        summary: true,
        usedPct: 37,
        remainingPct: 63,
        resetsAt: "2026-12-20T12:00:00.000Z",
      },
      {
        id: "claude_weekly",
        label: "Claude and GPT · Weekly",
        shortLabel: "Claude wk",
        summary: true,
        usedPct: 49,
        remainingPct: 51,
        resetsAt: "2026-12-23T12:00:00.000Z",
      },
    ],
  });

  const merged = usageUtils.deduplicateAccountReports([localAg, remoteAgSame], "local");
  assert.equal(merged.length, 1);
  assert.equal(merged[0].showHostDisambiguator, false);
  assert.equal(merged[0].stableKey, "antigravity");
  assert.equal(merged[0].report.hostId, "remote-1"); // freshest reading wins
  assert.deepEqual(merged[0].syncedHosts.sort(), ["LAPTOP", "remote-1"]);

  // 2. Distinct Codex accounts (different emails) -> both kept with showHostDisambiguator: true
  const codexA = makeReport({
    id: "codex",
    hostId: "local",
    hostLabel: "LAPTOP",
    sourceId: "codex",
    sourceLabel: "Codex",
    accountLabel: "alice@example.com",
    windows: [
      {
        id: "weekly",
        label: "Weekly",
        shortLabel: "Weekly",
        summary: true,
        usedPct: 20,
        remainingPct: 80,
        resetsAt: "2026-12-22T00:00:00.000Z",
      },
    ],
  });
  const codexB = makeReport({
    id: "remote-1::codex",
    hostId: "remote-1",
    hostLabel: "remote-1",
    sourceId: "codex",
    sourceLabel: "Codex",
    accountLabel: "bob@example.com",
    windows: [
      {
        id: "weekly",
        label: "Weekly",
        shortLabel: "Weekly",
        summary: true,
        usedPct: 50,
        remainingPct: 50,
        resetsAt: "2026-12-22T00:00:00.000Z",
      },
    ],
  });

  const splitCodex = usageUtils.deduplicateAccountReports([codexB, codexA], "local");
  assert.equal(splitCodex.length, 2);
  assert.equal(splitCodex[0].showHostDisambiguator, true);
  assert.equal(splitCodex[1].showHostDisambiguator, true);
  assert.deepEqual(
    splitCodex.map((e) => e.report.accountLabel),
    ["alice@example.com", "bob@example.com"],
  );

  // 3. Distinct Antigravity accounts (different resetsAt) -> kept separate with host disambiguator
  const remoteAgOther = makeReport({
    id: "remote-1::antigravity",
    hostId: "remote-1",
    hostLabel: "remote-1",
    windows: [
      {
        id: "gemini_weekly",
        label: "Gemini · Weekly",
        shortLabel: "Gemini wk",
        summary: true,
        usedPct: 10,
        remainingPct: 90,
        resetsAt: "2026-12-21T18:00:00.000Z",
      },
    ],
  });
  const splitAg = usageUtils.deduplicateAccountReports([localAg, remoteAgOther], "local");
  assert.equal(splitAg.length, 2);
  assert.equal(splitAg[0].showHostDisambiguator, true);
  assert.equal(splitAg[1].showHostDisambiguator, true);

  // 4. Deterministic render order regardless of fetchedAt
  const order1 = usageUtils.deduplicateAccountReports(
    [
      { ...codexA, fetchedAt: "2026-12-17T03:00:00.000Z" },
      { ...localAg, fetchedAt: "2026-12-17T01:00:00.000Z" },
    ],
    "local",
  );
  const order2 = usageUtils.deduplicateAccountReports(
    [
      { ...codexA, fetchedAt: "2026-12-17T01:00:00.000Z" },
      { ...localAg, fetchedAt: "2026-12-17T03:00:00.000Z" },
    ],
    "local",
  );
  assert.deepEqual(
    order1.map((e) => e.stableKey),
    ["antigravity", "codex:alice@example.com"],
  );
  assert.deepEqual(
    order1.map((e) => e.stableKey),
    order2.map((e) => e.stableKey),
  );
});

test("audio: synthesizes valid RIFF/WAVE chimes and validates sound path syntax", () => {
  for (const scenario of ["done", "approval", "question", "failed", "test"]) {
    const wav = audio.synthesizeBeaconChimeWav(scenario, 80);
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.toString("ascii", 8, 12), "WAVE");
    assert.ok(wav.length > 44);
  }

  const silent = audio.synthesizeBeaconChimeWav("done", 0);
  let maxAmp = 0;
  for (let i = 44; i + 1 < silent.length; i += 2) {
    maxAmp = Math.max(maxAmp, Math.abs(silent.readInt16LE(i)));
  }
  assert.equal(maxAmp, 0);

  assert.equal(audio.validateSoundPathSyntax("").valid, true);
  assert.equal(audio.validateSoundPathSyntax("C:\\sounds\\ding.wav").valid, true);
  assert.equal(audio.validateSoundPathSyntax("C:\\sounds\\ding.mp3").valid, true);
  assert.equal(audio.validateSoundPathSyntax("~/sounds/ding.wav").valid, true);
  assert.equal(audio.validateSoundPathSyntax("relative/ding.wav").valid, false);
  assert.equal(audio.validateSoundPathSyntax("\\\\server\\share\\ding.wav").valid, false);
  assert.equal(audio.validateSoundPathSyntax("C:\\sounds\\ding.ogg").valid, false);
});

test("BeaconStore: turn lifecycle, usage deltas, read tracking, stale unknown reconciliation, and persistence", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "paseo-beacon-test-"));
  try {
    const store = new BeaconStore(tmpDir);

    // Start turn 1 and record baseline
    store.recordUsageBaseline("agent-1", {
      inputTokens: 100,
      cachedInputTokens: 20,
      outputTokens: 50,
      providerCostUsd: 0.01,
    });
    const t1 = store.startTurn({
      agentId: "agent-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      projectName: "Demo",
      workspaceName: "Demo",
      cwd: "D:\\Demo",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "First task",
      turnId: "turn-1",
      startedAt: 1000,
    });
    assert.equal(t1.state, "running");

    // Permission prompt transitions to waiting_approval & unread
    const blocked = store.setPendingPermission({
      agentId: "agent-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      projectName: "Demo",
      workspaceName: "Demo",
      cwd: "D:\\Demo",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "First task",
      permission: {
        requestId: "req-1",
        kind: "approval",
        title: "Run command",
        toolName: "run_command",
        description: "npm test",
      },
      state: "waiting_approval",
    });
    assert.equal(blocked.state, "waiting_approval");
    assert.equal(blocked.unread, true);

    const resumed = store.clearPendingPermission("agent-1", "req-1");
    assert.equal(resumed.state, "running");
    assert.equal(resumed.pendingPermission, null);

    // Usage delta subtracts baseline
    const delta = store.computeTurnUsageDelta("agent-1", {
      inputTokens: 600,
      cachedInputTokens: 120,
      outputTokens: 250,
      providerCostUsd: 0.06,
      contextWindowUsedTokens: 600,
      contextWindowMaxTokens: 200000,
    });
    assert.equal(delta.inputTokens, 500);
    assert.equal(delta.cachedInputTokens, 100);
    assert.equal(delta.outputTokens, 200);
    assert.ok(Math.abs(delta.providerCostUsd - 0.05) < 1e-9);
    assert.equal(delta.complete, true);

    const done1 = store.finishTurn({
      agentId: "agent-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      projectName: "Demo",
      workspaceName: "Demo",
      cwd: "D:\\Demo",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "First task",
      turnId: "turn-1",
      state: "completed",
      usage: delta,
    });
    assert.equal(done1.state, "completed");
    assert.equal(done1.unread, true);

    // Starting turn 2 auto-marks turn 1 read
    store.startTurn({
      agentId: "agent-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      projectName: "Demo",
      workspaceName: "Demo",
      cwd: "D:\\Demo",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "First task",
      turnId: "turn-2",
      startedAt: 2000,
    });
    assert.equal(store.getTask("agent-1:turn-1").unread, false);

    // Add an approval test record (should NOT become unknown on restart)
    const testRec = store.addTestRecord("approval", "Test approval");
    assert.equal(testRec.state, "waiting_approval");

    // Persist and reload into a new store instance
    await store.flush();
    const reloaded = new BeaconStore(tmpDir);
    await reloaded.load();

    // Real in-flight turn-2 becomes unknown on restart, test record stays waiting_approval
    assert.equal(reloaded.getTask("agent-1:turn-2").state, "unknown");
    assert.equal(reloaded.getTask(testRec.key).state, "waiting_approval");

    // Starting turn 3 reconciles stale unknown turn 2 to completed
    reloaded.startTurn({
      agentId: "agent-1",
      workspaceId: "ws-1",
      projectId: "proj-1",
      projectName: "Demo",
      workspaceName: "Demo",
      cwd: "D:\\Demo",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "First task",
      turnId: "turn-3",
      startedAt: 3000,
    });
    assert.equal(reloaded.getTask("agent-1:turn-2").state, "completed");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("BeaconStore: multiple agent tabs in one workspace preserve workspace metadata and combined badge counts", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "paseo-beacon-multitab-"));
  try {
    const store = new BeaconStore(tmpDir);

    // Tab 1 in workspace B: currently running
    store.startTurn({
      agentId: "agent-tab-1",
      workspaceId: "ws-b",
      projectId: "proj-main",
      projectName: "MainProject",
      workspaceName: "B",
      cwd: "/work/main",
      provider: "antigravity",
      model: "gemini-4-neon",
      title: "Tab 1 task",
      turnId: "t1",
      startedAt: 1000,
    });

    // Tab 2 in the SAME workspace B: finished and unread
    store.finishTurn({
      agentId: "agent-tab-2",
      workspaceId: "ws-b",
      projectId: "proj-main",
      projectName: "MainProject",
      workspaceName: "B",
      cwd: "/work/main",
      provider: "antigravity",
      model: "gemini-4-neon",
      title: "Tab 2 task",
      turnId: "t2",
      state: "completed",
      markUnread: true,
    });

    // Tab 3 in workspace A under the same project
    store.finishTurn({
      agentId: "agent-tab-3",
      workspaceId: "ws-a",
      projectId: "proj-main",
      projectName: "MainProject",
      workspaceName: "A",
      cwd: "/work/main-a",
      provider: "codex",
      model: "gpt-5.3-codex",
      title: "Workspace A task",
      turnId: "t3",
      state: "completed",
      markUnread: false,
    });

    const snap = store.getSnapshot();
    assert.equal(snap.projects.length, 1);
    const proj = snap.projects[0];
    assert.equal(proj.conversations.length, 3);

    const wsBConvs = proj.conversations.filter((c) => c.workspaceId === "ws-b");
    assert.equal(wsBConvs.length, 2);
    assert.ok(wsBConvs.every((c) => c.workspaceName === "B"));

    const badgeB = snap.workspaceBadges["ws-b"];
    assert.ok(badgeB);
    assert.equal(badgeB.runningCount, 1);
    assert.equal(badgeB.unreadCount, 1);

    // Verify in-app alert_toast broadcast reaches live stream subscribers
    const received = [];
    const unsub = store.addSubscriber({
      includeSoundEvents: true,
      async push(event) {
        received.push(event);
      },
    });
    store.broadcastAlertToast({
      scenario: "done",
      title: "MainProject · Turn Completed",
      body: "Tab 2 task (antigravity)",
      taskKey: "agent-tab-2:t2",
      agentId: "agent-tab-2",
    });
    unsub();
    const toastEvt = received.find((e) => e.type === "alert_toast");
    assert.ok(toastEvt);
    assert.equal(toastEvt.scenario, "done");
    assert.equal(toastEvt.title, "MainProject · Turn Completed");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
