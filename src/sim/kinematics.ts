export function kmhToMs(kmh: number): number {
  return (kmh * 1000) / 3600;
}

export function msToKmh(ms: number): number {
  return (ms * 3600) / 1000;
}

/**
 * 速度制限 vlim[k]（格子点ごと）の下で、加速・減速の上限を守る最速の速度列を求める。
 *  前進パス: 加速度上限で加速しつつ vlim を超えない
 *  後退パス: 減速度上限で、先の低い制限・停止点に間に合うよう手前から減速
 * v0: 始点速度, v1: 終点速度（null なら終点で制約なし）
 */
export function speedProfile(
  vlim: number[],
  ds: number,
  accel: number,
  decel: number,
  v0: number,
  v1: number | null,
): number[] {
  const n = vlim.length;
  const v = new Array<number>(n);
  v[0] = Math.min(v0, vlim[0]);
  for (let k = 1; k < n; k++) {
    v[k] = Math.min(vlim[k], Math.sqrt(v[k - 1] * v[k - 1] + 2 * accel * ds));
  }
  if (v1 != null) v[n - 1] = Math.min(v[n - 1], v1);
  for (let k = n - 2; k >= 0; k--) {
    v[k] = Math.min(v[k], Math.sqrt(v[k + 1] * v[k + 1] + 2 * decel * ds));
  }
  return v;
}
