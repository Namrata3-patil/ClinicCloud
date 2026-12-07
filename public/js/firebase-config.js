// Import the functions you need

const firebaseConfig = {
  apiKey: "AIzaSyCnJ_UMtnvsLb2M1_ePaJ9tmw0SOWMuWhs",
  authDomain: "cliniccloud-afca1.firebaseapp.com",
  projectId: "cliniccloud-afca1",
  storageBucket: "cliniccloud-afca1.appspot.com",
  messagingSenderId: "688608332715",
  appId: "1:688608332715:web:a9b69e8725a0b61656e0ee",
  measurementId: "G-LBXKN5JMV0"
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
