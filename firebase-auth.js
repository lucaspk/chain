import { getFirebaseConfig } from "./firebase-config.js";

export const ALLOWED_EMAIL = "lucassdyas9@gmail.com";

export function isAllowedUser(user) {
  return Boolean(user && user.email === ALLOWED_EMAIL && user.emailVerified === true
    && user.providerData?.some((provider) => provider.providerId === "google.com"));
}

export function createAuthService(loadSdk = () => import("./vendor/firebase-auth.js")) {
  let initialization;
  let rejectionMessage = "";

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
    async observeSession(onChange, onError) {
      const { sdk, auth } = await initialize();
      return sdk.onAuthStateChanged(auth, async (user) => {
        try {
          if (user && !isAllowedUser(user)) {
            rejectionMessage = accessDenied().message;
            await onChange(null, rejectionMessage);
            await sdk.signOut(auth);
            return;
          }
          await onChange(user, user ? "" : rejectionMessage);
        } catch (error) {
          onError(error);
        }
      }, onError);
    },
    async signInWithGoogle() {
      const { sdk, auth } = await initialize();
      rejectionMessage = "";
      const provider = new sdk.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account", login_hint: ALLOWED_EMAIL });
      const { user } = await sdk.signInWithPopup(auth, provider);
      if (!isAllowedUser(user)) {
        const error = accessDenied();
        rejectionMessage = error.message;
        try { await sdk.signOut(auth); } finally { throw error; }
      }
      return user;
    },
    async signOutAccount() {
      const { sdk, auth } = await initialize();
      rejectionMessage = "";
      await sdk.signOut(auth);
    },
  };
}

const service = createAuthService();
export const { observeSession, signInWithGoogle, signOutAccount } = service;
