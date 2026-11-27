import Image from "next/image";

/** Straight geometric split layout for sign-in pages: dark industrial panel + white form panel. */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="surface-dark relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-white lg:flex">
        <div className="bg-white p-4">
          <Image src="/brand/event-logo.png" alt="5th Odisha Mining & Infrastructure International Expo 2027" width={1200} height={430} className="h-auto w-full max-w-md" priority />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-hazard">Exhibitor Operations Portal</p>
          <p className="font-display mt-3 text-5xl uppercase leading-none">Futurex Exhibitor Connect</p>
          <p className="mt-4 max-w-md text-sm text-white/75">7–10 January 2027 · Baramunda Ground, Bhubaneswar, Odisha</p>
          <p className="mt-1 max-w-md text-sm text-white/60">India&apos;s Premier Platform for Mining, Infrastructure, Heavy Equipment &amp; Industrial Innovations</p>
        </div>
        <svg viewBox="0 0 600 120" className="w-full" aria-hidden>
          <rect x="0" y="104" width="600" height="16" fill="#3a3a3a" />
          {/* original geometric silhouette: dumper + excavator */}
          <path d="M40 104 V60 H150 L170 40 H250 V104 Z" fill="#6f7070" />
          <rect x="60" y="70" width="60" height="20" fill="#202222" />
          <circle cx="80" cy="104" r="14" fill="#202222" />
          <circle cx="220" cy="104" r="14" fill="#202222" />
          <path d="M330 104 V72 H420 V56 H450 V104 Z" fill="#6f7070" />
          <path d="M440 60 L500 14 L560 34 L548 44 L506 32 L458 70 Z" fill="#FAA819" />
          <path d="M548 44 L572 80 L540 82 L536 58 Z" fill="#FAA819" />
          <rect x="320" y="96" width="140" height="10" fill="#202222" />
        </svg>
        <div className="hazard-stripe absolute bottom-0 left-0 h-2 w-full" aria-hidden />
      </div>
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-6 lg:hidden">
            <Image src="/brand/event-logo.png" alt="5th Odisha Mining & Infrastructure International Expo 2027" width={1200} height={430} className="h-auto w-64" priority />
          </div>
          <h1 className="font-display text-3xl uppercase">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-steel">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
          <div className="mt-10 flex items-center gap-3 border-t border-line pt-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-steel">Organizer</span>
            <Image src="/brand/organizer-logo.png" alt="Futurex Trade Fair & Events Pvt Ltd" width={1500} height={500} className="h-8 w-auto" />
          </div>
        </div>
      </div>
    </div>
  );
}
