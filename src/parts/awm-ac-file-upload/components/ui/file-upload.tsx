"use client";
// File Upload by Manu Arora / Aceternity UI (MIT), adapted for FoveaMask: the grid field, the lifting upload
// tile and the file card of the original, drawn in the page's paper colours. It takes one file by click or drop
// and hands it to the page, which reads the PDF on this device. The file card shows what the page reports back.
import React, { useRef, useState } from "react";
import { motion } from "motion/react";
import { Upload, FileText } from "lucide-react";

const mainVariant = { initial: { x: 0, y: 0 }, animate: { x: 14, y: -14, opacity: 0.95 } };
const secondaryVariant = { initial: { opacity: 0 }, animate: { opacity: 1 } };

type Picked = { name: string; size: number; note?: string };

export function FileUpload({
  onChange,
  title,
  hint,
  picked,
  accept,
}: {
  onChange: (files: File[]) => void;
  title: React.ReactNode;
  hint: React.ReactNode;
  picked?: Picked | null;
  accept?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const open = () => input.current?.click();
  return (
    <div
      className="fu-root"
      data-drag={drag || undefined}
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes("Files")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDrag(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDrag(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onChange(files);
      }}
    >
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files || []);
          event.currentTarget.value = "";
          if (files.length) onChange(files);
        }}
      />
      <motion.button type="button" onClick={open} whileHover="animate" whileFocus="animate" initial="initial" className="fu-field">
        <span className="fu-grid" aria-hidden="true">
          <GridPattern />
        </span>
        <span className="fu-copy">
          <span className="fu-title">{title}</span>
          <span className="fu-hint">{hint}</span>
        </span>
        <span className="fu-stage">
          {picked ? (
            <motion.span layoutId="fu-card" className="fu-card" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <FileText size={18} aria-hidden="true" />
              <span className="fu-card-name">{picked.name}</span>
              <span className="fu-card-size">{picked.size < 1024 * 1024 ? `${Math.max(1, Math.round(picked.size / 1024))} KB` : `${(picked.size / (1024 * 1024)).toFixed(2)} MB`}</span>
              {picked.note ? <span className="fu-card-note">{picked.note}</span> : null}
            </motion.span>
          ) : (
            <>
              <motion.span
                layoutId="fu-card"
                variants={mainVariant}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="fu-tile"
              >
                <Upload size={18} aria-hidden="true" />
                {drag ? <span className="fu-drop">Drop it</span> : null}
              </motion.span>
              <motion.span variants={secondaryVariant} className="fu-tile-outline" aria-hidden="true" />
            </>
          )}
        </span>
      </motion.button>
    </div>
  );
}

export function GridPattern() {
  const columns = 30;
  const rows = 9;
  return (
    <span className="fu-cells">
      {Array.from({ length: rows }).map((_, row) =>
        Array.from({ length: columns }).map((_, col) => {
          const index = row * columns + col;
          return <span key={`${col}-${row}`} className={index % 2 === 0 ? "fu-cell" : "fu-cell fu-cell-inset"} />;
        }),
      )}
    </span>
  );
}
