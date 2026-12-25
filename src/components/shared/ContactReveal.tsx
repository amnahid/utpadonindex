"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock, Unlock, Phone, Mail, MessageCircle, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ModalDialog } from "@/components/ui/ModalDialog";
import type { MaskedFactoryContact } from "@/types/domain";
import { VENDOR_SPAM_CAP_30D } from "@/lib/billing/credits";

export function ContactReveal({
  factoryCode,
  factoryName,
  contact,
  trackLabel,
  onUnlocked,
}: {
  factoryCode: string;
  factoryName: string;
  contact: MaskedFactoryContact;
  trackLabel: string;
  onUnlocked?: (updated: MaskedFactoryContact, newBalance?: number) => void;
}) {
  const router = useRouter();
  const [current, setCurrent] = React.useState(contact);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setCurrent(contact);
  }, [contact]);

  async function handleUnlock() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/contacts/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: current.id }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        new_balance?: number;
        contact?: MaskedFactoryContact;
      };
      if (!res.ok || !json.ok || !json.contact) {
        setError(json.message || "Could not unlock contact.");
        return;
      }
      setCurrent(json.contact);
      setConfirmOpen(false);
      onUnlocked?.(json.contact, json.new_balance);
      router.refresh();
    } catch {
      setError("Network error while unlocking contact. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const cleanWa = current.phone_display.replace(/[^\d]/g, "");

  return (
    <div className="rounded-xl border border-[#dde5e1] bg-[#f9fbfa] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {trackLabel}
        </span>
        {current.is_unlocked ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Unlocked
          </span>
        ) : current.in_cooldown ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            Cooldown ({current.unlock_count_30d}/{VENDOR_SPAM_CAP_30D})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {current.purpose === "procurement_vendor"
              ? `${current.unlock_count_30d}/${VENDOR_SPAM_CAP_30D} unlocks (30d)`
              : "Direct verified line"}
          </span>
        )}
      </div>

      <div className="text-sm font-bold text-slate-900">{current.full_name}</div>
      {current.designation && current.is_unlocked && (
        <div className="text-xs text-slate-600">{current.designation}</div>
      )}

      <div className="mt-2.5 flex flex-col gap-1.5 text-xs font-mono text-slate-700">
        <div className="flex items-center gap-2">
          <Phone className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{current.phone_display}</span>
        </div>
        {current.email_display && (
          <div className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="truncate">{current.email_display}</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {current.is_unlocked ? (
          <>
            <a
              href={`tel:${current.phone_display}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call
            </a>
            {current.is_whatsapp_active && (
              <a
                href={`https://wa.me/${cleanWa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                WhatsApp
              </a>
            )}
          </>
        ) : current.in_cooldown ? (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
            Anti-spam protection active: this procurement manager reached {VENDOR_SPAM_CAP_30D}{" "}
            vendor unlocks in the last 30 days.
          </div>
        ) : (
          <Button size="sm" onClick={() => setConfirmOpen(true)} className="w-full sm:w-auto">
            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
            Unlock Direct Contact (1 Credit)
          </Button>
        )}
      </div>

      <ModalDialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setError(null);
        }}
        title="Unlock Verified Factory Contact"
        description={`${factoryCode} • ${factoryName}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Unlocking reveals the verified{" "}
            <strong className="font-semibold text-slate-900">{trackLabel.toLowerCase()}</strong>{" "}
            direct phone, WhatsApp number, and email address. Once unlocked, re-viewing or exporting
            this contact costs <strong>0 credits</strong>.
          </p>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
            Atomic credit check: exactly <strong>1 credit</strong> will be deducted only if your
            unlock succeeds and passes anti-spam isolation rules.
          </div>
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUnlock} disabled={loading} autoFocus>
              {loading ? "Unlocking..." : "Confirm Unlock (1 Credit)"}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
