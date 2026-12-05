// ===== Beállítások =====

// A Firebase-konzolból: Projekt beállításai → Általános → Saját alkalmazások → Webalkalmazás → SDK-beállítás (Config).
// Amíg az apiKey üres, az app DEMÓ módban fut: az adatok csak az adott böngészőben tárolódnak.
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyA5B2gP7hKgJjI8R9vbz1qV3OrSS9J00uk",
  authDomain: "hoszipka.firebaseapp.com",
  projectId: "hoszipka",
  storageBucket: "hoszipka.firebasestorage.app",
  messagingSenderId: "776062715020",
  appId: "1:776062715020:web:4a439b8eb39350a89ce7a9"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

export const SETTINGS = {
  place: 'Bánd',
  lat: 47.124,
  lon: 17.783,
  timezone: 'Europe/Budapest',
  defaultPrice: 23.52, // Ft/kWh – amíg nincs ár rögzítve a Beállításokban
};

export const FIREBASE_VERSION = '13.4.0';
