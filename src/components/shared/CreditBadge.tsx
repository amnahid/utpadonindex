import Link from "next/link";
import { ShieldCheck, Coins } from "lucide-react";

export function BrandLogo({ href = "/", subtitle }: { href?: string; subtitle?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group shrink-0">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-900 text-emerald-300 shadow-sm ring-1 ring-emerald-700/40 group-hover:bg-emerald-800 transition-colors">
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-base font-extrabold tracking-tight text-slate-900">
          Utpadon<span className="text-emerald-700">Index</span>
        </span>
        {subtitle && (
          <span className="text-[11px] font-medium text-slate-500 tracking-wide uppercase">
            {subtitle}
          </span>
        )}
      </span>
    </Link>
  );
}

export function CreditBadge({ balance, href }: { balance: number; href?: string }) {
  const inner = (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors">
      <Coins className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
      <span className="tabular-nums">{balance}</span>
      <span className="font-medium text-emerald-700">credits</span>
    </span>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}
