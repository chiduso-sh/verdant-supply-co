"use server";

import { auth, signOut } from "@/auth";
import { deleteAccount } from "@/lib/server/account";

export type DeleteAccountState = { error: string | null };

/**
 * Deletes the signed-in person's account.
 *
 * Whose account it is comes from the session and never from the form, so there
 * is no id to tamper with. The typed word is checked here as well as asked for
 * on the page, because the action can be called without the page.
 */
export async function deleteMyAccount(
  _previous: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "You need to be signed in to delete your account." };
  }

  const typed = String(formData.get("confirmation") ?? "");
  if (typed.trim().toLowerCase() !== "delete") {
    return { error: "Type delete in the box to confirm." };
  }

  try {
    await deleteAccount(session.user.id);
  } catch (error) {
    console.error("[account] deletion failed:", error);
    return { error: "We could not delete your account. Please try again." };
  }

  // The session row went with the user, so this only clears the cookie. It
  // redirects by throwing, which is why it is outside the try.
  await signOut({ redirectTo: "/account/deleted" });
  return { error: null };
}
