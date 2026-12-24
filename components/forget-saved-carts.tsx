"use client";

import { useEffect } from "react";
import { CART_STORAGE_KEY } from "@/lib/cart";

/**
 * Removes the signed-in carts this browser has saved.
 *
 * Deleting an account empties the database, but CartProvider also keeps a copy
 * of a signed-in cart in localStorage, under a key ending in the user's id.
 * The id is gone by the time this runs, so it clears every such copy. That
 * costs another account on the same browser nothing: the copy is a cache, and
 * the server refills it. A guest's cart has no suffix and is left alone.
 */
export function ForgetSavedCarts() {
  useEffect(() => {
    try {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith(`${CART_STORAGE_KEY}:`)) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // Storage is blocked, so nothing was saved in the first place.
    }
  }, []);

  return null;
}
