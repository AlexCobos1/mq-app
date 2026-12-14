/* ==================================================================
   conexion.js — Conexión Cloud Firestore para MQ_APP
   ================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyBfZKARECIQO4mOTnb5HlEpcelYmTubtls",
  authDomain: "mq-app-acb32.firebaseapp.com",
  projectId: "mq-app-acb32",
  storageBucket: "mq-app-acb32.firebasestorage.app",
  messagingSenderId: "808284502559",
  appId: "1:808284502559:web:3c6fa1d593c3117d7b332a"
};

firebase.initializeApp(firebaseConfig);
window.db = firebase.firestore();
window.db.settings({ experimentalForceLongPolling: true });
