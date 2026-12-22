"use client";

/**
 * @module history/FileDropZone
 * @description Drop target that is also a file-picker button. The same files
 * can be picked again after they were turned down.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { Upload } from "lucide-react";

interface FileDropZoneProps {
  label: string;
  /** Accepted formats, for the reader. */
  hint: string;
  /** Accepted formats, for the picker. */
  accept: string;
  onFiles: (files: File[]) => void;
}

export function FileDropZone({ label, hint, accept, onFiles }: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }}
        className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-border-strong p-6 text-center transition-colors duration-press hover:border-accent-primary focus-ring"
      >
        <Upload size={20} className="text-text-tertiary" aria-hidden />
        <span className="text-xs text-text-primary">{label}</span>
        <span className="text-2xs text-text-tertiary">{hint}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}
