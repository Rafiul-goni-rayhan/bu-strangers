'use client';
import { useEffect, useRef, useState } from 'react';
import { socket } from '../lib/socket';
import { checkMessage, BLOCK_MESSAGES } from '../lib/filter';

const EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const LONG_PRESS_MS = 450;   // কতক্ষণ চেপে ধরলে রিঅ্যাকশন মেনু আসবে
const SWIPE_TRIGGER = 60;    // কত পিক্সেল টানলে রিপ্লাই হবে
const SWIPE_MAX = 90;        // সর্বোচ্চ কতদূর টানা যাবে
const BLUE = '#0a7cff';      // Messenger এর নীল

const makeId = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// শুধু ইমোজি হলে (যেমন "😂" বা "👍") বড় করে দেখাবে, Messenger এর মতো
const isOnlyEmoji = (text) =>
  [...text].length <= 8 &&
  /\p{Extended_Pictographic}/u.test(text) &&
  /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s)+$/u.test(text);

/* ---------------- Stranger এর ছোট ছবি ---------------- */
function Avatar({ size = 28 }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        background: 'linear-gradient(135deg, #0a7cff, #a033ff)',
      }}
    >
      S
    </div>
  );
}

/* ---------------- Seen / পৌঁছেছে / পাঠানো হয়েছে ---------------- */
function MessageStatus({ status }) {
  const circle = 'flex h-3.5 w-3.5 items-center justify-center rounded-full';
  const check = (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const items = {
    sending: { icon: <span className={`${circle} border border-[#8a8d91]`} />, text: 'পাঠানো হচ্ছে...' },
    sent: { icon: <span className={`${circle} border border-[#8a8d91] text-[#8a8d91]`}>{check}</span>, text: 'পাঠানো হয়েছে' },
    delivered: { icon: <span className={`${circle} bg-[#8a8d91] text-black`}>{check}</span>, text: 'পৌঁছেছে' },
    seen: { icon: <Avatar size={14} />, text: 'দেখেছে' },
    failed: { icon: <span className="text-[13px] text-[#f02849]">!</span>, text: 'যায়নি' },
  };
  const it = items[status] || items.sending;
  return (
    <div
      className={`mt-1 flex items-center justify-end gap-1 self-end pr-1 text-[11px] ${
        status === 'failed' ? 'text-[#f02849]' : status === 'seen' ? 'text-[#4da3ff]' : 'text-[#8a8d91]'
      }`}
    >
      <span>{it.text}</span>
      {it.icon}
    </div>
  );
}

/* ---------------- একটা মেসেজের বাবল ---------------- */
function Bubble({ m, groupTop, groupBottom, original, connected, active, onLongPress, onReply, onQuoteClick }) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const mode = useRef('idle'); // idle | swipe | scroll | long
  const timer = useRef(null);
  const bubbleRef = useRef(null);

  const mine = m.who === 'me';
  const reacts = [m.myReact, m.theirReact].filter(Boolean);
  const bigEmoji = isOnlyEmoji(m.text);

  // Messenger এর মতো কোণা: একই জনের পরপর মেসেজের মাঝের কোণা ছোট
  const big = 18, small = 4;
  const radius = mine
    ? `${big}px ${groupTop ? big : small}px ${groupBottom ? big : small}px ${big}px`
    : `${groupTop ? big : small}px ${big}px ${big}px ${groupBottom ? big : small}px`;

  function clearTimer() {
    clearTimeout(timer.current);
    timer.current = null;
  }

  function openMenu() {
    if (bubbleRef.current) onLongPress(bubbleRef.current.getBoundingClientRect());
  }

  function onPointerDown(e) {
    if (!connected) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY };
    mode.current = 'idle';
    clearTimer();
    timer.current = setTimeout(() => {
      mode.current = 'long';
      if (navigator.vibrate) navigator.vibrate(25); // ফোনে হালকা কাঁপুনি
      // আঙুল তোলার পর যে click আসে, সেটা যেন মেনু বন্ধ না করে দেয়
      const block = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', block, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', block, { capture: true }), 800);
      openMenu();
    }, LONG_PRESS_MS);
  }

  function onPointerMove(e) {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;

    if (mode.current === 'idle') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        mode.current = 'scroll'; // উপর-নিচে স্ক্রল করছে
        clearTimer();
      } else if (dx > 10 && dx > Math.abs(dy)) {
        mode.current = 'swipe'; // ডানে টানছে
        clearTimer();
        setDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else if (Math.abs(dx) > 10) {
        clearTimer(); // বামে সরালে কিছুই হবে না
      }
    }

    if (mode.current === 'swipe') {
      setDragX(Math.max(0, Math.min(SWIPE_MAX, dx * 0.75)));
    }
  }

  function finish() {
    clearTimer();
    if (mode.current === 'swipe' && dragX >= SWIPE_TRIGGER) {
      if (navigator.vibrate) navigator.vibrate(15);
      onReply();
    }
    start.current = null;
    mode.current = 'idle';
    setDragging(false);
    setDragX(0);
  }

  const iconOpacity = Math.min(1, dragX / SWIPE_TRIGGER);
  const ready = dragX >= SWIPE_TRIGGER;

  return (
    <div
      className={`group relative flex w-full items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${
        groupTop ? 'mt-2' : 'mt-0.5'
      } ${reacts.length ? 'mb-3.5' : ''} ${active ? 'z-50' : ''}`}
    >
      {/* Stranger এর ছবি, শুধু গ্রুপের শেষ মেসেজে */}
      {!mine && (groupBottom ? <Avatar /> : <div className="w-7 shrink-0" />)}

      <div className={`flex max-w-[75%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {/* রিপ্লাই হলে উপরে ছোট লেখা আর মূল মেসেজ */}
        {m.replyTo && (
          <>
            <div className="mb-0.5 flex items-center gap-1 px-1 text-[12px] text-[#b0b3b8]">
              <span>↩</span>
              {mine
                ? `তুমি ${original?.who === 'me' ? 'নিজেকে' : 'Stranger কে'} রিপ্লাই দিয়েছ`
                : `Stranger ${original?.who === 'them' ? 'নিজেকে' : 'তোমাকে'} রিপ্লাই দিয়েছে`}
            </div>
            <div
              onClick={(e) => {
                e.stopPropagation();
                onQuoteClick();
              }}
              className="-mb-2.5 line-clamp-2 max-w-full cursor-pointer rounded-[18px] bg-[#1c1c1d] px-3 pb-4 pt-2 text-[14px] text-[#8a8d91]"
            >
              {m.replyTo.text}
            </div>
          </>
        )}

        <div className={`flex items-center gap-1 ${mine ? 'flex-row-reverse' : ''}`}>
          <div className="relative">
            {/* টানার সময় পেছনে ↩ চিহ্ন */}
            <div
              className="pointer-events-none absolute left-0 top-1/2 flex h-8 w-8 items-center justify-center rounded-full text-base text-white"
              style={{
                opacity: iconOpacity,
                transform: `translateY(-50%) scale(${ready ? 1.1 : 0.6 + iconOpacity * 0.4})`,
                background: ready ? BLUE : '#3a3b3c',
                transition: 'background 0.15s, transform 0.15s',
              }}
            >
              ↩
            </div>

            {/* মেসেজের বাবল */}
            <div
              ref={bubbleRef}
              id={'msg-' + m.id}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finish}
              onPointerCancel={finish}
              onPointerLeave={() => mode.current !== 'swipe' && clearTimer()}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `translateX(${dragX}px) scale(${active ? 1.03 : 1})`,
                transition: dragging ? 'none' : 'transform 0.2s ease-out',
                touchAction: 'pan-y',
                borderRadius: bigEmoji ? 0 : radius,
                background: bigEmoji ? 'transparent' : mine ? BLUE : '#303030',
              }}
              className={`bubble relative ${
                bigEmoji ? 'px-1 text-[40px] leading-tight' : 'px-3 py-[7px] text-[15px] leading-snug'
              } ${mine ? 'text-white' : 'text-[#e4e6eb]'}`}
            >
              <div className="whitespace-pre-wrap break-words">{m.text}</div>

              {/* রিঅ্যাকশন */}
              {reacts.length > 0 && (
                <div
                  className={`absolute -bottom-4 flex items-center gap-0.5 rounded-full border-2 border-black bg-[#303030] px-1 text-[13px] leading-5 ${
                    mine ? 'right-1' : 'left-1'
                  }`}
                >
                  {reacts.map((r, i) => (
                    <span key={i}>{r}</span>
                  ))}
                  {reacts.length > 1 && <span className="pl-0.5 text-[11px] text-[#b0b3b8]">2</span>}
                </div>
              )}
            </div>
          </div>

          {/* কম্পিউটারে মাউস রাখলে ছোট বাটন (মোবাইলে দেখাবে না) */}
          {connected && (
            <div className="hidden gap-0.5 opacity-0 transition group-hover:opacity-100 [@media(hover:hover)]:flex">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openMenu();
                }}
                title="রিঅ্যাকশন"
                className="rounded-full p-1.5 text-sm text-[#b0b3b8] hover:bg-[#3a3b3c]"
              >
                😊
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onReply();
                }}
                title="রিপ্লাই"
                className="rounded-full p-1.5 text-sm text-[#b0b3b8] hover:bg-[#3a3b3c]"
              >
                ↩
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- মূল পেজ ---------------- */
export default function Home() {
  const [screen, setScreen] = useState('home'); // 'home' অথবা 'chat'
  const [agree, setAgree] = useState(false);
  const [online, setOnline] = useState(0);
  // মেসেজ: { id, who: 'me' | 'them' | 'system', text, replyTo, myReact, theirReact }
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | searching | connected | left
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState(null); // যে মেসেজের রিপ্লাই দিচ্ছি
  const [menu, setMenu] = useState(null);       // { m, rect } — চেপে ধরা মেসেজ
  const [copied, setCopied] = useState(false);
  const [warning, setWarning] = useState(''); // খারাপ শব্দ/ব্যক্তিগত তথ্যের সতর্কবার্তা

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimer = useRef(null);
  const warningTimer = useRef(null);
  const unseenId = useRef(null); // Stranger এর যে মেসেজ এখনো দেখা হয়নি (অন্য অ্যাপে থাকলে)
  const lastTyping = useRef(0);

  const connected = status === 'connected';
  const addMessage = (msg) => setMessages((prev) => [...prev, msg]);
  const addSystem = (text) => addMessage({ id: makeId(), who: 'system', text });

  // সার্ভারের ইভেন্টগুলো শোনা
  useEffect(() => {
    socket.connect();

    socket.on('online', (n) => setOnline(n));

    socket.on('matched', () => {
      setMessages([]);
      setStatus('connected');
      setReplyTo(null);
      setMenu(null);
    });

    socket.on('message', (data) => {
      setTyping(false);
      addMessage({ id: data.id, who: 'them', text: data.text, replyTo: data.replyTo });
      // পেজ সামনে খোলা থাকলে "দেখেছে", না হলে শুধু "পৌঁছেছে"
      if (document.visibilityState === 'visible') {
        socket.emit('seen', { id: data.id });
        unseenId.current = null;
      } else {
        socket.emit('delivered', { id: data.id });
        unseenId.current = data.id;
      }
    });

    // আমার মেসেজের অবস্থা আপডেট: ওই মেসেজ আর তার আগের সব মেসেজ
    const RANK = { failed: -1, sending: 0, sent: 1, delivered: 2, seen: 3 };
    const markUpTo = (id, newStatus) =>
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === id);
        if (idx === -1) return prev;
        return prev.map((m, i) =>
          i <= idx && m.who === 'me' && (RANK[m.status] ?? 0) < RANK[newStatus]
            ? { ...m, status: newStatus }
            : m
        );
      });
    socket.on('delivered', ({ id }) => markUpTo(id, 'delivered'));
    socket.on('seen', ({ id }) => markUpTo(id, 'seen'));

    // অন্য অ্যাপ বা ট্যাব থেকে ফিরে এলে না-দেখা মেসেজ "দেখেছে" হবে
    const onVisible = () => {
      if (document.visibilityState === 'visible' && unseenId.current) {
        socket.emit('seen', { id: unseenId.current });
        unseenId.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    socket.on('slow-down', () => {
      addSystem('একটু ধীরে মেসেজ পাঠাও, শেষ মেসেজটা যায়নি');
    });

    socket.on('react', ({ id, emoji }) => {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, theirReact: emoji } : m)));
    });

    socket.on('typing', () => {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2000);
    });

    socket.on('partner-left', () => {
      setTyping(false);
      setStatus('left');
      setReplyTo(null);
      setMenu(null);
      addSystem('Stranger চ্যাট ছেড়ে চলে গেছে');
    });

    socket.on('disconnect', () => {
      setStatus('left');
      addSystem('সার্ভারের সাথে কানেকশন কেটে গেছে');
    });

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  // শুধু মেসেজের তালিকা নিচে স্ক্রল হবে, পুরো পেজ না
  function scrollToBottom(smooth = true) {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  // নতুন মেসেজ এলে নিচে স্ক্রল
  useEffect(() => {
    scrollToBottom();
  }, [messages.length, typing]);

  // কিবোর্ড খুললে/বন্ধ হলে পেজের উচ্চতা ঠিক রাখা, যাতে পুরো পেজ উপরে না সরে
  useEffect(() => {
    const vv = window.visualViewport;
    function update() {
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      document.documentElement.style.setProperty('--app-h', h + 'px');
      document.documentElement.style.setProperty('--app-top', top + 'px');
      window.scrollTo(0, 0);
      setMenu(null);
      // কিবোর্ড খোলার পর শেষ মেসেজ যেন দেখা যায়
      requestAnimationFrame(() => scrollToBottom(false));
    }
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  function findNew() {
    setScreen('chat');
    setStatus('searching');
    setTyping(false);
    setReplyTo(null);
    setMenu(null);
    setMessages([]);
    socket.emit('find');
  }

  function showWarning(text) {
    setWarning(text);
    if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
    clearTimeout(warningTimer.current);
    warningTimer.current = setTimeout(() => setWarning(''), 4000);
  }

  function sendText(text) {
    if (!text || !connected) return;
    const id = makeId();
    const reply = replyTo ? { id: replyTo.id, text: replyTo.text.slice(0, 120) } : null;
    addMessage({ id, who: 'me', text, replyTo: reply, status: 'sending' });
    socket.emit('message', { id, text, replyTo: reply }, (res) => {
      // সার্ভার আটকে দিলে মেসেজটা তালিকা থেকে সরিয়ে সতর্ক করা
      if (res?.blocked) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        showWarning(BLOCK_MESSAGES[res.blocked]);
        return;
      }
      // সার্ভার জানালো মেসেজ পৌঁছেছে কিনা
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id && m.status === 'sending' ? { ...m, status: res?.ok ? 'sent' : 'failed' } : m
        )
      );
    });
    setReplyTo(null);
  }

  // লেখা থাকলে পাঠাবে, খালি থাকলে 👍 পাঠাবে (Messenger এর মতো)
  function send() {
    const text = input.trim();
    // পাঠানোর আগেই চেক: খারাপ শব্দ বা ব্যক্তিগত তথ্য থাকলে পাঠাবে না, লেখাটা বাক্সে থেকে যাবে
    if (text) {
      const check = checkMessage(text);
      if (!check.ok) {
        showWarning(BLOCK_MESSAGES[check.reason]);
        inputRef.current?.focus();
        return;
      }
    }
    sendText(text || '👍');
    setInput('');
    inputRef.current?.focus(); // কিবোর্ড খোলা থাকবে
  }

  function handleChange(e) {
    setInput(e.target.value);
    const now = Date.now();
    if (connected && now - lastTyping.current > 1000) {
      socket.emit('typing');
      lastTyping.current = now;
    }
  }

  function startReply(m) {
    setReplyTo({ id: m.id, text: m.text, who: m.who });
    setMenu(null);
    inputRef.current?.focus();
  }

  function react(m, emoji) {
    const newEmoji = m.myReact === emoji ? null : emoji; // একই ইমোজি আবার চাপলে মুছে যাবে
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, myReact: newEmoji } : x)));
    socket.emit('react', { id: m.id, emoji: newEmoji });
    setMenu(null);
  }

  async function copyText(m) {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {}
    setMenu(null);
  }

  function scrollToMessage(id) {
    const el = document.getElementById('msg-' + id);
    const list = listRef.current;
    if (!el || !list) return;
    const top = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    list.scrollTo({ top: top - list.clientHeight / 2, behavior: 'smooth' });
    el.style.filter = 'brightness(1.4)';
    setTimeout(() => (el.style.filter = ''), 1000);
  }

  // রিঅ্যাকশন মেনু কোথায় দেখাবে: মেসেজের উপরে, জায়গা না থাকলে নিচে
  function menuPosition() {
    if (!menu) return {};
    const H = 104;
    const above = menu.rect.top - H - 8 > 70;
    const top = above ? menu.rect.top - H - 8 : menu.rect.bottom + 8;
    return menu.m.who === 'me' ? { top, right: 12 } : { top, left: 12 };
  }

  const statusText = {
    searching: 'নতুন কাউকে খোঁজা হচ্ছে...',
    connected: 'Active now',
    left: 'চ্যাট শেষ',
    idle: '',
  }[status];


  return (
    <div
      className="fixed inset-x-0 flex flex-col overflow-hidden bg-black"
      style={{ top: 'var(--app-top, 0px)', height: 'var(--app-h, 100dvh)' }}
    >
      {screen === 'home' ? (
        /* ================= শুরুর পেজ ================= */
        <>
          <header className="flex shrink-0 items-center justify-between px-4 py-3">
            <div className="flex flex-col">
              <div className="text-xl font-extrabold tracking-wide">
                BU STRAN<span style={{ color: BLUE }}>GER</span>
              </div>
              <div className="text-[11px] text-[#b0b3b8]">© Rafiul Goni Rayhan, CSE, BU</div>
            </div>
            <div className="flex items-center gap-1.5 text-sm text-[#b0b3b8]">
              <span className="h-2 w-2 rounded-full bg-[#31a24c]" />
              {online} জন অনলাইনে
            </div>
          </header>

          <main className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
            
            <h1 className="text-[26px] font-bold leading-tight">অচেনা কারো সাথে কথা বলো</h1>
            <p className="max-w-sm text-[15px] leading-relaxed text-[#b0b3b8]">
              কোনো নাম বা অ্যাকাউন্ট লাগবে না। একটা চাপেই একজন র‍্যান্ডম মানুষের সাথে চ্যাট শুরু হবে।
              ভালো না লাগলে "Next" চাপো।
            </p>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-[#1c1c1d] px-4 py-3 text-left text-sm text-[#e4e6eb]">
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="h-5 w-5 shrink-0"
                style={{ accentColor: BLUE }}
              />
              আমার বয়স ১৮+ এবং আমি সবার সাথে ভদ্র আচরণ করব
            </label>
            <button
              onClick={findNew}
              disabled={!agree}
              className="w-full max-w-xs rounded-full py-3 text-base font-semibold text-white transition disabled:opacity-40"
              style={{ background: BLUE }}
            >
              চ্যাট শুরু করো
            </button>
          </main>
        </>
      ) : (
        /* ================= চ্যাট পেজ ================= */
        <>
          {/* Messenger এর মতো উপরের বার */}
          <header className="flex shrink-0 items-center gap-3 border-b border-[#1c1c1d] px-3 py-2">
            <div className="relative">
              <Avatar size={38} />
              {connected && (
                <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-[3px] border-black bg-[#31a24c]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[16px] font-semibold leading-tight">Stranger</div>
              <div className="truncate text-[12px] text-[#b0b3b8]">
                {typing ? 'লিখছে...' : statusText}
              </div>
            </div>
            <div className="hidden items-center gap-1 text-xs text-[#b0b3b8] min-[360px]:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#31a24c]" />
              {online}
            </div>
            <button
              onClick={findNew}
              className="rounded-full px-4 py-2 text-[14px] font-semibold"
              style={{ background: '#1c2b3f', color: '#4da3ff' }}
            >
              Next →
            </button>
          </header>

          {/* মেসেজের তালিকা */}
          <div
            ref={listRef}
            className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-3"
          >
            {status === 'searching' ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 text-[#b0b3b8]">
                <div className="spinner" />
                <div className="text-[15px]">নতুন কাউকে খোঁজা হচ্ছে...</div>
                <div className="text-xs text-[#65676b]">{online} জন অনলাইনে আছে</div>
              </div>
            ) : (
              <>
                {/* কথোপকথনের শুরুতে Messenger এর মতো প্রোফাইল কার্ড */}
                <div className="flex flex-col items-center gap-1 px-4 pb-6 pt-8 text-center">
                  
                  <div className="mt-2 text-[18px] font-semibold">Stranger</div>
                  <div className="text-[13px] text-[#b0b3b8]">তোমরা BU Stranger এ কানেক্ট হয়েছো</div>
                  <div className="mt-3 text-[13px] font-extrabold tracking-wide text-[#e4e6eb]">
                    BU STRAN<span style={{ color: BLUE }}>GER</span>
                  </div>
                  <div className="text-[10px] text-[#65676b]">© Rafiul Goni Rayhan, CSE, BU</div>
                  {connected && messages.length === 0 && (
                    <div className="mt-4 text-[12px] text-[#65676b]">
                      মেসেজ চেপে ধরলে রিঅ্যাকশন, ডানে টানলে রিপ্লাই
                    </div>
                  )}
                </div>

                {messages.map((m, i) => {
                  if (m.who === 'system') {
                    return (
                      <div key={m.id} className="my-3 self-center text-center text-[12px] text-[#b0b3b8]">
                        {m.text}
                      </div>
                    );
                  }
                  const prev = messages[i - 1];
                  const next = messages[i + 1];
                  const groupTop = !prev || prev.who !== m.who || !!m.replyTo;
                  const groupBottom = !next || next.who !== m.who || !!next.replyTo;
                  // আমার শেষ মেসেজের নিচে seen দেখাবে, যদি এরপর Stranger কিছু না লিখে থাকে
                  const showStatus =
                    m.who === 'me' && !messages.slice(i + 1).some((x) => x.who !== 'system');
                  return (
                    <div key={m.id} className="flex flex-col">
                    <Bubble
                      m={m}
                      groupTop={groupTop}
                      groupBottom={groupBottom}
                      original={m.replyTo ? messages.find((x) => x.id === m.replyTo.id) : null}
                      connected={connected}
                      active={menu?.m.id === m.id}
                      onLongPress={(rect) => setMenu({ m, rect })}
                      onReply={() => startReply(m)}
                      onQuoteClick={() => scrollToMessage(m.replyTo.id)}
                    />
                    {showStatus && <MessageStatus status={m.status} />}
                    </div>
                  );
                })}

                {/* Stranger লিখছে — তিনটা ডট */}
                {typing && (
                  <div className="mt-2 flex items-end gap-2">
                    <Avatar />
                    <div className="flex items-center gap-1 rounded-[18px] bg-[#303030] px-3.5 py-3">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </div>
                  </div>
                )}

                {status === 'left' && (
                  <button
                    onClick={findNew}
                    className="mt-3 self-center rounded-full px-5 py-2 text-[14px] font-semibold text-white"
                    style={{ background: BLUE }}
                  >
                    নতুন কাউকে খোঁজো
                  </button>
                )}
              </>
            )}
          </div>

          {/* নিচের অংশ */}
          <div className="shrink-0 bg-black pb-[env(safe-area-inset-bottom)]">
            {/* সতর্কবার্তা */}
            {warning && (
              <div
                className="pop-in mx-3 mb-1 mt-2 rounded-2xl border border-[#5c2a2a] bg-[#2a1414] px-4 py-2.5 text-[13px] leading-snug text-[#ffb4b4]"
                onClick={() => setWarning('')}
              >
                {warning}
              </div>
            )}

            {/* রিপ্লাই প্রিভিউ */}
            {replyTo && (
              <div className="flex items-start gap-2 border-t border-[#1c1c1d] px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold">
                    {replyTo.who === 'me' ? 'নিজেকে' : 'Stranger কে'} রিপ্লাই দিচ্ছ
                  </div>
                  <div className="truncate text-[13px] text-[#b0b3b8]">{replyTo.text}</div>
                </div>
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    setReplyTo(null);
                  }}
                  onClick={() => setReplyTo(null)}
                  className="rounded-full px-1.5 text-xl leading-none text-[#b0b3b8]"
                  aria-label="রিপ্লাই বাতিল"
                >
                  ×
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 px-3 py-2">
              <input
                ref={inputRef}
                value={input}
                onChange={handleChange}
                onKeyDown={(e) => e.key === 'Enter' && input.trim() && send()}
                onFocus={() => setTimeout(() => scrollToBottom(false), 300)}
                disabled={!connected}
                maxLength={500}
                placeholder={connected ? 'Aa' : status === 'searching' ? 'অপেক্ষা করো...' : 'Next চাপো'}
                autoComplete="off"
                enterKeyHint="send"
                className="min-w-0 flex-1 rounded-full bg-[#242526] px-4 py-2 text-base text-[#e4e6eb] outline-none placeholder:text-[#8a8d91] disabled:opacity-50"
              />
              <button
                onMouseDown={(e) => e.preventDefault()} /* কম্পিউটারে focus সরবে না */
                onTouchEnd={(e) => {
                  e.preventDefault(); /* মোবাইলে চাপলে কিবোর্ড বন্ধ হবে না */
                  send();
                }}
                onClick={send}
                disabled={!connected}
                aria-label={input.trim() ? 'পাঠাও' : 'লাইক'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
                style={{ color: BLUE }}
              >
                {input.trim() ? (
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
                    <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
                  </svg>
                ) : (
                  <span className="text-[26px] leading-none">👍</span>
                )}
              </button>
            </div>
          </div>

          {/* চেপে ধরলে: পেছন অন্ধকার + রিঅ্যাকশন মেনু */}
          {menu && (
            <>
              <div className="fixed inset-0 z-40 bg-black/60" onClick={() => setMenu(null)} />
              <div className="pop-in fixed z-50 flex flex-col gap-2" style={menuPosition()}>
                <div className="flex items-center gap-1 rounded-full bg-[#242526] px-2 py-1.5 shadow-2xl">
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      onClick={() => react(menu.m, em)}
                      className="rounded-full p-1 text-[28px] leading-none transition active:scale-125"
                      style={{ background: menu.m.myReact === em ? '#3a3b3c' : 'transparent' }}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className={`flex gap-2 ${menu.m.who === 'me' ? 'justify-end' : ''}`}>
                  <button
                    onClick={() => startReply(menu.m)}
                    className="rounded-full bg-[#242526] px-4 py-2 text-[14px] shadow-2xl"
                  >
                    ↩ রিপ্লাই
                  </button>
                  <button
                    onClick={() => copyText(menu.m)}
                    className="rounded-full bg-[#242526] px-4 py-2 text-[14px] shadow-2xl"
                  >
                    কপি
                  </button>
                </div>
              </div>
            </>
          )}

          {copied && (
            <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#3a3b3c] px-4 py-2 text-sm">
              কপি হয়েছে
            </div>
          )}
        </>
      )}
    </div>
  );
}
