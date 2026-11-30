"use client";

import { useActionState } from "react";
import { requestDmHire } from "@/app/hire-a-dm/actions";

export function HireDmRequestForm({ dmId }: { dmId: string }) {
  const [state, formAction, pending] = useActionState(requestDmHire, { success: false, message: "" });

  return (
    <form action={formAction} className="form-stack">
      <input type="hidden" name="dmId" value={dmId} />
      <label>
        Discord handle
        <input name="discordHandle" type="text" required maxLength={100} autoComplete="off" disabled={state.success} />
      </label>
      <button type="submit" disabled={pending || state.success}>
        {pending ? "Sending…" : "Notify DM"}
      </button>
      {state.message ? <p role={state.success ? "status" : "alert"} style={{ margin: 0 }}>{state.message}</p> : null}
    </form>
  );
}
