const firebaseConfig = Object.freeze({
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_FIREBASE_PROJECT.firebaseapp.com",
  projectId: "YOUR_FIREBASE_PROJECT_ID",
  appId: "YOUR_FIREBASE_APP_ID",
});

export function getFirebaseConfig() {
  if (Object.values(firebaseConfig).some((value) => value.startsWith("YOUR_"))) return null;
  return firebaseConfig;
}
