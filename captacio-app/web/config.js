// ─────────────────────────────────────────────────────────────
// CONFIGURACIÓ · Captació TTJ
// 1) Enganxa aquí la configuració web del projecte Firebase
//    (Consola Firebase → Configuració del projecte → Les teves apps → SDK).
// 2) Si l'apiKey comença per "PEGA", l'app funciona en MODE DEMO
//    (dades només en aquest navegador, sense compartir).
// ─────────────────────────────────────────────────────────────
export const firebaseConfig = {
  apiKey: "AIzaSyBvKYZfFFYhuu2MSjexoxCs6iH-gNxqN58",
  authDomain: "captacio-ttj.netlify.app",
  projectId: "ttj-captacio",
  storageBucket: "ttj-captacio.firebasestorage.app",
  messagingSenderId: "752310206680",
  appId: "1:752310206680:web:866ef371c50d32d2fe97ad"
};

// Qui pot entrar es decideix a firestore.rules (no es publica a la web).
// Els noms de l'equip es carreguen de la base de dades (document config/equip), que s'omple en importar les dades.
