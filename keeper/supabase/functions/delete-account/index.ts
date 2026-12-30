// Deletes the caller's files, then the account. Every table cascades from auth.users.
import { HttpError, serve } from '../_shared/http.ts'

serve(async (body, { user, admin }) => {
  if ((body as { confirm?: unknown } | null)?.confirm !== 'DELETE') throw new HttpError(400, 'not_confirmed')
  const vault = admin.storage.from('vault')
  for (const folder of ['files', 'images']) {
    for (;;) {
      const { data, error } = await vault.list(`${user.id}/${folder}`, { limit: 100 })
      if (error) throw error
      if (!data.length) break
      const { data: removed, error: failed } = await vault.remove(data.map((f) => `${user.id}/${folder}/${f.name}`))
      if (failed) throw failed
      if (!removed.length) throw new Error('Storage removed nothing')
    }
  }
  const { error } = await admin.auth.admin.deleteUser(user.id)
  if (error) throw error
  return { deleted: true }
})
