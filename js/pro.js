import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, addDoc, query, where } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
function msg(text, error = false) {
  const el = $("pageMessage");
  el.textContent = text;
  el.classList.remove("hidden", "error");
  if (error) el.classList.add("error");
}
function fill(id, rows, columns) {
  $(id).replaceChildren(...(rows.length ? rows : [["No data yet", ...Array(columns - 1).fill("")]]).map(row => {
    const tr = document.createElement("tr");
    tr.append(...row.map(value => Object.assign(document.createElement("td"), { textContent: value })));
    return tr;
  }));
}
function group(list, key) {
  return list.reduce((all, item) => ((all[key(item)] ||= []).push(item), all), {});
}
const month = d => d.createdAt?.toDate().toISOString().slice(0, 7) || "Unknown";
const done = list => list.filter(d => d.status === "completed").length;
const lapsed = list => list.filter(d => d.status === "available" && d.pickupDeadline?.toDate() < new Date()).length;

$("logoutButton").addEventListener("click", async () => {
  await signOut(auth);
  location.href = "index.html";
});

onAuthStateChanged(auth, async user => {
  if (!user) return void (location.href = "login.html");
  try {
    const profile = (await getDoc(doc(db, "users", user.uid))).data() || {};
    const active = profile.planRenews && new Date(profile.planRenews) > new Date();
    const plan = active ? profile.plan : "free";
    if (profile.role === "trust" || !["starter", "growth"].includes(plan)) {
      $("locked").classList.remove("hidden");
      return;
    }
    $("proContent").classList.remove("hidden");
    const mine = async name => (await getDocs(query(collection(db, name), where(name === "donations" ? "donorId" : "ownerId", "==", user.uid)))).docs.map(d => d.data());

    const donations = await mine("donations");
    $("total").textContent = donations.length;
    $("completed").textContent = done(donations);
    $("lapsed").textContent = lapsed(donations);
    fill("categories", Object.entries(group(donations, d => d.category)).map(([name, l]) => [name, l.length, done(l), lapsed(l)]), 4);

    if (plan === "growth") {
      $("growth").classList.remove("hidden");
      fill("months", Object.entries(group(donations, month)).sort().map(([name, l]) => [name, l.length, done(l), lapsed(l)]), 4);
    }

    async function showRecords() {
      const records = await mine("preparation");
      records.sort((a, b) => b.date.localeCompare(a.date));
      fill("records", records.map(r => [r.date, r.item, r.prepared, r.served, r.prepared - r.served]), 5);
      fill("advice", Object.values(group(records, r => r.item.toLowerCase())).filter(l => l.length >= 3).map(l => {
        const avg = key => l.reduce((sum, r) => sum + r[key], 0) / l.length;
        const prepared = avg("prepared"), served = avg("served");
        const dates = l.map(r => r.date).sort();
        return [l[0].item, `${l.length} records, ${dates[0]} to ${dates.at(-1)}`, prepared.toFixed(1), served.toFixed(1),
          served < prepared * 0.9 ? "Estimate: consider preparing fewer" : "No change suggested"];
      }), 5);

      $("download").onclick = () => {
        const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
        const rows = [["Date", "Item", "Prepared", "Served", "Surplus"], ...records.map(r => [r.date, r.item, r.prepared, r.served, r.prepared - r.served])];
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));
        link.download = "foodbridge-preparation.csv";
        link.click();
      };
    }

    $("prepForm").addEventListener("submit", async event => {
      event.preventDefault();
      const prepared = Number($("prepared").value), served = Number($("served").value);
      if (served > prepared) return msg("Served cannot be more than prepared.", true);
      try {
        await addDoc(collection(db, "preparation"), { ownerId: user.uid, date: $("date").value, item: $("item").value.trim(), prepared, served });
        event.target.reset();
        msg("Record saved.");
        await showRecords();
      } catch (error) {
        msg("Could not save: " + error.message, true);
      }
    });
    await showRecords();
  } catch (error) {
    msg("Could not load Pro tools: " + error.message, true);
  }
});
