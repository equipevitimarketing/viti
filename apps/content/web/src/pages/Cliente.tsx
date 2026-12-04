import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import type { Empresa } from './Clientes'
import Usuarios from './Usuarios'
import { CampoTexto } from '../components/Microfone'
import Marca from '../components/Marca'
import ConfigIA from '../components/ConfigIA'

// Linha editorial, aprovação e usuários de um cliente. O dono do cliente vê esta mesma tela para a própria empresa.
export default function Cliente({ idFixo, eu }: { idFixo?: string; eu: { id: string; papel: string } }) {
  const params = useParams()
  const id = idFixo ?? params.id!
  const [e, setE] = useState<Empresa | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api<Empresa>(`/api/empresas/${id}`).then(setE) }, [id])
  if (!e) return null

  const l = e.linhaEditorial ?? {}
  const setL = (campo: string, valor: unknown) => setE((x) => x && { ...x, linhaEditorial: { ...(x.linhaEditorial ?? {}), [campo]: valor } })

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault(); setMsg('')
    try {
      await api(`/api/empresas/${id}`, { metodo: 'PATCH', corpo: { site: e.site ?? undefined, aprovacao: e.aprovacao, linhaEditorial: e.linhaEditorial ?? {} } })
      setMsg('Salvo.')
    } catch (x: any) { setMsg(x.message) }
  }

  return (
    <>
      <div className="topo"><div><div className="eyebrow">{idFixo ? 'Configurações' : 'Cliente'}</div><h1>{e.nome}</h1><p className="sub">A linha editorial entra em toda produção deste cliente.</p></div></div>
      <form className="cartao peca" onSubmit={salvar} style={{ display: 'grid', gap: 14 }}>
        <h2>Linha editorial</h2>
        <label className="campo">Site<input type="text" value={e.site ?? ''} onChange={(x) => setE({ ...e, site: x.target.value })} placeholder="https://" /></label>
        <label className="campo">Tom de voz<CampoTexto rows={2} valor={l.tom ?? ''} aoMudar={(v) => setL('tom', v)} placeholder="Ex.: técnico e direto, sem juridiquês, primeira pessoa do plural" /></label>
        <label className="campo">Público de sempre<CampoTexto rows={2} valor={l.publico ?? ''} aoMudar={(v) => setL('publico', v)} /></label>
        <label className="campo">Pilares editoriais (um por linha)<textarea rows={3} value={(l.pilares ?? []).join('\n')} onChange={(x) => setL('pilares', x.target.value.split('\n').filter(Boolean))} /></label>
        <label className="campo">CTA padrão<input type="text" value={l.ctaPadrao ?? ''} onChange={(x) => setL('ctaPadrao', x.target.value)} /></label>
        <label className="campo">Evitar<CampoTexto rows={2} valor={l.evitar ?? ''} aoMudar={(v) => setL('evitar', v)} placeholder="Palavras, promessas ou temas que a marca não usa" /></label>
        <label className="campo">Hashtags da marca (sem #, separadas por espaço)<input type="text" value={(l.hashtags ?? []).join(' ')} onChange={(x) => setL('hashtags', x.target.value.split(/\s+/).filter(Boolean))} /></label>
        <div>
          <div className="rotulo" style={{ marginBottom: 8 }}>Aprovação</div>
          <div className="acoes">
            <label className="check"><input type="radio" checked={e.aprovacao === 'revisar'} onChange={() => setE({ ...e, aprovacao: 'revisar' })} /> Revisar cada peça antes de publicar</label>
            <label className="check"><input type="radio" checked={e.aprovacao === 'direto'} onChange={() => setE({ ...e, aprovacao: 'direto' })} /> Publicar direto, sem revisão</label>
          </div>
        </div>
        <div className="acoes"><button className="btn primario">Salvar</button>{msg && <span className="rotulo">{msg}</span>}</div>
      </form>
      <Marca empresaId={id} />
      <ConfigIA empresaId={id} />
      <Usuarios meuPapel={eu.papel as any} meuId={eu.id} empresaId={id} embutido />
    </>
  )
}
