import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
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
import PerfilConta from './pages/PerfilConta'
import LogoConta from './pages/LogoConta'
import MenuLateral, { type EntradaMenu } from './components/MenuLateral'
import type { NomeIcone } from './components/Icones'
import { passosVisiveis } from './pages/Cliente'

const ICONE_PASSO: Record<string, NomeIcone> = { dados: 'dados', integracoes: 'integracoes', 'linha-editorial': 'linha', identidade: 'identidade', avancado: 'avancado', usuarios: 'usuarios' }
const NOME_PAPEL: Record<string, string> = { root: 'Root', admin: 'Admin', editor: 'Editor', dono: 'Dono da conta', membro: 'Membro' }

type Conta = { id: string; nome: string }

const lerConta = (): Conta | null => { try { return JSON.parse(localStorage.getItem('viti_conta') ?? 'null') } catch { return null } }
const gravarConta = (c: Conta | null) => { try { c ? localStorage.setItem('viti_conta', JSON.stringify(c)) : localStorage.removeItem('viti_conta') } catch { /* sem armazenamento */ } }

export default function App() {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined)
  const [conta, setConta] = useState<Conta | null>(null)
  // Nome e logo da empresa em foco, para o topo do menu (a equipe dentro de uma conta ou o próprio cliente).
  const [foco, setFoco] = useState<{ id: string; nome: string; logo: string | null } | null>(null)
  const ir = useNavigate()

  const carregarEu = () => api<Eu>('/api/eu').then((e) => {
    // A conta de cliente aberta só vale para a equipe Viti e só se o cliente ainda existir.
    // Entra já com a conta (senão um recarregar dentro dela caía no início) e confere depois.
    const c = e.papel !== 'cliente' ? lerConta() : null
    setConta(c); setEu(e); aplicarTema(e.tema)
    if (c) api<{ id: string; nome: string; logo: string | null }>(`/api/empresas/${c.id}`)
      .then((x) => setFoco({ id: x.id, nome: x.nome, logo: x.logo }))
      .catch(() => { gravarConta(null); setConta(null) })
    else if (e.empresa) setFoco({ id: e.empresa.id, nome: e.empresa.nome, logo: e.empresa.logo ?? null })
  })
  useEffect(() => { carregarEu().catch(() => setEu(null)) }, [])
  useEffect(() => {
    if (!conta) return
    if (foco?.id !== conta.id) api<{ id: string; nome: string; logo: string | null }>(`/api/empresas/${conta.id}`).then((x) => setFoco({ id: x.id, nome: x.nome, logo: x.logo })).catch(() => {})
  }, [conta?.id])

  if (eu === undefined) return null
  if (!eu) return <Login aoEntrar={carregarEu} />

  const sair = async () => { await api('/api/logout', { metodo: 'POST' }); gravarConta(null); setConta(null); setEu(null) }
  const entrarNaConta = (c: Conta) => { gravarConta(c); setConta(c); setFoco({ id: c.id, nome: c.nome, logo: null }); ir('/') }
  const sairDaConta = () => { gravarConta(null); setConta(null); setFoco(null); ir('/') }
  // Perfil ou logo da conta mudou: atualiza o topo do menu na hora.
  const contaMudou = (x: { nome?: string; logo?: string | null }) => {
    setFoco((f) => f && { ...f, ...x })
    if (naConta && x.nome) { const c = { ...conta!, nome: x.nome }; gravarConta(c); setConta(c) }
  }

  const equipe = eu.papel !== 'cliente'
  const adminMais = eu.papel === 'root' || eu.papel === 'admin'
  const dono = eu.papel === 'cliente' && eu.papelEmpresa === 'dono' && !!eu.empresaId
  const naConta = equipe && !!conta
  // Empresa em foco: a conta aberta pela equipe ou a do próprio cliente.
  const empresaFoco = naConta ? conta!.id : equipe ? undefined : eu.empresaId ?? undefined
  // Equipe Viti fora de uma conta: só administração. Produzir e configurar é sempre dentro da conta.
  const areaAdmin = equipe && !naConta
  const comConfig = naConta || dono
  const idConta = naConta ? conta!.id : eu.empresaId ?? ''
  // Quem altera o cadastro e o logo: o dono da empresa e a equipe admin+ (o servidor confere de novo).
  const podeEditarConta = dono || (naConta && adminMais)

  // Menu por perfil. O cliente nunca vê itens da equipe Viti, do root ou de outras empresas.
  const entradas: EntradaMenu[] = areaAdmin
    ? [
        { to: '/', rotulo: 'Contas', icone: 'contas', end: true },
        ...(adminMais ? [{ id: 'gestao', rotulo: 'Gestão', icone: 'config' as NomeIcone, itens: [
          { to: '/planos', rotulo: 'Planos', icone: 'planos' as NomeIcone },
          { to: '/equipe', rotulo: 'Equipe Viti', icone: 'equipe' as NomeIcone },
        ] }] : []),
      ]
    : [
        { to: '/nova', rotulo: 'Nova produção', icone: 'nova', destaque: true },
        { id: 'conteudo', rotulo: 'Conteúdo', icone: 'producoes', itens: [
          { to: '/', rotulo: 'Produções', icone: 'producoes', end: true },
          { to: '/cronograma', rotulo: 'Cronograma', icone: 'cronograma' },
        ] },
        { id: 'conta', rotulo: 'Conta', icone: 'empresa', itens: [
          { to: '/conta/perfil', rotulo: 'Perfil da conta', icone: 'perfilConta' },
          ...(podeEditarConta ? [{ to: '/conta/logo', rotulo: 'Logo da conta', icone: 'logo' as NomeIcone }] : []),
        ] },
        ...(comConfig ? [{ id: 'config', rotulo: 'Configurações', icone: 'config' as NomeIcone,
          itens: passosVisiveis(eu.papel).map((p) => ({ to: `/configuracoes/${p.slug}`, rotulo: p.nome, icone: ICONE_PASSO[p.slug] })) }] : []),
      ]

  return (
    <div className={`casca${areaAdmin ? ' area-admin' : ''}`}>
      <MenuLateral
        entradas={entradas}
        conta={areaAdmin ? { nome: 'Vitimarketing', sub: 'Equipe Viti' } : { nome: foco?.nome ?? conta?.nome ?? eu.empresa?.nome ?? '', sub: naConta ? 'Conta do cliente' : 'Sua empresa', logo: foco?.logo }}
        voltar={naConta ? { rotulo: 'Voltar para a Viti', aoClicar: sairDaConta } : undefined}
        usuario={{ nome: eu.nome, sub: equipe ? `Equipe · ${NOME_PAPEL[eu.papel]}` : NOME_PAPEL[eu.papelEmpresa ?? 'membro'] }}
        aoSair={sair}
      />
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
            {comConfig && <Route path="/configuracoes" element={<Navigate to="/configuracoes/dados" replace />} />}
            {comConfig && <Route path="/configuracoes/:passo" element={<Cliente key={idConta} idFixo={idConta} eu={eu} />} />}
            {idConta && <Route path="/conta/perfil" element={<PerfilConta key={idConta} empresaId={idConta} podeEditar={podeEditarConta} podeMudarPlano={naConta && adminMais} aoMudar={contaMudou} />} />}
            {idConta && podeEditarConta && <Route path="/conta/logo" element={<LogoConta key={idConta} empresaId={idConta} aoMudar={contaMudou} />} />}
          </>}
          <Route path="/perfil" element={<Perfil eu={eu} aoMudar={setEu} />} />
          <Route path="/senha" element={<Navigate to="/perfil" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}
