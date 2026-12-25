/**
 * The "node signs too" switch reaches the enrollment request as
 * `agent_holds_key`, the enroll answer's `agent_holds_key` is read back, and
 * the page warns while the FC would drop the agent's unsigned frames.
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl as render } from "../../../../../../tests/helpers/intl-wrapper";
import { enrollSigningKey } from "@/lib/agent/agent-client/extras";
import { SigningDisabledSection } from "../SigningDisabledSection";
import { UnsignedRiskBanner } from "../UnsignedRiskBanner";
import { enrollNewKey } from "../enroll-key";

vi.mock("@/lib/protocol/signing-keystore", () => ({
  importAndStore: vi.fn().mockResolvedValue({ keyId: "abcd1234", enrolledAt: "t" }),
}));

afterEach(() => {
  cleanup();
});

describe("enrollSigningKey", () => {
  let fetchMock: Mock;
  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sent: true,
          verified: true,
          key_id: "abcd1234",
          enrolled_at: "t",
          agent_holds_key: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends agent_holds_key with the enrollment", async () => {
    await enrollSigningKey({ baseUrl: "http://192.168.1.50:8080", apiKey: "k" }, "00".repeat(32), 1, true);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toMatchObject({ link_id: 1, agent_holds_key: true });
  });

  it("leaves the choice to the node when nothing is asked", async () => {
    await enrollSigningKey({ baseUrl: "http://192.168.1.50:8080", apiKey: "k" }, "00".repeat(32), 1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).not.toHaveProperty("agent_holds_key");
  });
});

describe("SigningDisabledSection", () => {
  it("reports the agent-holds-key toggle", () => {
    const onChange = vi.fn();
    render(
      <SigningDisabledSection
        busy={false}
        enrollStartedAt={null}
        enrollFailed={false}
        error={null}
        onEnable={() => {}}
        onImport={() => {}}
        onCancelEnroll={() => {}}
        agentHoldsKey={false}
        onAgentHoldsKeyChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe("enrollNewKey", () => {
  const answer = (agentHoldsKey: boolean | undefined) => ({
    enrollSigningKey: vi.fn().mockResolvedValue({
      sent: true,
      verified: true,
      key_id: "abcd1234",
      enrolled_at: "t",
      ...(agentHoldsKey === undefined ? {} : { agent_holds_key: agentHoldsKey }),
    }),
  });

  it("reports whether the node kept the key", async () => {
    for (const [reply, expected] of [[true, true], [false, false], [undefined, false]] as const) {
      const outcome = await enrollNewKey({
        client: answer(reply),
        droneId: "d1",
        linkId: 1,
        agentHoldsKey: true,
        words: (key) => key,
      });
      expect(outcome.kind).toBe("enrolled");
      if (outcome.kind === "enrolled") expect(outcome.nodeHoldsKey).toBe(expected);
    }
  });
});

describe("UnsignedRiskBanner", () => {
  it("renders only for a true risk", () => {
    const { rerender } = render(<UnsignedRiskBanner risk={true} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    rerender(<UnsignedRiskBanner risk={null} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
