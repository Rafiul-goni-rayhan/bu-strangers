'use client';
import { useEffect, useRef, useState } from 'react';
import { socket } from '../lib/socket';

const EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const LONG_PRESS_MS = 450;   // কতক্ষণ চেপে ধরলে রিঅ্যাকশন মেনু আসবে
const SWIPE_TRIGGER = 60;    // কত পিক্সেল টানলে রিপ্লাই হবে
const SWIPE_MAX = 90;        // সর্বোচ্চ কতদূর টানা যাবে

const makeId = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ---------------- একটা মেসেজের বাবল ---------------- */
function Bubble({ m, original, connected, menuOpen, onLongPress, onReply, onReact, onQuoteClick }) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const mode = useRef('idle'); // idle | swipe | scroll | long
  const timer = useRef(null);

  const mine = m.who === 'me';
  const reacts = [m.myReact, m.theirReact].filter(Boolean);

  function clearTimer() {
    clearTimeout(timer.current);
    timer.current = null;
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
      onLongPress();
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
      // যত টানবে তত ভারী লাগবে, Messenger এর মতো
      const x = Math.max(0, Math.min(SWIPE_MAX, dx * 0.75));
      setDragX(x);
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
      className={`group relative flex max-w-[80%] flex-col ${mine ? 'items-end self-end' : 'items-start self-start'} ${
        reacts.length ? 'mb-3' : ''
      }`}
    >
      {/* রিঅ্যাকশন মেনু (চেপে ধরলে আসে) */}
      {menuOpen && connected && (
        <div
          className="mb-1 flex items-center gap-0.5 rounded-full border border-[#2c3038] bg-[#181b21] px-1.5 py-1 shadow-xl"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {EMOJIS.map((em) => (
            <button
              key={em}
              onClick={() => onReact(em)}
              className={`rounded-full px-1.5 py-0.5 text-2xl transition active:scale-125 ${
                m.myReact === em ? 'bg-[#2c3038]' : ''
              }`}
            >
              {em}
            </button>
          ))}
        </div>
      )}

      <div className={`flex items-center gap-1 ${mine ? 'flex-row-reverse' : ''}`}>
        {/* টানার সময় পেছনে ↩ চিহ্ন */}
        <div className="relative">
          <div
            className="pointer-events-none absolute left-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-lg"
            style={{
              opacity: iconOpacity,
              transform: `translateY(-50%) scale(${ready ? 1.15 : 0.6 + iconOpacity * 0.4})`,
              background: ready ? '#ff6b4a' : '#23262d',
              color: '#fff',
              transition: 'background 0.15s, transform 0.15s',
            }}
          >
            ↩
          </div>

          {/* মেসেজের বাবল */}
          <div
            id={'msg-' + m.id}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finish}
            onPointerCancel={finish}
            onPointerLeave={() => mode.current !== 'swipe' && clearTimer()}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            style={{
              transform: `translateX(${dragX}px)`,
              transition: dragging ? 'none' : 'transform 0.2s ease-out',
              touchAction: 'pan-y',
            }}
            className={`bubble relative rounded-2xl px-3.5 py-2 leading-relaxed ${
              mine ? 'rounded-br-sm bg-[#ff6b4a] text-white' : 'rounded-bl-sm bg-[#23262d]'
            } ${menuOpen ? 'brightness-110' : ''}`}
          >
            {/* যে মেসেজের রিপ্লাই, সেটা উপরে ছোট করে */}
            {m.replyTo && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onQuoteClick();
                }}
                className={`mb-1.5 cursor-pointer rounded-lg border-l-4 px-2 py-1 text-xs ${
                  mine ? 'border-white/70 bg-black/15' : 'border-[#ff6b4a] bg-black/25'
                }`}
              >
                <div className="font-semibold opacity-90">
                  {original ? (original.who === 'me' ? 'তুমি' : 'Stranger') : 'মেসেজ'}
                </div>
                <div className="line-clamp-2 opacity-80">{m.replyTo.text}</div>
              </div>
            )}

            <div className="whitespace-pre-wrap break-words">{m.text}</div>

            {/* রিঅ্যাকশন */}
            {reacts.length > 0 && (
              <div
                className={`absolute -bottom-3.5 flex gap-0.5 rounded-full border border-[#0f1115] bg-[#2c3038] px-1.5 text-sm ${
                  mine ? 'right-2' : 'left-2'
                }`}
              >
                {reacts.map((r, i) => (
                  <span key={i}>{r}</span>
                ))}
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
                onLongPress();
              }}
              title="রিঅ্যাকশন"
              className="rounded-full px-1.5 py-1 text-sm text-[#9aa0a6] hover:bg-[#23262d]"
            >
              😊
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onReply();
              }}
              title="রিপ্লাই"
              className="rounded-full px-1.5 py-1 text-sm text-[#9aa0a6] hover:bg-[#23262d]"
            >
              ↩
            </button>
          </div>
        )}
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
  const [connected, setConnected] = useState(false);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState(null); // যে মেসেজের রিপ্লাই দিচ্ছি
  const [activeId, setActiveId] = useState(null); // যে মেসেজে রিঅ্যাকশন মেনু খোলা

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTyping = useRef(0);

  const addMessage = (msg) => setMessages((prev) => [...prev, msg]);
  const addSystem = (text) => addMessage({ id: makeId(), who: 'system', text });

  // সার্ভারের ইভেন্টগুলো শোনা
  useEffect(() => {
    socket.connect();

    socket.on('online', (n) => setOnline(n));

    socket.on('matched', () => {
      setMessages([
        { id: makeId(), who: 'system', text: 'একজন Stranger এর সাথে কানেক্ট হয়েছো। হাই বলো! 👋' },
      ]);
      setConnected(true);
      setReplyTo(null);
      setActiveId(null);
    });

    socket.on('message', (data) => {
      setTyping(false);
      addMessage({ id: data.id, who: 'them', text: data.text, replyTo: data.replyTo });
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
      setConnected(false);
      setReplyTo(null);
      setActiveId(null);
      addSystem('Stranger চলে গেছে। নতুন কারো সাথে কথা বলতে "Next" চাপো।');
    });

    socket.on('disconnect', () => {
      setConnected(false);
      addSystem('সার্ভারের সাথে কানেকশন কেটে গেছে।');
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  // নতুন মেসেজ এলে নিচে স্ক্রল
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, typing]);

  function findNew() {
    setScreen('chat');
    setConnected(false);
    setTyping(false);
    setReplyTo(null);
    setActiveId(null);
    setMessages([{ id: makeId(), who: 'system', text: 'নতুন কাউকে খোঁজা হচ্ছে...' }]);
    socket.emit('find');
  }

  function send() {
    const text = input.trim();
    if (!text || !connected) return;
    const id = makeId();
    const reply = replyTo ? { id: replyTo.id, text: replyTo.text.slice(0, 120) } : null;
    socket.emit('message', { id, text, replyTo: reply });
    addMessage({ id, who: 'me', text, replyTo: reply });
    setInput('');
    setReplyTo(null);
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
    setActiveId(null);
    inputRef.current?.focus();
  }

  function react(m, emoji) {
    const newEmoji = m.myReact === emoji ? null : emoji; // একই ইমোজি আবার চাপলে মুছে যাবে
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, myReact: newEmoji } : x)));
    socket.emit('react', { id: m.id, emoji: newEmoji });
    setActiveId(null);
  }

  function scrollToMessage(id) {
    const el = document.getElementById('msg-' + id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-[#ff6b4a]');
    setTimeout(() => el.classList.remove('ring-2', 'ring-[#ff6b4a]'), 1200);
  }

  return (
    <div className="flex h-dvh flex-col">
      {/* উপরের বার */}
      <header className="flex shrink-0 items-center justify-between border-b border-[#23262d] px-4 py-2.5">
        <div className="flex flex-col">
          <div className="text-xl font-bold tracking-wide sm:text-2xl">
            BU STRAN<span className="text-[#ff6b4a]">GER</span>
          </div>
          <div className="text-[11px] text-[#9aa0a6]">© Rafiul Goni Rayhan, CSE, BU</div>
        </div>
        <div className="text-sm text-[#9aa0a6]">
          <b className="text-green-400">{online}</b> জন অনলাইনে
        </div>
      </header>

      {screen === 'home' ? (
        /* শুরুর পেজ */
        <main className="flex flex-1 flex-col items-center justify-center gap-5 p-5 text-center">
          <h1 className="text-3xl font-bold">অচেনা কারো সাথে কথা বলো</h1>
          <p className="max-w-md leading-relaxed text-[#9aa0a6]">
            কোনো নাম বা অ্যাকাউন্ট লাগবে না। একটা ক্লিকেই একজন র‍্যান্ডম মানুষের সাথে চ্যাট শুরু হবে।
            ভালো না লাগলে "Next" চাপো।
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-[#c4c7cc]">
            <input
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              className="h-4 w-4 accent-[#ff6b4a]"
            />
            আমার বয়স ১৮+ এবং আমি সবার সাথে ভদ্র আচরণ করব
          </label>
          <button
            onClick={findNew}
            disabled={!agree}
            className="rounded-xl bg-[#ff6b4a] px-6 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            চ্যাট শুরু করো
          </button>
        </main>
      ) : (
        /* চ্যাট পেজ */
        <main className="flex min-h-0 flex-1 flex-col">
          {/* মেসেজের তালিকা */}
          <div
            className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-5"
            onClick={() => setActiveId(null)}
          >
            {connected && messages.length <= 1 && (
              <div className="self-center pb-2 text-center text-xs text-[#6b7078]">
                টিপস: মেসেজ চেপে ধরলে রিঅ্যাকশন, ডানে টানলে রিপ্লাই
              </div>
            )}

            {messages.map((m) =>
              m.who === 'system' ? (
                <div key={m.id} className="self-center py-1.5 text-center text-sm text-[#9aa0a6]">
                  {m.text}
                </div>
              ) : (
                <Bubble
                  key={m.id}
                  m={m}
                  original={m.replyTo ? messages.find((x) => x.id === m.replyTo.id) : null}
                  connected={connected}
                  menuOpen={activeId === m.id}
                  onLongPress={() => setActiveId(m.id)}
                  onReply={() => startReply(m)}
                  onReact={(em) => react(m, em)}
                  onQuoteClick={() => scrollToMessage(m.replyTo.id)}
                />
              )
            )}

            {typing && (
              <div className="self-start rounded-2xl rounded-bl-sm bg-[#23262d] px-3.5 py-2 text-sm text-[#9aa0a6]">
                Stranger লিখছে...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* নিচের অংশ */}
          <div className="shrink-0 border-t border-[#23262d] bg-[#0f1115] pb-[env(safe-area-inset-bottom)]">
            {/* রিপ্লাই প্রিভিউ */}
            {replyTo && (
              <div className="flex items-center gap-2 border-b border-[#23262d] px-3 py-2">
                <div className="min-w-0 flex-1 border-l-4 border-[#ff6b4a] pl-2">
                  <div className="text-xs font-semibold text-[#ff6b4a]">
                    {replyTo.who === 'me' ? 'তুমি' : 'Stranger'} কে রিপ্লাই
                  </div>
                  <div className="truncate text-sm text-[#9aa0a6]">{replyTo.text}</div>
                </div>
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setReplyTo(null)}
                  className="rounded-full px-2 py-1 text-lg text-[#9aa0a6]"
                  aria-label="রিপ্লাই বাতিল"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 p-2.5">
              <button
                onClick={findNew}
                className="shrink-0 rounded-full bg-[#23262d] px-4 py-2.5 text-sm font-semibold"
              >
                Next
              </button>
              <input
                ref={inputRef}
                value={input}
                onChange={handleChange}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                onFocus={() =>
                  setTimeout(() => bottomRef.current?.scrollIntoView({ block: 'end' }), 300)
                }
                disabled={!connected}
                maxLength={500}
                placeholder={connected ? 'মেসেজ লিখো...' : 'অপেক্ষা করো...'}
                autoComplete="off"
                enterKeyHint="send"
                className="min-w-0 flex-1 rounded-full border border-[#2c3038] bg-[#181b21] px-4 py-2.5 text-base outline-none focus:border-[#ff6b4a] disabled:opacity-50"
              />
              <button
                onMouseDown={(e) => e.preventDefault()} /* চাপলে কিবোর্ড বন্ধ হবে না */
                onClick={send}
                disabled={!connected || !input.trim()}
                aria-label="পাঠাও"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ff6b4a] text-white disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                  <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
                </svg>
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
