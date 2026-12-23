import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import treeRoutes from './routes/tree.js';
import redemptionRoutes from './routes/redemption.js';
import integrationsRoutes from './routes/integrations.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import aiRoutes from './routes/ai.js';
import { attachUser } from './middleware/auth.js';
import { traceMiddleware } from './middleware/trace.js';
import { errorHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, '../dist');

const app = express();
const PORT = process.env.PORT || 8080;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(traceMiddleware);
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(attachUser);

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/tree', treeRoutes);
app.use('/api/v1/redemption', redemptionRoutes);
app.use('/api/v1/integrations', integrationsRoutes);
app.use('/api/v1/tasks', integrationsRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/ai', aiRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    project: 'CSH-HealthBank',
    env: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString()
  });
});

// Serve static frontend if built
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

// Global error handler & JSON syntax error guard
app.use(errorHandler);

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[CSH-HealthBank] Backend API running at http://0.0.0.0:${PORT}`);
  if (fs.existsSync(distPath)) {
    console.log(`[CSH-HealthBank] Web App available at http://0.0.0.0:${PORT}`);
  }
});

// Keep event loop active
setInterval(() => {}, 1000 * 60 * 60);

export default app;
