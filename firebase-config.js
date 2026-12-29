const firebaseConfig = Object.freeze({
  apiKey: "AIzaSyDXNQ10KF4hvxpCirZS_RMkvmj7tfZj67A",
  authDomain: "chain-90b8d.firebaseapp.com",
  projectId: "chain-90b8d",
  storageBucket: "chain-90b8d.firebasestorage.app",
  messagingSenderId: "1018118347090",
  appId: "1:1018118347090:web:c067c359bb43a7c2d9828b",
  measurementId: "G-WYT8J9VQSV",
});

export function getFirebaseConfig() {
  if (Object.values(firebaseConfig).some((value) => value.startsWith("YOUR_"))) return null;
  return firebaseConfig;
}
