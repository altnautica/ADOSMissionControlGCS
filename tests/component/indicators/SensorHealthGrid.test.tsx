import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, fireEvent } from '@testing-library/react';
import { renderWithIntl } from '../../helpers/intl-wrapper';
import { SensorHealthGrid } from '@/components/indicators/SensorHealthGrid';
import { useTelemetryStore } from '@/stores/telemetry-store';

// Mock the Tooltip to just render children
vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const GYRO = 1 << 0;
const ACCEL = 1 << 1;
const BARO = 1 << 3;
const MOTORS = 1 << 15;
const RECEIVER = 1 << 16;
const BATTERY = 1 << 25;
const PREARM = 1 << 28;

/** Gyro and accel healthy; baro present and enabled but unhealthy; no GPS. */
function pushSysStatus(others = { present: 0, healthy: 0 }): void {
  act(() => {
    useTelemetryStore.getState().pushSysStatus({
      timestamp: Date.now(),
      cpuLoad: 100,
      sensorsPresent: GYRO | ACCEL | BARO | others.present,
      sensorsEnabled: GYRO | ACCEL | BARO | others.present,
      sensorsHealthy: GYRO | ACCEL | others.healthy,
      batteryRemaining: -1,
      dropRateComm: 0,
      errorsComm: 0,
    });
  });
}

describe('SensorHealthGrid', () => {
  beforeEach(() => {
    useTelemetryStore.getState().clear();
  });

  it('shows "No sensor data" before any SYS_STATUS', () => {
    renderWithIntl(<SensorHealthGrid />);
    expect(screen.getByText('No sensor data')).toBeDefined();
  });

  it('renders present sensors by default (not all)', () => {
    pushSysStatus();
    renderWithIntl(<SensorHealthGrid />);

    expect(screen.getByText('Gyroscope')).toBeDefined();
    expect(screen.getByText('Accelerometer')).toBeDefined();
    expect(screen.getByText('Barometer')).toBeDefined();
    expect(screen.queryByText('GPS')).toBeNull();
  });

  it('counts sensors only, and still lists every other part that is faulty', () => {
    pushSysStatus({ present: MOTORS | RECEIVER | BATTERY | PREARM, healthy: 0 });
    const { rerender } = renderWithIntl(<SensorHealthGrid />);
    for (const part of ['Motor outputs', 'RC receiver', 'Battery', 'Pre-arm check']) {
      expect(screen.getByText(part).className).toContain('text-status-error');
    }
    rerender(<SensorHealthGrid compact />);
    expect(screen.getByText('2/3')).toBeDefined();
    pushSysStatus({ present: MOTORS | BATTERY, healthy: MOTORS });
    rerender(<SensorHealthGrid />);
    expect(screen.queryByText('Motor outputs')).toBeNull();
    expect(screen.getByText('Battery')).toBeDefined();
  });

  it('renders all sensors when showAll=true', () => {
    pushSysStatus();
    renderWithIntl(<SensorHealthGrid showAll={true} />);
    expect(screen.getByText('GPS')).toBeDefined();
  });

  it('marks an enabled but unhealthy sensor as an error', () => {
    pushSysStatus();
    const { container } = renderWithIntl(<SensorHealthGrid />);
    expect(screen.getByText('Barometer').className).toContain('text-status-error');
    expect(container.querySelectorAll('.text-status-success').length).toBeGreaterThan(0);
  });

  it('compact mode shows count ratio', () => {
    pushSysStatus();
    renderWithIntl(<SensorHealthGrid compact={true} />);
    expect(screen.getByText('2/3')).toBeDefined();
  });

  it('shows no sensor claims when the surface knows no FC is attached', () => {
    pushSysStatus();
    const { container } = renderWithIntl(<SensorHealthGrid compact fcLive={false} />);
    expect(screen.getByText('No sensor data')).toBeDefined();
    expect(container.querySelectorAll('.bg-status-success')).toHaveLength(0);
  });

  it('clicking a sensor expands details, its state in words', () => {
    pushSysStatus();
    renderWithIntl(<SensorHealthGrid />);
    fireEvent.click(screen.getByText('Barometer'));
    expect(screen.getByText('Status')).toBeDefined();
    expect(screen.getByText('Error')).toBeDefined();
    expect(screen.getByText('Present')).toBeDefined();
  });
});
