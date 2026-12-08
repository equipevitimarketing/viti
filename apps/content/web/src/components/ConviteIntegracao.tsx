import { Link } from 'react-router-dom'
import { LogoPlataforma } from './LogoPlataforma'

// Convite discreto na produção: aparece só quando falta conectar algo que destravaria uma ação aqui.
// "comLink" só quando a pessoa tem a tela de Configurações (dono da empresa ou equipe dentro da conta).
export default function ConviteIntegracao({ ids, texto, empresaId, comLink }: { ids: string[]; texto: React.ReactNode; empresaId?: string | null; comLink: boolean }) {
  if (!ids.length) return null
  return (
    <div className="convite-integ">
      <span className="logos">{ids.slice(0, 4).map((id) => <LogoPlataforma key={id} id={id} tamanho={22} />)}</span>
      <span>{texto}</span>
      {comLink && empresaId
        ? <Link to="/configuracoes/integracoes">Conectar em Integrações →</Link>
        : <small className="sub" style={{ margin: 0 }}>Conecte em Configurações, Redes e integrações.</small>}
    </div>
  )
}
