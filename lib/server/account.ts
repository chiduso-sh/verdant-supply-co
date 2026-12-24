/**
 * Deleting an account and everything held about the person.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { orders, users } from "@/lib/db/schema";

/**
 * Deletes the user and every row that belongs to them, or nothing at all.
 *
 * Orders go first and by name. Their foreign key is `restrict`, so that no
 * other code path can lose an order by deleting a user. Everything else
 * (Google account, sessions, cart, linked devices, pairings) has a cascading
 * key and goes with the user row; order items go with their orders.
 *
 * One batch is one transaction. If an order is placed between the two
 * statements, the second is refused and both are rolled back.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await db.batch([
    db.delete(orders).where(eq(orders.userId, userId)),
    db.delete(users).where(eq(users.id, userId)),
  ]);
}
