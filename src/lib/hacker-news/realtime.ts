import "server-only";
import { deleteApp, initializeApp } from "firebase/app";
import { forceWebSockets, get, getDatabase, goOffline, ref } from "firebase/database";
import { parseOfficialItem, toOfficialPost, type OfficialItem } from "./codec";
import { loadDescendants } from "./tree";

// These reads share a single connection. Never share an open socket between Worker requests.
forceWebSockets();
const IN_FLIGHT = 30;
const TIMEOUT_MS = 5_000;

export async function getRealtimePost(root: OfficialItem, maxReads: number) {
  const app = initializeApp(
    { databaseURL: "https://hacker-news.firebaseio.com" },
    crypto.randomUUID(),
  );
  try {
    const db = getDatabase(app);
    const deadline = Promise.withResolvers<never>();
    const timer = setTimeout(
      () => deadline.reject(new Error("Firebase discussion timed out")),
      TIMEOUT_MS,
    );
    let reads = 0;
    let closed = false;
    try {
      const items = await Promise.race([
        deadline.promise,
        loadDescendants(
          root,
          async (id) => {
            if (closed || ++reads > maxReads)
              throw new Error("Firebase discussion read limit reached");
            const snapshot = await get(ref(db, `v0/item/${id}`));
            return parseOfficialItem(snapshot.val());
          },
          IN_FLIGHT,
        ),
      ]);
      return toOfficialPost(root, items, Math.floor(Date.now() / 1_000));
    } finally {
      closed = true;
      clearTimeout(timer);
      goOffline(db);
    }
  } finally {
    await deleteApp(app);
  }
}
