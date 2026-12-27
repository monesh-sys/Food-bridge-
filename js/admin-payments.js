import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, query, where, writeBatch, arrayUnion } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const box = document.getElementById("payments");

async function load() {
  const pending = (await getDocs(query(collection(db, "payments"), where("status", "==", "pending")))).docs;
  box.replaceChildren(...pending.map(d => {
    const p = d.data(), card = document.createElement("article");
    card.className = "listing-card";
    card.append(Object.assign(document.createElement("p"), { textContent: `${p.ownerName}: ${p.plan}, ₹${p.amount}, UTR ${d.id}` }));
    for (const [label, approve] of [["Approve", true], ["Reject", false]]) {
      const button = Object.assign(document.createElement("button"), { textContent: label, className: "btn btn-outline btn-small" });
      button.onclick = () => decide(d, approve).catch(e => alert("Failed: " + e.message));
      card.append(button);
    }
    return card;
  }));
  if (!pending.length) box.textContent = "No payments waiting.";
}

async function decide(d, approve) {
  const p = d.data();
  if (!confirm(`${approve ? "Approve" : "Reject"} UTR ${d.id} for ₹${p.amount}?`)) return;
  const batch = writeBatch(db);
  batch.update(d.ref, { status: approve ? "approved" : "rejected" });
  if (approve) {
    const userRef = doc(db, "users", p.ownerId);
    const old = (await getDoc(userRef)).data()?.planRenews;
    const renews = new Date(Math.max(Date.now(), old ? new Date(old).getTime() : 0));
    renews.setDate(renews.getDate() + 30);
    batch.update(userRef, { plan: p.plan, planRenews: renews.toISOString(), planHistory: arrayUnion({ plan: p.plan, at: new Date().toISOString() }) });
  }
  await batch.commit();
  await load();
}

onAuthStateChanged(auth, async user => {
  if (!user) return;
  const profile = (await getDoc(doc(db, "users", user.uid))).data();
  if (profile?.role === "admin") load().catch(e => (box.textContent = "Could not load payments: " + e.message));
});
