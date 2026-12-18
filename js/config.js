// Configuración de Firebase (Consola de Firebase → Configuración del proyecto → Tus apps → Web).
// Estos valores NO son secretos: Firebase los publica en todas las apps web.
// La seguridad la dan el inicio de sesión y las reglas de database.rules.json.
//
// Mientras `apiKey` esté vacío, la app funciona en MODO DEMO (datos guardados
// solo en este navegador), útil para probar sin configurar nada.
export const firebaseConfig = {
  apiKey: 'AIzaSyDraEPqQwg6lqj5JsYusozLzE39AwWkEFo',
  authDomain: 'pelota-scorebug.firebaseapp.com',
  databaseURL: 'https://pelota-scorebug-default-rtdb.firebaseio.com',
  projectId: 'pelota-scorebug',
  storageBucket: 'pelota-scorebug.firebasestorage.app',
  messagingSenderId: '536070381606',
  appId: '1:536070381606:web:256a8840fd49ab1133c6e7',
};

// Imagen por defecto para el logo del torneo (ruta relativa o https://)
export const DEFAULT_LOGO = 'images/LogoCBpelotarisNuevo.jpeg';
