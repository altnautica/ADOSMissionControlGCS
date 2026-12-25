"use client";

/**
 * @module command/video-diagnosis
 * @description The diagnose-video dialog, downloaded when it is first opened.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";

export const VideoDiagnosisDialog = dynamic(
  () => import("./VideoDiagnosisDialog").then((m) => m.VideoDiagnosisDialog),
  { ssr: false },
);
