import api from './client';
import type { AiAnalysis, AiRecommendation } from './types';

export const analyzeDescription = async (description: string, equipementId?: number): Promise<AiAnalysis> =>
  (await api.post<AiAnalysis>('/ai/analyze', { description, equipementId })).data;

export const recommendReplacement = async (equipementId: number): Promise<AiRecommendation> =>
  (await api.post<AiRecommendation>('/ai/recommend-replacement', { equipementId })).data;

export interface ModeleInfo {
  nbExemples: number;
  entraineLe: string;
  evaluation: { precisionCategorie: number; precisionPriorite: number; plis: number } | null;
  categories: string[];
  algorithme: string;
  ajoutes?: number;
  comparaison?: Record<'categorie' | 'priorite', Record<string, number>>;
  meilleur?: Record<'categorie' | 'priorite', string>;
}

export interface ChatReponse {
  reponse: string;
  lien?: string | null;
  libelle?: string | null;
  intention?: string | null;
  confiance?: number;
}

export const envoyerChat = async (message: string): Promise<ChatReponse> =>
  (await api.post<ChatReponse>('/ai/chat', { message })).data;

export const getModeleInfo = async (): Promise<ModeleInfo> => (await api.get<ModeleInfo>('/ai/modele')).data;

export const entrainerModele = async (): Promise<ModeleInfo> => (await api.post<ModeleInfo>('/ai/entrainer')).data;
