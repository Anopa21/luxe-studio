// Thin helpers around the browser's built-in speech features.
// Both are optional: if the browser lacks them, the chat still works by typing.

const Recognition = typeof window === "undefined" ? undefined : window.SpeechRecognition || window.webkitSpeechRecognition;

export const canListen = () => typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

// Listens for one spoken sentence. Returns a function that stops listening.
export function listenOnce({ lang, onInterim, onFinal, onEnd, onError }) {
    const Ctor = Recognition || window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new Ctor();
    recognition.lang = lang || "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
        let text = "";
        let isFinal = false;
        for (let i = event.resultIndex; i < event.results.length; i++) {
            text += event.results[i][0].transcript;
            if (event.results[i].isFinal) isFinal = true;
        }
        if (isFinal) onFinal(text.trim());
        else onInterim?.(text);
    };
    recognition.onerror = (event) => onError?.(event.error);
    recognition.onend = () => onEnd?.();

    recognition.start();
    return () => recognition.stop();
}

export function speak(text) {
    if (!canSpeak()) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const wanted = (navigator.language || "en-US").slice(0, 2);
    const voice = voices.find((v) => v.lang?.toLowerCase().startsWith(wanted));
    if (voice) utterance.voice = voice;
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
    if (canSpeak()) window.speechSynthesis.cancel();
}

// Plain-language messages for the codes the browser reports.
export function voiceErrorMessage(code) {
    if (code === "not-allowed" || code === "service-not-allowed") return "Microphone access is blocked. You can still type your question.";
    if (code === "no-speech") return "I didn't hear anything. Tap the microphone and try again.";
    if (code === "network") return "Voice recognition isn't available right now. You can still type.";
    if (code === "aborted") return "";
    return "I couldn't use the microphone. You can still type your question.";
}