import type { ReactNode } from "react";
import { X } from "lucide-react";

export function Overlay({ onClose, children, widthClassName = "max-w-md" }: { onClose: () => void; children: ReactNode; widthClassName?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/45 p-3 sm:px-4 sm:py-6" onMouseDown={onClose}>
      <div className={`relative max-h-[90dvh] w-full overflow-y-auto ${widthClassName} rounded-2xl bg-white p-4 shadow-xl sm:p-5`} onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" onClick={onClose} className="absolute right-4 top-4 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <X className="h-5 w-5" />
        </button>
        {children}
      </div>
    </div>
  );
}
