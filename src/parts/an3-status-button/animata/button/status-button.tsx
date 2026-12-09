// Status Button by harimanok_ (animata, MIT), adapted for FoveaMask: the button rolls from its idle label to a
// checked label when the reading sheet has been written, then back. The work it reports is real: the page builds
// the spaced HTML sheet and hands it to the browser's downloads.
import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, Download } from "lucide-react";

type Sheet = { lines: number; distance: number };

export default function StatusButton({
  onDownload,
  sheet,
  disabled,
  idleLabel,
  doneLabel,
  doneMessage,
  failMessage,
}: {
  onDownload: () => void;
  sheet: Sheet;
  disabled?: boolean;
  idleLabel: React.ReactNode;
  doneLabel: React.ReactNode;
  doneMessage: (sheet: Sheet) => string;
  failMessage: string;
}) {
  const [status, setStatus] = useState<"idle" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = () => {
    clearTimeout(timer.current);
    try {
      onDownload();
      setStatus("done");
      setMessage(doneMessage(sheet));
    } catch {
      setStatus("error");
      setMessage(failMessage);
    }
    timer.current = setTimeout(() => setStatus("idle"), 2400);
  };
  return (
    <div className="sb-root">
      <button className="sheet-action" type="button" disabled={disabled} onClick={run} data-status={status}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={status}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.12 }}
            className="sb-label"
          >
            {status === "done" ? (
              <motion.span className="sb-icon" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.06, type: "spring" }}>
                <CheckCircle2 size={16} aria-hidden="true" />
              </motion.span>
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
            {status === "done" ? doneLabel : idleLabel}
          </motion.span>
        </AnimatePresence>
      </button>
      <span className="sb-message" role="status">{message}</span>
    </div>
  );
}
