// Ícones de traço fino das redes (1.5 px), no padrão editorial Viti.
export function IconeRede({ rede, tamanho = 18 }: { rede: string; tamanho?: number }) {
  const p = { width: tamanho, height: tamanho, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (rede === 'instagram') return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r=".6" fill="currentColor" stroke="none" /></svg>
  if (rede === 'facebook') return <svg {...p}><path d="M14.5 8.5h2V5h-2.6C11.6 5 10.5 6.4 10.5 8.6V11H8v3.4h2.5V21h3.4v-6.6h2.6l.5-3.4h-3.1V9.3c0-.5.3-.8.6-.8z" /></svg>
  if (rede === 'linkedin') return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7.5 10.5V17M7.5 7.2v.1M11 17v-6.5M11 13.4c0-1.7 1.1-2.9 2.6-2.9s2.4 1 2.4 2.8V17" /></svg>
  if (rede === 'site' || rede === 'blog') return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></svg>
  return <svg {...p}><circle cx="12" cy="12" r="9" /></svg>
}

// Foto da conta conectada; sem foto, a inicial dentro de um anel fino.
export function Avatar({ foto, nome, tamanho = 40 }: { foto?: string | null; nome: string; tamanho?: number }) {
  const ini = nome.replace(/^@/, '').trim().charAt(0).toUpperCase() || '?'
  return (
    <span className="avatar" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.4 }}>
      {foto ? <img src={foto} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none' }} /> : null}
      <b>{ini}</b>
    </span>
  )
}
