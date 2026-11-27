import type { ReactNode } from "react";
import Image from "next/image";
import { CalendarDays, MapPin, ShieldCheck } from "lucide-react";

interface AuthFrameProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

const EVENT_LOGO = "/brand/5th-Odisha-mining.png";
const ORGANIZER_LOGO = "/brand/organizer-logo.png";

const EVENT_NAME = "5th Odisha Mining & Infrastructure International Expo 2027";

export function AuthFrame({ title, subtitle, children }: AuthFrameProps) {
  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* LEFT PANEL */}
      <aside className="surface-dark relative hidden min-w-0 flex-col justify-between overflow-hidden bg-ink px-8 py-7 text-white lg:flex xl:px-12 2xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage:
              "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        {/* Event logo without white background box */}
        <div className="relative z-10">
          <Image
            src={EVENT_LOGO}
            alt={EVENT_NAME}
            width={1200}
            height={430}
            sizes="(min-width: 1536px) 340px, 300px"
            className="h-auto w-[300px] max-w-full object-contain 2xl:w-[340px]"
            priority
          />
        </div>

        <div className="relative z-10 w-full max-w-xl py-7 xl:py-10 [@media(max-height:800px)]:py-5">
          <div className="mb-4 h-[3px] w-10 bg-hazard" aria-hidden="true" />

          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-hazard xl:text-[11px]">
            Exhibitor Operations Portal
          </p>

          <h2 className="font-display mt-3 text-[clamp(2.3rem,3.3vw,3.8rem)] uppercase leading-[1.13] tracking-[0.015em]">
            Futurex Group
            <span className="mt-1.5 block text-[clamp(1.8rem,2.8vw,3.1rem)]">
              Exhibitor Connect
            </span>
          </h2>

          <div className="mt-6 space-y-3.5 border-y border-white/15 py-4 [@media(max-height:800px)]:mt-4">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-[3px] border border-white/15 bg-white/5">
                <CalendarDays
                  className="size-4 text-hazard"
                  aria-hidden="true"
                />
              </div>

              <div className="min-w-0">
                <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/50">
                  Exhibition Dates
                </p>
                <p className="mt-0.5 text-sm font-medium leading-snug">
                  7–10 January 2027
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-[3px] border border-white/15 bg-white/5">
                <MapPin className="size-4 text-hazard" aria-hidden="true" />
              </div>

              <div className="min-w-0">
                <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/50">
                  Exhibition Venue
                </p>
                <p className="mt-0.5 text-sm font-medium leading-snug">
                  Baramunda Ground, Bhubaneswar, Odisha
                </p>
              </div>
            </div>
          </div>

          <p className="mt-4 max-w-md text-xs leading-relaxed text-white/65">
            India&apos;s Premier Platform for Mining, Infrastructure, Heavy
            Equipment &amp; Industrial Innovations
          </p>
        </div>

        <div className="relative z-10">
          <svg
            viewBox="0 0 600 120"
            className="h-auto max-h-24 w-full max-w-md [@media(max-height:800px)]:max-h-16"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="0" y="104" width="600" height="16" fill="#3a3a3a" />
            <path d="M40 104 V60 H150 L170 40 H250 V104 Z" fill="#6f7070" />
            <rect x="60" y="70" width="60" height="20" fill="#202222" />
            <circle cx="80" cy="104" r="14" fill="#202222" />
            <circle cx="220" cy="104" r="14" fill="#202222" />
            <path d="M330 104 V72 H420 V56 H450 V104 Z" fill="#6f7070" />
            <path
              d="M440 60 L500 14 L560 34 L548 44 L506 32 L458 70 Z"
              fill="#FAA819"
            />
            <path d="M548 44 L572 80 L540 82 L536 58 Z" fill="#FAA819" />
            <rect x="320" y="96" width="140" height="10" fill="#202222" />
          </svg>
        </div>

        <div
          className="hazard-stripe absolute inset-x-0 bottom-0 h-1.5"
          aria-hidden="true"
        />
      </aside>

      {/* RIGHT PANEL */}
      <section className="relative flex min-w-0 flex-col justify-center bg-white">
        <div
          className="hazard-stripe absolute inset-x-0 top-0 h-1 lg:hidden"
          aria-hidden="true"
        />

        <div className="mx-auto w-full max-w-[460px] px-5 py-6 sm:px-8 lg:py-7 [@media(max-height:800px)]:py-4">
          {/* Mobile event logo without white background */}
          <div className="mb-4 flex justify-center border-b border-line pb-4 lg:hidden">
            <Image
              src={EVENT_LOGO}
              alt={EVENT_NAME}
              width={1200}
              height={430}
              sizes="240px"
              className="h-auto w-[240px] max-w-full object-contain"
              priority
            />
          </div>

          {/* Organizer branding */}
          <header className="mb-5 border-b border-line pb-4 text-center [@media(max-height:800px)]:mb-4 [@media(max-height:800px)]:pb-3">
            <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-steel">
              Organized By
            </p>

            <Image
              src={ORGANIZER_LOGO}
              alt="Futurex Group – Futurex Trade Fair & Events Pvt. Ltd."
              width={1500}
              height={500}
              sizes="(max-width: 640px) 170px, 190px"
              className="mx-auto h-auto w-[170px] max-w-full object-contain sm:w-[190px]"
              priority
            />

            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-2">
              Futurex Group
            </p>
          </header>

          <div className="mb-5 min-w-0 [@media(max-height:800px)]:mb-3">
            <div className="mb-3 h-[3px] w-8 bg-hazard" aria-hidden="true" />

            <h1 className="font-display break-words text-[27px] uppercase leading-[1.15] tracking-[0.015em] text-ink sm:text-[30px]">
              {title}
            </h1>

            {subtitle ? (
              <p className="mt-1.5 break-words text-xs leading-relaxed text-steel sm:text-sm">
                {subtitle}
              </p>
            ) : null}
          </div>

          <div className="min-w-0">{children}</div>

          <footer className="mt-5 border-t border-line pt-3 text-center [@media(max-height:800px)]:mt-3">
            <div className="flex items-center justify-center gap-1.5 text-steel">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-medium">
                Secure Exhibitor Portal
              </span>
            </div>

            <p className="mt-1 text-[10px] leading-relaxed text-steel">
              © 2027 Futurex Group. All rights reserved.
            </p>
          </footer>
        </div>
      </section>
    </main>
  );
}
