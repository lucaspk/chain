export { initializeApp } from 'firebase/app';
export { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
export { getFirestore, collection, doc, query, where, getDocs, setDoc, deleteDoc, writeBatch, serverTimestamp } from 'firebase/firestore/lite';
