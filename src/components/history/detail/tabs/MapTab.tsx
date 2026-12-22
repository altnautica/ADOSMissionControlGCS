"use client";

/**
 * Map tab — dynamic-imported wrapper for the Leaflet inner map.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import type { FlightRecord } from "@/lib/types";

const MapTabInner = dynamic(() => import("./MapTabInner"), {
  ssr: false,
  loading: () => <div className="h-full min-h-80 animate-pulse rounded-lg bg-bg-tertiary" />,
});

interface MapTabProps {
  record: FlightRecord;
}

export function MapTab({ record }: MapTabProps) {
  const tk = useTranslations("history.mapTab");
  const hasPath = (record.path?.length ?? 0) >= 2;
  const hasTakeoff = record.takeoffLat !== undefined && record.takeoffLon !== undefined;

  if (!hasPath && !hasTakeoff) return <Card state="empty" emptyText={tk("noPathDataForThis")} />;

  return <MapTabInner record={record} />;
}
