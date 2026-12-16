"use client";

import type { ReactNode } from "react";
import { Clock, ExternalLink, FlaskConical, Lock } from "lucide-react";

// VeilX is a third-party app, so this tab is a link-out card, not an embedded
// tool: it describes the app, says plainly what to check first, and sends the
// reader to VeilX. Nothing is fetched or framed, so no proxy route or content
// security policy change is needed.
const VEILX_URL = "https://veilxapp.onrender.com/";
const VEILX_REPO = "https://github.com/Expat-Q/VeilX";
const VEILX_X = "https://x.com/VeilXapp";

type Tone = "warn" | "info";

const TONE_CLASS: Record<Tone, string> = {
  warn: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  info: "bg-[#F4B728]/10 text-[#F4B728]",
};

export default function VeilX() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#F4B728]/5 border border-[#F4B728]/10 px-4 py-3 text-sm leading-relaxed text-zinc-500 dark:text-[#7a8a9e]">
        VeilX is an early-stage, open-source (MIT) Zcash app, submitted to the zkSNARKs Zechathon. It lets you tip an X handle, request ZEC from one, and share payment links. It is a third-party project.
      </div>

      <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-[#243040] bg-zinc-50 dark:bg-[#0f1720] px-4 py-5 sm:px-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F4B728]">What you can do</div>
        <ul className="space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-[#c5d0dc] list-disc pl-5 marker:text-[#F4B728]">
          <li>
            Tip an X handle. The tip waits in escrow until the recipient signs in with X and claims it; VeilX&apos;s demo shows a 30-day window.
          </li>
          <li>Request ZEC from an X handle, or share a payment link (a ZIP-321 URI and QR code).</li>
        </ul>
      </div>

      <div className="space-y-4 rounded-xl border border-zinc-200 dark:border-[#243040] bg-zinc-50 dark:bg-[#0f1720] px-4 py-5 sm:px-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F4B728]">Before you use it</div>
        <ul className="space-y-3.5 text-sm text-zinc-700 dark:text-[#c5d0dc]">
          <Line tone="warn" icon={<FlaskConical className="h-3.5 w-3.5" />}>
            VeilX is a third-party project. ZecHub did not build, audit or endorse it.
          </Line>
          <Line tone="warn" icon={<Lock className="h-3.5 w-3.5" />}>
            While a tip is in escrow, VeilX&apos;s README says its server knows the target X ID, the transaction hashes and the ephemeral escrow keys.
          </Line>
          <Line tone="warn" icon={<Clock className="h-3.5 w-3.5" />}>
            ZecHub&apos;s Ecosystem Digest of 6 December 2026 describes the escrow step as public, and VeilX says its shielded payout infrastructure is still in development. Do not assume the whole flow is shielded.
          </Line>
          <Line tone="info" icon={<FlaskConical className="h-3.5 w-3.5" />}>
            Sign-in uses X. Start with a small amount, and wait for it to arrive before sending more.
          </Line>
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <a
          href={VEILX_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F4B728] px-4 py-2 font-semibold text-zinc-900 hover:brightness-95"
        >
          Open VeilX <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
        <a href={VEILX_REPO} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#F4B728] hover:underline">
          Source code <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
        <a href={VEILX_X} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-[#F4B728] dark:text-[#7a8a9e]">
          @VeilXapp on X <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
      </div>

      <p className="text-xs text-zinc-400 dark:text-[#5a6a7e]">
        Information comes from VeilX&apos;s own site and repository. Check it yourself before sending ZEC.
      </p>
    </div>
  );
}

function Line({ tone, icon, children }: { tone: Tone; icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md ${TONE_CLASS[tone]}`}>
        {icon}
      </span>
      <span className="leading-relaxed">{children}</span>
    </li>
  );
}
