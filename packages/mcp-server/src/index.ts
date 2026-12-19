#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { isEffectiveDryRun, isMutatingTool, isReadOnlyMutatingCall } from "./safetyPolicy";
import { policyChanged, policySession, startPolicySession } from "./policyPin";
import { checkAuditLogIntegrity, hasAuditKey, writeAuditEvent } from "./audit";
import { logger } from "./logger";
import { loadMetricEvents } from "./metricsStore";
import { validateToolArguments } from "./inputValidation";
import {
  formatStructuredToolError,
  isDryRunRequested,
} from "./runtimeUtils";
import { McpError, normalizeMcpError } from "./errors";
import { MCP_TOOLS, getToolLifecycleMetadata } from "./toolSchemas";
import { dispatchToolPipeline } from "./toolDispatch";
import { buildToolHandlerPipeline } from "./toolModules";
import { protectToolResponse } from "./toolOutputProtection";
import { evaluateToolPolicy } from "./policyConfig";
import { evaluateRecordScopePolicy, tableApiScopeReader } from "./scopeGuard";
import { APPROVAL_REQUEST_SCHEMA, evaluateHumanApproval, type ApprovalPort } from "./humanApproval";
import {
  describeToolExposure,
  filterExposedTools,
  hiddenToolReason,
  resolveToolExposure,
} from "./toolsetPolicy";
import {
  AUDIT_DIR,
  AUDIT_FILE,
  METRICS_FILE,
  SERVER_NAME,
  SERVER_VERSION,
} from "./runtimeConfig";
import { invalidateSemanticIndex } from "./semanticIndexState";
import {
  closeResource,
  createGracefulShutdownController,
  type CloseableResource,
  type GracefulShutdownController,
} from "./gracefulShutdown";
import {
  parseHealthHttpConfig,
  startHealthHttpServer,
} from "./healthServer";
import { asRecord } from "./recordUtils";
import { autoPullAllScopesAndData } from "./scopeBootstrap";
import {
  replaceToolMetrics,
  auditMutatingTool,
  auditToolCall,
  buildHealthHttpSnapshot,
  enforcePreflightForTool,
  loadGuardrailConfig,
  makeDryRunAuditResponse,
  normalizeTimeout,
  recordToolMetric,
  resolveCorrelationId,
  setAuditIntegrityStatus,
  shouldInvalidateSemanticIndex,
  withCorrelationIdInResponse,
} from "./toolService";
export * from "./publicApi";

const server = new Server(
  {
    name: SERVER_NAME,
    version: SERVER_VERSION,
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const shutdownController = createGracefulShutdownController({
  serverResource: server as CloseableResource,
  // CONC-7 (REV-111): drain timeout is resolved inside the controller from
  // SYNCRONA_SHUTDOWN_DRAIN_MS (default 30s), so no explicit value is passed here.
  pollIntervalMs: 50,
  auditDir: AUDIT_DIR,
  auditFile: AUDIT_FILE,
});

/* node:coverage disable */

// ER-01: binds the human-approval gate to the live MCP session. Form elicitation
// only — an empty `elicitation: {}` capability is normalised to `{ form: {} }` by the SDK.
const approvalPort: ApprovalPort = {
  supportsElicitation: () => Boolean(server.getClientCapabilities()?.elicitation?.form),
  elicit: async (message, timeoutMs) => {
    const result = await server.elicitInput(
      { mode: "form", message, requestedSchema: APPROVAL_REQUEST_SCHEMA },
      { timeout: timeoutMs }
    );
    return { action: result.action, content: result.content as Record<string, unknown> | undefined };
  },
};

// ER-06: the exposure switches (toolset, read-only mode, allowlist) are read per
// request, so the listed surface and the call-time refusal can never disagree.
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: filterExposedTools(MCP_TOOLS, resolveToolExposure()),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const rawArgs = asRecord(request.params.arguments);
  const requestStartedAt = Date.now();
  const correlationId = resolveCorrelationId(rawArgs, requestStartedAt);
  const timeoutMs = normalizeTimeout(rawArgs.timeoutMs);
  const toolName = request.params.name;
  logger.debug("tool.start", { correlationId, tool: toolName });
  const toolLifecycle = getToolLifecycleMetadata(toolName);
  if (toolLifecycle?.deprecated) {
    logger.warn("tool.deprecated", {
      correlationId,
      tool: toolName,
      version: toolLifecycle.version,
      replacedBy: toolLifecycle.replacedBy,
      sunsetDate: toolLifecycle.sunsetDate,
      reason: toolLifecycle.deprecationReason,
    });
  }
  // ER-06: a tool the active toolset hides is refused even when called by name,
  // before argument validation so its schema is not described to the caller.
  const hiddenReason = hiddenToolReason(toolName, resolveToolExposure());
  if (hiddenReason) {
    const err = new McpError(hiddenReason, {
      code: "POLICY_VIOLATION",
      details: {
        toolName,
        correlationId,
      },
    });
    recordToolMetric(toolName, true, requestStartedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }
  const validation = validateToolArguments(toolName, rawArgs);
  if (!validation.valid) {
    const err = new McpError(`Invalid arguments for ${toolName}: ${validation.error}`, {
      code: "INVALID_ARGUMENTS",
      details: {
        toolName,
        correlationId,
      },
    });
    recordToolMetric(toolName, true, requestStartedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }

  const args = validation.normalizedArgs;
  const dryRun = isDryRunRequested(args);
  const startedAt = requestStartedAt;
  const requestMakeDryRunAuditResponse = (
    dryRunToolName: string,
    dryRunArgs: Record<string, unknown>,
    details: Record<string, unknown>
  ) => makeDryRunAuditResponse(dryRunToolName, dryRunArgs, details, correlationId);
  const requestAuditMutatingTool = (
    innerToolName: string,
    innerArgs: Record<string, unknown>,
    outcome: Record<string, unknown>,
    durationMs?: number
  ) => auditMutatingTool(innerToolName, innerArgs, outcome, durationMs, correlationId);
  if (policySession()?.denies(toolName)) {
    const err = policyChanged();
    recordToolMetric(toolName, true, startedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: { toolName, correlationId },
    });
  }
  const guardrailConfig = loadGuardrailConfig();
  const policyCheck = evaluateToolPolicy(guardrailConfig, toolName, args, dryRun);
  if (!policyCheck.allowed) {
    const err = new McpError(policyCheck.reason, {
      code: "POLICY_VIOLATION",
      details: {
        toolName,
        correlationId,
      },
    });
    recordToolMetric(toolName, true, startedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }

  // ER-55 (MCP-01): a write that names a record, or writes into the session's
  // application, must land inside allowedScopes; the target's scope is read first.
  const scopeCheck = await evaluateRecordScopePolicy({
    config: guardrailConfig,
    toolName,
    args,
    reader: tableApiScopeReader,
    timeoutMs,
  });
  if (!scopeCheck.allowed) {
    const err = new McpError(scopeCheck.reason, {
      code: "POLICY_VIOLATION",
      details: {
        toolName,
        correlationId,
      },
    });
    recordToolMetric(toolName, true, startedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }

  // ER-01: the out-of-band gates the model cannot satisfy by setting
  // confirmDestructive itself — the exec opt-in and human approval via elicitation.
  const approval = await evaluateHumanApproval({
    toolName,
    args,
    config: guardrailConfig,
    port: approvalPort,
  });
  if (!approval.allowed) {
    logger.warn("tool.approval.refused", {
      correlationId,
      tool: toolName,
      code: approval.code,
      approvalClass: approval.approvalClass,
    });
    const err = new McpError(approval.reason, {
      code: approval.code,
      details: {
        toolName,
        correlationId,
        approvalClass: approval.approvalClass,
      },
    });
    recordToolMetric(toolName, true, startedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }
  if (approval.approval !== "not-required") {
    logger.info("tool.approval", {
      correlationId,
      tool: toolName,
      approval: approval.approval,
      approvalClass: approval.approvalClass,
    });
  }

  if (!shutdownController.beginRequest()) {
    const err = new McpError("Server is shutting down and cannot accept new requests.", {
      code: "SHUTTING_DOWN",
      details: {
        toolName,
        correlationId,
      },
    });
    recordToolMetric(toolName, true, startedAt, correlationId);
    return formatStructuredToolError(err.message, {
      code: err.code,
      details: err.details,
    });
  }

  try {
    // Recheck after the asynchronous scope and human approval steps.
    if (policySession()?.denies(toolName)) throw policyChanged();
    // REV-197: skip the preflight gate only for a dry run the TOOL ACTUALLY HONOURS.
    // Keying the skip on the requested flag is safe only while MUTATING_TOOLS stays a
    // subset of DRY_RUN_AWARE_TOOLS — the first mutating tool added without a
    // dryRun-aware handler would silently disable its preflight, which is exactly how
    // REV-150 turned `sync_unified_change_workflow`'s dry run into an ungated apply.
    if (
      isMutatingTool(toolName) &&
      !isEffectiveDryRun(toolName, args) &&
      !isReadOnlyMutatingCall(toolName, args)
    ) {
      await enforcePreflightForTool(toolName, timeoutMs);
      if (policySession()?.denies(toolName)) throw policyChanged();
    }

    // The handler modules live in the TOOL_HANDLER_MODULES registry
    // (toolModules.ts); this orchestrator only binds them to the request.
    const handlerPipeline = buildToolHandlerPipeline({
      toolName,
      args,
      timeoutMs,
      dryRun,
      startedAt,
      guardrailConfig,
      makeDryRunAuditResponse: requestMakeDryRunAuditResponse,
      auditMutatingTool: requestAuditMutatingTool,
    });

    const response = await dispatchToolPipeline(handlerPipeline, () => ({
      isError: true,
      content: [{ type: "text", text: `Unknown tool: ${request.params.name}` }],
    }));

    // ER-05: redaction and untrusted-content fencing happen here, once, for
    // every tool, so no handler can return raw instance text to the model.
    const responseWithCorrelation = protectToolResponse(
      toolName,
      withCorrelationIdInResponse(response, correlationId)
    );
    const responseError =
      responseWithCorrelation.isError === true &&
      Array.isArray(responseWithCorrelation.content) &&
      responseWithCorrelation.content.length > 0
        ? String(asRecord(responseWithCorrelation.content[0]).text || "")
        : "";
    auditToolCall(
      toolName,
      args,
      { isError: responseWithCorrelation.isError === true, error: responseError },
      Date.now() - startedAt,
      AUDIT_DIR,
      AUDIT_FILE,
      correlationId
    );
    if (responseWithCorrelation.isError !== true && shouldInvalidateSemanticIndex(toolName, args)) {
      invalidateSemanticIndex(`tool:${toolName}`);
    }
    recordToolMetric(toolName, responseWithCorrelation.isError === true, startedAt, correlationId);
    logger.debug("tool.complete", {
      correlationId,
      tool: toolName,
      durationMs: Date.now() - startedAt,
      isError: responseWithCorrelation.isError === true,
    });
    return responseWithCorrelation;
  } catch (error) {
    const normalized = normalizeMcpError(error);
    logger.error("tool.error", {
      correlationId,
      tool: toolName,
      durationMs: Date.now() - startedAt,
      code: normalized.code,
      error: normalized.message,
    });
    auditToolCall(
      toolName,
      args,
      { isError: true, error: normalized.message },
      Date.now() - startedAt,
      AUDIT_DIR,
      AUDIT_FILE,
      correlationId
    );
    recordToolMetric(toolName, true, startedAt, correlationId);
    // A thrown error can carry an instance error body; redact it like a result.
    return protectToolResponse(
      toolName,
      formatStructuredToolError(normalized.message, {
        code: normalized.code,
        details: {
          ...normalized.details,
          toolName,
          correlationId,
        },
      })
    );
  } finally {
    shutdownController.endRequest();
  }
});

function registerGracefulShutdownSignals(controller: GracefulShutdownController): void {
  const onSignal = (signal: string) => {
    void controller.shutdown(signal);
  };

  process.on("SIGTERM", () => onSignal("SIGTERM"));
  process.on("SIGINT", () => onSignal("SIGINT"));
}

// CONC-4 (REV-108): re-entrancy guard so two bootstraps never run concurrently.
let bootstrapInFlight = false;

async function runScopeBootstrap(): Promise<void> {
  // CONC-4 (REV-108): idempotency — a second invocation while one is in flight
  // is a no-op (no duplicate concurrent downloads).
  if (bootstrapInFlight) {
    return;
  }
  // CONC-4 (REV-108): count the bootstrap as an active request so the shutdown
  // drain WAITS for it (begin/end mirror the CallTool handler). If a shutdown is
  // already in progress, beginRequest() returns false and the pull is skipped.
  if (!shutdownController.beginRequest()) {
    return;
  }
  bootstrapInFlight = true;
  try {
    if (policySession()?.denies("sync_refresh")) throw policyChanged();
    await autoPullAllScopesAndData(undefined, loadGuardrailConfig());
    // CONC-2 (REV-93): the bootstrap may have downloaded new scope files that the
    // tool-triggered invalidation allowlist never sees. Invalidate so the next
    // semantic-index read rebuilds instead of serving a stale pre-bootstrap cache.
    invalidateSemanticIndex("scope-bootstrap");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Auto scope pull failed: ${message}`);
  } finally {
    bootstrapInFlight = false;
    shutdownController.endRequest();
  }
}

async function main() {
  startPolicySession((change) => {
    const recorded = writeAuditEvent(AUDIT_DIR, AUDIT_FILE, {
      timestamp: new Date().toISOString(),
      event: "POLICY_CHANGED",
      ...change,
    });
    if (!recorded.ok) logger.error("policy.change_audit_failed", { file: change.file });
  });
  const persistedMetrics = loadMetricEvents(AUDIT_DIR, METRICS_FILE, 500);
  if (persistedMetrics.length > 0) {
    replaceToolMetrics(persistedMetrics);
  }

  if (!hasAuditKey()) logger.warn("audit.unkeyed_chain");
  const integrity = checkAuditLogIntegrity(AUDIT_DIR, AUDIT_FILE);
  setAuditIntegrityStatus(integrity.status);
  if (integrity.status === "quarantined") {
    console.error(
      `Audit log integrity recovery applied; quarantined=${integrity.quarantinedFile}, malformedLines=${integrity.malformedLines}`
    );
  } else if (integrity.status === "error") {
    console.error("Audit log integrity check failed; continuing with best-effort audit mode");
  }

  const transport = new StdioServerTransport();
  const healthHttpConfig = parseHealthHttpConfig();
  const healthServer = await startHealthHttpServer(healthHttpConfig, buildHealthHttpSnapshot);
  shutdownController.setTransportResource({
    close: async () => {
      await closeResource(transport as CloseableResource);
      await closeResource(healthServer as CloseableResource);
    },
  });
  registerGracefulShutdownSignals(shutdownController);
  await server.connect(transport);
  console.error("SyncroNow AI MCP server connected over stdio");
  const exposure = resolveToolExposure(
    process.env,
    MCP_TOOLS.map((tool) => String(tool.name))
  );
  for (const warning of exposure.warnings) {
    console.error(warning);
  }
  console.error(
    describeToolExposure(exposure, filterExposedTools(MCP_TOOLS, exposure).length, MCP_TOOLS.length)
  );

  // The network-heavy scope bootstrap runs after the stdio handshake so a
  // slow instance cannot time out the MCP client connection. It logs to
  // stderr only, so it is safe alongside the JSON-RPC stdout stream. It is now
  // tracked by the shutdown drain and invalidates the semantic index on
  // completion (see runScopeBootstrap).
  void runScopeBootstrap();
}

if (require.main === module) {
  main().catch((err: Error) => {
    console.error(err);
    process.exit(1);
  });
}

/* node:coverage enable */

export { main };
