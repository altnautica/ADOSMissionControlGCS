"use client";

/**
 * @module fc/scripts/ScriptLibrary
 * @description The Lua scripts on the vehicle's memory card and a few starters
 * to add, with the picked one beside the list. Files move over MAVLink FTP.
 * Reading a script takes time on a radio link, so its text loads on request.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Code2, Download, Plus, RefreshCw, RotateCw, Trash2, Upload } from "lucide-react";
import { RebootFcButton } from "@/components/fc/shared/RebootFcButton";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Meter } from "@/components/ui/meter";
import { useToast } from "@/components/ui/toast";
import { downloadBlob } from "@/lib/download";
import { confirmArmedParamWrite, writeParamBatch } from "@/lib/fc/param-write";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import type { FtpDirEntry } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { STARTER_SCRIPTS, type StarterScript } from "./starter-scripts";

/** Where ArduPilot looks for scripts when it starts. */
const FOLDER = "APM/scripts";
const EXTENSION = ".lua";
/** Script memory is far smaller; a file this big is the wrong file. */
const MAX_BYTES = 512 * 1024;

type Picked = { kind: "file"; name: string } | { kind: "starter"; id: StarterScript["id"] };

const isScript = (name: string) => name.toLowerCase().endsWith(EXTENSION);
const sizeOf = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`);
const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
const saveText = (name: string, content: BlobPart) => downloadBlob(new Blob([content], { type: "text/x-lua" }), name);

export function ScriptLibrary({ onParamsSet }: { onParamsSet: () => void }) {
  const t = useTranslations("fcScripts");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const ftp = protocol?.facets.ftp;

  const [files, setFiles] = useState<readonly FtpDirEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked>({ kind: "starter", id: "hello" });
  /** Text read from the vehicle, by file name. */
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const [work, setWork] = useState<{ name: string; percent: number } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const list = useCallback(async () => {
    if (!ftp) return;
    setError(null);
    setFiles(null);
    try {
      const entries = await ftp.listDirectoryViaFtp(FOLDER);
      setFiles(entries.filter((e) => !e.isDir && isScript(e.name)).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) {
      setFiles([]);
      // A card without the folder has no scripts yet; that is not a failure.
      if (!/FileNotFound|NoSuchFile|EndOfFile/i.test(reasonOf(err))) setError(reasonOf(err));
    }
  }, [ftp]);
  useEffect(() => {
    setTexts({});
    void list();
  }, [list]);

  /** One transfer at a time, with its progress; a failure is said, not thrown. */
  const transfer = async (name: string, run: (onProgress: (done: number, total: number) => void) => Promise<void>) => {
    setWork({ name, percent: 0 });
    try {
      await run((done, total) => setWork({ name, percent: total ? (done / total) * 100 : 100 }));
    } catch (err) {
      toast(t("failed", { name, reason: reasonOf(err) }), "error");
    } finally {
      setWork(null);
    }
  };

  const send = async (name: string, bytes: Uint8Array) => {
    if (!ftp) return;
    await ftp.uploadFileViaFtp(`${FOLDER}/${name}`, bytes, (done, total) => setWork({ name, percent: total ? (done / total) * 100 : 100 }));
    setTexts((prev) => ({ ...prev, [name]: new TextDecoder().decode(bytes) }));
    setPicked({ kind: "file", name });
    toast(t("added", { name }), "success");
    await list();
  };

  const upload = async (file: File) => {
    if (!isScript(file.name)) toast(t("onlyLua"), "error");
    else if (file.size > MAX_BYTES) toast(t("tooLarge", { size: sizeOf(MAX_BYTES) }), "error");
    else await transfer(file.name, async () => send(file.name, new Uint8Array(await file.arrayBuffer())));
  };

  const read = (name: string, then?: (text: string) => void) =>
    transfer(name, async (onProgress) => {
      if (!ftp) return;
      const text = texts[name] ?? new TextDecoder().decode(await ftp.downloadFileViaFtp(`${FOLDER}/${name}`, onProgress));
      setTexts((prev) => ({ ...prev, [name]: text }));
      then?.(text);
    });

  const remove = (name: string) =>
    transfer(name, async () => {
      await ftp?.removeFileViaFtp(`${FOLDER}/${name}`);
      toast(t("deleted", { name }), "success");
      setPicked({ kind: "starter", id: "hello" });
      await list();
    });

  const addStarter = ({ filename, body, param }: StarterScript) =>
    transfer(filename, async () => {
      if (!protocol || !droneId) return;
      if (param) {
        // The user parameters exist only while the engine runs; before that a
        // write to them is ignored, so the script would start without its value.
        const engine = await protocol.getParameter("SCR_ENABLE").catch(() => null);
        if (!engine || engine.value < 1) {
          toast(t("engineOff"), "error");
          return;
        }
        if (!(await confirmArmedParamWrite(droneId, "scripts", [param.name]))) return;
        const { written, failed, flash } = await writeParamBatch(protocol, [{ name: param.name, value: param.value, oldValue: undefined }], "scripts");
        if (!written.has(param.name) || flash === "failed") {
          throw new Error(failed.get(param.name)?.message || t("notConfirmed", { param: param.name }));
        }
        onParamsSet();
      }
      await send(filename, new TextEncoder().encode(body));
    });

  const reboot = async () => {
    const result = protocol && await rebootVehicle(protocol);
    if (result) toast(result.success ? t("rebooting") : result.message || t("rebootRefused"), result.success ? "info" : "error");
  };

  const busy = work !== null;
  const starter = picked.kind === "starter" ? STARTER_SCRIPTS.find((s) => s.id === picked.id) : undefined;
  const item = (key: string, label: string, detail: string, to: Picked, on: boolean) => (
    <button
      key={key}
      type="button"
      aria-current={on || undefined}
      onClick={() => setPicked(to)}
      className={cn(
        "flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors duration-press focus-ring",
        on ? "bg-bg-tertiary text-text-primary" : "text-text-secondary hover:bg-bg-tertiary",
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 tabular-nums text-text-tertiary">{detail}</span>
    </button>
  );

  return (
    <Card
      title={t("library")}
      help={t("libraryHelp", { folder: FOLDER })}
      className={cn("min-h-80", dragging && "border-accent-primary!")}
      trailing={
        <>
          <RebootFcButton variant="ghost" icon={<RotateCw size={14} aria-hidden />} disabled={!protocol} onReboot={reboot} />
          <Button variant="ghost" size="icon" aria-label={t("listAgain")} title={t("listAgain")} disabled={!ftp || busy} onClick={() => void list()}>
            <RefreshCw size={14} aria-hidden />
          </Button>
          <Button variant="secondary" size="sm" icon={<Upload size={14} aria-hidden />} disabled={!ftp || busy} onClick={() => picker.current?.click()}>{t("upload")}</Button>
          <input
            ref={picker}
            type="file"
            accept={EXTENSION}
            aria-label={t("upload")}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Cleared so the same file can be picked again.
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
        </>
      }
    >
      <div
        className="grid flex-1 gap-3 @min-[560px]:grid-cols-[minmax(11rem,2fr)_minmax(0,5fr)]"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(Boolean(ftp) && !busy);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && ftp && !busy) void upload(file);
        }}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <ListHeading>{t("onVehicle")}</ListHeading>
          {!ftp ? <Note>{t("noTransfer")}</Note>
            : error ? <Note error>{t("listFailed", { reason: error })}</Note>
            : files === null ? <Note>{t("listing")}</Note>
            : files.length === 0 ? <Note>{t("noScripts")}</Note>
            : files.map(({ name, size }) => item(name, name, sizeOf(size), { kind: "file", name }, picked.kind === "file" && picked.name === name))}
          <ListHeading>{t("starters")}</ListHeading>
          {STARTER_SCRIPTS.map(({ id }) => item(id, t(`starter.${id}.name`), "", { kind: "starter", id }, picked.kind === "starter" && picked.id === id))}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          {work && <Meter badWhen="none" label={work.name} value={work.percent} />}
          {starter ? (
            <Detail
              name={t(`starter.${starter.id}.name`)}
              text={starter.body}
              about={`${t(`starter.${starter.id}.help`)}${starter.param ? ` ${t(`starter.${starter.id}.param`, starter.param)}` : ""}`}
            >
              <Button variant="secondary" size="sm" icon={<Plus size={14} aria-hidden />} disabled={!ftp || busy} onClick={() => void addStarter(starter)}>{t("add")}</Button>
            </Detail>
          ) : picked.kind === "file" && (
            <Detail name={picked.name} text={texts[picked.name]}>
              {texts[picked.name] === undefined && (
                <Button variant="secondary" size="sm" icon={<Code2 size={14} aria-hidden />} disabled={busy} onClick={() => void read(picked.name)}>{t("showCode")}</Button>
              )}
              <Button variant="ghost" size="sm" icon={<Download size={14} aria-hidden />} disabled={busy} onClick={() => void read(picked.name, (text) => saveText(picked.name, text))}>{t("save")}</Button>
              <Button variant="ghost" size="sm" icon={<Trash2 size={14} aria-hidden />} disabled={busy} onClick={() => setDeleting(picked.name)}>{t("delete")}</Button>
            </Detail>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        title={t("deleteTitle", { name: deleting ?? "" })}
        message={t("deleteBody")}
        confirmLabel={t("delete")}
        variant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const name = deleting;
          setDeleting(null);
          if (name) void remove(name);
        }}
      />
    </Card>
  );
}

function ListHeading({ children }: { children: ReactNode }) {
  return <h4 className="px-2 pt-2 pb-1 text-2xs text-text-tertiary first:pt-0">{children}</h4>;
}

function Note({ error, children }: { error?: boolean; children: ReactNode }) {
  return <p role={error ? "alert" : undefined} className={cn("px-2 py-1 text-xs", error ? "text-status-error" : "text-text-tertiary")}>{children}</p>;
}

function Detail({ name, about, text, children }: { name: string; about?: string; text: string | undefined; children: ReactNode }) {
  const t = useTranslations("fcScripts");
  return (
    <>
      <div className="flex min-h-8 flex-wrap items-center gap-1">
        <span className="mr-auto min-w-0 truncate text-ui text-text-primary">{name}</span>
        {children}
      </div>
      {about && <p className="text-xs text-text-tertiary">{about}</p>}
      <pre className="min-h-40 flex-1 overflow-auto rounded-md bg-media p-3 font-mono text-xs leading-5 text-on-media">
        {text ?? <span className="text-on-media/70">{t("notRead")}</span>}
      </pre>
    </>
  );
}
