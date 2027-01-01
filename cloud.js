(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')

  async function request(path, body, userId) {
    const headers = { Accept: 'application/json' }
    if (userId) headers['X-Finora-User'] = userId
    if (body) headers['Content-Type'] = 'application/json'
    let response
    try {
      response = await fetch(path, {
        method: body ? 'POST' : 'GET', headers, credentials: 'same-origin',
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000),
        body: body && JSON.stringify(body)
      })
    } catch {
      throw new Error(t("Không kết nối được máy chủ Finora. Hãy thử lại khi có mạng."))
    }
    if (response.status === 409) throw new Error(t("Dữ liệu đã thay đổi trên thiết bị khác. Hãy đồng bộ lại."))
    if (response.status === 401 || response.status === 403)
      throw new Error(t("Phiên đăng nhập đã thay đổi. Hãy kiểm tra tài khoản Google."))
    if (path === '/api/config' && response.status === 404) return {configured:false}
    if (!response.ok) throw new Error((t("Máy chủ từ chối yêu cầu (HTTP")+" ") + response.status + ').')
    if (response.status === 204) return null
    if (!response.headers.get('content-type')?.includes('application/json'))
      throw new Error(t("Trang này chưa hỗ trợ đồng bộ Finora."))
    return response.json()
  }

  async function session() {
    const result = await request('/api/session')
    if (result === null) return null
    if (!result?.userId || typeof result.userId !== 'string' || typeof result.email !== 'string')
      throw new Error(t("Không thể xác minh phiên đăng nhập."))
    return result
  }

  async function signIn() {
    const callback = new URL(location.pathname, location.origin)
    callback.searchParams.set('connect', 'google')
    callback.hash = location.hash
    const result = await request('/api/auth/sign-in/social', {
      provider: 'google', callbackURL: callback.href, disableRedirect: true,
      errorCallbackURL: location.origin + location.pathname + '?connect=failed'
    })
    const target = new URL(result.url)
    if (target.origin !== 'https://accounts.google.com') throw new Error(t("Địa chỉ đăng nhập Google không hợp lệ."))
    // Only resume an explicit sync request in the tab that initiated sign-in.
    try { sessionStorage.setItem('finora.connectAt', String(Date.now())) } catch {}
    location.assign(target.href)
  }

  function forUser(userId) {
    async function read() {
      const row = await request('/api/profile', undefined, userId)
      if (row?.revision === 0 && row.data === null) return row
      if (!Number.isSafeInteger(row?.revision) || row.revision < 1 || row.data?.demo !== false)
        throw new Error(t("Hồ sơ đồng bộ không hợp lệ."))
      return {data:StoragePFM.validate(row.data), revision:row.revision}
    }
    async function write(data, expectedRevision) {
      const payload = StoragePFM.validate(data)
      if (payload.demo) throw new Error(t("Không thể đồng bộ dữ liệu mẫu."))
      const result = await request('/api/profile', {data:payload,expectedRevision}, userId)
      if (result?.revision !== expectedRevision + 1) throw new Error(t("Chưa xác nhận được phiên bản đã lưu."))
      return result.revision
    }
    return {read,write}
  }

  globalThis.CloudPFM = Object.freeze({
    configured:async () => (await request('/api/config'))?.configured === true,
    signIn, session, forUser,
    signOut:() => request('/api/auth/sign-out', {})
  })
})()
