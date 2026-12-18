// SPDX-License-Identifier: GPL-3.0-or-later
import { getActiveStoreDecryptWarning, resolveInstanceProfile } from "./commandHelpers.js";
import { missingCredentialEnvVars, missingCredentialMessage } from "./credentialRequirements.js";
import { logger } from "./Logger.js";
import { resolveCredentials } from "./snClient.js";

type RemoteCommand = "download" | "push" | "dev" | "deploy" | "refresh";

// Check CLI inputs before the first scope lookup or overwrite prompt. A download
// preview is entirely local. Push and deploy previews still read remote state.
export async function runRemoteCommand<T extends { instanceProfile?: string; ci?: boolean; dryRun?: boolean }>(
  command: RemoteCommand,
  args: T,
  handler: (args: T) => unknown
): Promise<unknown> {
  if (command === "download" && args.dryRun) return handler(args);
  const credentials = resolveCredentials(resolveInstanceProfile(args));
  const missing = missingCredentialEnvVars(credentials);
  if (missing.length) {
    logger.error(missingCredentialMessage(missing));
    const warning = await getActiveStoreDecryptWarning();
    if (warning) logger.warn(warning);
  } else if (
    (command === "download" || command === "push" || command === "deploy") &&
    !args.dryRun && !args.ci && !process.stdin.isTTY
  ) {
    logger.error(`Confirmation requires a terminal. Review \`syncrona ${command} --dry-run\` first, then use --ci to skip confirmation.`);
  } else {
    return handler(args);
  }
  process.exitCode = 1;
}
