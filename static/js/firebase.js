import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDON4QTj-IchXpTFg9xyw7K0fu4kC-JoVo",
  authDomain: "bhashasetu-t12.firebaseapp.com",
  projectId: "bhashasetu-t12",
  storageBucket: "bhashasetu-t12.firebasestorage.app",
  messagingSenderId: "15180038492",
  appId: "1:15180038492:web:129556c4557b033bb58199",
  measurementId: "G-HGMBGNG81B"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
// The backend cookie is the session, so Firebase keeps nothing in the browser.
export const ready = setPersistence(auth, inMemoryPersistence);

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut,
  updateProfile
};
