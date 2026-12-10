import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { io as createSocketClient } from 'socket.io-client';
import { createApp, type AppInstance } from '../src/app.js';

// Minimal valid 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function apiJson(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

describe('Ember Dating App API Integration', () => {
  let instance: AppInstance;
  let baseUrl = '';
  let tmpDir = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-test-'));
    instance = createApp({
      dbPath: path.join(tmpDir, 'test.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      seedPhotosDir: path.join(tmpDir, 'seed-photos'),
      seedDemo: true,
      serveClient: false,
    });

    await new Promise<void>((resolve) => {
      instance.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.httpServer.address();
    assert(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves root status, health, meta options, and seeded demo accounts', async () => {
    const root = await apiJson(baseUrl, '/');
    assert.equal(root.status, 200);
    assert.equal(root.data.ok, true);
    assert.equal(root.data.service, 'ember-api');

    const health = await apiJson(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.db, 'connected');

    const doubleSlashHealth = await apiJson(baseUrl, '//api/health');
    assert.equal(doubleSlashHealth.status, 200);
    assert.equal(doubleSlashHealth.data.ok, true);

    const notFound = await apiJson(baseUrl, '/api/unknown-endpoint');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.error, 'API endpoint not found');

    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonData = (await badJsonRes.json()) as Record<string, any>;
    assert.equal(badJsonData.error, 'Invalid JSON request body');

    const options = await apiJson(baseUrl, '/api/meta/options');
    assert.equal(options.status, 200);
    assert.ok(Array.isArray(options.data.interestsCatalog));
    assert.ok(options.data.interestsCatalog.length >= 10);

    const demos = await apiJson(baseUrl, '/api/auth/demo-accounts');
    assert.equal(demos.status, 200);
    assert.equal(demos.data.accounts.length, 2);
  });

  it('authenticates seeded demo user Maya and exposes pre-seeded matches and likes', async () => {
    const login = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'maya@ember.app', password: 'demo1234' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);
    assert.equal(login.data.user.name, 'Maya');

    const likes = await apiJson(baseUrl, '/api/likes/received', { token: login.data.token });
    assert.equal(likes.status, 200);
    assert.ok(likes.data.likes.length >= 3);

    const matches = await apiJson(baseUrl, '/api/matches', { token: login.data.token });
    assert.equal(matches.status, 200);
    assert.ok(matches.data.matches.some((m: any) => m.partner.name === 'Kabir'));
  });

  it('enforces 18+ age validation and duplicate email rejection on registration', async () => {
    const underage = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        email: 'kid@example.com',
        password: 'password123',
        name: 'Too Young',
        birthdate: '2015-01-01',
        gender: 'woman',
      },
    });
    assert.equal(underage.status, 400);

    const dup = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        email: 'maya@ember.app',
        password: 'password123',
        name: 'Maya Two',
        birthdate: '1999-01-01',
        gender: 'woman',
      },
    });
    assert.equal(dup.status, 409);
  });

  it('supports full user journey: register, onboard, photo upload/reorder/verify, discover, rewind, match, chat, and safety', async () => {
    // 1. Register two new users
    const regA = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        email: 'riya.test@example.com',
        password: 'secret123',
        name: 'Riya',
        birthdate: '1999-05-10',
        gender: 'woman',
        interestedIn: 'men',
        city: 'Mumbai',
      },
    });
    assert.equal(regA.status, 201);
    const tokenA = regA.data.token as string;
    const idA = regA.data.user.id as string;

    const regB = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        email: 'arjun.test@example.com',
        password: 'secret123',
        name: 'Arjun',
        birthdate: '1998-03-14',
        gender: 'man',
        interestedIn: 'women',
        city: 'Mumbai',
      },
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.data.token as string;
    const idB = regB.data.user.id as string;

    // 2. Update profile, preferences & complete onboarding
    await apiJson(baseUrl, '/api/profile', {
      method: 'PUT',
      token: tokenA,
      body: {
        bio: 'Love filter coffee, architecture walks, and sunset playlists.',
        jobTitle: 'Product Lead',
        interests: ['Specialty Coffee', 'Architecture', 'Travel'],
        prompts: [{ prompt: 'My ideal Sunday looks like...', answer: 'Coffee and books.' }],
      },
    });
    await apiJson(baseUrl, '/api/profile/complete-onboarding', {
      method: 'POST',
      token: tokenA,
    });

    await apiJson(baseUrl, '/api/profile', {
      method: 'PUT',
      token: tokenB,
      body: {
        bio: 'Guitarist, runner, and weekend chef.',
        interests: ['Specialty Coffee', 'Cooking', 'Travel'],
      },
    });
    await apiJson(baseUrl, '/api/profile/complete-onboarding', {
      method: 'POST',
      token: tokenB,
    });

    // 3. Upload 2 photos for A, reorder, verify, delete 1
    const fd1 = new FormData();
    fd1.append('photo', new Blob([TINY_PNG], { type: 'image/png' }), 'p1.png');
    const up1 = await fetch(`${baseUrl}/api/profile/photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: fd1,
    });
    assert.equal(up1.status, 201);
    const up1Json = (await up1.json()) as any;
    const photo1Id = up1Json.photo.id as string;

    const fd2 = new FormData();
    fd2.append('photo', new Blob([TINY_PNG], { type: 'image/png' }), 'p2.png');
    const up2 = await fetch(`${baseUrl}/api/profile/photos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: fd2,
    });
    assert.equal(up2.status, 201);
    const up2Json = (await up2.json()) as any;
    const photo2Id = up2Json.photo.id as string;

    const reorder = await apiJson(baseUrl, '/api/profile/photos/reorder', {
      method: 'PUT',
      token: tokenA,
      body: { photoIds: [photo2Id, photo1Id] },
    });
    assert.equal(reorder.status, 200);
    assert.equal(reorder.data.photos[0].id, photo2Id);

    const verify = await apiJson(baseUrl, '/api/profile/verify', {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.data.user.isVerified, true);

    const delPhoto = await apiJson(baseUrl, `/api/profile/photos/${photo1Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delPhoto.status, 200);
    assert.equal(delPhoto.data.photos.length, 1);

    // 4. Discovery & Rewind
    const feedA = await apiJson(baseUrl, '/api/discover', { token: tokenA });
    assert.equal(feedA.status, 200);
    assert.ok(feedA.data.profiles.some((p: any) => p.id === idB));

    const passB = await apiJson(baseUrl, '/api/swipes', {
      method: 'POST',
      token: tokenA,
      body: { targetId: idB, direction: 'pass' },
    });
    assert.equal(passB.status, 200);
    assert.equal(passB.data.matched, false);

    const feedAfterPass = await apiJson(baseUrl, '/api/discover', { token: tokenA });
    assert.ok(!feedAfterPass.data.profiles.some((p: any) => p.id === idB));

    const rewind = await apiJson(baseUrl, '/api/swipes/rewind', {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(rewind.status, 200);
    assert.equal(rewind.data.rewoundTargetId, idB);

    // 5. Mutual match
    const bLikesA = await apiJson(baseUrl, '/api/swipes', {
      method: 'POST',
      token: tokenB,
      body: { targetId: idA, direction: 'super_like' },
    });
    assert.equal(bLikesA.status, 200);
    assert.equal(bLikesA.data.matched, false);

    const aLikesB = await apiJson(baseUrl, '/api/swipes', {
      method: 'POST',
      token: tokenA,
      body: { targetId: idB, direction: 'like' },
    });
    assert.equal(aLikesB.status, 200);
    assert.equal(aLikesB.data.matched, true);
    assert.ok(aLikesB.data.match.id);
    const matchId = aLikesB.data.match.id as string;

    // 6. Messaging & Read receipts
    const msgRes = await apiJson(baseUrl, `/api/matches/${matchId}/messages`, {
      method: 'POST',
      token: tokenA,
      body: { content: 'Hey Arjun! Love your Sunday playlist vibe.' },
    });
    assert.equal(msgRes.status, 201);

    const bMessages = await apiJson(baseUrl, `/api/matches/${matchId}/messages`, {
      token: tokenB,
    });
    assert.equal(bMessages.status, 200);
    assert.equal(bMessages.data.messages.length, 1);

    const markRead = await apiJson(baseUrl, `/api/matches/${matchId}/read`, {
      method: 'POST',
      token: tokenB,
    });
    assert.equal(markRead.status, 200);
    assert.equal(markRead.data.updated, 1);

    // 7. Safety: report & block removes match and hides user
    const reportRes = await apiJson(baseUrl, '/api/safety/report', {
      method: 'POST',
      token: tokenA,
      body: { userId: idB, reason: 'spam', details: 'Test safety check', alsoBlock: true },
    });
    assert.equal(reportRes.status, 201);

    const aMatchesAfter = await apiJson(baseUrl, '/api/matches', { token: tokenA });
    assert.ok(!aMatchesAfter.data.matches.some((m: any) => m.id === matchId));

    const blocksList = await apiJson(baseUrl, '/api/safety/blocks', { token: tokenA });
    assert.ok(blocksList.data.blocks.some((b: any) => b.userId === idB));
  });

  it('delivers real-time match notifications, typing indicators, messages, and read receipts over Socket.io', async () => {
    const mayaLogin = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'maya@ember.app', password: 'demo1234' },
    });
    const aaravLogin = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'aarav@ember.app', password: 'demo1234' },
    });
    const mayaToken = mayaLogin.data.token as string;
    const aaravToken = aaravLogin.data.token as string;
    const aaravId = aaravLogin.data.user.id as string;

    // Unauthenticated socket should be rejected
    const unauthSocket = createSocketClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise<void>((resolve) => {
      unauthSocket.on('connect_error', () => {
        unauthSocket.close();
        resolve();
      });
    });

    const mayaSocket = createSocketClient(baseUrl, {
      auth: { token: mayaToken },
      transports: ['websocket'],
    });
    const aaravSocket = createSocketClient(baseUrl, {
      auth: { token: aaravToken },
      transports: ['websocket'],
    });

    await Promise.all([
      new Promise<void>((res) => mayaSocket.on('connect', () => res())),
      new Promise<void>((res) => aaravSocket.on('connect', () => res())),
    ]);

    try {
      // Aarav already super-liked Maya in seed data; Maya swiping right creates a real-time match:new event!
      const matchPromise = new Promise<any>((resolve) => {
        aaravSocket.once('match:new', (match) => resolve(match));
      });

      const swipeRes = await apiJson(baseUrl, '/api/swipes', {
        method: 'POST',
        token: mayaToken,
        body: { targetId: aaravId, direction: 'like' },
      });
      assert.equal(swipeRes.status, 200);
      assert.equal(swipeRes.data.matched, true);
      const matchId = swipeRes.data.match.id as string;

      const pushedMatch = await matchPromise;
      assert.equal(pushedMatch.id, matchId);
      assert.equal(pushedMatch.partner.name, 'Maya');

      // Typing indicator
      const typingPromise = new Promise<any>((resolve) => {
        aaravSocket.once('typing:update', (payload) => resolve(payload));
      });
      mayaSocket.emit('typing:start', { matchId });
      const typingEvt = await typingPromise;
      assert.equal(typingEvt.matchId, matchId);
      assert.equal(typingEvt.isTyping, true);

      // Send message over Socket.io
      const newMsgPromise = new Promise<any>((resolve) => {
        aaravSocket.once('message:new', (msg) => resolve(msg));
      });
      const ack = await new Promise<any>((resolve) => {
        mayaSocket.emit(
          'message:send',
          { matchId, content: 'Real-time hello over Socket.io!' },
          (res: any) => resolve(res),
        );
      });
      assert.equal(ack.ok, true);
      const deliveredMsg = await newMsgPromise;
      assert.equal(deliveredMsg.content, 'Real-time hello over Socket.io!');

      // Send malformed non-string matchId should safely return error ack without crashing
      const badMsgAck = await new Promise<any>((resolve) => {
        mayaSocket.emit(
          'message:send',
          { matchId: { bad: true }, content: 'hi' },
          (res: any) => resolve(res),
        );
      });
      assert.equal(badMsgAck.ok, false);

      // Read receipt over Socket.io
      const readPromise = new Promise<any>((resolve) => {
        mayaSocket.once('messages:read', (payload) => resolve(payload));
      });
      aaravSocket.emit('messages:read', { matchId });
      const readEvt = await readPromise;
      assert.equal(readEvt.matchId, matchId);
    } finally {
      mayaSocket.close();
      aaravSocket.close();
    }
  });
});
