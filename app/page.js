'use client';
import { useEffect, useRef, useState } from 'react';
import { socket } from '../lib/socket';

export default function Home() {
  const [screen, setScreen] = useState('home');     // 'home' অথবা 'chat'
  const [agree, setAgree] = useState(false);
  const [online, setOnline] = useState(0);
  const [messages, setMessages] = useState([]);     // { who: 'me' | 'them' | 'system', text }
  const [connected, setConnected] = useState(false);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTyping = useRef(0);

  const addMessage = (who, text) =>
    setMessages((prev) => [...prev, { who, text }]);

  // সার্ভারের ইভেন্টগুলো শোনা
  useEffect(() => {
    socket.connect();

    socket.on('online', (n) => setOnline(n));

    socket.on('matched', () => {
      setMessages([{ who: 'system', text: 'একজন Stranger এর সাথে কানেক্ট হয়েছো। হাই বলো! 👋' }]);
      setConnected(true);
      setTimeout(() => inputRef.current?.focus(), 50);
    });

    socket.on('message', (text) => {
      setTyping(false);
      addMessage('them', text);
    });

    socket.on('typing', () => {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2000);
    });

    socket.on('partner-left', () => {
      setTyping(false);
      setConnected(false);
      addMessage('system', 'Stranger চলে গেছে। নতুন কারো সাথে কথা বলতে "Next" চাপো।');
    });

    socket.on('disconnect', () => {
      setConnected(false);
      addMessage('system', 'সার্ভারের সাথে কানেকশন কেটে গেছে।');
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  // নতুন মেসেজ এলে নিচে স্ক্রল
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing]);

  function findNew() {
    setScreen('chat');
    setConnected(false);
    setTyping(false);
    setMessages([{ who: 'system', text: 'নতুন কাউকে খোঁজা হচ্ছে...' }]);
    socket.emit('find');
  }

  function send() {
    const text = input.trim();
    if (!text || !connected) return;
    socket.emit('message', text);
    addMessage('me', text);
    setInput('');
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      send();
      return;
    }
    const now = Date.now();
    if (connected && now - lastTyping.current > 1000) {
      socket.emit('typing');
      lastTyping.current = now;
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      {/* উপরের বার */}
      <header className="flex items-center justify-between border-b border-[#23262d] px-5 py-3.5">
        <div className="text-2xl font-bold tracking-wide">
          BU-STRAN<span className="text-[#ff6b4a]">GER</span>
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
            <p>প্রেম হারাম।হারামে নাই আরাম।  তাই এখানে প্রেম হবে না গ্যারান্টি</p>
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
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-5">
            {messages.map((m, i) =>
              m.who === 'system' ? (
                <div key={i} className="self-center py-1.5 text-sm text-[#9aa0a6]">
                  {m.text}
                </div>
              ) : (
                <div
                  key={i}
                  className={`max-w-[75%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    m.who === 'me'
                      ? 'self-end rounded-br-sm bg-[#ff6b4a] text-white'
                      : 'self-start rounded-bl-sm bg-[#23262d]'
                  }`}
                >
                  {m.text}
                </div>
              )
            )}
            <div ref={bottomRef} />
          </div>

          <div className="h-5 px-5 text-xs text-[#9aa0a6]">
            {typing && 'Stranger লিখছে...'}
          </div>

          <div className="flex gap-2.5 border-t border-[#23262d] p-3.5">
            <button
              onClick={findNew}
              className="rounded-xl bg-[#23262d] px-5 py-3 font-semibold"
            >
              Next
            </button>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!connected}
              maxLength={500}
              placeholder="মেসেজ লিখো..."
              autoComplete="off"
              className="min-w-0 flex-1 rounded-xl border border-[#2c3038] bg-[#181b21] px-3 py-3 text-base outline-none focus:border-[#ff6b4a] disabled:opacity-50"
            />
            <button
              onClick={send}
              disabled={!connected}
              className="rounded-xl bg-[#ff6b4a] px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              পাঠাও
            </button>
          </div>
        </main>
      )}
    </div>
  );
}


/*
echo "# bu-strangers" >> README.md
git init
git add README.md
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/Rafiul-goni-rayhan/bu-strangers.git
git push -u origin main
*/