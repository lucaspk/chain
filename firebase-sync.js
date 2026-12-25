export async function requestBackgroundSync() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    if ("sync" in registration) {
      await registration.sync.register("chain-firebase-sync");
    }
  } catch (error) {
    console.info("A sincronização em background ficará aguardando suporte do navegador.", error);
  }
}

export async function syncPendingChanges() {
  throw new Error("Sincronização Firebase ainda não implementada.");
}
