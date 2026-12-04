import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { api, type Eu } from './api'
import Login from './pages/Login'
import Producoes from './pages/Producoes'
import Nova from './pages/Nova'
import ProducaoPagina from './pages/Producao'
import Usuarios from './pages/Usuarios'
import Clientes from './pages/Clientes'
import Cliente from './pages/Cliente'
import MinhaSenha from './pages/MinhaSenha'

const NOME_PAPEL: Record<string, string> = { root: 'root', admin: 'admin', editor: 'editor', cliente: 'cliente' }

export default function App() {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined)

  useEffect(() => { api<Eu>('/api/eu').then(setEu).catch(() => setEu(null)) }, [])

  if (eu === undefined) return null
  if (!eu) return <Login aoEntrar={() => api<Eu>('/api/eu').then(setEu)} />

  const sair = async () => { await api('/api/logout', { metodo: 'POST' }); setEu(null) }
  const equipe = eu.papel !== 'cliente'
  const adminMais = eu.papel === 'root' || eu.papel === 'admin'
  const dono = eu.papel === 'cliente' && eu.papelEmpresa === 'dono' && !!eu.empresaId

  return (
    <div className="casca">
      <aside className="lateral">
        <div className="marca"><img src="/marca/viticontent-marca.svg" alt="" /><span className="nome">viti<b>CONTENT</b></span></div>
        <NavLink to="/nova" className="nav">＋ Nova produção</NavLink>
        <NavLink to="/" end className="nav">Produções</NavLink>
        {equipe && <NavLink to="/clientes" className="nav">Clientes</NavLink>}
        {adminMais && <NavLink to="/equipe" className="nav">Equipe Viti</NavLink>}
        {dono && <NavLink to="/minha-empresa" className="nav">Minha empresa</NavLink>}
        <div className="rodape">
          <div className="papel">{eu.papel === 'cliente' ? `${eu.empresa?.nome ?? ''} · ${eu.papelEmpresa ?? ''}` : NOME_PAPEL[eu.papel]}</div>
          {eu.nome} · <NavLink to="/senha">senha</NavLink> · <button onClick={sair}>sair</button>
        </div>
      </aside>
      <main className="conteudo">
        {eu.demo && <div className="aviso-demo">Modo demonstração: sem a chave da API do Claude, o painel usa o conteúdo do Piloto 01 como exemplo.</div>}
        <Routes>
          <Route path="/" element={<Producoes verCliente={equipe} />} />
          <Route path="/nova" element={<Nova eu={eu} />} />
          <Route path="/producao/:id" element={<ProducaoPagina />} />
          {equipe && <Route path="/clientes" element={<Clientes podeCriar={adminMais} />} />}
          {equipe && <Route path="/clientes/:id" element={<Cliente eu={eu} />} />}
          {adminMais && <Route path="/equipe" element={<Usuarios meuPapel={eu.papel} meuId={eu.id} />} />}
          {dono && <Route path="/minha-empresa" element={<Cliente idFixo={eu.empresaId!} eu={eu} />} />}
          <Route path="/senha" element={<MinhaSenha />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}
