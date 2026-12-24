"use client";

import { useActionState } from "react";
import {
  deleteMyAccount,
  type DeleteAccountState,
} from "@/app/account/actions";

const IDLE: DeleteAccountState = { error: null };

/** Asks for a typed word, so that one stray tap cannot delete an account. */
export function DeleteAccountForm() {
  const [state, submit, busy] = useActionState(deleteMyAccount, IDLE);

  return (
    <form action={submit} className="mt-5">
      <label className="block">
        <span className="mb-1.5 block text-sm text-ink-soft">
          Type <strong className="font-medium text-ink">delete</strong> to
          confirm
        </span>
        <input
          name="confirmation"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "delete-account-error" : undefined}
          className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-ink outline-none transition-all duration-200 hover:border-ink-faint/50 focus:border-leaf focus:bg-card focus:ring-2 focus:ring-leaf/15"
        />
      </label>

      {state.error ? (
        <p
          id="delete-account-error"
          role="alert"
          className="mt-4 rounded-xl border border-ochre/40 bg-ochre/5 p-3 text-sm text-ink"
        >
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy}
        className="mt-5 w-full rounded-full bg-ink px-6 py-3 text-sm font-medium text-white transition-colors duration-200 hover:bg-ink-soft disabled:opacity-70"
      >
        {busy ? <>Deleting&hellip;</> : "Delete my account"}
      </button>
    </form>
  );
}
