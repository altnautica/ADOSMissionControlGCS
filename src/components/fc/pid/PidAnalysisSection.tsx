"use client";

import { useTranslations } from "next-intl";
import { useState, useCallback } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { usePidAnalysisStore, type SuggestionTarget } from "@/stores/pid-analysis-store";
import { PidAnalysisWizard } from "./PidAnalysisWizard";
import { PidLogUploader } from "./PidLogUploader";
import { PidAnalysisSummary } from "./PidAnalysisSummary";
import { PidFFTChart } from "./PidFFTChart";
import { PidStepResponseChart } from "./PidStepResponseChart";
import { PidTrackingChart } from "./PidTrackingChart";
import { PidMotorChart } from "./PidMotorChart";
import { PidAiRecommendations } from "./PidAiRecommendations";
import { PidLiveAnalysis } from "./PidLiveAnalysis";
import { AiSuggestionsGate } from "../shared/AiSuggestionsGate";
import { AXIS_COLORS } from "@/lib/theme/chart-palette";
import type { AnalysisMode } from "@/lib/analysis/types";

interface PidAnalysisSectionProps {
  /** FC-confirmed values, vehicle type and writer that AI suggestions are checked and applied against. */
  target: SuggestionTarget;
  connected: boolean;
}

type QuickTab = "fft" | "step" | "tracking" | "motors";

export function PidAnalysisSection({ target, connected }: PidAnalysisSectionProps) {
  const tr = useTranslations("fcPanels.pidAnalysisSection");
  const [expanded, setExpanded] = useState(false);

  const analysisMode = usePidAnalysisStore((s) => s.analysisMode);
  const setAnalysisMode = usePidAnalysisStore((s) => s.setAnalysisMode);
  const analysisResult = usePidAnalysisStore((s) => s.analysisResult);
  const aiRecommendations = usePidAnalysisStore((s) => s.aiRecommendations);
  const aiLoading = usePidAnalysisStore((s) => s.aiLoading);
  const analyzing = usePidAnalysisStore((s) => s.analyzing);
  const analyzeProgress = usePidAnalysisStore((s) => s.analyzeProgress);
  const startAnalysis = usePidAnalysisStore((s) => s.startAnalysis);
  const loadMockAnalysis = usePidAnalysisStore((s) => s.loadMockAnalysis);
  const requestAiAnalysis = usePidAnalysisStore((s) => s.requestAiAnalysis);

  const [quickTab, setQuickTab] = useState<QuickTab>("fft");
  const [stepEventIdx, setStepEventIdx] = useState(0);

  const handleRequestAi = useCallback(() => {
    requestAiAnalysis(target.vehicleType, Object.fromEntries(target.fcParams));
  }, [target, requestAiAnalysis]);

  return (
    <Card
      title={tr("title")}
      help={tr("help")}
      className="h-auto"
      trailing={
        <Button variant="ghost" size="sm" aria-expanded={expanded} icon={expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />} onClick={() => setExpanded((e) => !e)}>
          {tr(expanded ? "close" : "open")}
        </Button>
      }
    >
      {expanded && (
        <div className="space-y-4">
          {/* Live analysis strip */}
          <PidLiveAnalysis connected={connected} />

          {/* Mode toggle */}
          <div className="flex w-fit items-center gap-1 rounded-md bg-bg-tertiary/50 p-0.5">
            {(["wizard", "quick"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setAnalysisMode(mode)}
                className={cn(
                  "rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  analysisMode === mode
                    ? "bg-accent-primary text-accent-foreground"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {tr(mode)}
              </button>
            ))}
          </div>

          {/* Wizard mode */}
          {analysisMode === "wizard" && (
            <PidAnalysisWizard target={target} connected={connected} />
          )}

          {/* Quick mode */}
          {analysisMode === "quick" && (
            <div className="space-y-4">
              {/* Uploader */}
              <PidLogUploader
                onFileSelect={startAnalysis}
                onLoadSample={loadMockAnalysis}
                analyzing={analyzing}
                progress={analyzeProgress}
                metadata={analysisResult?.metadata ?? null}
              />

              {/* Results */}
              {analysisResult && (
                <>
                  <PidAnalysisSummary result={analysisResult} />

                  {/* Chart tabs */}
                  <div className="space-y-3">
                    <div className="flex w-fit gap-1 rounded-md bg-bg-tertiary/50 p-0.5">
                      {(["fft", "step", "tracking", "motors"] as const).map((tab) => (
                        <button
                          key={tab}
                          onClick={() => setQuickTab(tab)}
                          className={cn(
                            "rounded px-3 py-1.5 text-2xs font-medium transition-colors cursor-pointer",
                            quickTab === tab
                              ? "bg-accent-primary text-accent-foreground"
                              : "text-text-secondary hover:text-text-primary",
                          )}
                        >
                          {tr(`tab.${tab}`)}
                        </button>
                      ))}
                    </div>

                    {quickTab === "fft" && (
                      <div className="grid gap-3 @min-[900px]:grid-cols-3">
                        {(["roll", "pitch", "yaw"] as const).map((axis) => (
                          <div key={axis}>
                            <span className="text-2xs font-medium text-text-secondary mb-1 block">
                              {tr(axis)}
                            </span>
                            <PidFFTChart data={analysisResult.fft[axis]} color={AXIS_COLORS[axis]} />
                          </div>
                        ))}
                      </div>
                    )}

                    {quickTab === "step" && (
                      <div className="grid gap-3 @min-[900px]:grid-cols-3">
                        {(["roll", "pitch", "yaw"] as const).map((axis) => {
                          const events = analysisResult.stepResponse[axis];
                          if (events.length === 0) {
                            return (
                              <div key={axis} className="text-2xs text-text-tertiary py-4 text-center">
                                {tr("noSteps", { axis: tr(axis) })}
                              </div>
                            );
                          }
                          const safeIdx = Math.min(stepEventIdx, events.length - 1);
                          return (
                            <div key={axis}>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-2xs font-medium text-text-secondary">
                                  {tr(axis)}
                                </span>
                                {events.length > 1 && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => setStepEventIdx(Math.max(0, safeIdx - 1))}
                                      disabled={safeIdx === 0}
                                      className="text-2xs text-text-tertiary hover:text-text-primary disabled:opacity-30 cursor-pointer"
                                    >
                                      {tr("prev")}
                                    </button>
                                    <span className="text-2xs text-text-tertiary">
                                      {safeIdx + 1}/{events.length}
                                    </span>
                                    <button
                                      onClick={() => setStepEventIdx(Math.min(events.length - 1, safeIdx + 1))}
                                      disabled={safeIdx >= events.length - 1}
                                      className="text-2xs text-text-tertiary hover:text-text-primary disabled:opacity-30 cursor-pointer"
                                    >
                                      {tr("next")}
                                    </button>
                                  </div>
                                )}
                              </div>
                              <PidStepResponseChart event={events[safeIdx]} color={AXIS_COLORS[axis]} />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {quickTab === "tracking" && (
                      <div className="grid gap-3 @min-[900px]:grid-cols-3">
                        {(["roll", "pitch", "yaw"] as const).map((axis) => (
                          <div key={axis}>
                            <span className="text-2xs font-medium text-text-secondary mb-1 block">
                              {tr(axis)}
                            </span>
                            <PidTrackingChart data={analysisResult.tracking[axis]} color={AXIS_COLORS[axis]} />
                          </div>
                        ))}
                      </div>
                    )}

                    {quickTab === "motors" && (
                      <PidMotorChart data={analysisResult.motors} />
                    )}
                  </div>

                  {/* AI Recommendations */}
                  <div className="space-y-2">
                    {aiRecommendations.length === 0 && !aiLoading && (
                      <AiSuggestionsGate onRequestAi={handleRequestAi} connected={connected} />
                    )}
                    <PidAiRecommendations
                      recommendations={aiRecommendations}
                      target={target}
                      aiLoading={aiLoading}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
