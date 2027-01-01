// Gemeinsamer Stand der Häkchen über Firebase Firestore.
// Datenmodell: thermen/{code}/besuche/{thermeId} -> { n2026: "JJJJ-MM-TT" | null, j2027: "JJJJ-MM-TT" | null }
//   n2026 = NÖ-Card-Saison ab 1. April 2026, j2027 = Kalenderjahr 2027
const SDK = "https://www.gstatic.com/firebasejs/10.14.1";

export async function verbinde({ code, config, aenderung, online, fehler }) {
  if (code === "test") return testgruppe({ aenderung, online });
  let appMod, fs;
  try {
    appMod = await import(`${SDK}/firebase-app.js`);
    fs = await import(`${SDK}/firebase-firestore.js`);
  } catch (e) {
    throw Object.assign(new Error("offline"), { code: "offline" });
  }
  const app = appMod.initializeApp(config);
  let db;
  try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch (e) { db = fs.getFirestore(app); }
  const sammlung = fs.collection(db, "thermen", code, "besuche");
  fs.onSnapshot(sammlung, { includeMetadataChanges: true }, (snap) => {
    const alle = {};
    snap.forEach((d) => { alle[d.id] = d.data(); });
    aenderung(alle, !snap.metadata.fromCache);
    online(!snap.metadata.fromCache);
  }, fehler);
  return { setze: (id, feld, wert) => fs.setDoc(fs.doc(sammlung, id), { [feld]: wert }, { merge: true }) };
}

// Zum Ausprobieren ohne Firebase (#gruppe=test): speichert nur in diesem Browser.
function testgruppe({ aenderung, online }) {
  const K = "thermen.testgruppe";
  const lies = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  setTimeout(() => { aenderung(lies(), true); online(true); }, 0);
  return {
    setze: async (id, feld, wert) => {
      const d = lies(); d[id] = { ...(d[id] || {}), [feld]: wert };
      try { localStorage.setItem(K, JSON.stringify(d)); } catch (e) { /* egal */ }
      aenderung(d, true);
    },
  };
}
