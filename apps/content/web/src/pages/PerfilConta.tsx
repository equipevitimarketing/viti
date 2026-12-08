import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { AvatarConta } from '../components/MenuLateral'

export type Cadastro = {
  razaoSocial?: string; documento?: string; email?: string; telefone?: string; whatsapp?: string; segmento?: string
  responsavel?: string; cargoResponsavel?: string; emailResponsavel?: string
  cep?: string; endereco?: string; cidade?: string; uf?: string; inicioContrato?: string; observacoes?: string
}
type EmpresaPerfil = {
  id: string; nome: string; site: string | null; plano: string; planoNome?: string; ativa: boolean; criadoEm: string
  logo: string | null; cadastro: Cadastro | null
}
type Plano = { slug: string; nome: string; ativo: boolean }

const SEGMENTOS = [
  'Advocacia', 'Contabilidade', 'Saúde e clínicas', 'Odontologia', 'Educação', 'Imobiliário', 'Construção',
  'Indústria', 'Distribuição e atacado', 'Varejo', 'E-commerce', 'Tecnologia', 'Serviços financeiros',
  'Seguros', 'Autopeças e automotivo', 'Alimentação', 'Beleza e estética', 'Turismo e hotelaria', 'Agronegócio', 'Outro',
]
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')

const digitos = (s: string) => s.replace(/\D/g, '')
function formatarDocumento(s: string) {
  const d = digitos(s)
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return s.trim()
}
function formatarTelefone(s: string) {
  const d = digitos(s)
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3')
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3')
  return s.trim()
}
const formatarCep = (s: string) => { const d = digitos(s); return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, '$1-$2') : s.trim() }
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

// Perfil da conta: o cadastro completo da empresa. Só a própria empresa (e a equipe Viti dentro dela) vê.
// O dono e a equipe admin+ editam; membro e editor da Viti só leem. Plano e início do contrato ficam com a equipe.
export default function PerfilConta({ empresaId, podeEditar, podeMudarPlano, aoMudar }: {
  empresaId: string; podeEditar: boolean; podeMudarPlano: boolean; aoMudar: (x: { nome?: string; logo?: string | null }) => void
}) {
  const [e, setE] = useState<EmpresaPerfil | null>(null)
  const [c, setC] = useState<Cadastro>({})
  const [nome, setNome] = useState('')
  const [site, setSite] = useState('')
  const [plano, setPlano] = useState('')
  const [planos, setPlanos] = useState<Plano[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    api<EmpresaPerfil>(`/api/empresas/${empresaId}`).then((x) => { setE(x); setC(x.cadastro ?? {}); setNome(x.nome); setSite(x.site ?? ''); setPlano(x.plano) })
    if (podeMudarPlano) api<Plano[]>('/api/planos').then(setPlanos).catch(() => {})
  }, [empresaId, podeMudarPlano])
  if (!e) return null

  const set = (campo: keyof Cadastro, v: string) => { setC((x) => ({ ...x, [campo]: v })); setMsg(null) }
  const campo = (rotulo: string, k: keyof Cadastro, extra: { tipo?: string; dica?: string; ao?: (s: string) => string; largo?: boolean; lista?: string } = {}) => (
    <label className={`campo${extra.largo ? ' largo' : ''}`}>
      {rotulo}
      <input type={extra.tipo ?? 'text'} value={c[k] ?? ''} disabled={!podeEditar} placeholder={extra.dica} list={extra.lista}
        onChange={(x) => set(k, x.target.value)} onBlur={extra.ao ? (x) => set(k, extra.ao!(x.target.value)) : undefined} />
    </label>
  )

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault(); setMsg(null); setSalvando(true)
    try {
      const corpo: Record<string, unknown> = { nome: nome.trim(), site: site.trim(), cadastro: c }
      if (podeMudarPlano && plano !== e.plano) corpo.plano = plano
      await api(`/api/empresas/${empresaId}`, { metodo: 'PATCH', corpo })
      setE({ ...e, nome: nome.trim(), site: site.trim(), plano, planoNome: planos.find((p) => p.slug === plano)?.nome ?? e.planoNome })
      aoMudar({ nome: nome.trim() })
      setMsg({ ok: true, texto: 'Cadastro salvo.' })
    } catch (x: any) { setMsg({ ok: false, texto: x.message }) }
    setSalvando(false)
  }

  return (
    <form onSubmit={salvar}>
      <div className="topo"><div><div className="eyebrow">Conta</div><h1>Perfil da conta</h1>
        <p className="sub">Cadastro da empresa. Só quem é desta conta enxerga estes dados.</p></div></div>

      <section className="cartao perfil-conta-cab">
        <AvatarConta nome={e.nome} logo={e.logo} tamanho={64} />
        <div className="perfil-conta-id">
          <h2>{e.nome}</h2>
          <div className="perfil-conta-meta">
            <span className="chip aprovada">{e.ativa ? 'Conta ativa' : 'Conta pausada'}</span>
            <span className="chip">Plano {e.planoNome ?? e.plano}</span>
            <span className="rotulo">Cliente desde {data(e.criadoEm)}</span>
          </div>
        </div>
        {podeEditar && <Link to="/conta/logo" className="btn pequeno">Trocar logo</Link>}
      </section>

      <section className="cartao bloco-form">
        <h2>Empresa</h2>
        <div className="grade-campos">
          <label className="campo">Nome da conta<input type="text" value={nome} disabled={!podeEditar} required minLength={2} onChange={(x) => { setNome(x.target.value); setMsg(null) }} /></label>
          {campo('Razão social', 'razaoSocial')}
          {campo('CNPJ ou CPF', 'documento', { dica: '00.000.000/0000-00', ao: formatarDocumento })}
          {campo('Segmento do negócio', 'segmento', { dica: 'Escolha ou escreva', lista: 'segmentos' })}
          <label className="campo largo">Site<input type="text" value={site} disabled={!podeEditar} placeholder="https://" onChange={(x) => { setSite(x.target.value); setMsg(null) }} /></label>
        </div>
        <datalist id="segmentos">{SEGMENTOS.map((s) => <option key={s} value={s} />)}</datalist>
      </section>

      <section className="cartao bloco-form">
        <h2>Contato</h2>
        <div className="grade-campos">
          {campo('E-mail da empresa', 'email', { tipo: 'email', dica: 'contato@empresa.com.br' })}
          {campo('Telefone', 'telefone', { tipo: 'tel', dica: '(00) 0000-0000', ao: formatarTelefone })}
          {campo('WhatsApp', 'whatsapp', { tipo: 'tel', dica: '(00) 00000-0000', ao: formatarTelefone })}
        </div>
      </section>

      <section className="cartao bloco-form">
        <h2>Responsável</h2>
        <div className="grade-campos">
          {campo('Nome', 'responsavel')}
          {campo('Cargo', 'cargoResponsavel')}
          {campo('E-mail', 'emailResponsavel', { tipo: 'email' })}
        </div>
      </section>

      <section className="cartao bloco-form">
        <h2>Endereço</h2>
        <div className="grade-campos">
          {campo('CEP', 'cep', { dica: '00000-000', ao: formatarCep })}
          {campo('Endereço', 'endereco', { largo: true, dica: 'Rua, número, complemento e bairro' })}
          {campo('Cidade', 'cidade')}
          <label className="campo">Estado
            <select className="selecao campo-select" value={c.uf ?? ''} disabled={!podeEditar} onChange={(x) => set('uf', x.target.value)}>
              <option value="">Selecione</option>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="cartao bloco-form">
        <h2>Plano e contrato</h2>
        <div className="grade-campos">
          <label className="campo">Plano contratado
            {podeMudarPlano && planos.length
              ? <select className="selecao campo-select" value={plano} onChange={(x) => { setPlano(x.target.value); setMsg(null) }}>
                  {planos.filter((p) => p.ativo || p.slug === e.plano).map((p) => <option key={p.slug} value={p.slug}>{p.nome}</option>)}
                </select>
              : <input type="text" value={e.planoNome ?? e.plano} disabled />}
          </label>
          <label className="campo">Início do contrato
            <input type="date" value={c.inicioContrato ?? ''} disabled={!podeMudarPlano} onChange={(x) => set('inicioContrato', x.target.value)} />
          </label>
          <label className="campo">Cliente desde<input type="text" value={data(e.criadoEm)} disabled /></label>
        </div>
        {!podeMudarPlano && <p className="sub" style={{ margin: 0 }}>Para mudar de plano, fale com a equipe Viti.</p>}
        <label className="campo largo">Observações<textarea rows={3} value={c.observacoes ?? ''} disabled={!podeEditar} onChange={(x) => set('observacoes', x.target.value)} /></label>
      </section>

      {podeEditar
        ? <div className="acoes barra-salvar">
            <button type="submit" className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar cadastro'}</button>
            {msg && <span className={msg.ok ? 'rotulo' : 'erro-msg'} role="status">{msg.texto}</span>}
          </div>
        : <p className="sub">Só o dono da conta altera estes dados.</p>}
    </form>
  )
}
