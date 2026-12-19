// SPDX-License-Identifier: GPL-3.0-or-later
// Compiled against core source and the Fluent declarations. Never executed or
// shipped, so this check does not load the optional SDK or call an instance.
import type { SN } from "@syncrona/types";
import type { buildManifestFromTableAPI } from "../manifestBuilder.js";

declare const fluent: typeof import("@syncrona/fluent");

// Check both factories on the public entry point. Calling the actual exports
// also catches narrowed arguments that method bivariance would allow.
export const port: SN.FluentModule = fluent;
declare const options: SN.FluentEngineOptions;
declare const credentials: SN.FluentCredentialInput;
export const engine: SN.FluentEngine = fluent.createFluentEngine(options);
export const resolver: SN.FluentAuthResolver = fluent.createFluentAuthResolver("https://example.invalid", credentials);

type BuiltManifest = Awaited<ReturnType<typeof buildManifestFromTableAPI>>;
declare const built: BuiltManifest;
export const manifest: SN.AppManifest = built;

// A factory or builder returning any would silently pass the assignments.
type IsTyped<T> = [T] extends [never] ? false : 0 extends 1 & T ? false : true;
export const engineTyped: IsTyped<ReturnType<typeof fluent.createFluentEngine>> = true;
export const resolverTyped: IsTyped<ReturnType<typeof fluent.createFluentAuthResolver>> = true;
export const manifestTyped: IsTyped<BuiltManifest> = true;
