export const NUM_PORTS = 8;

/** Standard hardware labels for serial ports. */
export const HARDWARE_LABELS: string[] = [
  "USB", "Telem1", "Telem2", "GPS1", "GPS2", "USER", "USER", "USER",
];

/** Module-level const to avoid re-render loops in usePanelParams. */
export const PORT_PARAMS: string[] = Array.from({ length: NUM_PORTS }, (_, i) => [
  `SERIAL${i}_PROTOCOL`,
  `SERIAL${i}_BAUD`,
]).flat();

export const PX4_PORTS = [
  { label: "TELEM1", baudParam: "SER_TEL1_BAUD" },
  { label: "TELEM2", baudParam: "SER_TEL2_BAUD" },
  { label: "TELEM3", baudParam: "SER_TEL3_BAUD" },
  { label: "TELEM4", baudParam: "SER_TEL4_BAUD" },
  { label: "GPS1", baudParam: "SER_GPS1_BAUD" },
  { label: "GPS2", baudParam: "SER_GPS2_BAUD" },
  { label: "GPS3", baudParam: "SER_GPS3_BAUD" },
  { label: "EXT2", baudParam: "SER_EXT2_BAUD" },
];

/** PX4 assigns a port to a service, not a protocol to a port. */
export const PX4_PORT_SERVICES = [
  { param: "MAV_0_CONFIG", label: "MAVLink 1" },
  { param: "MAV_1_CONFIG", label: "MAVLink 2" },
  { param: "MAV_2_CONFIG", label: "MAVLink 3" },
  { param: "GPS_1_CONFIG", label: "GPS 1" },
  { param: "GPS_2_CONFIG", label: "GPS 2" },
];

/** Values of every *_CONFIG port selector. A board has only some of them. */
export const PX4_SERIAL_PORTS: ReadonlyMap<number, string> = new Map([
  [0, "Disabled"],
  ...Array.from({ length: 9 }, (_, i): [number, string] => [i + 1, `UART ${i + 1}`]),
  [101, "TELEM1"], [102, "TELEM2"], [103, "TELEM3"], [104, "TELEM4"],
  [201, "GPS1"], [202, "GPS2"], [203, "GPS3"],
  [300, "Radio controller"], [301, "Wi-Fi port"], [401, "EXT2"], [1000, "Ethernet"],
]);

export const PX4_PORT_PARAMS: string[] = [
  ...PX4_PORT_SERVICES.map((s) => s.param),
  ...PX4_PORTS.map((p) => p.baudParam),
];

export const PX4_BAUD_OPTIONS = [
  { value: "0", label: "Auto" },
  { value: "9600", label: "9600" },
  { value: "19200", label: "19200" },
  { value: "38400", label: "38400" },
  { value: "57600", label: "57600" },
  { value: "115200", label: "115200" },
  { value: "230400", label: "230400" },
  { value: "460800", label: "460800" },
  { value: "921600", label: "921600" },
];
