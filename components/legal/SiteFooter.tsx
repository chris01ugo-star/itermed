import Link from "next/link";
import { ContactEmail } from "@/components/legal/ContactEmail";

/** Global legal footer — contact, Terms, Privacy, Subprocessors, DPA, MSA, Cookies, AI transparency. */
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer print:hidden border-t border-slate-200/80 bg-white/90">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-4 py-6 sm:px-6">
        <div className="flex w-full flex-col items-center justify-between gap-4 sm:flex-row sm:items-start">
          <p className="max-w-xl text-center text-[11px] leading-relaxed text-slate-500 sm:text-left">
            © {year} Aequan. Aequan è una piattaforma di simulazione didattica avanzata. NON è un
            Dispositivo Medico ai sensi del Regolamento UE 2017/745. Non utilizzare per decisioni
            cliniche su pazienti reali.
          </p>
          <ContactEmail variant="stacked" className="sm:items-end sm:text-right" />
        </div>

        <nav
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[12px]"
          aria-label="Documenti legali"
        >
          <Link
            href="/terms"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Termini di servizio
          </Link>
          <Link
            href="/privacy"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Privacy Policy
          </Link>
          <Link
            href="/subprocessors"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Sub-responsabili
          </Link>
          <Link
            href="/dpa"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            DPA (B2B)
          </Link>
          <Link
            href="/b2b-terms"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Condizioni B2B (MSA)
          </Link>
          <Link
            href="/cookies"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Cookie Policy
          </Link>
          <Link
            href="/ai-transparency"
            className="font-medium text-slate-600 underline-offset-2 hover:text-[#1E324E] hover:underline"
          >
            Trasparenza AI
          </Link>
        </nav>
      </div>
    </footer>
  );
}
