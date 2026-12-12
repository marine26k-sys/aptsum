// 실거래 원본은 같은 조건의 거래가 여러 건일 수 있으므로 중복처럼 보여도 삭제하지 않는다.
export function inspectTradeMonth(kind, ym, items) {
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(ym) || !Array.isArray(items)) throw Error('월별 거래 자료 형식 오류');
  const lastDay = new Date(Date.UTC(+ym.slice(0,4), +ym.slice(4), 0)).getUTCDate();
  let zeroDeposits = 0;
  for (const [i, row] of items.entries()) {
    const day = Number(row?.d);
    if (row?.ym !== ym || !Number.isInteger(day) || day < 1 || day > lastDay)
      throw Error(`거래일 불일치 (행 ${i+1})`);
    if (typeof row.apt !== 'string' || !row.apt.trim() || !Number.isFinite(row.area) || row.area <= 0 ||
        !Number.isFinite(row.py) || row.py <= 0) throw Error(`단지명 또는 면적 오류 (행 ${i+1})`);
    if (kind === 'rent' && row.amt === 0) zeroDeposits++;
    else if (!Number.isFinite(row.amt) || row.amt <= 0) throw Error(`거래 금액 오류 (행 ${i+1})`);
  }
  return {zeroDeposits};
}
