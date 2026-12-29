/**
 * @description What the small map brings into view: the vehicle alone while
 * the page still reads, then all that arrives, and nothing more once the
 * operator has taken hold of the map.
 * @license GPL-3.0-only
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LatLngBounds } from "leaflet";
import type { ReactNode } from "react";
import { fireEvent } from "@testing-library/react";
import { renderWithIntl } from "../../../../../tests/helpers/intl-wrapper";

const map = vi.hoisted(() => ({ fitBounds: vi.fn(), invalidateSize: vi.fn(), getContainer: () => document.body }));
const vehicle = vi.hoisted(() => ({ lat: 12.9, lon: 77.6 }));

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useMap: () => map,
  useMapEvents: () => map,
  Circle: () => null,
  CircleMarker: () => null,
  Marker: () => null,
  Polygon: () => null,
  Polyline: () => null,
}));
vi.mock("@/components/map/BasemapLayer", () => ({ BasemapLayer: () => null }));
vi.mock("@/hooks/use-telemetry-latest", () => ({ useFreshTelemetry: () => vehicle }));

import { MapVisual, type MapArea, type MapPoint } from "../MapVisual";

const ZONE: MapArea = { id: "1", tone: "keep", points: [[12.8, 77.5], [12.8, 77.7], [13, 77.7]] };
const HOME: MapPoint = { id: "1", label: "1", at: [12.95, 77.65] };

const framed = () => (map.fitBounds.mock.lastCall![0] as LatLngBounds);

beforeEach(() => map.fitBounds.mockClear());

describe("framing", () => {
  it("frames the vehicle first, and the zones when they arrive, once", () => {
    const { rerender } = renderWithIntl(<MapVisual />);
    expect(framed().getCenter()).toMatchObject({ lat: 12.9, lng: 77.6 });

    rerender(<MapVisual areas={[ZONE]} />);
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
    expect(framed().getSouth()).toBe(12.8);
    expect(framed().getEast()).toBe(77.7);

    // An edit of the zone keeps the view.
    rerender(<MapVisual areas={[{ ...ZONE, points: [...ZONE.points, [14, 78]] }]} />);
    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  it("widens the view when lines follow their points", () => {
    const { rerender } = renderWithIntl(<MapVisual points={[HOME]} />);
    rerender(<MapVisual points={[HOME]} lines={[{ id: "a", points: [HOME.at, [12.95, 77.4]] }]} />);
    expect(framed().getWest()).toBe(77.4);
  });

  it.each(["pointerDown", "wheel"] as const)("stays where the operator put it after a %s", (touch) => {
    const { rerender } = renderWithIntl(<MapVisual />);
    fireEvent[touch](document.body);
    rerender(<MapVisual points={[HOME]} />);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it("counts the whole circle of an area with a radius", () => {
    renderWithIntl(<MapVisual areas={[{ id: "1", tone: "avoid", points: [[12.9, 77.6]], radius: 1000 }]} />);
    // 1 km is about 0.009 degrees of latitude.
    expect(framed().getNorth() - 12.9).toBeCloseTo(0.009, 3);
    expect(12.9 - framed().getSouth()).toBeCloseTo(0.009, 3);
  });
});
