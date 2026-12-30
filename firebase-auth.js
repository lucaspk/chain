import { getFirebaseConfig } from "./firebase-config.js";

export const ALLOWED_EMAIL = "lucassdyas9@gmail.com";

export function isAllowedUser(user) {
  return Boolean(user && user.email === ALLOWED_EMAIL && user.emailVerified === true
    && user.providerData?.some((provider) => provider.providerId === "google.com"));
}

export function createAuthService(loadSdk = () => import("./vendor/firebase-auth.js"), storage) {
  let initialization;
  let rejectionMessage = "";
  let signedOut = false;
  const sessionKey = "chain-last-session";

  function localStorage() {
    return storage ?? globalThis.localStorage;
  }

  function clearCachedSession() {
    try { localStorage()?.removeItem(sessionKey); } catch { /* Storage is optional. */ }
  }

  function readCachedSession() {
    try {
      const session = JSON.parse(localStorage()?.getItem(sessionKey) || "null");
      return session?.version === 1 && session.email === ALLOWED_EMAIL
        && typeof session.uid === "string" && session.uid.length > 0 ? session : null;
    } catch { return null; }
  }

  function rememberSession(user) {
    try {
      localStorage()?.setItem(sessionKey, JSON.stringify({ version: 1, uid: user.uid, email: user.email }));
    } catch { /* Firebase still owns the real session when this hint cannot be saved. */ }
  }

  function initialize() {
    initialization ??= (async () => {
      const sdk = await loadSdk();
      const config = getFirebaseConfig();
      if (!config) throw new Error("Configuração do Firebase indisponível.");
      const auth = sdk.getAuth(sdk.initializeApp(config));
      auth.languageCode = "pt-BR";
      return { sdk, auth };
    })().catch((error) => {
      initialization = null;
      throw error;
    });
    return initialization;
  }

  function accessDenied() {
    const error = new Error("Conta não autorizada. Entre com a conta Google permitida.");
    error.code = "auth/unauthorized-email";
    return error;
  }

  return {
    readCachedSession,
    clearCachedSession,
    async observeSession(onChange, onError) {
      const { sdk, auth } = await initialize();
      return sdk.onAuthStateChanged(auth, async (user) => {
        try {
          if (signedOut) {
            clearCachedSession();
            await onChange(null);
            return;
          }
          if (user && !isAllowedUser(user)) {
            clearCachedSession();
            rejectionMessage = accessDenied().message;
            await onChange(null, rejectionMessage);
            await sdk.signOut(auth);
            return;
          }
          if (user) rememberSession(user);
          else clearCachedSession();
          await onChange(user, user ? "" : rejectionMessage);
        } catch (error) {
          onError(error);
        }
      }, onError);
    },
    async signInWithGoogle() {
      signedOut = false;
      const { sdk, auth } = await initialize();
      rejectionMessage = "";
      const provider = new sdk.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account", login_hint: ALLOWED_EMAIL });
      const { user } = await sdk.signInWithPopup(auth, provider);
      if (!isAllowedUser(user)) {
        clearCachedSession();
        const error = accessDenied();
        rejectionMessage = error.message;
        try { await sdk.signOut(auth); } finally { throw error; }
      }
      return user;
    },
    async signOutAccount() {
      signedOut = true;
      clearCachedSession();
      const { sdk, auth } = await initialize();
      rejectionMessage = "";
      await sdk.signOut(auth);
    },
  };
}

const service = createAuthService();
export const { observeSession, signInWithGoogle, signOutAccount, readCachedSession, clearCachedSession } = service;
