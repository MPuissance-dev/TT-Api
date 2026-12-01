import { closeDatabase, init_db } from './db/index.js'
import { createServer } from './server.js'

const app = async () => {
  try {
    console.log('----------- Mellinet-API ------------')
    await init_db()
    console.log('Base de données initialisée ✅')
    console.log("✨ Pour lancer le seed, exécutez 'npm run db:seed' ✨")
    console.log('Lancement du serveur.. 🚀')
    console.log('-------------------------------------')

    const fastify = await createServer()

    const port = Number(fastify.config.PORT)
    const host = fastify.config.HOST

    // In-flight requests finish before the database pool is released.
    const shutdown = async (signal: NodeJS.Signals) => {
      fastify.log.info(`${signal} reçu, arrêt du serveur...`)
      try {
        await fastify.close()
        await closeDatabase()
        process.exit(0)
      } catch (error) {
        fastify.log.error(error, "Erreur pendant l'arrêt")
        process.exit(1)
      }
    }
    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)

    await fastify.listen({ port, host })
    fastify.log.info(`⚡️ Listening on ${host}:${port}... ⚡️`)
  } catch (error) {
    console.error('Erreur au démarrage ❌', error)
    process.exit(1)
  }
}

app()
