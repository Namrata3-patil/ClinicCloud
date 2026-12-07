// Import the functions you need

const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
  measurementId: ""
};

// Initialize Firebase
if (typeof firebase === 'undefined') {
  console.error('Firebase SDK not loaded. Include firebase-app-compat.js before firebase-config.js');
} else {
  // Initialize only once
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
    console.log('✅ Firebase initialized');
  }

  window.auth = firebase.auth();
  window.db = firebase.firestore();
}
