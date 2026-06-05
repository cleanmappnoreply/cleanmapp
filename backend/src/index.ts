import express from 'express';
import dotenv from 'dotenv';
dotenv.config();

import { globalMiddlewares, errorMiddleware } from './middlewares';

const app  = express();
const PORT = process.env.PORT || 3000;

globalMiddlewares(app);

app.get('/', (_req, res) => res.json({ status: 'ok', servicio: 'CleanMap API', version: '1.0.0' }));

app.use(errorMiddleware);

app.listen(PORT, () => {
    console.log(`[CleanMap] Backend escuchando en http://localhost:${PORT}`);
});

export default app;
