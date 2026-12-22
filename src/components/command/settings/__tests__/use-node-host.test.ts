/**
 * @module command/settings/__tests__/use-node-host
 * @description The host kind decides which settings a node is offered and what
 * its Security page says about reach, so anything the node did not plainly say
 * must stay unknown rather than become a claim.
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";

import { parseHostKind } from "../use-node-host";

describe("parseHostKind", () => {
  it("reads the two kinds a node reports", () => {
    expect(parseHostKind({ host_kind: "personal" })).toBe("personal");
    expect(parseHostKind({ host_kind: "appliance" })).toBe("appliance");
  });

  it.each([null, undefined, {}, { host_kind: "tower" }, "personal"])("keeps %j unknown", (body) => {
    expect(parseHostKind(body)).toBeNull();
  });
});
