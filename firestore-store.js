import { getFirebaseConfig } from "./firebase-config.js";
import { isAllowedUser } from "./firebase-auth.js";

export async function createFirestoreStore(options = {}) {
  const sdk = options.sdk ?? await import("./vendor/firebase-auth.js");
  let db = options.db;
  let uid = options.uid;
  let checkAccess = () => {};
  if (!db) {
    const app = sdk.initializeApp(getFirebaseConfig());
    const auth = sdk.getAuth(app);
    checkAccess = () => {
      if (!isAllowedUser(auth.currentUser) || (uid && auth.currentUser.uid !== uid)) {
        throw new Error("É necessário entrar com a conta autorizada para sincronizar.");
      }
    };
    checkAccess();
    uid = auth.currentUser.uid;
    db = sdk.getFirestore(app);
  }
  if (!uid) throw new Error("Usuário indisponível para sincronização.");
  const habits = sdk.collection(db, "users", uid, "habits");
  const checkIns = sdk.collection(db, "users", uid, "checkIns");

  return {
    async applyOperation(operation) {
      checkAccess();
      const payload = operation.payload;
      if (operation.type === "habit.create" || operation.type === "habit.update") {
        const { id, ...data } = payload;
        await sdk.setDoc(sdk.doc(habits, id), { ...data, updatedAt: sdk.serverTimestamp() });
      } else if (operation.type === "checkIn.create" || operation.type === "checkIn.delete") {
        const { habitId, date } = payload;
        await sdk.setDoc(sdk.doc(checkIns, `${habitId}_${date}`), {
          habitId, date, completed: operation.type === "checkIn.create",
          createdAt: operation.createdAt, updatedAt: sdk.serverTimestamp(),
        });
      } else if (operation.type === "habit.delete") {
        const habit = sdk.doc(habits, payload.id);
        // Hide incomplete deletions and make interrupted cleanup safe to retry.
        await sdk.setDoc(habit, { deleted: true, updatedAt: sdk.serverTimestamp() }, { merge: true });
        const children = await sdk.getDocs(sdk.query(checkIns, sdk.where("habitId", "==", payload.id)));
        for (let offset = 0; offset < children.docs.length; offset += 400) {
          checkAccess();
          const batch = sdk.writeBatch(db);
          for (const child of children.docs.slice(offset, offset + 400)) batch.delete(child.ref);
          await batch.commit();
        }
        checkAccess();
        await sdk.deleteDoc(habit);
      } else {
        throw new Error(`Tipo de operação desconhecido: ${operation.type}`);
      }
    },
    async fetchState() {
      checkAccess();
      const [habitSnapshot, checkInSnapshot] = await Promise.all([
        sdk.getDocs(habits),
        sdk.getDocs(sdk.query(checkIns, sdk.where("completed", "==", true))),
      ]);
      const activeHabits = habitSnapshot.docs.filter((document) => document.data().deleted !== true).map((document) => {
        const { updatedAt, deleted, ...data } = document.data();
        return { ...data, id: document.id };
      });
      const ids = new Set(activeHabits.map((habit) => habit.id));
      return {
        habits: activeHabits,
        checkIns: checkInSnapshot.docs.map((document) => {
          const data = document.data();
          return { id: `${data.habitId}:${data.date}`, habitId: data.habitId, date: data.date, createdAt: data.createdAt };
        }).filter((item) => ids.has(item.habitId)),
      };
    },
  };
}
