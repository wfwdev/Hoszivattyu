import { esc } from '../util.js';

const MSG = {
  'auth/invalid-credential': 'Hibás e-mail-cím vagy jelszó.',
  'auth/invalid-email': 'Hibás e-mail-cím.',
  'auth/too-many-requests': 'Túl sok próbálkozás. Várj pár percet, és próbáld újra.',
  'auth/network-request-failed': 'Nincs internetkapcsolat.',
};

export function html() {
  return `
  <form class="card login" id="loginForm">
    <img src="icons/icon-192.png" alt="">
    <h1>Hőszivattyú-napló</h1>
    <div id="loginErr"></div>
    <input type="email" name="email" placeholder="E-mail" autocomplete="username" required>
    <input type="password" name="password" placeholder="Jelszó" autocomplete="current-password" required>
    <button class="primary block" type="submit">Belépés</button>
  </form>`;
}

export function mount(root, ctx) {
  const f = root.querySelector('#loginForm');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await ctx.store.signIn(f.email.value.trim(), f.password.value);
    } catch (err) {
      root.querySelector('#loginErr').innerHTML = `<div class="msg err">${esc(MSG[err.code] || err.message)}</div>`;
      btn.disabled = false;
    }
  });
}
