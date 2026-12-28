'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const requestForm = byId('request-form'), changeForm = byId('change-form'), status = byId('status');
  const params = new URLSearchParams(location.hash.slice(1));
  let recoveryToken = params.get('type') === 'recovery' ? params.get('access_token') : null;
  const hasError = params.has('error') || params.has('error_code');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const redirect = new URL('reset-password.html', location.href).href;
  const setStatus = message => { status.textContent = message; };
  async function send(path, method, data, token) {
    const headers = {apikey: SUPABASE_KEY, 'Content-Type': 'application/json'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(SUPABASE_URL + path, { method, headers, body: JSON.stringify(data), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) {
      const error = new Error('Request failed'); error.status = response.status;
      throw error;
    }
  }
  async function submit(form, operation) {
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try { await operation(); } finally { button.disabled = false; }
  }
  if (recoveryToken) {
    requestForm.hidden = true; changeForm.hidden = false;
    byId('heading').textContent = 'Choose a new password';
    byId('intro').textContent = 'Enter a new password of at least 12 characters. It is sent only to Supabase.';
  } else if (hasError) {
    setStatus('This recovery link is invalid or expired. Request a new one.');
  }
  requestForm.addEventListener('submit', event => {
    event.preventDefault();
    submit(requestForm, async () => {
      setStatus('Sending recovery request…');
      try {
        await send('/auth/v1/recover?redirect_to=' + encodeURIComponent(redirect), 'POST', {email: byId('email').value.trim()});
        setStatus('If your account is eligible, check your inbox and spam folder for a recovery link.');
      } catch (error) {
        setStatus(error.status === 429 ? 'Too many requests. Wait before retrying.' : 'Recovery email could not be requested. Please try later or contact your administrator.');
      }
    });
  });
  changeForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!recoveryToken) { setStatus('Request a new recovery link.'); return; }
    const password = byId('password').value;
    if (password.length < 12 || password !== byId('confirm').value) { setStatus('Use at least 12 characters and ensure both passwords match.'); return; }
    submit(changeForm, async () => {
      setStatus('Updating password…');
      try {
        await send('/auth/v1/user', 'PUT', {password}, recoveryToken);
        recoveryToken = null;
        try { sessionStorage.removeItem('sw5-session:' + SUPABASE_URL); } catch {}
        changeForm.reset(); changeForm.hidden = true;
        byId('heading').textContent = 'Password updated';
        byId('intro').textContent = 'You can now sign in with your new password.';
        setStatus('Your password has been updated. Return to sign in.');
      } catch (error) {
        setStatus(error.status === 401 || error.status === 403 ? 'Recovery link expired or invalid. Return to this page to request a new link.' : 'Password update failed. Choose a different password or request a new recovery link.');
      }
    });
  });
})();
