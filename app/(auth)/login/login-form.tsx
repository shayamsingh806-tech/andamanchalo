"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { LoaderCircleIcon, MailIcon } from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { sendOtp, verifyOtp, type OtpState } from "@/lib/auth/actions";
import { routes } from "@/lib/routes";
import { getBrowserSupabase } from "@/lib/supabase/browser";

const RESEND_SECONDS = 60; // matches auth.email.max_frequency in supabase/config.jsonc

type Props = { next: string; googleEnabled: boolean; initialError?: string };

export function LoginForm({ next, googleEnabled, initialError }: Props) {
  const [sendState, sendAction, sending] = useActionState<OtpState, FormData>(
    sendOtp,
    initialError ? { status: "error", message: initialError } : { status: "idle" },
  );
  const [verifyState, verifyAction, verifying] = useActionState<OtpState, FormData>(verifyOtp, { status: "idle" });
  // Lets "Use a different email" go back to step 1 without a page reload.
  const [editingEmail, setEditingEmail] = useState(false);
  const [lastSendState, setLastSendState] = useState(sendState);
  if (sendState !== lastSendState) {
    setLastSendState(sendState);
    setEditingEmail(false);
  }

  const codeSent = sendState.status === "code-sent" && !editingEmail;
  const email = sendState.status === "code-sent" || sendState.status === "error" ? (sendState.email ?? "") : "";

  return (
    <div className="space-y-6">
      {codeSent ? (
        <CodeStep
          key={sendState.status === "code-sent" ? sendState.email : ""}
          email={email}
          next={next}
          verifyAction={verifyAction}
          verifying={verifying}
          error={verifyState.status === "error" ? verifyState.message : undefined}
          sendAction={sendAction}
          sending={sending}
          onChangeEmail={() => setEditingEmail(true)}
        />
      ) : (
        <form action={sendAction} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-sm font-medium text-ink">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              maxLength={254}
              defaultValue={email}
              aria-invalid={sendState.status === "error" || undefined}
              aria-describedby={sendState.status === "error" ? "email-error" : undefined}
              className="h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-ink focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none aria-invalid:border-destructive"
            />
          </div>
          {sendState.status === "error" && <FormError id="email-error" message={sendState.message} />}
          <SubmitButton pending={sending} label="Email me a sign-in code" icon={<MailIcon className="size-4" aria-hidden="true" />} />
        </form>
      )}

      {googleEnabled && !codeSent && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <GoogleButton next={next} />
        </>
      )}

      <p className="text-xs text-muted-foreground">
        By continuing you agree to our{" "}
        <Link href={routes.terms} className="underline hover:text-ink">
          Terms
        </Link>{" "}
        and{" "}
        <Link href={routes.privacy} className="underline hover:text-ink">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}

function CodeStep(props: {
  email: string;
  next: string;
  verifyAction: (formData: FormData) => void;
  verifying: boolean;
  error?: string;
  sendAction: (formData: FormData) => void;
  sending: boolean;
  onChangeEmail: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  return (
    <div className="space-y-5">
      <p role="status" className="rounded-lg bg-lagoon-50 p-4 text-sm text-ink">
        We&apos;ve emailed a 6-digit code to <strong className="break-all">{props.email}</strong>. It expires in 10
        minutes. Check your spam folder if you can&apos;t see it.
      </p>

      <form ref={formRef} action={props.verifyAction} className="space-y-4">
        <input type="hidden" name="email" value={props.email} />
        <input type="hidden" name="next" value={props.next} />
        <div className="space-y-1.5">
          <label htmlFor="code" className="text-sm font-medium text-ink">
            Sign-in code
          </label>
          <InputOTP
            id="code"
            name="code"
            maxLength={6}
            pattern="^[0-9]+$"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={setCode}
            onComplete={() => formRef.current?.requestSubmit()}
            aria-invalid={props.error ? true : undefined}
            aria-describedby={props.error ? "code-error" : undefined}
          >
            <InputOTPGroup className="gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <InputOTPSlot key={i} index={i} className="size-11 rounded-lg border text-lg first:rounded-lg last:rounded-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
        {props.error && <FormError id="code-error" message={props.error} />}
        <SubmitButton pending={props.verifying} label="Sign in" disabled={code.length !== 6} />
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <button type="button" onClick={props.onChangeEmail} className="font-medium text-lagoon-700 hover:underline">
          Use a different email
        </button>
        <form
          action={(fd) => {
            setSecondsLeft(RESEND_SECONDS);
            props.sendAction(fd);
          }}
        >
          <input type="hidden" name="email" value={props.email} />
          <button
            type="submit"
            disabled={secondsLeft > 0 || props.sending}
            className="font-medium text-lagoon-700 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          >
            {secondsLeft > 0 ? `Resend code in ${secondsLeft}s` : "Resend code"}
          </button>
        </form>
      </div>
    </div>
  );
}

function GoogleButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function signIn() {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    setPending(true);
    setError(undefined);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    // On success the browser navigates away; we only get here on failure.
    if (error) {
      setPending(false);
      setError("Google sign-in isn't available right now. Please use your email instead.");
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={signIn}
        disabled={pending}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white font-semibold text-ink hover:bg-muted disabled:opacity-60"
      >
        {pending ? <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" /> : <GoogleMark />}
        Continue with Google
      </button>
      {error && <FormError message={error} />}
    </div>
  );
}

function SubmitButton({ pending, label, icon, disabled }: { pending: boolean; label: string; icon?: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-lagoon-700 disabled:opacity-60"
    >
      {pending ? <LoaderCircleIcon className="size-4 animate-spin" aria-hidden="true" /> : icon}
      {label}
    </button>
  );
}

function FormError({ id, message }: { id?: string; message: string }) {
  return (
    <p id={id} role="alert" className="text-sm font-medium text-destructive">
      {message}
    </p>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.7-4.9H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.4a7.2 7.2 0 0 1 0-4.7V6.6H1.3a12 12 0 0 0 0 10.8l4-3Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
    </svg>
  );
}
