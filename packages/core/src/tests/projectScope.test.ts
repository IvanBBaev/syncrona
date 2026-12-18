// SPDX-License-Identifier: GPL-3.0-or-later
import { assertProjectScope } from "../projectScope.js";

it("rejects global as an application, ignoring case and whitespace", () => {
  expect(() => assertProjectScope(" Global ")).toThrow('Unsupported project scope "global"');
  expect(() => assertProjectScope("x_acme_global")).not.toThrow();
  expect(() => assertProjectScope(undefined)).not.toThrow();
});
