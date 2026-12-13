import { api } from '../../core/network/api';

/** Shape the backend stores for the game (backend/src/modules/lineman). */
export type LinemanProfile = {
  level: number;
  totalScore: number;
  coins: number;
  deathStreak: number;
  inventory: string[];
  equipped: Record<string, string>;
  settings: { music: boolean; voice: boolean };
  updatedAt: number;
};

/** Stored progress of the signed-in account, or `null` when nothing was saved yet. */
export async function fetchLinemanProfile(): Promise<LinemanProfile | null> {
  const response = await api.get('/lineman/profile');
  return (response.data?.data?.profile as LinemanProfile | null) ?? null;
}

/** Sends progress to the server and returns the sanitized copy the server kept. */
export async function saveLinemanProfile(profile: unknown): Promise<LinemanProfile | null> {
  const response = await api.put('/lineman/profile', { data: profile });
  return (response.data?.data?.profile as LinemanProfile | null) ?? null;
}
