import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const LIVEKIT_URL = process.env.LIVEKIT_URL || 'ws://localhost:7880';
const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || 'devkey';
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || 'secret';

// LiveKit HTTP URL for RoomServiceClient
const LIVEKIT_HTTP_URL = LIVEKIT_URL.replace('ws://', 'http://').replace('wss://', 'https://');
const roomService = new RoomServiceClient(LIVEKIT_HTTP_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Configuration endpoint
app.get('/api/config', (req, res) => {
  res.json({
    livekitUrl: LIVEKIT_URL,
    defaultRoom: 'Meeting-Room-1',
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

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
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
      livekitUrl: LIVEKIT_URL,
    });
  } catch (error) {
    console.error('Error creating token:', error);
    res.status(500).json({ error: 'Failed to generate token' });
  }
});

// Single Page Application fallback for all unmatched GET requests
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`Custom Meet is running!`);
  console.log(`Web UI URL:     http://localhost:${PORT}`);
  console.log(`LiveKit URL:    ${LIVEKIT_URL}`);
  console.log(`LiveKit API Key: ${LIVEKIT_API_KEY}`);
  console.log(`===============================================`);
});
