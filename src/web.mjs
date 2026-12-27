export const esc = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])

export function layout(user, body) {
  const menu = user
    ? `${esc(user.name)} <a href="${user.role === 'organizer' ? '/organizador">Meus eventos' : '/ingressos">Meus ingressos'}</a>
       <form method="post" action="/sair"><button>Sair</button></form>`
    : '<a href="/login">Entrar</a><a href="/cadastro">Criar conta</a>'
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Catraca</title>
    <style>
    body{margin:auto;padding:1rem;max-width:62rem;background:#f7f6f0;color:#162f30;font:1rem/1.55 system-ui}
    nav{display:flex;align-items:center;gap:1rem;flex-wrap:wrap;border-bottom:2px solid;padding-bottom:1rem}
    nav a:first-child{margin-right:auto;font-size:1.5rem;font-weight:900;text-decoration:none}
    a{color:#06594d}article,section,main>form{background:white;border-radius:1rem;padding:1.4rem;margin:1rem 0}
    input,button{font:inherit;padding:.5rem;border:1px solid #788;border-radius:.4rem;max-width:100%;box-sizing:border-box}
    label{display:block;margin:.75rem 0}button{cursor:pointer;background:#07584d;color:white}
    </style><nav><a href="/">Catraca</a>${menu}</nav><main>${body}</main></html>`
}

export function authForm(register) {
  const title = register ? 'Criar conta' : 'Entrar'
  return `<h1>${title}</h1><form method="post">
    ${register ? '<label>Nome <input name="name" required></label>' : ''}
    <label>E-mail <input type="email" name="email" required></label>
    <label>Senha <input type="password" name="password" required></label>
    <button>${title}</button></form>`
}
