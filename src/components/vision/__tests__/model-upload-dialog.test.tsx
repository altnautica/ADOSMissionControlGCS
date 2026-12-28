/**
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import messages from "../../../../locales/en.json";
import { ModelUploadDialog } from "../ModelUploadDialog";

const f = messages.vision.uploadForm;

afterEach(cleanup);

function open(onUpload = vi.fn(async () => ({ status: "ok" }) as never)) {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ModelUploadDialog open onClose={() => {}} onUpload={onUpload} />
    </NextIntlClientProvider>,
  );
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const pick = (name: string) =>
    fireEvent.change(input, { target: { files: [new File(["m"], name)] } });
  return { onUpload, pick };
}

describe("ModelUploadDialog", () => {
  it.each([
    ["det.hef", "hailo"],
    ["DET.HEF", "hailo"],
    ["det.rknn", "rknn"],
    ["det.onnx", "onnx"],
  ])("uploads %s for the %s runtime", async (name, runtime) => {
    const { onUpload, pick } = open();
    pick(name);
    fireEvent.click(screen.getByRole("button", { name: f.submit }));
    await waitFor(() =>
      expect(onUpload).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ runtime })),
    );
  });

  it("refuses a file no backend loads", () => {
    const { pick } = open();
    pick("det.engine");
    expect(screen.getByText(/\.hef/, { selector: "span" })).toBeTruthy();
    expect(screen.getByRole("button", { name: f.submit })).toHaveProperty("disabled", true);
  });
});
