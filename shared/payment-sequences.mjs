// Paid application rows are the shared source for the buyer's sequence across products.
export function paymentSequences(apps) {
  const byPhone = new Map();
  for (const app of apps) {
    const phone = String(app.phone || "").replace(/\D/g, "");
    const paidAt = Number(app.paidAt);
    if (!phone || !["paid", "refunded"].includes(app.status) || !Number.isFinite(paidAt) || paidAt <= 0) continue;
    if (!byPhone.has(phone)) byPhone.set(phone, []);
    byPhone.get(phone).push(app);
  }
  const numbers = new Map();
  for (const history of byPhone.values()) {
    history.sort((a, b) => Number(a.paidAt) - Number(b.paidAt) || Number(a.createdAt) - Number(b.createdAt) || String(a.id).localeCompare(String(b.id)));
    history.forEach((app, index) => numbers.set(app.id, index + 1));
  }
  return numbers;
}
