"use client";

/**
 * @module fc/comms/NetworkFields
 * @description ArduPilot stores an IPv4 address as four parameters of one
 * byte. Here it is one field, typed as it is written everywhere else.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { NumberCell, Row, SelectCell, TABLE } from "@/components/fc/workbench/controls";
import type { FcValues, FcVisualProps } from "@/components/fc/workbench/page-spec";
import { Input } from "@/components/ui/input";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useSyncedDraft } from "@/hooks/use-synced-draft";

const BYTES = [0, 1, 2, 3] as const;
const PORTS = [1, 2, 3, 4] as const;

/** "192.168.1.10" as its bytes; null when it is not an address. */
export function parseAddress(text: string): number[] | null {
  const parts = text.trim().split(".");
  if (parts.length !== BYTES.length || !parts.every((part) => /^\d{1,3}$/.test(part))) return null;
  const bytes = parts.map(Number);
  return bytes.every((byte) => byte <= 255) ? bytes : null;
}

/** The address the four parameters spell; null while one is missing. */
function readAddress(values: FcValues, base: string): string | null {
  const bytes = BYTES.map((i) => values.get(`${base}${i}`));
  return bytes.includes(undefined) ? null : bytes.join(".");
}

function AddressInput({ label, base, values, set }: Pick<FcVisualProps, "values" | "set"> & { label: string; base: string }) {
  const address = readAddress(values, base);
  const [draft, setDraft] = useSyncedDraft(address ?? "");
  const commit = () => {
    const bytes = parseAddress(draft);
    if (bytes) bytes.forEach((byte, i) => set(`${base}${i}`, byte));
    else setDraft(address ?? "");
  };
  return (
    <div className="w-full min-w-32" data-param={`${base}0`}>
      <Input
        aria-label={label}
        inputMode="decimal"
        placeholder="0.0.0.0"
        className="font-mono"
        value={draft}
        disabled={address === null}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
    </div>
  );
}

/** The vehicle's own address and the way out of its network. */
export function OwnAddress({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const rows = [{ base: "NET_IPADDR", label: t("address") }, { base: "NET_GWADDR", label: t("gateway") }];
  return (
    <div className={FIELD_GRID}>
      {rows.map(({ base, label }) => (
        <Row key={base} label={label} changed={BYTES.some((i) => dirty.has(`${base}${i}`))}>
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
                <td className="min-w-32" data-param={`NET_P${n}_TYPE`}>
                  <SelectCell label={`${name} ${t("connection")}`} value={type} options={options(`NET_P${n}_TYPE`)} onChange={(v) => set(`NET_P${n}_TYPE`, v)} />
                </td>
                {/* A port that is switched off has only its type until the vehicle restarts. */}
                <td className="min-w-32" data-param={`NET_P${n}_PROTOCOL`}>
                  {protocol !== undefined && <SelectCell label={`${name} ${t("protocol")}`} value={protocol} options={options(`NET_P${n}_PROTOCOL`)} onChange={(v) => set(`NET_P${n}_PROTOCOL`, v)} />}
                </td>
                <td>{readAddress(values, `NET_P${n}_IP`) !== null && <AddressInput label={`${name} ${t("address")}`} base={`NET_P${n}_IP`} values={values} set={set} />}</td>
                <td className="w-24" data-param={`NET_P${n}_PORT`}>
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
