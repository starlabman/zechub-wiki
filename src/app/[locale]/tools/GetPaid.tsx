"use client";

import { QRCodeSVG } from "qrcode.react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { detectZcashNetwork, type ZcashNetwork } from "./helper";
import {
  AMOUNT_PRESETS,
  MIN_AMOUNT_ZEC,
  NOTE_MAX_LENGTH,
  X_POST_LIMIT,
  addRecentHandle,
  buildShareText,
  buildXIntentUrl,
  canPostOnX,
  meetsMinimum,
  normalizeAmount,
  normalizeXHandle,
  parseStoredHandles,
  postLength,
  utf8Length,
} from "./helper/getPaid";
import { useWasm } from "./hooks/useWasm";
import WasmInitStatus from "./WasmInitStatus";
import {
  MAX_MEMO_BYTES,
  buildZip321Uri,
  isShieldedAddress,
  isTransparentAddress,
  validateZip321Payment,
} from "@/lib/zip321";

// Get Paid: build a payment request or an invoice link for your own address.
// Everything happens in the browser. The result is a zcash: payment link (ZIP-321)
// and a QR code, so the payer's wallet pays you directly. Nothing is sent to a
// server and nothing is stored, except the X handles you typed, which stay in
// this browser so you can pick them again.

type Mode = "request" | "invoice";

type AddressState =
  | { status: "idle" }
  | { status: "invalid"; error: string }
  | { status: "valid"; network: ZcashNetwork };

interface CreatedLink {
  mode: Mode;
  uri: string;
  amount: string;
  text: string;
  address: string;
  handle: string | null;
  network: ZcashNetwork;
  shielded: boolean;
  memoIncluded: boolean;
}

const RECENT_KEY = "zechub:get-paid:recent-handles";

const INPUT_CLASS =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#F4B728] focus:outline-none focus:ring-1 focus:ring-[#F4B728] dark:border-[#243040] dark:bg-[#0f1720] dark:text-[#e8edf3] dark:placeholder:text-[#5a6a7e]";
const LABEL_CLASS = "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-500 dark:text-[#7a8a9e]";
const HINT_CLASS = "mt-1.5 text-xs text-zinc-500 dark:text-[#7a8a9e]";
const ERROR_CLASS = "mt-1.5 text-xs text-red-600 dark:text-red-400";
const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F4B728] px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-[#243040] dark:text-[#c5d0dc] dark:hover:bg-[#162130]";

function shorten(value: string): string {
  return value.length > 28 ? `${value.slice(0, 14)}…${value.slice(-10)}` : value;
}

export default function GetPaid() {
  const { wasmError, wasmMmoduleRef, wasmReady } = useWasm();

  const [mode, setMode] = useState<Mode>("request");
  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [handleInput, setHandleInput] = useState("");
  const [includeMemo, setIncludeMemo] = useState(true);
  const [recents, setRecents] = useState<string[]>([]);
  const [created, setCreated] = useState<CreatedLink | null>(null);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const deferredAddress = useDeferredValue(address);

  /* Recent X handles live in this browser only. */
  useEffect(() => {
    try {
      setRecents(parseStoredHandles(window.localStorage.getItem(RECENT_KEY)));
    } catch {
      // Storage can be blocked (private mode, policies). The list just stays empty.
    }
  }, []);

  const saveRecents = useCallback((next: string[]) => {
    setRecents(next);
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Not saved: the list still works for this visit.
    }
  }, []);

  const addressState = useMemo<AddressState>(() => {
    const value = deferredAddress.trim();
    const mod = wasmMmoduleRef.current;
    if (!value || !wasmReady || !mod) return { status: "idle" };
    try {
      const isValid = mod.isZcashAddressValid ?? mod.is_valid_zcash_address;
      if (!isValid) return { status: "invalid", error: "The address validator is not available." };
      if (!isValid(value)) return { status: "invalid", error: "This is not a valid Zcash address." };
      return { status: "valid", network: detectZcashNetwork(value) };
    } catch (err) {
      return { status: "invalid", error: err instanceof Error ? err.message : "The address could not be checked." };
    }
  }, [deferredAddress, wasmReady, wasmMmoduleRef]);

  const text = (mode === "request" ? requestNote : invoiceTitle).trim();
  const normalizedAmount = normalizeAmount(amount);
  const amountOk = normalizedAmount !== null && meetsMinimum(normalizedAmount);
  const normalizedHandle = handleInput.trim() ? normalizeXHandle(handleInput) : null;
  const handleInvalid = handleInput.trim() !== "" && normalizedHandle === null;

  const trimmedAddress = address.trim();
  const addressValid = addressState.status === "valid" && deferredAddress === address;
  const shielded = addressValid && isShieldedAddress(trimmedAddress);
  const transparent = addressValid && isTransparentAddress(trimmedAddress);
  const memoFits = text !== "" && utf8Length(text) <= MAX_MEMO_BYTES;
  const memo = includeMemo && shielded && memoFits ? text : undefined;

  const zipCheck =
    addressValid && normalizedAmount !== null
      ? validateZip321Payment({
          address: trimmedAddress,
          amount: normalizedAmount,
          memo,
          message: text || undefined,
        })
      : null;

  const canCreate =
    addressValid &&
    amountOk &&
    !handleInvalid &&
    (mode === "invoice" ? text !== "" : true) &&
    zipCheck !== null &&
    zipCheck.valid;

  const flashCopied = useCallback((what: "link" | "message") => {
    setCopied(what);
    window.setTimeout(() => setCopied(null), 2000);
  }, []);

  const copy = useCallback(
    async (value: string, what: "link" | "message") => {
      try {
        await navigator.clipboard.writeText(value);
        flashCopied(what);
      } catch {
        setCreateError("Copying is blocked in this browser. Select the text and copy it by hand.");
      }
    },
    [flashCopied],
  );

  const handleCreate = useCallback(() => {
    if (!canCreate || normalizedAmount === null || addressState.status !== "valid") return;
    setCreateError(null);
    try {
      const uri = buildZip321Uri([
        {
          address: trimmedAddress,
          amount: normalizedAmount,
          message: text || undefined,
          memo,
        },
      ]);
      setCreated({
        mode,
        uri,
        amount: normalizedAmount,
        text,
        address: trimmedAddress,
        handle: mode === "request" ? normalizedHandle : null,
        network: addressState.network,
        shielded,
        memoIncluded: memo !== undefined,
      });
      if (mode === "request" && normalizedHandle) {
        saveRecents(addRecentHandle(recents, normalizedHandle));
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "The link could not be created.");
    }
  }, [
    addressState,
    canCreate,
    memo,
    mode,
    normalizedAmount,
    normalizedHandle,
    recents,
    saveRecents,
    shielded,
    text,
    trimmedAddress,
  ]);

  const handleDone = useCallback(() => {
    setCreated(null);
    setAmount("");
    setRequestNote("");
    setInvoiceTitle("");
    setHandleInput("");
    setCreateError(null);
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setCreated(null);
    setCreateError(null);
  };

  const shareText =
    created && created.mode === "request"
      ? buildShareText({ handle: created.handle, amount: created.amount, note: created.text, uri: created.uri })
      : "";

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#F4B728]/10 bg-[#F4B728]/5 px-4 py-3 text-sm leading-relaxed text-zinc-500 dark:text-[#7a8a9e]">
        Create a payment request or an invoice link for your own address. You get a <code className="font-mono text-[13px]">zcash:</code> link and a QR code that any Zcash wallet can open, so the payer pays you directly. Nothing is sent to a server.
      </div>

      <div
        role="tablist"
        aria-label="Get Paid"
        className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-[#243040] dark:bg-[#0f1720]"
      >
        {(
          [
            ["request", "Payment Request"],
            ["invoice", "PayLink Invoice"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`get-paid-tab-${id}`}
            aria-selected={mode === id}
            aria-controls="get-paid-panel"
            onClick={() => switchMode(id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              mode === id
                ? "bg-zinc-900 text-white dark:bg-[#e8edf3] dark:text-zinc-900"
                : "text-zinc-500 hover:text-zinc-800 dark:text-[#7a8a9e] dark:hover:text-[#e8edf3]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id="get-paid-panel"
        aria-labelledby={`get-paid-tab-${mode}`}
        className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-5 dark:border-[#243040] dark:bg-[#0f1720] sm:px-5"
      >
        {created ? (
          <CreatedView
            created={created}
            copied={copied}
            shareText={shareText}
            onCopy={copy}
            onEdit={() => setCreated(null)}
            onDone={handleDone}
          />
        ) : (
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              handleCreate();
            }}
          >
            {mode === "request" ? (
              <div>
                <label htmlFor="get-paid-handle" className={LABEL_CLASS}>
                  Who should pay? (optional)
                </label>
                <input
                  id="get-paid-handle"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={handleInput}
                  onChange={(event) => setHandleInput(event.target.value)}
                  placeholder="@zooko"
                  aria-invalid={handleInvalid}
                  className={INPUT_CLASS}
                />
                {handleInvalid ? (
                  <p className={ERROR_CLASS}>An X handle uses letters, numbers and underscores, up to 15 characters.</p>
                ) : (
                  <p className={HINT_CLASS}>
                    Used only to address the message you share on X. ZecHub does not contact X to check the account.
                  </p>
                )}
                {recents.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-500 dark:text-[#7a8a9e]">
                        Recent (saved in this browser only)
                      </span>
                      <button
                        type="button"
                        onClick={() => saveRecents([])}
                        className="text-xs font-medium text-zinc-500 hover:text-[#F4B728] dark:text-[#7a8a9e]"
                      >
                        Clear
                      </button>
                    </div>
                    <ul className="flex flex-wrap gap-2">
                      {recents.map((handle) => (
                        <li key={handle}>
                          <button
                            type="button"
                            onClick={() => setHandleInput(`@${handle}`)}
                            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-700 hover:border-[#F4B728] dark:border-[#243040] dark:bg-[#131c27] dark:text-[#c5d0dc]"
                          >
                            @{handle}
                            <span className="text-xs font-semibold text-[#F4B728]">Select</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="get-paid-title" className={LABEL_CLASS}>
                  Invoice title / description
                </label>
                <input
                  id="get-paid-title"
                  type="text"
                  maxLength={NOTE_MAX_LENGTH}
                  value={invoiceTitle}
                  onChange={(event) => setInvoiceTitle(event.target.value)}
                  placeholder="e.g. Website design commission"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label htmlFor="get-paid-amount" className={LABEL_CLASS}>
                Requested amount (min {MIN_AMOUNT_ZEC} ZEC)
              </label>
              <div className="relative">
                <input
                  id="get-paid-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.1"
                  aria-invalid={amount !== "" && !amountOk}
                  className={`${INPUT_CLASS} pr-14 font-mono text-base`}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-zinc-400 dark:text-[#5a6a7e]">
                  ZEC
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {AMOUNT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={normalizedAmount === preset}
                    onClick={() => setAmount(preset)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                      normalizedAmount === preset
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-[#e8edf3] dark:bg-[#e8edf3] dark:text-zinc-900"
                        : "border-zinc-200 bg-white text-zinc-700 hover:border-[#F4B728] dark:border-[#243040] dark:bg-[#131c27] dark:text-[#c5d0dc]"
                    }`}
                  >
                    {preset} ZEC
                  </button>
                ))}
              </div>
              {amount !== "" && !amountOk && (
                <p className={ERROR_CLASS}>Enter an amount of at least {MIN_AMOUNT_ZEC} ZEC, with up to 8 decimals.</p>
              )}
            </div>

            {mode === "request" && (
              <div>
                <label htmlFor="get-paid-note" className={LABEL_CLASS}>
                  Reason / note (optional)
                </label>
                <input
                  id="get-paid-note"
                  type="text"
                  maxLength={NOTE_MAX_LENGTH}
                  value={requestNote}
                  onChange={(event) => setRequestNote(event.target.value)}
                  placeholder="e.g. Invoice for frontend design commission"
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div>
              <label htmlFor="get-paid-address" className={LABEL_CLASS}>
                Your payout address
              </label>
              <textarea
                id="get-paid-address"
                rows={3}
                spellCheck={false}
                autoComplete="off"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="u1… (a shielded unified address from your own wallet)"
                aria-invalid={addressState.status === "invalid"}
                className={`${INPUT_CLASS} resize-none break-all font-mono text-[13px]`}
              />
              {addressState.status === "invalid" && <p className={ERROR_CLASS}>{addressState.error}</p>}
              {addressState.status === "valid" && (
                <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  Valid {addressState.network} address{shielded ? " (shielded)" : transparent ? " (transparent)" : ""}.
                </p>
              )}
              {addressState.status === "idle" && (
                <p className={HINT_CLASS}>Paste an address from your own wallet. Use a shielded address (u1…) for privacy.</p>
              )}
              {transparent && (
                <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
                  This is a transparent address: the amount and your address will be visible on the blockchain. A shielded address keeps them private.
                </p>
              )}
            </div>

            {shielded && text !== "" && (
              <label className="flex items-start gap-2.5 text-sm text-zinc-700 dark:text-[#c5d0dc]">
                <input
                  type="checkbox"
                  checked={includeMemo}
                  disabled={!memoFits}
                  onChange={(event) => setIncludeMemo(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#F4B728]"
                />
                <span>
                  Also add the {mode === "request" ? "note" : "title"} as an encrypted memo, so you can match the payment when it arrives.
                  {!memoFits && <span className="block text-xs text-red-600 dark:text-red-400">Too long for a memo.</span>}
                </span>
              </label>
            )}

            {createError && <p className={ERROR_CLASS}>{createError}</p>}

            <button type="submit" disabled={!canCreate} className={`${PRIMARY_BUTTON} w-full`}>
              {mode === "request" ? "Create request link" : "Create PayLink"}
            </button>
          </form>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <WasmInitStatus wasmReady={wasmReady} label="Address validator ready" />
        {wasmError && <span className="text-xs text-red-600 dark:text-red-400">{wasmError}</span>}
      </div>

      <p className="text-xs leading-relaxed text-zinc-400 dark:text-[#5a6a7e]">
        The link carries the address, amount and note, and the payer&apos;s wallet pays you directly. There is no escrow and no server, so ZecHub cannot see or track the payment, and a link cannot be cancelled once shared. Interface inspired by{" "}
        <a href="https://veilxapp.onrender.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline hover:text-[#F4B728]">
          VeilX <ExternalLink aria-hidden="true" className="h-3 w-3" />
        </a>
        .
      </p>
    </div>
  );
}

interface CreatedViewProps {
  created: CreatedLink;
  copied: "link" | "message" | null;
  shareText: string;
  onCopy: (value: string, what: "link" | "message") => void;
  onEdit: () => void;
  onDone: () => void;
}

function CreatedView({ created, copied, shareText, onCopy, onEdit, onDone }: CreatedViewProps) {
  const isRequest = created.mode === "request";
  const postable = shareText !== "" && canPostOnX(shareText);

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-semibold text-zinc-900 dark:text-[#e8edf3]">
          {isRequest ? "Request link ready" : "PayLink ready"}
        </h3>
        <p className="mt-1 text-sm text-zinc-500 dark:text-[#7a8a9e]">
          Share this link or QR code. Whoever opens it in a Zcash wallet pays you directly.
        </p>
      </div>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-zinc-500 dark:text-[#7a8a9e]">Amount</dt>
        <dd className="font-mono font-semibold text-zinc-900 dark:text-[#e8edf3]">{created.amount} ZEC</dd>
        {created.text !== "" && (
          <>
            <dt className="text-zinc-500 dark:text-[#7a8a9e]">{isRequest ? "Note" : "Title"}</dt>
            <dd className="text-zinc-800 dark:text-[#c5d0dc]">{created.text}</dd>
          </>
        )}
        {created.handle && (
          <>
            <dt className="text-zinc-500 dark:text-[#7a8a9e]">For</dt>
            <dd className="text-zinc-800 dark:text-[#c5d0dc]">@{created.handle}</dd>
          </>
        )}
        <dt className="text-zinc-500 dark:text-[#7a8a9e]">Pays to</dt>
        <dd className="font-mono text-zinc-800 dark:text-[#c5d0dc]">
          {shorten(created.address)} <span className="text-xs text-zinc-500 dark:text-[#7a8a9e]">({created.network}{created.shielded ? ", shielded" : ", transparent"})</span>
        </dd>
        {created.memoIncluded && (
          <>
            <dt className="text-zinc-500 dark:text-[#7a8a9e]">Memo</dt>
            <dd className="text-zinc-800 dark:text-[#c5d0dc]">Included, encrypted</dd>
          </>
        )}
      </dl>

      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-xl bg-white p-3">
          <QRCodeSVG value={created.uri} size={176} level="M" aria-label="QR code of the payment link" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-500 dark:text-[#7a8a9e]">Payment link</div>
          <code className="block max-h-28 overflow-auto break-all rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-[12px] leading-relaxed text-zinc-700 dark:border-[#243040] dark:bg-[#131c27] dark:text-[#c5d0dc]">
            {created.uri}
          </code>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onCopy(created.uri, "link")} className={PRIMARY_BUTTON}>
          {copied === "link" ? "✓ Copied" : "Copy link"}
        </button>
        <a href={created.uri} className={SECONDARY_BUTTON}>
          Open in wallet
        </a>
        {isRequest && postable && (
          <a href={buildXIntentUrl(shareText)} target="_blank" rel="noopener noreferrer" className={SECONDARY_BUTTON}>
            Share on X <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
          </a>
        )}
        {isRequest && !postable && shareText !== "" && (
          <button type="button" onClick={() => onCopy(shareText, "message")} className={SECONDARY_BUTTON}>
            {copied === "message" ? "✓ Message copied" : "Copy message for X"}
          </button>
        )}
      </div>

      {isRequest && !postable && shareText !== "" && (
        <p className="text-xs text-zinc-500 dark:text-[#7a8a9e]">
          The message is too long for one post ({postLength(shareText)} of about {X_POST_LIMIT} characters, because a zcash: link is not shortened). Copy it and send it by reply or direct message.
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-4 dark:border-[#243040]">
        <button type="button" onClick={onEdit} className={SECONDARY_BUTTON}>
          Edit
        </button>
        <button type="button" onClick={onDone} className={SECONDARY_BUTTON}>
          Done
        </button>
      </div>
    </div>
  );
}
