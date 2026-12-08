import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { api, type Eu } from './api'
import { aplicarTema } from './lib/tema'
import Login from './pages/Login'
import Producoes from './pages/Producoes'
import Nova from './pages/Nova'
import ProducaoPagina from './pages/Producao'
import Usuarios from './pages/Usuarios'
import Contas from './pages/Contas'
import Planos from './pages/Planos'
import Cliente from './pages/Cliente'
import Cronograma from './pages/Cronograma'
import Perfil from './pages/Perfil'

type Conta = { id: string; nome: string }

const lerConta = (): Conta | null => { try { return JSON.parse(localStorage.getItem('viti_conta') ?? 'null') } catch { return null } }
const gravarConta = (c: Conta | null) => { try { c ? localStorage.setItem('viti_conta', JSON.stringify(c)) : localStorage.removeItem('viti_conta') } catch { /* sem armazenamento */ } }

function Marca() {
  return (
    <div className="marca">
      <svg viewBox="0 0 100 100" aria-hidden="true"><path className="lado" d="M6 10a44 44 0 0 0 44 44v38A44 44 0 0 1 6 48z" /><path d="M94 10a44 44 0 0 1-44 44v38a44 44 0 0 0 44-44z" fill="#E8112B" /></svg>
      <span className="nome">viti<b>CONTENT</b></span>
    </div>
  )
}

export default function App() {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined)
  const [conta, setConta] = useState<Conta | null>(null)
  const ir = useNavigate()

  const carregarEu = () => api<Eu>('/api/eu').then((e) => {
    // A conta de cliente aberta só vale para a equipe Viti e só se o cliente ainda existir.
    // Entra já com a conta (senão um recarregar dentro dela caía no início) e confere depois.
    const c = e.papel !== 'cliente' ? lerConta() : null
    setConta(c); setEu(e); aplicarTema(e.tema)
    if (c) api(`/api/empresas/${c.id}`).catch(() => { gravarConta(null); setConta(null) })
  })
  useEffect(() => { carregarEu().catch(() => setEu(null)) }, [])

  if (eu === undefined) return null
  if (!eu) return <Login aoEntrar={carregarEu} />

  const sair = async () => { await api('/api/logout', { metodo: 'POST' }); gravarConta(null); setConta(null); setEu(null) }
  const entrarNaConta = (c: Conta) => { gravarConta(c); setConta(c); ir('/') }
  const sairDaConta = () => { gravarConta(null); setConta(null); ir('/') }

  const equipe = eu.papel !== 'cliente'
  const adminMais = eu.papel === 'root' || eu.papel === 'admin'
  const dono = eu.papel === 'cliente' && eu.papelEmpresa === 'dono' && !!eu.empresaId
  const naConta = equipe && !!conta
  // Empresa em foco: a conta aberta pela equipe ou a do próprio cliente.
  const empresaFoco = naConta ? conta!.id : equipe ? undefined : eu.empresaId ?? undefined
  // Equipe Viti fora de uma conta: só administração. Produzir e configurar é sempre dentro da conta.
  const areaAdmin = equipe && !naConta

  return (
    <div className="casca">
      <aside className="lateral">
        <Marca />
        {naConta && (
          <div className="conta-atual">
            <div className="rotulo">Conta do cliente</div>
            <strong>{conta!.nome}</strong>
            <button className="sair-conta" onClick={sairDaConta}>← Voltar para a Viti</button>
          </div>
        )}
        {areaAdmin ? <>
          <NavLink to="/" end className="nav">Contas</NavLink>
          {adminMais && <NavLink to="/planos" className="nav">Planos</NavLink>}
          {adminMais && <NavLink to="/equipe" className="nav">Equipe Viti</NavLink>}
        </> : <>
          <NavLink to="/nova" className="nav">＋ Nova produção</NavLink>
          <NavLink to="/" end className="nav">Produções</NavLink>
          <NavLink to="/cronograma" className="nav">Cronograma</NavLink>
          {(naConta || dono) && <NavLink to="/configuracoes" className="nav">Configurações</NavLink>}
        </>}
        <div className="rodape">
          <div className="papel">{eu.papel === 'cliente' ? `${eu.empresa?.nome ?? ''} · ${eu.papelEmpresa ?? ''}` : eu.papel}</div>
          <NavLink to="/perfil">{eu.nome}</NavLink> · <button onClick={sair}>sair</button>
        </div>
      </aside>
      <main className="conteudo">
        {naConta && (
          <div className="faixa-conta">
            <span>Você está na conta de <strong>{conta!.nome}</strong>. Aqui só aparecem os dados deste cliente.</span>
            <button className="btn pequeno" onClick={sairDaConta}>Voltar para a Viti</button>
          </div>
        )}
        {eu.demo && eu.papel !== 'cliente' && <div className="aviso-demo">Modo demonstração: sem a chave de produção no servidor, o painel usa o conteúdo do Piloto 01 como exemplo.</div>}
        <Routes>
          {areaAdmin ? <>
            <Route path="/" element={<Contas podeGerir={adminMais} aoEntrar={entrarNaConta} />} />
            {adminMais && <Route path="/planos" element={<Planos podeEditar={eu.papel === 'root'} />} />}
            {adminMais && <Route path="/equipe" element={<Usuarios meuPapel={eu.papel} meuId={eu.id} />} />}
          </> : <>
            <Route path="/" element={<Producoes key={empresaFoco ?? 'todas'} verCliente={false} empresaId={naConta ? empresaFoco : undefined} />} />
            <Route path="/nova" element={<Nova key={empresaFoco ?? 'todas'} eu={eu} conta={naConta ? conta : null} comConfig={naConta || dono} />} />
            <Route path="/producao/:id" element={<ProducaoPagina contaId={naConta ? conta!.id : undefined} comConfig={naConta || dono} />} />
            <Route path="/cronograma" element={<Cronograma key={empresaFoco ?? 'todas'} empresaId={naConta ? empresaFoco : undefined} verCliente={false} />} />
            {naConta && <Route path="/configuracoes" element={<Cliente key={conta!.id} idFixo={conta!.id} eu={eu} />} />}
            {dono && <Route path="/configuracoes" element={<Cliente idFixo={eu.empresaId!} eu={eu} />} />}
          </>}
          <Route path="/perfil" element={<Perfil eu={eu} aoMudar={setEu} />} />
          <Route path="/senha" element={<Navigate to="/perfil" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}
