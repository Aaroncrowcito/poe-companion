// Proceso aparte (utilityProcess) donde corre el motor de Path of Building. Así un cálculo
// largo o un fallo del motor nunca bloquea ni tumba la app.
import { LuaHost } from './luaHost'

interface Req {
  id: number
  type: 'boot' | 'call'
  root?: string
  bridge?: string
  fn?: string
  args?: unknown
}

let host: LuaHost | null = null
const port = process.parentPort

port.on('message', (e) => {
  const m = e.data as Req
  try {
    if (m.type === 'boot') {
      host = new LuaHost(m.root!)
      host.boot(m.bridge!)
      port.postMessage({ id: m.id, ok: true })
    } else {
      if (!host) throw new Error('El motor no está arrancado')
      port.postMessage({ id: m.id, ok: true, result: host.call(m.fn!, m.args) })
    }
  } catch (err) {
    port.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})
