(() => {
  const tapsByDataset = new Map();
  const pending = new Set();

  document.addEventListener("click", async event => {
    const badge = event.target?.closest?.("[data-manual-refresh]");
    if (!badge) {
      tapsByDataset.clear();
      return;
    }

    const dataset = badge.dataset.manualRefresh;
    for (const key of tapsByDataset.keys()) {
      if (key !== dataset) tapsByDataset.delete(key);
    }
    const now = Date.now();
    const taps = (tapsByDataset.get(dataset) || []).filter(time => now - time < 1400);
    taps.push(now);
    tapsByDataset.set(dataset, taps);
    if (taps.length < 3) return;

    tapsByDataset.set(dataset, []);
    if (pending.has(dataset)) return;
    pending.add(dataset);
    try {
      const response = await fetch("/api/manual-reb-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset }),
      });
      const result = await response.json().catch(() => ({}));
      alert(result.message || (response.ok ? "갱신을 요청했습니다." : "갱신 요청을 처리하지 못했습니다."));
    } catch {
      alert("갱신 요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      pending.delete(dataset);
    }
  });
})();
