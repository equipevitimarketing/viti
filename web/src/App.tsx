import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { api, ErroApi } from './api'
import Login from './pages/Login'
import Producoes from './pages/Producoes'
import Nova from './pages/Nova'
import ProducaoPagina from './pages/Producao'
import Usuarios from './pages/Usuarios'
import MinhaSenha from './pages/MinhaSenha'

type Eu = { id: string; nome: string; papel: 'root' | 'admin' | 'editor'; demo: boolean }

export default function App() {
  const [eu, setEu] = useState<Eu | null | undefined>(undefined)

  useEffect(() => {
    api<Eu>('/api/eu').then(setEu).catch((e) => (e instanceof ErroApi && e.status === 401 ? setEu(null) : setEu(null)))
  }, [])

  if (eu === undefined) return null
  if (!eu) return <Login aoEntrar={() => api<Eu>('/api/eu').then(setEu)} />

  const sair = async () => { await api('/api/logout', { metodo: 'POST' }); setEu(null) }

  return (
    <div className="casca">
      <aside className="lateral">
        <div className="marca"><img src="/marca/viticontent-marca.svg" alt="" /><span className="nome">viti<b>CONTENT</b></span></div>
        <NavLink to="/nova" className="nav">＋ Nova produção</NavLink>
        <NavLink to="/" end className="nav">Produções</NavLink>
        {eu.papel !== 'editor' && <NavLink to="/usuarios" className="nav">Usuários</NavLink>}
        <div className="rodape"><div className="papel">{eu.papel}</div>{eu.nome} · <NavLink to="/senha">senha</NavLink> · <button onClick={sair}>sair</button></div>
      </aside>
      <main className="conteudo">
        {eu.demo && <div className="aviso-demo">Modo demonstração: sem a chave da API do Claude, o painel usa o conteúdo do Piloto 01 como exemplo.</div>}
        <Routes>
          <Route path="/" element={<Producoes />} />
          <Route path="/nova" element={<Nova />} />
          <Route path="/producao/:id" element={<ProducaoPagina podeAprovar={eu.papel !== 'editor'} />} />
          {eu.papel !== 'editor' && <Route path="/usuarios" element={<Usuarios meuPapel={eu.papel} meuId={eu.id} />} />}
          <Route path="/senha" element={<MinhaSenha />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}
