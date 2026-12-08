import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { gravarRascunho } from './rascunho'

export type EstadoIntegracao = 'conectada' | 'nao_conectada' | 'expirada' | 'em_breve'
export type Integracao = {
  id: string; nome: string; categoria: 'social' | 'site' | 'video'; descricao: string; recursos: string[]
  estado: EstadoIntegracao; publica: boolean; conta: string | null; foto: string | null; conectadoEm: string | null
  fornecedor?: string; detalhe?: string | null
}
export type Integracoes = {
  podeEditar: boolean
  integracoes: Integracao[]
  libera: { publicar: Record<string, boolean>; video: { emCena: boolean; narrado: boolean } }
}

// Integrações da empresa (só as dela; o servidor recusa outras). Recarrega quando a pessoa volta para a aba.
export function useIntegracoes(empresaId: string | null | undefined) {
  const [d, setD] = useState<Integracoes | null>(null)
  const carregar = useCallback(() => {
    if (!empresaId) { setD(null); return Promise.resolve() }
    return api<Integracoes>(`/api/integracoes/${empresaId}`).then(setD).catch(() => setD(null))
  }, [empresaId])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => {
    const ver = () => { if (document.visibilityState === 'visible') carregar() }
    document.addEventListener('visibilitychange', ver)
    return () => document.removeEventListener('visibilitychange', ver)
  }, [carregar])
  return { d, carregar }
}

// Abre Configurações já no passo Redes (o passo aberto fica guardado por empresa).
export function irParaIntegracoes(empresaId: string) { gravarRascunho(`passo:${empresaId}`, 2) }
