// Next.js আর Socket.io একসাথে চালানোর সার্ভার
const { createServer } = require('http');
const next = require('next');
const { Server } = require('socket.io');
const { checkMessage } = require('./lib/filter');

const dev = !process.argv.includes('--prod');
const port = parseInt(process.env.PORT || '3000', 10);
const hostname = '0.0.0.0';

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => handle(req, res));
  const io = new Server(httpServer);

  let waiting = null;          // যে ইউজার পার্টনারের জন্য অপেক্ষা করছে
  const partners = new Map();  // socket.id -> পার্টনারের socket
  const lastMsg = new Map();   // spam ঠেকানোর জন্য: socket.id -> সাম্প্রতিক মেসেজের সময়গুলো
  const MAX_MSGS = 8;          // ৪ সেকেন্ডে সর্বোচ্চ ৮টা মেসেজ
  const WINDOW_MS = 4000;

  function sendOnlineCount() {
    io.emit('online', io.engine.clientsCount);
  }

  // জোড়া ভেঙে দেওয়া
  function leave(socket) {
    if (waiting && waiting.id === socket.id) waiting = null;
    const partner = partners.get(socket.id);
    if (partner) {
      partners.delete(socket.id);
      partners.delete(partner.id);
      partner.emit('partner-left');
    }
  }

  // নতুন পার্টনার খোঁজা
  function findPartner(socket) {
    leave(socket);
    if (waiting && waiting.connected && waiting.id !== socket.id) {
      const other = waiting;
      waiting = null;
      partners.set(socket.id, other);
      partners.set(other.id, socket);
      socket.emit('matched');
      other.emit('matched');
    } else {
      waiting = socket;
      socket.emit('waiting');
    }
  }

  io.on('connection', (socket) => {
    sendOnlineCount();

    socket.on('find', () => findPartner(socket));

    // মেসেজ: { id, text, replyTo: { id, text } অথবা null }
    // ack: মেসেজ সার্ভারে পৌঁছালে পাঠানো জনকে জানানো হয় (✓ পাঠানো হয়েছে)
    socket.on('message', (data, ack) => {
      const reply = (ok, blocked) => typeof ack === 'function' && ack({ ok, blocked });
      if (!data || typeof data.text !== 'string' || typeof data.id !== 'string') return reply(false);
      const text = data.text.trim().slice(0, 500);
      if (!text) return reply(false);
      const id = data.id.slice(0, 40);

      // খারাপ শব্দ বা ব্যক্তিগত তথ্য থাকলে পাঠানো হবে না
      const check = checkMessage(text);
      if (!check.ok) return reply(false, check.reason);

      let replyTo = null;
      if (data.replyTo && typeof data.replyTo.id === 'string' && typeof data.replyTo.text === 'string') {
        replyTo = { id: data.replyTo.id.slice(0, 40), text: data.replyTo.text.slice(0, 120) };
      }

      const now = Date.now();
      const recent = (lastMsg.get(socket.id) || []).filter((t) => now - t < WINDOW_MS);
      if (recent.length >= MAX_MSGS) {
        socket.emit('slow-down'); // খুব দ্রুত পাঠাচ্ছে
        return reply(false);
      }
      recent.push(now);
      lastMsg.set(socket.id, recent);

      const partner = partners.get(socket.id);
      if (!partner) return reply(false);
      partner.emit('message', { id, text, replyTo });
      reply(true);
    });

    // Stranger এর ফোনে মেসেজ পৌঁছেছে / Stranger মেসেজ দেখেছে
    for (const event of ['delivered', 'seen']) {
      socket.on(event, (data) => {
        if (!data || typeof data.id !== 'string') return;
        const partner = partners.get(socket.id);
        if (partner) partner.emit(event, { id: data.id.slice(0, 40) });
      });
    }

    // রিঅ্যাকশন: { id, emoji } — emoji null হলে রিঅ্যাকশন মুছে যাবে
    const EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'];
    socket.on('react', (data) => {
      if (!data || typeof data.id !== 'string') return;
      const emoji = EMOJIS.includes(data.emoji) ? data.emoji : null;
      const partner = partners.get(socket.id);
      if (partner) partner.emit('react', { id: data.id.slice(0, 40), emoji });
    });

    socket.on('typing', () => {
      const partner = partners.get(socket.id);
      if (partner) partner.emit('typing');
    });

    socket.on('stop', () => leave(socket));

    socket.on('disconnect', () => {
      leave(socket);
      lastMsg.delete(socket.id);
      sendOnlineCount();
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`Stranger চালু হয়েছে: http://localhost:${port}`);
  });
});
