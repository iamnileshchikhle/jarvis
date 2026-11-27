import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Mail, X } from "lucide-react";
import type { DraftMessagePayload } from "../types";

interface DraftMessageModalProps {
  draft: DraftMessagePayload | null;
  onClose: () => void;
}

export function DraftMessageModal({ draft, onClose }: DraftMessageModalProps) {
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (draft) {
      setRecipient(draft.recipient);
      setSubject(draft.subject);
      setBody(draft.body);
      setCopied(false);
    }
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [draft, onClose]);

  if (!draft) return null;

  const handleCopy = async () => {
    const fullText = `To: ${recipient}\nSubject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    recipient
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg hud-panel rounded-xl border-cyan-400/45 shadow-[0_0_48px_rgba(6,182,212,0.2)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#16344D] bg-[#060E1A]">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-cyan-400" />
            <h3
              id="draft-modal-title"
              className="text-sm font-semibold tracking-[0.12em] uppercase text-cyan-200"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Draft Message Preview
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft preview"
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label
              htmlFor="draft-recipient"
              className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
            >
              Recipient
            </label>
            <input
              id="draft-recipient"
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="w-full bg-[#050B14] border border-[#17354F] rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/70"
            />
          </div>

          <div>
            <label
              htmlFor="draft-subject"
              className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
            >
              Subject
            </label>
            <input
              id="draft-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full bg-[#050B14] border border-[#17354F] rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-400/70"
            />
          </div>

          <div>
            <label
              htmlFor="draft-body"
              className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1"
            >
              Message Body
            </label>
            <textarea
              id="draft-body"
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full bg-[#050B14] border border-[#17354F] rounded-md px-3 py-2 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-cyan-400/70 resize-y"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#16344D] bg-[#060E1A]">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#1D405C] bg-[#0A1728] text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Draft</span>
              </>
            )}
          </button>

          <a
            href={mailtoHref}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in Mail App</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-md text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
