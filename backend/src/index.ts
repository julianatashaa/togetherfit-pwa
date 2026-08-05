import express from 'express'

const app = express()
const port = process.env.PORT ?? 3000

app.get('/', (_req, res) => {
  res.json({ status: 'TogetherFit backend stub' })
})

app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`)
})
