import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import multer from 'multer';
import { config } from './config.js';
import routes from './routes/index.js';
import quick from './routes/quick.js';
import { lenientInput } from './middleware/lenientInput.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

if (config.isProd) app.set('trust proxy', 1); // behind a platform proxy (rate limiting / IPs)

app.use(helmet());
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()) }));

// body parsers: JSON, x-www-form-urlencoded and Postman form-data (text fields only, no files)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(multer({ limits: { fileSize: 1, files: 0, fields: 50 } }).none());
app.use(lenientInput);

// never write passwords / tokens (which may be in the query string) to the logs
morgan.token('safe-url', (req) => req.originalUrl.replace(/(password|newPassword|currentPassword|token)=[^&]*/gi, '$1=***'));
if (!config.isTest) {
  app.use(morgan(config.isProd
    ? ':remote-addr ":method :safe-url" :status :res[content-length] - :response-time ms'
    : ':method :safe-url :status :response-time ms'));
}

app.get('/health', (req, res) => res.json({ success: true, status: 'ok', uptime: process.uptime() }));
app.use('/api', routes);
app.use('/', quick); // short demo URLs: /user/create, /appointment/book, ...

app.use(notFound);
app.use(errorHandler);

export default app;
