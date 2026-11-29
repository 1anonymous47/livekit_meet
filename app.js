import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

// Load environment configuration from .env file
dotenv.config();

// Centralized application configuration loaded from environment
const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  livekitUrl: process.env.LIVEKIT_URL || 'ws://localhost:7880',
  apiKey: process.env.LIVEKIT_API_KEY || 'devkey',
  apiSecret: process.env.LIVEKIT_API_SECRET || 'secret',
  defaultRoom: process.env.DEFAULT_ROOM || 'Meeting-Room-1',
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// LiveKit HTTP URL for RoomServiceClient
const livekitHttpUrl = config.livekitUrl.replace('ws://', 'http://').replace('wss://', 'https://');
const roomService = new RoomServiceClient(livekitHttpUrl, config.apiKey, config.apiSecret);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'allow' }));

// Dedicated handler for ACME HTTP-01 Challenge (Let's Encrypt, ZeroSSL, etc.)
app.get('/.well-known/acme-challenge/:token', (req, res) => {
  const token = req.params.token;
  const searchPaths = [
    path.join(__dirname, '.well-known', 'acme-challenge', token),
    path.join(__dirname, 'public', '.well-known', 'acme-challenge', token),
    path.join(__dirname, '..', '.well-known', 'acme-challenge', token),
    path.join(__dirname, '..', 'public_html', '.well-known', 'acme-challenge', token),
  ];

  for (const filePath of searchPaths) {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      const content = fs.readFileSync(filePath);
      return res.send(content);
    }
  }

  return res.status(404).type('text/plain').send('ACME challenge token not found.');
});

// Configuration endpoint
app.get('/api/config', (req, res) => {
  res.json({
    livekitUrl: config.livekitUrl,
    defaultRoom: config.defaultRoom,
  });
});

// Active rooms endpoint
app.get('/api/rooms', async (req, res) => {
  try {
    const rooms = await roomService.listRooms();
    res.json({
      rooms: rooms.map((r) => ({
        name: r.name,
        numParticipants: r.numParticipants,
        creationTime: r.creationTime ? Number(r.creationTime) : 0,
      })),
    });
  } catch (error) {
    console.warn('Could not list rooms from LiveKit:', error.message);
    res.json({ rooms: [] });
  }
});

// Token generation endpoint
app.post('/api/token', async (req, res) => {
  try {
    const { roomName, identity, name } = req.body;

    if (!roomName || !identity) {
      return res.status(400).json({ error: 'roomName and identity are required.' });
    }

    const at = new AccessToken(config.apiKey, config.apiSecret, {
      identity,
      name: name || identity,
      ttl: '6h',
    });

    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    res.json({
      token,
      roomName,
      identity,
      name: name || identity,
      livekitUrl: config.livekitUrl,
    });
  } catch (error) {
    console.error('Error creating token:', error);
    res.status(500).json({ error: 'Failed to generate token' });
  }
});

// SSL and domain verification handler (.well-known, fileauth.txt, etc.)
app.use((req, res, next) => {
  const requestedFile = req.path.replace(/^\/+/, '');
  if (!requestedFile) return next();

  // Search locations for verification / authorization files
  const searchPaths = [
    path.join(__dirname, 'public', requestedFile),
    path.join(__dirname, requestedFile),
    path.join(__dirname, '..', requestedFile),
    path.join(__dirname, '..', 'public_html', requestedFile),
  ];

  for (const filePath of searchPaths) {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return res.sendFile(path.resolve(filePath));
    }
  }

  // If request is for an SSL verification file (.txt or fileauth or .well-known)
  // but the file does not exist, do NOT return index.html (SPA). Return a 404 instead.
  if (
    requestedFile.includes('fileauth') ||
    requestedFile.includes('.well-known') ||
    requestedFile.endsWith('.txt')
  ) {
    return res.status(404).type('text/plain').send('Verification file not found on server.');
  }

  next();
});

// Single Page Application fallback for all unmatched GET requests
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(config.port, () => {
  console.log(`===============================================`);
  console.log(`Custom Meet is running!`);
  console.log(`Web UI URL:      http://localhost:${config.port}`);
  console.log(`LiveKit URL:     ${config.livekitUrl}`);
  console.log(`LiveKit API Key: ${config.apiKey}`);
  console.log(`===============================================`);
});

export default app;
