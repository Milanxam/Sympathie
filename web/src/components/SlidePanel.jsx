import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

// Same paper slide-down used by the lobby create and account sections.
export default function SlidePanel({ open, onToggle, icon, label, tone, className = "", children }) {
  return (
    <div className={`paper rounded-xl text-primary ${className}`} style={{ "--paper": tone || "var(--color-surface)" }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center gap-2 px-3 py-3 text-left text-sm font-bold text-primary"
      >
        <span className="flex w-4 justify-center text-primary">{icon}</span>
        <span className="flex-1 text-center">{label}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
