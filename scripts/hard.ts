import { profile, puzOf, type LevelDef } from '../src/logic.ts';

/** 難しさの めやす: 技を 使った 回数 × 重み（段ごと）。重みで 足すだけ（条件では 縛らない） */
export const TECH_W = [0, 1, 1.6, 2.6, 4, 6, 8];
export function hardOf(def: LevelDef): number {
  const pr = profile(puzOf(def), def.giv.map((g, i) => (g ? def.sol[i]! : 0)), def.use);
  let s = 0;
  for (let l = 1; l <= 6; l++) s += TECH_W[l]! * pr.used[l]!;
  return s;
}
