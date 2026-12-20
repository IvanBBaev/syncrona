// SPDX-License-Identifier: GPL-3.0-or-later
import { generateNativeTypes } from "../fluentNativeTypes.js";
import { NonApiResponseError } from "../snClient.js";

describe("CLI native type adapter", () => {
  it("uses the bound client and passes through the ordered Table API request", async () => {
    const client = {
      calls: [] as unknown[][],
      async tableAPIGet(...args: unknown[]) {
        this.calls.push(args);
        return { data: { result: [] } };
      },
    };
    const generated = await generateNativeTypes(client as never, { scope: "x_demo" });
    expect(generated.tableCount).toBe(0);
    expect(client.calls).toEqual([[
      "sys_db_object", "sys_scope.scope=x_demo^ORDERBYsys_id", "name,label,super_class.name,sys_scope.scope",
      500, 0, { params: { sysparm_exclude_reference_link: "true" } },
    ]]);
  });

  it("preserves the CLI's non-API response error for login pages", async () => {
    const client = { tableAPIGet: async () => ({ data: "<html>\nLogin", headers: { "content-type": "text/html" } }) };
    const error = await generateNativeTypes(client as never, { scope: "x_demo" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NonApiResponseError);
    expect((error as Error).message).toContain("content-type: text/html");
    expect((error as Error).message).toContain("<html> Login");
  });
});
