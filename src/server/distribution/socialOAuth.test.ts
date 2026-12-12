import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSocialAuthorizeUrl,
  consumeSocialOAuthState,
  createSocialOAuthState,
  deleteSocialSessionToken,
  getSocialRedirectUri,
  getSocialSessionStatus,
  getSocialSessionToken,
  parseCookieHeader,
  renderSocialOAuthCallbackHtml,
  saveSocialSessionToken,
} from './socialOAuth';

test('createSocialOAuthState + consumeSocialOAuthState enforce single-use browser-bound CSRF nonce and platform lock', () => {
  const { state, nonce, codeChallenge } = createSocialOAuthState('tiktok');
  assert.ok(state.length >= 32);
  assert.ok(nonce.length >= 32);
  assert.ok(codeChallenge && codeChallenge.length >= 32);

  // Wrong platform or wrong nonce rejected (and consumes state on first attempt)
  const wrongNonce = createSocialOAuthState('youtube');
  assert.equal(consumeSocialOAuthState('youtube', wrongNonce.state, 'bad-nonce').ok, false);
  // Replay with right nonce still rejected (single-use)
  assert.equal(consumeSocialOAuthState('youtube', wrongNonce.state, wrongNonce.nonce).ok, false);

  // Valid TikTok consumption returns PKCE verifier once
  const ok = consumeSocialOAuthState('tiktok', state, nonce);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.ok(ok.codeVerifier && ok.codeVerifier.length >= 32);
  assert.equal(consumeSocialOAuthState('tiktok', state, nonce).ok, false);
});

test('in-memory short-lived session tokens never leak into status payload and clear cleanly on disconnect', () => {
  const sid = 'test-social-sid-1';
  saveSocialSessionToken(sid, 'youtube', {
    accessToken: 'secret-token-never-expose',
    expiresInSeconds: 1800,
    accountLabel: 'Demo Channel',
  });

  const stored = getSocialSessionToken(sid, 'youtube');
  assert.equal(stored?.accessToken, 'secret-token-never-expose');

  const status = getSocialSessionStatus(sid);
  const yt = status.find((s) => s.platform === 'youtube');
  assert.equal(yt?.connected, true);
  assert.equal(yt?.accountLabel, 'Demo Channel');
  assert.equal(JSON.stringify(status).includes('secret-token-never-expose'), false);

  deleteSocialSessionToken(sid, 'youtube');
  assert.equal(getSocialSessionToken(sid, 'youtube'), null);
});

test('getSocialRedirectUri uses APP_URL and renderSocialOAuthCallbackHtml escapes unsafe characters', () => {
  const prevAppUrl = process.env['APP_URL'];
  const prevYt = process.env['YOUTUBE_CLIENT_ID'];
  try {
    process.env['APP_URL'] = 'https://example-preview.run.app/';
    process.env['YOUTUBE_CLIENT_ID'] = 'yt-client-demo';

    assert.equal(getSocialRedirectUri('youtube'), 'https://example-preview.run.app/auth/social/youtube/callback');
    assert.equal(getSocialRedirectUri('tiktok'), 'https://example-preview.run.app/auth/social/tiktok/callback');
    assert.equal(getSocialRedirectUri('instagram'), 'https://example-preview.run.app/auth/social/instagram/callback');

    const authUrl = buildSocialAuthorizeUrl('youtube', 'state123');
    assert.ok(authUrl?.includes('youtube.upload'));
    assert.ok(authUrl?.includes(encodeURIComponent('https://example-preview.run.app/auth/social/youtube/callback')));
    assert.ok(authUrl?.includes('access_type=online'));

    const html = renderSocialOAuthCallbackHtml('instagram', false, '</script><script>alert(1)</script>');
    assert.equal(html.includes('</script><script>alert(1)'), false);
    assert.ok(html.includes('window.location.origin'));
    assert.equal(parseCookieHeader('a=1; social_oauth_session=abc%20123')['social_oauth_session'], 'abc 123');
  } finally {
    if (prevAppUrl === undefined) delete process.env['APP_URL'];
    else process.env['APP_URL'] = prevAppUrl;
    if (prevYt === undefined) delete process.env['YOUTUBE_CLIENT_ID'];
    else process.env['YOUTUBE_CLIENT_ID'] = prevYt;
  }
});
