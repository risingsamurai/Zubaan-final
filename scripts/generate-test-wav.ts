// scripts/generate-test-wav.ts
// Generates a valid 2-second 16-bit 44.1kHz mono PCM WAV audio file for fake audio capture
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixturesDir = path.resolve(__dirname, '../fixtures');
if (!fs.existsSync(fixturesDir)) {
  fs.mkdirSync(fixturesDir, { recursive: true });
}

const wavPath = path.join(fixturesDir, 'customer-voice.wav');

const sampleRate = 44100;
const numChannels = 1;
const bitsPerSample = 16;
const durationSec = 2;
const numSamples = sampleRate * durationSec;
const dataSize = numSamples * numChannels * (bitsPerSample / 8);
const fileSize = 36 + dataSize;

const buffer = Buffer.alloc(44 + dataSize);

// RIFF header
buffer.write('RIFF', 0);
buffer.writeUInt32LE(fileSize, 4);
buffer.write('WAVE', 8);

// fmt chunk
buffer.write('fmt ', 12);
buffer.writeUInt32LE(16, 16); // subchunk1 size
buffer.writeUInt16LE(1, 20); // PCM
buffer.writeUInt16LE(numChannels, 22);
buffer.writeUInt32LE(sampleRate, 24);
buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28); // byte rate
buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32); // block align
buffer.writeUInt16LE(bitsPerSample, 34);

// data chunk
buffer.write('data', 36);
buffer.writeUInt32LE(dataSize, 40);

// Generate 440 Hz sine tone with fade-in and fade-out
for (let i = 0; i < numSamples; i++) {
  const t = i / sampleRate;
  const freq = 440;
  const sample = Math.sin(2 * Math.PI * freq * t);
  const intSample = Math.floor(sample * 32767 * 0.8);
  buffer.writeInt16LE(intSample, 44 + i * 2);
}

fs.writeFileSync(wavPath, buffer);
console.log('✓ Generated test audio WAV file at:', wavPath, `(${buffer.length} bytes)`);
