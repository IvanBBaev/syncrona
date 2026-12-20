// SPDX-License-Identifier: GPL-3.0-or-later
// CLI adapter for the dependency-free generator emitted from @syncrona/fluent.
// The fallback must work even when neither the Fluent tier nor the SDK is installed.
import { NonApiResponseError, type SNClient } from "./snClient.js";
import {
  generateNativeTypes as generate,
  type NativeTypesOptions,
} from "../dist/native-types/fluentNativeTypes.js";

export type { NativeTypesOptions, NativeTypesResult } from "../dist/native-types/fluentNativeTypes.js";
export type NativeTypesClient = Pick<SNClient, "tableAPIGet">;

export function generateNativeTypes(client: NativeTypesClient, options: NativeTypesOptions) {
  return generate({
    tableAPIGet: (...args) => client.tableAPIGet(...args),
    nonApiResponse: (contentType, snippet) => new NonApiResponseError(contentType, snippet),
  }, options);
}
