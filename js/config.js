// ===== Beállítások =====

// A Firebase-konzolból: Projekt beállításai → Általános → Saját alkalmazások → Webalkalmazás → SDK-beállítás (Config).
// Csak az értékeket kell ide másolni – a konzol kódrészletének import- és initializeApp-sorait NEM.
// Amíg az apiKey üres, az app DEMÓ módban fut: az adatok csak az adott böngészőben tárolódnak.
export const firebaseConfig = {
  apiKey: 'AIzaSyA5B2gP7hKgJjI8R9vbz1qV3OrSS9J00uk',
  authDomain: 'hoszipka.firebaseapp.com',
  projectId: 'hoszipka',
  storageBucket: 'hoszipka.firebasestorage.app',
  messagingSenderId: '776062715020',
  appId: '1:776062715020:web:4a439b8eb39350a89ce7a9',
};

export const SETTINGS = {
  place: 'Bánd',
  lat: 47.124,
  lon: 17.783,
  timezone: 'Europe/Budapest',
  defaultPrice: 23.52, // Ft/kWh – amíg nincs ár rögzítve a Beállításokban
  readTime: '20:00',   // a számlálók (Be/Ki, üzemóra, patron) szokásos leolvasási ideje
};

export const FIREBASE_VERSION = '13.4.0';
