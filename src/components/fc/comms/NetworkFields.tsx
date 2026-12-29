"use client";

/**
 * @module fc/comms/NetworkFields
 * @description ArduPilot stores an IPv4 address as four parameters of one
 * byte, and the hardware address as six. Here each is one field, typed as it
 * is written everywhere else.
 * @license GPL-3.0-only
 */

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { NumberCell, Row, SelectCell, TABLE } from "@/components/fc/workbench/controls";
import type { FcValues, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { Input } from "@/components/ui/input";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useSyncedDraft } from "@/hooks/use-synced-draft";

const PORTS = [1, 2, 3, 4] as const;

/** "192.168.1.10" as its bytes; null when it is not an address. */
export function parseAddress(text: string): number[] | null {
  const parts = text.trim().split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return null;
  const bytes = parts.map(Number);
  return bytes.every((byte) => byte <= 255) ? bytes : null;
}

/** "c2:af:51:03:cf:2e" as its bytes, also written with dashes; null when it is not a hardware address. */
export function parseHardwareAddress(text: string): number[] | null {
  const parts = text.trim().split(/[:-]/);
  return parts.length === 6 && parts.every((part) => /^[0-9a-f]{1,2}$/i.test(part)) ? parts.map((part) => parseInt(part, 16)) : null;
}

/** An address kept a byte per parameter: how it is written, and how many bytes it has. */
interface AddressKind {
  count: number;
  placeholder: string;
  example: string;
  parse: (text: string) => number[] | null;
  write: (bytes: readonly number[]) => string;
}
const IPV4: AddressKind = { count: 4, placeholder: "0.0.0.0", example: "192.168.1.50", parse: parseAddress, write: (bytes) => bytes.join(".") };
const HARDWARE: AddressKind = {
  count: 6, placeholder: "00:00:00:00:00:00", example: "02:00:00:00:00:10", parse: parseHardwareAddress,
  write: (bytes) => bytes.map((byte) => byte.toString(16).padStart(2, "0")).join(":"),
};
const names = (base: string, { count }: AddressKind) => Array.from({ length: count }, (_, i) => `${base}${i}`);

/** The address the parameters spell; null while one is missing. */
function readAddress(values: FcValues, base: string, kind = IPV4): string | null {
  const bytes = names(base, kind).map((name) => values.get(name)).filter((byte) => byte !== undefined);
  return bytes.length === kind.count ? kind.write(bytes) : null;
}

/** One address, typed whole. A text that is not an address stays in the box with the reason, and changes nothing. */
export function AddressBox({ label, address, kind = IPV4, param, onAddress }: { label: string; address: string | null; kind?: AddressKind; param: string; onAddress: (bytes: number[]) => void }) {
  const t = useTranslations("fcTables");
  const id = useId();
  const [draft, setDraft] = useSyncedDraft(address ?? "");
  const [refused, setRefused] = useState(false);
  const commit = () => {
    const bytes = kind.parse(draft);
    if (bytes) onAddress(bytes);
    setRefused(bytes === null);
  };
  return (
    <div className="w-full min-w-32" data-param={param}>
      <Input
        id={id}
        aria-label={label}
        inputMode={kind === IPV4 ? "decimal" : undefined}
        placeholder={kind.placeholder}
        className="h-7! text-xs! font-mono"
        value={draft}
        disabled={address === null}
        error={refused && draft !== address ? t("notAnAddress", { example: kind.example }) : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          setRefused(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
    </div>
  );
}

function AddressInput({ label, base, kind = IPV4, values, set }: Pick<FcVisualProps, "values" | "set"> & { label: string; base: string; kind?: AddressKind }) {
  return <AddressBox label={label} address={readAddress(values, base, kind)} kind={kind} param={`${base}0`} onAddress={(bytes) => bytes.forEach((byte, i) => set(`${base}${i}`, byte))} />;
}

/** The vehicle's own address and the way out of its network. */
export function OwnAddress({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const rows = [{ base: "NET_IPADDR", label: t("address") }, { base: "NET_GWADDR", label: t("gateway") }];
  return (
    <div className={FIELD_GRID}>
      {rows.map(({ base, label }) => (
        <Row key={base} label={label} changed={names(base, IPV4).some((name) => dirty.has(name))}>
          <AddressInput label={label} base={base} values={values} set={set} />
        </Row>
      ))}
      {values.has("NET_NETMASK") && (
        <Row label={t("networkBits")} help={t("networkBitsHelp")} changed={dirty.has("NET_NETMASK")}>
          <NumberCell label={t("networkBits")} min={0} max={32} value={values.get("NET_NETMASK") ?? 0} onChange={(v) => set("NET_NETMASK", v)} />
        </Row>
      )}
    </div>
  );
}

const single = (key: string, base: string, kind: AddressKind) => function SingleAddress({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const label = t(key);
  return (
    <div className={FIELD_GRID}>
      <Row label={label} changed={names(base, kind).some((name) => dirty.has(name))}>
        <AddressInput label={label} base={base} kind={kind} values={values} set={set} />
      </Row>
    </div>
  );
};

/** The address the network hardware answers to. */
export const HardwareAddress = single("macAddress", "NET_MACADDR", HARDWARE);
/** Where the firmware's own network tests send to. */
export const TestAddress = single("address", "NET_TEST_IP", IPV4);

/** The serial ports that run over the network. */
export function NetworkPorts({ values, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const metadata = useParamMetadataMap();
  const options = (param: string) => [...(metadata.get(param)?.values ?? [])].map(([code, label]) => ({ value: String(code), label }));
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead>
          <tr>
            <td />
            <th scope="col">{t("connection")}</th>
            <th scope="col">{t("protocol")}</th>
            <th scope="col">{t("address")}</th>
            <th scope="col">{t("portNumber")}</th>
          </tr>
        </thead>
        <tbody>
          {PORTS.filter((n) => values.has(`NET_P${n}_TYPE`)).map((n) => {
            const name = t("networkPort", { n });
            const type = values.get(`NET_P${n}_TYPE`)!;
            const protocol = values.get(`NET_P${n}_PROTOCOL`);
            const port = values.get(`NET_P${n}_PORT`);
            return (
              <tr key={n}>
                <th scope="row" className="whitespace-nowrap">{name}</th>
                <td className="min-w-28" data-param={`NET_P${n}_TYPE`}>
                  <SelectCell label={`${name} ${t("connection")}`} value={type} options={options(`NET_P${n}_TYPE`)} onChange={(v) => set(`NET_P${n}_TYPE`, v)} />
                </td>
                {/* A port that is switched off has only its type until the vehicle restarts. */}
                <td className="min-w-28" data-param={`NET_P${n}_PROTOCOL`}>
                  {protocol !== undefined && <SelectCell label={`${name} ${t("protocol")}`} value={protocol} options={options(`NET_P${n}_PROTOCOL`)} onChange={(v) => set(`NET_P${n}_PROTOCOL`, v)} />}
                </td>
                <td>{readAddress(values, `NET_P${n}_IP`) !== null && <AddressInput label={`${name} ${t("address")}`} base={`NET_P${n}_IP`} values={values} set={set} />}</td>
                <td className="w-24 min-w-18" data-param={`NET_P${n}_PORT`}>
                  {port !== undefined && <NumberCell label={`${name} ${t("portNumber")}`} min={0} max={65535} value={port} onChange={(v) => set(`NET_P${n}_PORT`, v)} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
