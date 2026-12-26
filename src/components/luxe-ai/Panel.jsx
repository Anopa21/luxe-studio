import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useChat } from "./useChat";
import { canListen, canSpeak, listenOnce, speak, stopSpeaking, voiceErrorMessage } from "./speech";

const SUGGESTIONS = [
    "How much is a haircut?",
    "Are you open on Sunday?",
    "What do you suggest for dry, frizzy hair?",
    "I have a wedding coming up",
];

const icon = "h-5 w-5";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" };

function IconButton({ label, onClick, active = false, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            title={label}
            aria-pressed={active ? "true" : undefined}
            className={`flex h-9 w-9 items-center justify-center border transition-colors duration-300 ${active ? "border-gold bg-gold text-ink" : "border-cream/25 text-cream/80 hover:border-gold hover:text-gold"
                }`}
        >
            {children}
        </button>
    );
}

function Bubble({ m }) {
    if (m.kind === "notice") {
        return <p className="text-xs italic leading-relaxed text-cream/60">{m.text}</p>;
    }
    const base = "max-w-[88%] whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed";
    if (m.role === "user") return <p className={`${base} ml-auto bg-gold text-ink`}>{m.text}</p>;
    return (
        <p className={`${base} mr-auto border ${m.kind === "error" ? "border-red-300/40 text-red-200" : "border-cream/10 bg-char text-cream"}`}>
            {m.text}
        </p>
    );
}

export default function Panel({ open, onClose }) {
    const { messages, sending, send, reset, limitReached } = useChat();
    const [draft, setDraft] = useState("");
    const [listening, setListening] = useState(false);
    const [voiceReplies, setVoiceReplies] = useState(false);
    const [voiceNote, setVoiceNote] = useState("");
    const inputRef = useRef(null);
    const listRef = useRef(null);
    const stopListening = useRef(null);
    const voiceRepliesRef = useRef(false);

    const micSupported = canListen();
    const speakerSupported = canSpeak();

    useEffect(() => { voiceRepliesRef.current = voiceReplies; }, [voiceReplies]);

    // Keep the newest message in view.
    useEffect(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    }, [messages, sending]);

    // Focus the box when the panel opens. Stop listening and speaking when it closes.
    useEffect(() => {
        if (open) {
            inputRef.current?.focus();
        } else {
            stopListening.current?.();
            stopSpeaking();
        }
    }, [open]);

    useEffect(() => () => { stopListening.current?.(); stopSpeaking(); }, []);

    async function submit(text) {
        setVoiceNote("");
        const reply = await send(text);
        if (reply && voiceRepliesRef.current) speak(reply);
    }

    function onSubmit(event) {
        event.preventDefault();
        const text = draft;
        if (!text.trim() || sending || limitReached) return;
        setDraft("");
        submit(text);
    }

    function toggleMic() {
        if (listening) { stopListening.current?.(); return; }
        stopSpeaking();
        setVoiceNote("");
        setVoiceReplies(true); // someone who talks probably wants to be talked back to
        setListening(true);
        stopListening.current = listenOnce({
            lang: navigator.language,
            onInterim: setDraft,
            onFinal: (text) => { setDraft(""); if (text) submit(text); },
            onEnd: () => setListening(false),
            onError: (code) => setVoiceNote(voiceErrorMessage(code)),
        });
    }

    function toggleSpeaker() {
        if (voiceReplies) stopSpeaking();
        setVoiceReplies((v) => !v);
    }

    function newChat() {
        stopSpeaking();
        setDraft("");
        reset();
        inputRef.current?.focus();
    }

    return (
        <AnimatePresence>
            {open && (
                <motion.section
                    id="luxe-ai-panel"
                    role="dialog"
                    aria-label="Luxe AI chat"
                    onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 24 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
                    className="fixed inset-x-0 bottom-0 z-40 flex h-[85svh] max-h-[40rem] flex-col border border-gold/40 bg-ink text-cream shadow-2xl shadow-black/60 sm:inset-x-auto sm:bottom-24 sm:right-6 sm:h-[34rem] sm:w-[24rem]"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-3 border-b border-cream/10 px-5 py-4">
                        <div>
                            <p className="font-serif text-2xl font-light leading-none">
                                Luxe <span className="text-gold">AI</span>
                            </p>
                            <p className="mt-1 text-[0.6rem] uppercase tracking-[0.28em] text-cream/60">Virtual receptionist (AI)</p>
                        </div>
                        <div className="flex gap-2">
                            {speakerSupported && (
                                <IconButton label={voiceReplies ? "Turn spoken replies off" : "Turn spoken replies on"} onClick={toggleSpeaker} active={voiceReplies}>
                                    <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden="true">
                                        <path d="M4 9v6h4l5 4V5L8 9H4z" />
                                        {voiceReplies && <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
                                    </svg>
                                </IconButton>
                            )}
                            <IconButton label="New chat" onClick={newChat}>
                                <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden="true"><path d="M4 4v6h6M20 20v-6h-6M5.6 14a7 7 0 0 0 12 2.4M18.4 10A7 7 0 0 0 6.4 7.6" /></svg>
                            </IconButton>
                            <IconButton label="Close chat" onClick={onClose}>
                                <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                            </IconButton>
                        </div>
                    </div>

                    <p className="border-b border-cream/10 px-5 py-2 text-[0.65rem] leading-relaxed text-cream/55">
                        This is an AI. This demo uses a free AI service that may keep conversations, so please don't share personal details.
                    </p>

                    {/* Conversation */}
                    <div ref={listRef} role="log" aria-live="polite" aria-label="Conversation" className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
                        <p className="mr-auto max-w-[88%] border border-cream/10 bg-char px-4 py-3 text-sm leading-relaxed">
                            Hello, I'm Luxe AI, the salon's virtual receptionist. Ask me about our services, prices and opening hours.
                        </p>

                        {messages.length === 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                                {SUGGESTIONS.map((s) => (
                                    <button
                                        key={s}
                                        type="button"
                                        onClick={() => submit(s)}
                                        className="border border-gold/50 px-3 py-2 text-left text-xs text-gold transition-colors duration-300 hover:bg-gold hover:text-ink"
                                    >
                                        {s}
                                    </button>
                                ))}
                            </div>
                        )}

                        {messages.map((m) => (
                            <div key={m.id} className="flex flex-col gap-2">
                                <Bubble m={m} />
                                {m.kind === "error" && (
                                    <a href="#booking" onClick={onClose} className="mr-auto text-[0.7rem] uppercase tracking-[0.25em] text-gold underline decoration-gold/50 underline-offset-[6px]">
                                        Open the booking form
                                    </a>
                                )}
                            </div>
                        ))}

                        {sending && <p className="mr-auto px-1 text-sm text-cream/60 motion-safe:animate-pulse" aria-label="Luxe AI is typing">…</p>}
                    </div>

                    {/* Input */}
                    {limitReached ? (
                        <div className="border-t border-cream/10 p-4">
                            <button type="button" onClick={newChat} className="w-full border border-gold px-4 py-3 text-[0.7rem] uppercase tracking-[0.28em] text-gold transition-colors hover:bg-gold hover:text-ink">
                                Start a new chat
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={onSubmit} className="border-t border-cream/10 p-3">
                            {voiceNote && <p role="status" className="px-1 pb-2 text-xs text-red-200">{voiceNote}</p>}
                            <div className="flex items-center gap-2">
                                {micSupported && (
                                    <IconButton label={listening ? "Stop listening" : "Speak your question (your browser may send your voice to its provider)"} onClick={toggleMic} active={listening}>
                                        <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden="true">
                                            <rect x="9" y="3" width="6" height="11" rx="3" />
                                            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                                        </svg>
                                    </IconButton>
                                )}
                                <input
                                    ref={inputRef}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    maxLength={500}
                                    placeholder={listening ? "Listening…" : "Ask about services, prices, hours"}
                                    aria-label="Your question"
                                    autoComplete="off"
                                    className="min-w-0 flex-1 border-b border-cream/30 bg-transparent px-1 py-2 text-sm text-cream outline-none placeholder:text-cream/45 focus:border-gold"
                                />
                                <button
                                    type="submit"
                                    disabled={sending || !draft.trim()}
                                    aria-label="Send"
                                    className="flex h-9 w-9 items-center justify-center bg-gold text-ink transition-colors hover:bg-cream disabled:opacity-40"
                                >
                                    <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden="true"><path d="M4 12l16-8-6 16-3-7-7-1z" /></svg>
                                </button>
                            </div>
                        </form>
                    )}
                </motion.section>
            )}
        </AnimatePresence>
    );
}